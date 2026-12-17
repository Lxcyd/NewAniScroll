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
 * Le parent ne la monte pas sous Economie de donnees ni au doigt (un second
 * decodeur coute trop a un telephone). En plein ecran elle reste calee, pour
 * ne pas changer a la sortie.
 */

const ORIGIN = "https://www.youtube-nocookie.com";
/** ×200 puis reduite, comme TrailerStage : l'interface de YouTube (titre, barre)
    deviendrait sinon une tache lumineuse dans le halo. */
const SCALE = 200;
const BLUR_PX = 60;
/** De combien le halo depasse le lecteur, de chaque cote. */
const SPREAD = 1.12;
/**
 * Portee du halo hors du lecteur, en px, et longueur du degrade qui l'eteint.
 *
 * Le flou n'a pas de bord a lui : il s'etale jusqu'a ce qu'un conteneur de la
 * fiche le coupe — d'ou la ligne verticale nette vue a droite le 16/12/2026
 * (Luc), ~90 px apres le lecteur. Un masque l'eteint donc lui-meme : plein au
 * bord du lecteur, nul a REACH_PX, avant toute coupe.
 */
const REACH_PX = 80;
const FADE_MASK = [
  `linear-gradient(to right, transparent, #000 ${REACH_PX}px, #000 calc(100% - ${REACH_PX}px), transparent)`,
  `linear-gradient(to bottom, transparent, #000 ${REACH_PX}px, #000 calc(100% - ${REACH_PX}px), transparent)`,
].join(", ");
const SYNC_TOLERANCE_S = 0.3;
const SYNC_COOLDOWN_MS = 2500;
const PAUSED_FRAME_TOLERANCE_S = 0.1;
const STATE_RETRY_MS = 1000;
/** Avance de la copie : son flou lui coute une image de compositeur (TrailerStage, GLOW_LEAD_S). */
const LEAD_S = 0.025;
const TICK_MS = 250;
const PLAYING = 1;
const PAUSED = 2;

export default function TrailerGlow({
  ytId,
  image,
  live,
  zoom,
  playerRef,
}: {
  ytId: string;
  /** La vignette : la lumiere avant la lecture, et le repli. */
  image: string;
  /** Monter la copie video (la lecture a commence). */
  live: boolean;
  zoom: number;
  playerRef: MutableRefObject<MediaPlayerInstance | null>;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const loadedRef = useRef(false);
  const atRef = useRef(0);
  const seenRef = useRef(0);
  const stateRef = useRef<unknown>(undefined);
  const lastSyncRef = useRef(0);
  const lastFixRef = useRef(0);
  /** La copie montre une vraie image : on peut passer de la vignette a elle. */
  const [shown, setShown] = useState(false);

  const post = (func: string, args: unknown[] = []) => {
    if (!loadedRef.current) return;
    frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), ORIGIN);
  };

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
        atRef.current = t;
        seenRef.current = performance.now();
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

    const tick = setInterval(() => {
      const p = playerRef.current;
      if (!p || !loadedRef.current || document.hidden) return;
      const st = p.state;
      const t = st.currentTime;
      const now = performance.now();
      const glowT =
        atRef.current + (stateRef.current === PLAYING && seenRef.current ? (now - seenRef.current) / 1000 : 0);
      if (st.playing) {
        if (stateRef.current !== PLAYING && now - lastFixRef.current > STATE_RETRY_MS) {
          lastFixRef.current = now;
          post("playVideo");
        }
        if (now - lastSyncRef.current > SYNC_COOLDOWN_MS && Math.abs(glowT - t - LEAD_S) > SYNC_TOLERANCE_S) {
          lastSyncRef.current = now;
          post("seekTo", [Math.max(0, t + LEAD_S), true]);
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
        inset: -REACH_PX,
        zIndex: -1,
        pointerEvents: "none",
        WebkitMaskImage: FADE_MASK,
        maskImage: FADE_MASK,
        WebkitMaskComposite: "source-in",
        maskComposite: "intersect",
      }}
    >
    <div
      style={{
        position: "absolute",
        inset: REACH_PX,
        transform: `scale(${SPREAD})`,
        filter: `blur(${BLUR_PX}px) saturate(1.8)`,
        opacity: 0.85,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image}
        alt=""
        decoding="async"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
      />
      {live && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            overflow: "hidden",
            background: "#000",
            opacity: shown ? 1 : 0,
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
              width: `${SCALE * zoom * 100}%`,
              height: `${SCALE * zoom * 100}%`,
              left: `${(-(zoom - 1) / 2) * 100}%`,
              top: `${(-(zoom - 1) / 2) * 100}%`,
              transform: `scale(${1 / SCALE})`,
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
    </div>
  );
}
