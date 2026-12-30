import { useEffect, useRef, useState } from "react";
// @ts-ignore — react-dom types not installed but createPortal is exported
import { createPortal } from "react-dom";
import { useMediaState, type MediaPlayerInstance } from "@vidstack/react";
import type Hls from "hls.js";
import { loadHlsLibrary } from "@/lib/watch/playerCode";

/**
 * L'image au-dessus de la barre de lecture : une <video> cachee est positionnee
 * a l'instant survole et son image copiee dans la bulle. Flux directs (HLS/MP4)
 * seulement : la video d'une iframe nous est fermee.
 *
 * ON NE CHARGE QUE CE QUI EST REGARDE (30/12/2026). Jusque-la, le premier survol
 * parcourait tout l'episode : environ 145 segments par visionnage a travers le
 * Worker (100 000 requetes gratuites par jour), et cela continuait apres avoir
 * quitte la barre (23 requetes mesurees en 9 s). Desormais :
 *  - rien avant le premier survol ;
 *  - l'image visee, puis quatre voisines si le curseur reste la ;
 *  - arret 1 s apres la sortie de la barre ;
 *  - SEGMENTS_MAX segments par episode, au plus. Au-dela, l'image deja prise la
 *    plus proche, ou pas d'image s'il n'y en a pas a moins de LOIN_S.
 */

/** Une image toutes les 10 s de film. */
const PAS_S = 10;
const LARGEUR = 320;
const HAUTEUR = 180;
const SEGMENTS_MAX = 30;
/** Les voisines ne prennent pas tout : le reste va aux images vraiment visees. */
const SEGMENTS_VOISINES = 16;
/** En pas : ±30 s et ±60 s, soit une vingtaine de pixels chacune sur la barre. */
const VOISINES = [3, -3, 6, -6];
/** Une image voisine remplace celle qui charge jusqu'a cette distance. */
const PRES_S = 30;
/** Plafond atteint : distance au-dela de laquelle l'image mentirait. */
const LOIN_S = 90;
const ARRET_MS = 1000;
/** Curseur immobile avant de charger les voisines : un balayage n'en prend aucune. */
const REPOS_MS = 400;
/** Refus de suite (429, coupure) avant de ne plus anticiper : la lecture passe avant. */
const REFUS_MAX = 3;
const ATTENTE_MS = 5000;

const BARRE = ".vds-time-slider";

export default function HoverPreview({
  playerRef,
  src,
  isM3U8,
  direct = false,
}: {
  playerRef: React.RefObject<MediaPlayerInstance>;
  src: string;
  isM3U8: boolean;
  /** Lecture prise directement chez un hebergeur fragile (vidmoly) : jamais
   *  d'anticipation, il coupe la connexion quand on insiste. */
  direct?: boolean;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const duration = useMediaState("duration", playerRef);
  const dureeRef = useRef(0);
  dureeRef.current = isFinite(duration) ? duration : 0;

  /** Images prises, par instant (secondes, multiple de PAS_S). */
  const imagesRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  /** L'instant sous le curseur ; null hors de la barre. */
  const viseeRef = useRef<number | null>(null);
  const reposRef = useRef(false);
  const dessineRef = useRef<(() => void) | null>(null);
  const travailleRef = useRef<(() => void) | null>(null);
  /** Coupe ce qui charge encore. */
  const arreteRef = useRef<(() => void) | null>(null);
  const plafondRef = useRef(false);

  // Rien ne se telecharge tant que personne n'a touche la barre.
  const [armePour, setArmePour] = useState<string | null>(null);
  const arme = armePour === src;

  /* ── Le decodeur et sa boucle ── */
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src || !arme) return;

    const images = imagesRef.current;
    plafondRef.current = false;

    let hls: Hls | null = null;
    let fini = false;
    let pret = false;
    let occupe = false;
    let segments = 0;
    let refus = 0;
    /** Instants qu'on a deja echoue a prendre : pas de nouvel essai en boucle. */
    const rates = new Set<number>();
    /** Lache la prise en cours (sortie de la barre, ou nouvelle visee). */
    let lache: (() => void) | null = null;
    /** La prise en cours est une voisine : elle cede a l'image visee. */
    let voisine = false;

    const compte = () => {
      segments++;
      if (segments >= SEGMENTS_MAX) plafondRef.current = true;
    };

    const prend = async (instant: number): Promise<"prise" | "ratee" | "lachee"> => {
      /* Une seconde plus loin que l'instant rond : pile sur la limite entre deux
         segments, hls.js les prenait tous les deux. */
      const cible = Math.max(0, Math.min(instant + 1, dureeRef.current - 0.5));
      let lachee = false;
      const attente = attendImage(video, cible, ATTENTE_MS, (f) => {
        lache = () => {
          lachee = true;
          f();
        };
      });
      if (hls) hls.startLoad(cible);
      else compte();
      const ok = await attente;
      lache = null;
      hls?.stopLoad();
      if (fini || lachee) return "lachee";
      if (!ok || !video.videoWidth || Math.abs(video.currentTime - cible) > 1) return "ratee";
      const c = document.createElement("canvas");
      c.width = LARGEUR;
      c.height = HAUTEUR;
      const cx = c.getContext("2d");
      if (!cx) return "ratee";
      cx.imageSmoothingQuality = "high";
      try {
        cx.drawImage(video, 0, 0, LARGEUR, HAUTEUR);
      } catch {
        return "ratee";
      }
      images.set(instant, c);
      dessineRef.current?.();
      return "prise";
    };

    const manque = (i: number) => !images.has(i) && !rates.has(i);

    /** La suivante a prendre : l'image visee, puis ses voisines. */
    const suivante = (): number | null => {
      const v = viseeRef.current;
      if (v == null || segments >= SEGMENTS_MAX) return null;
      if (manque(v)) return v;
      if (direct || !reposRef.current || refus >= REFUS_MAX || segments >= SEGMENTS_VOISINES) return null;
      for (const n of VOISINES) {
        const i = v + n * PAS_S;
        if (i >= 0 && i <= dureeRef.current && manque(i)) return i;
      }
      return null;
    };

    const travaille = async () => {
      const v = viseeRef.current;
      if (occupe) {
        if (voisine && v != null && manque(v)) lache?.();
        return;
      }
      if (!pret || !dureeRef.current) return;
      occupe = true;
      try {
        for (let i = suivante(); i != null && !fini; i = suivante()) {
          voisine = i !== viseeRef.current;
          if ((await prend(i)) === "ratee") rates.add(i);
        }
      } finally {
        occupe = false;
      }
    };
    travailleRef.current = () => void travaille();
    arreteRef.current = () => {
      lache?.();
      hls?.stopLoad();
    };

    const demarre = () => {
      if (fini) return;
      pret = true;
      void travaille();
    };

    const branche = (H: typeof import("hls.js").default | null) => {
      video.crossOrigin = "anonymous";
      if (!isM3U8 || !H || !H.isSupported()) {
        video.src = src;
        video.load();
        return demarre();
      }
      hls = new H({
        autoStartLoad: false,
        // UN segment par image. `maxBufferSize` compte : au-dessus de zero, hls.js
        // prend le plus grand des deux et remplit des minutes a bas debit.
        maxBufferLength: 1,
        maxMaxBufferLength: 1,
        maxBufferSize: 0,
        backBufferLength: 0,
        maxFragLookUpTolerance: 0,
        startLevel: 0,
        testBandwidth: false,
        capLevelToPlayerSize: false,
        // Une image ratee est une image de moins, pas une coupure.
        fragLoadingMaxRetry: 1,
        fragLoadingRetryDelay: 1500,
        fragLoadingMaxRetryTimeout: 4000,
      });
      hls.on(H.Events.FRAG_LOADING, compte);
      hls.on(H.Events.ERROR, (_e, data: any) => {
        if (data?.type === H.ErrorTypes.NETWORK_ERROR || data?.response?.code === 429) refus++;
      });
      hls.on(H.Events.MANIFEST_PARSED, () => {
        // La plus petite qualite a partir de 240p : la bulle fait 192 px de large.
        const niveaux = hls!.levels || [];
        let choix = -1;
        niveaux.forEach((l, i) => {
          if ((l.height || 0) >= 240 && (choix < 0 || l.height < niveaux[choix].height)) choix = i;
        });
        if (choix < 0) choix = niveaux.reduce((m, l, i) => (l.bitrate < niveaux[m].bitrate ? i : m), 0);
        if (niveaux.length > 1) hls!.loadLevel = choix;
        demarre();
      });
      hls.loadSource(src);
      hls.attachMedia(video);
    };

    if (isM3U8) {
      loadHlsLibrary()
        .then((m: any) => !fini && branche(m.default || m))
        .catch(() => !fini && branche(null));
    } else branche(null);

    return () => {
      fini = true;
      images.clear();
      lache?.();
      travailleRef.current = null;
      arreteRef.current = null;
      hls?.destroy();
      if (!hls) {
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [src, isM3U8, direct, arme]);

  /* ── La bulle ──
     Ecoute sur le LECTEUR, pas sur la barre : Vidstack la remonte quand le lecteur
     change de taille, et un ecouteur pose dessus se taisait. */
  const [playerEl, setPlayerEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let t = 0;
    const cherche = () => {
      const el = playerRef.current?.el as HTMLElement | undefined;
      if (el) setPlayerEl(el);
      else t = window.setTimeout(cherche, 100);
    };
    cherche();
    return () => window.clearTimeout(t);
  }, [playerRef]);

  useEffect(() => {
    const bulle = wrapperRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!playerEl || !bulle || !canvas || !ctx) return;

    let arret = 0;
    let repos = 0;
    let peinte = false;

    /** L'image prise la plus proche, jusqu'a `loin` secondes. */
    const proche = (instant: number, loin: number) => {
      for (let d = 0; d <= loin; d += PAS_S) {
        const c = imagesRef.current.get(instant - d) || imagesRef.current.get(instant + d);
        if (c) return c;
      }
      return null;
    };

    const dessine = () => {
      const v = viseeRef.current;
      if (v == null) return;
      const image = proche(v, plafondRef.current ? LOIN_S : PRES_S);
      if (image) {
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        peinte = true;
      } else if (!peinte) {
        ctx.fillStyle = "#1a1a24";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      // En chargement, l'image d'avant reste : mieux qu'une boite vide.
      bulle.style.opacity = image || !plafondRef.current ? "1" : "0";
    };
    dessineRef.current = dessine;

    const sort = () => {
      if (viseeRef.current == null) return;
      viseeRef.current = null;
      window.clearTimeout(repos);
      bulle.style.opacity = "0";
      window.clearTimeout(arret);
      arret = window.setTimeout(() => arreteRef.current?.(), ARRET_MS);
    };

    const bouge = (e: PointerEvent) => {
      const barre = (e.target as Element | null)?.closest?.(BARRE);
      const duree = dureeRef.current;
      if (!barre || !duree) return sort();
      window.clearTimeout(arret);
      setArmePour(src);

      const r = barre.getBoundingClientRect();
      const temps = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duree;
      viseeRef.current = Math.min(Math.round(temps / PAS_S), Math.floor(duree / PAS_S)) * PAS_S;

      const p = playerEl.getBoundingClientRect();
      const large = bulle.offsetWidth || 192;
      bulle.style.left = `${Math.min(Math.max(8, e.clientX - p.left - large / 2), p.width - large - 8)}px`;
      bulle.style.top = `${r.top - p.top - 128}px`;
      dessine();
      travailleRef.current?.();
      reposRef.current = false;
      window.clearTimeout(repos);
      repos = window.setTimeout(() => {
        reposRef.current = true;
        travailleRef.current?.();
      }, REPOS_MS);
    };

    playerEl.addEventListener("pointermove", bouge, { passive: true });
    playerEl.addEventListener("pointerleave", sort);
    return () => {
      window.clearTimeout(arret);
      window.clearTimeout(repos);
      viseeRef.current = null;
      dessineRef.current = null;
      playerEl.removeEventListener("pointermove", bouge);
      playerEl.removeEventListener("pointerleave", sort);
    };
  }, [playerEl, src]);

  const bulle = (
    <div
      ref={wrapperRef}
      className="pointer-events-none absolute z-30 transition-opacity duration-150"
      style={{ opacity: 0, left: 0, top: 0 }}
    >
      <canvas
        ref={canvasRef}
        width={LARGEUR}
        height={HAUTEUR}
        className="as-clip-bg rounded-md ring-1 ring-white/20 shadow-xl"
        style={{ width: "192px", height: "108px" }}
      />
    </div>
  );

  return (
    <>
      <video
        ref={videoRef}
        muted
        playsInline
        crossOrigin="anonymous"
        preload="metadata"
        style={{
          position: "absolute",
          width: "1px",
          height: "1px",
          opacity: 0,
          pointerEvents: "none",
          top: "-9999px",
          left: "-9999px",
        }}
      />
      {/* Dans le lecteur : le plein ecran cache tout ce qui est dehors. */}
      {playerEl ? createPortal(bulle, playerEl) : null}
    </>
  );
}

/**
 * Positionne la video et rend `true` une fois l'image DECODEE (`seeked` peut
 * preceder l'image : la copie serait noire), `false` si elle est lachee, en
 * erreur ou trop longue.
 */
function attendImage(
  video: HTMLVideoElement,
  temps: number,
  delai: number,
  surLache: (lache: () => void) => void,
): Promise<boolean> {
  return new Promise((resolve) => {
    let clos = false;
    const fin = (ok: boolean) => {
      if (clos) return;
      clos = true;
      window.clearTimeout(garde);
      video.removeEventListener("seeked", pose);
      video.removeEventListener("error", erreur);
      resolve(ok);
    };
    const pose = () => {
      if (Math.abs(video.currentTime - temps) > 1 || video.readyState < 2) return;
      const v = video as any;
      if (typeof v.requestVideoFrameCallback === "function") v.requestVideoFrameCallback(() => fin(true));
      // En pause, certains navigateurs ne rappellent jamais : plancher de 60 ms.
      window.setTimeout(() => fin(true), 60);
    };
    const erreur = () => fin(false);
    const garde = window.setTimeout(() => fin(false), delai);
    surLache(() => fin(false));
    video.addEventListener("seeked", pose);
    video.addEventListener("error", erreur);
    try {
      video.currentTime = temps;
    } catch {
      fin(false);
    }
  });
}
