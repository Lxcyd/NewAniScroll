import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { MediaPlayerInstance } from "@vidstack/react";

/**
 * LES LUMIERES D'AMBIANCE DE LA BANDE-ANNONCE (16/12/2026, Luc : « comme la
 * page de video »).
 *
 * La page de lecture lit les pixels de sa video. Ici c'est impossible : la
 * video est une iframe YouTube, d'une autre origine. Le procede est donc celui
 * de l'apercu au survol (TrailerStage, « THE AMBIENT LIGHT IS A SECOND PLAYER ») :
 * une seconde copie MUETTE de la meme video, derriere le lecteur, floutee et
 * sursaturee. Chaque image eclaire la page d'elle-meme, aucun pixel n'est lu.
 *
 * - Avant la premiere lecture : la vignette, floutee de la meme facon.
 * - En lecture : la copie suit l'horloge du lecteur Vidstack (lecture, pause,
 *   saut) ; un ecart de plus de SYNC_TOLERANCE_S est rattrape par un saut.
 * - En pause : la copie se fige sur la meme image.
 *
 * Le parent ne la monte pas sous Economie de donnees. Au doigt (`leger`,
 * 23/12/2026) elle n'existe que pendant la lecture, dans un cadre quatre fois
 * plus petit que la puce graphique agrandit : YouTube y sert sa plus petite
 * qualite et le flou porte sur seize fois moins de pixels. En plein ecran elle reste calee, pour
 * ne pas changer a la sortie.
 *
 * 17/12/2026 : essaye entre-temps, le moteur de la page de lecture
 * (AmbilightEngine) ne peut projeter que les 3 images publiques de YouTube —
 * la lumiere ne suivait pas les plans. Luc a choisi la copie video.
 */

const ORIGIN = "https://www.youtube-nocookie.com";
/** ×200 puis reduite, comme TrailerStage : l'interface de YouTube (titre, barre)
    deviendrait sinon une tache lumineuse dans le halo. */
const SCALE = 200;
/** Au doigt : cadre reduit de moitie deux fois ; l'iframe n'y fait que ~270 px de
    large, une grande copie faisait fermer la page par Safari. */
const PETIT = 4;
const SCALE_LEGER = 3;
/**
 * Taille du halo — RETENUE (17/12/2026, Luc : « trop gros »). Flou et
 * debordement modestes : la lumiere reste pres du lecteur, s'eteint d'elle-meme
 * avant les conteneurs de la fiche (qui la coupaient net a ~90 px), et sans
 * masque — c'est le masque qui dessinait un rectangle.
 */
const BLUR_PX = 36;
/** De combien le halo depasse le lecteur, de chaque cote. */
const SPREAD = 1.04;
const OPACITY = 0.7;
/**
 * Recalage (17/12/2026, Luc : « pas parfaitement synchronise »). Etait 0,3 s
 * toutes les 2,5 s au plus : a une coupe de plan, la lumiere changeait un
 * tiers de seconde a cote. Les deux horloges sont maintenant extrapolees entre
 * leurs messages (sinon la gigue des messages passe pour de la derive et on
 * recalerait sans fin), ce qui permet un seuil serre.
 */
const SYNC_TOLERANCE_S = 0.12;
const SYNC_COOLDOWN_MS = 1200;
const PAUSED_FRAME_TOLERANCE_S = 0.1;
const STATE_RETRY_MS = 1000;
/** Avance de la copie : son flou lui coute une image de compositeur (TrailerStage, GLOW_LEAD_S). */
const LEAD_S = 0.025;
/**
 * Apres une reprise, la copie met ~0,1-0,3 s a repartir : pas de recalage par
 * saut pendant ce temps (un saut fait une image noire dans le halo).
 */
const RESUME_GRACE_MS = 600;
const TICK_MS = 100;
/** Rallumage : ecart tolere avec le lecteur avant de remontrer la copie. */
const REVEAL_TOLERANCE_S = 0.3;
const PLAYING = 1;
const PAUSED = 2;

export default function TrailerGlow({
  ytId,
  image,
  live,
  montrer,
  allume,
  zoom,
  playerRef,
  leger = false,
}: {
  /** Au doigt : la version legere (cf. PETIT). */
  leger?: boolean;
  ytId: string;
  /** La vignette : la lumiere avant la lecture, et le repli. */
  image: string;
  /** Monter la copie video (des que le lecteur est monte, au survol : prete au clic). */
  live: boolean;
  /**
   * La video joue a l'ecran : la lumiere passe de la vignette a la copie.
   * Pas avant (17/12/2026, Luc : « voile au survol ») : prechargee au survol,
   * la copie se fige sur la premiere image de la bande-annonce, souvent noire,
   * et le halo s'eteignait autour d'une vignette qui, elle, ne bougeait pas.
   */
  montrer: boolean;
  /**
   * Le reglage « Lumieres d'ambiance ». Eteint, la copie reste montee, en pause
   * et cachee (19/12/2026, Luc : « elles reviennent de la mauvaise couleur ») :
   * demontee, elle repartait de zero et la vignette eclairait la video le temps
   * que YouTube recharge. Au rallumage, rien n'apparait avant qu'elle soit
   * recalee sur le lecteur.
   */
  allume: boolean;
  zoom: number;
  playerRef: MutableRefObject<MediaPlayerInstance | null>;
}) {
  const echelle = leger ? SCALE_LEGER : SCALE;
  const tolerance = leger ? 0.35 : SYNC_TOLERANCE_S;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const loadedRef = useRef(false);
  const atRef = useRef(0);
  const seenRef = useRef(0);
  const stateRef = useRef<unknown>(undefined);
  const lastSyncRef = useRef(0);
  const lastFixRef = useRef(0);
  /** La copie montre une vraie image : on peut passer de la vignette a elle. */
  const [shown, setShown] = useState(false);
  /**
   * La vignette du halo est chargee : il apparait en fondu (17/12/2026, Luc).
   * `complete` relu au montage : une image deja en cache peut finir avant
   * l'hydratation, et son `load` manque serait un halo invisible pour toujours.
   */
  const imgRef = useRef<HTMLImageElement>(null);
  const [imgPrete, setImgPrete] = useState(false);
  useEffect(() => {
    const img = imgRef.current;
    setImgPrete(!!img && img.complete && img.naturalWidth > 0);
  }, [image]);

  /** Faux tant que la copie n'est pas recalee : le halo reste cache. Une copie
      montee en pleine lecture (reglage allume apres coup) part aussi cachee. */
  const [cale, setCale] = useState(!montrer);
  const allumeRef = useRef(allume);
  const caleRef = useRef(!montrer);
  const mainPlayingRef = useRef<boolean | null>(null);
  /** Dernier temps ANNONCE par la copie (atRef, lui, est parfois suppose). */
  const reelRef = useRef({ t: -1, vu: 0, avance: false });

  const post = (func: string, args: unknown[] = []) => {
    if (!loadedRef.current) return;
    frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), ORIGIN);
  };

  const premierRef = useRef(true);
  useEffect(() => {
    allumeRef.current = allume;
    if (premierRef.current) {
      premierRef.current = false;
      return;
    }
    if (!allume) {
      post("pauseVideo");
      stateRef.current = PAUSED;
      return;
    }
    /* Avant la premiere lecture c'est la vignette qui eclaire, a raison. */
    caleRef.current = !montrer;
    setCale(!montrer);
    mainPlayingRef.current = null;
    reelRef.current.avance = false;
    lastFixRef.current = 0;
    lastSyncRef.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allume]);

  useEffect(() => {
    if (!live) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== ORIGIN || e.source !== frameRef.current?.contentWindow) return;
      let data: { event?: string; info?: any };
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const info = data?.info;
      const t = info?.currentTime;
      if (typeof t === "number") {
        const reel = reelRef.current;
        reel.avance = t > reel.t && t - reel.t < 1;
        reel.t = t;
        reel.vu = performance.now();
        atRef.current = t;
        seenRef.current = reel.vu;
        if (t > 0.15) setShown(true);
      }
      const s = data?.event === "onStateChange" ? info : info?.playerState;
      if (s !== undefined) stateRef.current = s;
    };
    window.addEventListener("message", onMessage);
    const listen = () =>
      loadedRef.current &&
      frameRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
        ORIGIN,
      );
    const handshake = setInterval(listen, 200);
    const stopHandshake = setTimeout(() => clearInterval(handshake), 5000);

    /* L'horloge du lecteur visible, extrapolee entre ses mises a jour. */
    let mainT = -1;
    let mainSeen = 0;
    let rate = 1;
    /* Dernier etat lecture/pause du lecteur vu par ce tour : mainPlayingRef. */
    mainPlayingRef.current = null;
    const tick = setInterval(() => {
      const p = playerRef.current;
      if (!p || !loadedRef.current || document.hidden || !allumeRef.current) return;
      const st = p.state;
      const now = performance.now();
      if (st.currentTime !== mainT) {
        mainT = st.currentTime;
        mainSeen = now;
      }
      const r = st.playbackRate || 1;
      if (r !== rate) {
        rate = r;
        post("setPlaybackRate", [r]);
      }
      const t = st.playing ? mainT + ((now - mainSeen) / 1000) * rate : st.currentTime;
      if (!caleRef.current) {
        const { t: reelT, vu, avance } = reelRef.current;
        const la = st.playing
          ? avance && stateRef.current === PLAYING && Math.abs(reelT + ((now - vu) / 1000) * rate - t) < REVEAL_TOLERANCE_S
          : Math.abs(reelT - t) < REVEAL_TOLERANCE_S;
        if (la) {
          caleRef.current = true;
          setCale(true);
        }
      }
      const glowT =
        atRef.current +
        (stateRef.current === PLAYING && seenRef.current ? ((now - seenRef.current) / 1000) * rate : 0);
      /*
       * LECTURE / PAUSE SUIVIES AU TOUR MEME (17/12/2026, Luc : « play pause
       * tres vite, les lumieres ne vont plus avec l'image puis se remettent »).
       * Les ordres ne partaient qu'une fois par seconde (STATE_RETRY_MS) : apres
       * un play-pause rapide, la copie continuait a jouer sous une image figee,
       * puis sautait en arriere d'un coup. Un changement d'etat part maintenant
       * tout de suite, et l'etat de la copie est tenu pour acquis jusqu'a son
       * prochain message (sinon un message en retard relancerait l'ancien).
       * Le delai d'une seconde ne borne plus que les RELANCES du meme ordre.
       */
      const playing = !!st.playing;
      if (playing !== mainPlayingRef.current) {
        const premier = mainPlayingRef.current === null;
        mainPlayingRef.current = playing;
        if (!premier) {
          lastFixRef.current = now;
          atRef.current = glowT;
          seenRef.current = now;
          if (playing) {
            post("playVideo");
            stateRef.current = PLAYING;
            lastSyncRef.current = Math.max(lastSyncRef.current, now - SYNC_COOLDOWN_MS + RESUME_GRACE_MS);
          } else {
            post("pauseVideo");
            stateRef.current = PAUSED;
            /* Ne sauter que si l'image differe vraiment : la copie s'arrete
               d'elle-meme a moins d'une image du lecteur. */
            if (Math.abs(glowT - t) > PAUSED_FRAME_TOLERANCE_S) {
              post("seekTo", [t, true]);
              atRef.current = t;
            }
          }
          return;
        }
      }
      if (st.playing) {
        if (stateRef.current !== PLAYING && now - lastFixRef.current > STATE_RETRY_MS) {
          lastFixRef.current = now;
          post("playVideo");
        }
        if (now - lastSyncRef.current > SYNC_COOLDOWN_MS && Math.abs(glowT - t - LEAD_S) > tolerance) {
          lastSyncRef.current = now;
          post("seekTo", [Math.max(0, t + LEAD_S), true]);
          /* Tenu pour fait jusqu'au prochain message : sinon le tour suivant
             mesure encore l'ancien ecart. */
          atRef.current = t + LEAD_S;
          seenRef.current = now;
        }
      } else if (now - lastFixRef.current > STATE_RETRY_MS) {
        if (stateRef.current === PLAYING || Math.abs(atRef.current - t) > PAUSED_FRAME_TOLERANCE_S) {
          lastFixRef.current = now;
          post("pauseVideo");
          post("seekTo", [t, true]);
          atRef.current = t;
        }
      }
    }, TICK_MS);

    return () => {
      window.removeEventListener("message", onMessage);
      clearInterval(handshake);
      clearTimeout(stopHandshake);
      clearInterval(tick);
      loadedRef.current = false;
      stateRef.current = undefined;
      setShown(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, ytId]);

  const src =
    `${ORIGIN}/embed/${ytId}?enablejsapi=1&controls=0&mute=1&playsinline=1&rel=0` +
    `&iv_load_policy=3&disablekb=1&fs=0&cc_load_policy=0`;

  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        zIndex: -1,
        pointerEvents: "none",
        ...(leger
          ? {
              left: `${50 - 50 / PETIT}%`,
              top: `${50 - 50 / PETIT}%`,
              width: `${100 / PETIT}%`,
              height: `${100 / PETIT}%`,
              transform: `scale(${PETIT * SPREAD})`,
              filter: `blur(${22 / PETIT}px) saturate(1.7)`,
            }
          : { inset: 0, transform: `scale(${SPREAD})`, filter: `blur(${BLUR_PX}px) saturate(1.8)` }),
        opacity: allume && cale ? OPACITY : 0,
        transition: "opacity 400ms",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={image}
        alt=""
        decoding="async"
        onLoad={() => setImgPrete(true)}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          /* Meme fondu que la premiere image de la page de lecture
             (`as-apparait` : 0,5 s, courbe douce). */
          opacity: imgPrete ? 1 : 0,
          transition: "opacity 0.5s cubic-bezier(0.4, 0, 0.6, 1)",
        }}
      />
      {live && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            overflow: "hidden",
            background: "#000",
            opacity: shown && montrer ? 1 : 0,
            transition: "opacity 400ms",
          }}
        >
          <iframe
            ref={frameRef}
            src={src}
            title=""
            tabIndex={-1}
            allow="autoplay; encrypted-media; compute-pressure"
            style={{
              position: "absolute",
              border: 0,
              width: `${echelle * zoom * 100}%`,
              height: `${echelle * zoom * 100}%`,
              left: `${(-(zoom - 1) / 2) * 100}%`,
              top: `${(-(zoom - 1) / 2) * 100}%`,
              transform: `scale(${1 / echelle})`,
              transformOrigin: "0 0",
              pointerEvents: "none",
            }}
            onLoad={(e) => {
              if (!e.currentTarget.getAttribute("src")) return;
              loadedRef.current = true;
              post("mute");
              post("unloadModule", ["captions"]);
              post("unloadModule", ["cc"]);
            }}
          />
        </div>
      )}
    </div>
  );
}
