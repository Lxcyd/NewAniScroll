import { useEffect, useRef, type MutableRefObject } from "react";
import type { MediaPlayerInstance } from "@vidstack/react";
import { AmbilightEngine } from "@/components/watch/primary/ambilightEngine";
import { AMBIENT_BLUR_DEFAULT, AMBIENT_BLUR_MIN } from "@/lib/context/watchPageProvider";
import { storyboardFrames } from "@/lib/preview/trailerBars";

/**
 * LES LUMIERES D'AMBIANCE DE LA BANDE-ANNONCE — LE MOTEUR DE LA PAGE DE LECTURE
 * (16/12/2026, Luc : « utilise la meme que le lecteur video pour corriger les
 * bugs »).
 *
 * Meme moteur que LiveAmbient (UniversalPlayer) : AmbilightEngine, le rendu de
 * « Ambient light for YouTube », memes reglages, meme flou (`ambient_blur:v4`),
 * meme calque derriere le lecteur (z -1, fondu a la premiere couleur).
 *
 * CE QUI DIFFERE, ET POURQUOI. Ce moteur LIT les pixels de ce qu'il projette ;
 * l'iframe YouTube est d'une autre origine, ses pixels sont illisibles. Ce qu'il
 * projette ici est donc ce qu'on PEUT lire (i.ytimg.com repond avec CORS) :
 *  - avant la lecture : la vignette affichee (exactement ce qui est a l'ecran) ;
 *  - pendant : les trois images que YouTube publie a ~25/50/75 % de la video
 *    (trailerBars, storyboardFrames), fondues l'une dans l'autre selon la
 *    position de lecture. La lumiere suit l'arc des couleurs de la bande-annonce,
 *    pas chaque plan — le plafond d'une video qu'on n'a pas le droit de regarder.
 *
 * La version precedente (une seconde copie muette de la video, floutee) suivait
 * chaque plan mais avait ses defauts : halo rectangulaire uniforme, lumiere qui
 * changeait a la sortie du plein ecran, second flux video. Retiree.
 */

/** Taille du tampon ou l'image projetee est composee (16:9). */
const W = 320;
const H = 180;
/** Positions des trois images publiees dans la video. */
const ANCRES = [0.25, 0.5, 0.75];
/** La lumiere est un fondu lent : pas besoin de 60 images/s. */
const TICK_MS = 100;

const lireFlou = () => {
  try {
    const raw = localStorage.getItem("ambient_blur:v4");
    const v = Number(raw);
    return raw === null || !Number.isFinite(v)
      ? AMBIENT_BLUR_DEFAULT
      : Math.min(100, Math.max(AMBIENT_BLUR_MIN, v));
  } catch {
    return AMBIENT_BLUR_DEFAULT;
  }
};

const charger = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img.naturalWidth > 120 ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });

export default function TrailerGlow({
  ytId,
  image,
  live,
  playerRef,
}: {
  ytId: string;
  /** La vignette affichee : la lumiere avant la lecture. */
  image: string;
  /** La lecture a commence : la lumiere suit la position. */
  live: boolean;
  playerRef: MutableRefObject<MediaPlayerInstance | null>;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const vueRef = useRef({ image, live });
  vueRef.current = { image, live };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let disposed = false;
    let engine: AmbilightEngine | null = null;

    void (async () => {
      let e = new AmbilightEngine(root, lireFlou(), true);
      if (!(await e.init())) {
        e.destroy();
        e = new AmbilightEngine(root, lireFlou(), false);
        await e.init();
      }
      if (disposed) e.destroy();
      else engine = e;
    })();

    const tampon = document.createElement("canvas");
    tampon.width = W;
    tampon.height = H;
    const ctx = tampon.getContext("2d");

    /* Les images : la vignette (rechargee si elle change), les trois arrets. */
    const posters = new Map<string, HTMLImageElement | null>();
    const arrets: (HTMLImageElement | null)[] = [null, null, null];
    storyboardFrames(ytId).forEach((url, i) => {
      void charger(url).then((img) => {
        if (!disposed) arrets[i] = img;
      });
    });

    let onScreen = true;
    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((es) => es.forEach((x) => (onScreen = x.isIntersecting)), {
            threshold: 0.01,
          })
        : null;
    io?.observe(root.parentElement ?? root);

    let derniere = "";
    const dessiner = (src: CanvasImageSource, w: number, h: number, cle: string) => {
      const e = engine;
      if (!e) return;
      const flou = lireFlou();
      const k = `${cle}|${flou}`;
      if (k === derniere) return;
      derniere = k;
      e.setBlur(flou);
      e.draw(src, w, h);
      root.style.opacity = "1";
    };

    const tick = setInterval(() => {
      if (document.hidden || !onScreen || !engine || !ctx) return;
      const vue = vueRef.current;
      const p = playerRef.current?.state;
      const duree = p?.duration ?? 0;

      if (vue.live && duree > 0 && arrets.some(Boolean)) {
        /* Position -> melange des deux arrets qui l'encadrent. */
        const f = Math.min(1, Math.max(0, (p!.currentTime || 0) / duree));
        let i = 0;
        while (i < ANCRES.length - 2 && f > ANCRES[i + 1]) i++;
        const span = ANCRES[i + 1] - ANCRES[i];
        const w = Math.min(1, Math.max(0, (f - ANCRES[i]) / span));
        const a = arrets[i] ?? arrets[i + 1];
        const b = arrets[i + 1] ?? a;
        if (!a) return;
        /* Au centieme pres : en pause rien ne bouge, donc rien n'est redessine. */
        const cle = `live|${i}|${Math.round(w * 100)}`;
        if (`${cle}|${lireFlou()}` === derniere) return;
        ctx.globalAlpha = 1;
        ctx.drawImage(a, 0, 0, W, H);
        if (b && b !== a && w > 0) {
          ctx.globalAlpha = w;
          ctx.drawImage(b, 0, 0, W, H);
          ctx.globalAlpha = 1;
        }
        dessiner(tampon, W, H, cle);
        return;
      }

      /* Avant la lecture : la vignette, telle qu'a l'ecran. */
      const src = vue.image;
      if (!posters.has(src)) {
        posters.set(src, null);
        void charger(src).then((img) => {
          if (!disposed) posters.set(src, img);
        });
        return;
      }
      const img = posters.get(src);
      if (img) dessiner(img, img.naturalWidth, img.naturalHeight, `poster|${src}`);
    }, TICK_MS);

    return () => {
      disposed = true;
      clearInterval(tick);
      io?.disconnect();
      engine?.destroy();
    };
  }, [ytId, playerRef]);

  /* Comme LiveAmbient : derriere le lecteur, qui en cache le centre ; ce qui
     deborde EST la lumiere. Opacite pilotee par l'effet (fondu a la premiere
     couleur). */
  return (
    <div
      ref={rootRef}
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{ zIndex: -1, opacity: 0, transition: "opacity 0.3s ease-out" }}
    />
  );
}
