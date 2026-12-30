/**
 * "Stats for nerds" overlay — a small draggable panel that reads live playback
 * telemetry off the actual <video> element (and the hls.js instance when the
 * source is HLS). Toggled by the `toggleStats` shortcut / player menu row.
 *
 * Intentionally read-only and self-contained: it polls at ~2 Hz rather than
 * subscribing to Vidstack state, so it never triggers re-renders in the player
 * itself. It sits as a sibling overlay inside the player root (so it survives
 * fullscreen, like SkipOverlay).
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MediaPlayerInstance } from "@vidstack/react";
import { getServerScore } from "@/lib/watch/serverPerf";

/** Accumulateurs vivants du lecteur (lib/watch/serverPerf), passes par ref pour
 *  que les lire ici ne coute aucun rendu la-bas. */
export type PerfRefs = {
  wallMs: { current: number };
  stalledMs: { current: number };
  maxHeight: { current: number };
  ttffMs: { current: number };
  /* Decoupage du demarrage, dans l'ordre ou il se deroule. Le total seul ne
     dit pas ou passent les secondes, et regler un demarrage a l'aveugle
     revient a deviner. */
  pageMs: { current: number };
  sourceMs: { current: number };
  manifestMs: { current: number };
  frag1Ms: { current: number };
  frameMs: { current: number };
};

type Stats = {
  resolution: string;
  displayResolution: string;
  fps: string;
  buffered: string;
  bitrate: string;
  droppedFrames: string;
  connectionSpeed: string;
  playbackRate: string;
  volume: string;
  currentTime: string;
  duration: string;
  bufferHealth: string;
  server: string;
  /* Score persiste par lecteur — ce qui classera les chips au prochain
     chargement. Affiche ici pour pouvoir le lire sans passer par la console. */
  ttff: string;
  /** « src · manifest · seg1 · image », en ms. */
  startup: string;
  /** Tout ce qui precede la demande de source, en ms. */
  pageMs: string;
  stallRate: string;
  perfScore: string;
};

const EMPTY: Stats = {
  resolution: "—",
  displayResolution: "—",
  fps: "—",
  buffered: "—",
  bitrate: "—",
  droppedFrames: "—",
  connectionSpeed: "—",
  playbackRate: "—",
  volume: "—",
  currentTime: "—",
  duration: "—",
  bufferHealth: "—",
  server: "—",
  ttff: "—",
  startup: "—",
  pageMs: "—",
  stallRate: "—",
  perfScore: "—",
};

function fmtTime(s: number): string {
  if (!isFinite(s) || s < 0) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/** Temps a l'image pres : « 22:01.26 ». Pour relever un bord d'OP/ED a
 *  l'image, la seconde entiere ne suffit pas. */
function fmtPrecise(s: number): string {
  if (!isFinite(s) || s < 0) return "—";
  const m = Math.floor(s / 60);
  const rest = (s - m * 60).toFixed(2).padStart(5, "0");
  return `${m}:${rest}`;
}

const DEFAULT_FPS = 24000 / 1001;

export default function VideoStats({
  playerRef,
  hlsRef,
  serverName,
  perf,
  onClose,
  etat,
}: {
  /** De `usePresence` : le panneau s'ouvre et se ferme comme un menu. */
  etat: "in" | "out";
  playerRef: React.RefObject<MediaPlayerInstance>;
  hlsRef: React.MutableRefObject<any>;
  serverName?: string;
  perf?: PerfRefs;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [stats, setStats] = useState<Stats>(EMPTY);
  /* Temps de l'IMAGE A L'ECRAN, pas de la tete de lecture : apres un saut,
     `currentTime` vaut la cible demandee, alors que l'image montree est celle
     du flux la plus proche. `requestVideoFrameCallback` donne son temps
     exact (`mediaTime`) a chaque image presentee, pause comprise apres un saut. */
  const [frame, setFrame] = useState<{ t: number; fps: number } | null>(null);
  const fpsRef = useRef(DEFAULT_FPS);

  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    // Le <video> peut ne pas exister encore a l'ouverture du panneau.
    const find = () =>
      (playerRef.current?.el as HTMLElement | undefined)?.querySelector<HTMLVideoElement>("video") || null;
    const v = find();
    if (v) return setVideoEl(v);
    const iv = setInterval(() => {
      const w = find();
      if (w) {
        setVideoEl(w);
        clearInterval(iv);
      }
    }, 500);
    return () => clearInterval(iv);
  }, [playerRef]);

  useEffect(() => {
    const video = videoEl;
    if (!video) return;
    let stop = false;
    let id = 0;
    const rvfc = (video as any).requestVideoFrameCallback?.bind(video);
    const cancel = (video as any).cancelVideoFrameCallback?.bind(video);
    const lire = () => {
      try {
        const lvl = hlsRef?.current?.levels?.[hlsRef.current.currentLevel];
        const f = parseFloat(lvl?.attrs?.["FRAME-RATE"]);
        if (f > 0) fpsRef.current = f;
      } catch {}
    };
    if (rvfc) {
      const onFrame = (_now: number, meta: any) => {
        if (stop) return;
        lire();
        setFrame({ t: meta?.mediaTime ?? video.currentTime, fps: fpsRef.current });
        id = rvfc(onFrame);
      };
      id = rvfc(onFrame);
    }
    // Navigateur sans rVFC : la tete de lecture, rafraichie aux sauts et en lecture.
    const onTick = () => {
      if (rvfc) return;
      lire();
      setFrame({ t: video.currentTime, fps: fpsRef.current });
    };
    video.addEventListener("seeked", onTick);
    video.addEventListener("timeupdate", onTick);
    onTick();

    return () => {
      stop = true;
      if (cancel && id) cancel(id);
      video.removeEventListener("seeked", onTick);
      video.removeEventListener("timeupdate", onTick);
    };
  }, [videoEl, hlsRef]);

  useEffect(() => {
    let raf = 0;
    let cancelled = false;
    const read = (): Stats => {
      const player = playerRef.current;
      const video =
        (player?.el as HTMLElement | undefined)?.querySelector<HTMLVideoElement>(
          "video",
        ) || null;
      if (!video) return EMPTY;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const dispW = Math.round(video.clientWidth * dpr);
      const dispH = Math.round(video.clientHeight * dpr);

      // Buffered ahead of the playhead.
      let bufferedEnd = 0;
      try {
        const b = video.buffered;
        for (let i = 0; i < b.length; i++) {
          if (video.currentTime >= b.start(i) && video.currentTime <= b.end(i)) {
            bufferedEnd = b.end(i);
            break;
          }
        }
      } catch {}
      const bufferAhead = Math.max(0, bufferedEnd - video.currentTime);

      // Quality / dropped frames.
      let dropped = "—";
      let totalFrames = "—";
      try {
        const q: any = (video as any).getVideoPlaybackQuality?.();
        if (q) {
          dropped = String(q.droppedVideoFrames ?? 0);
          totalFrames = String(q.totalVideoFrames ?? 0);
        }
      } catch {}

      // hls.js: current level bitrate + measured bandwidth.
      let bitrate = "—";
      let speed = "—";
      let fps = "—";
      const hls = hlsRef?.current;
      try {
        if (hls) {
          const lvl = hls.levels?.[hls.currentLevel];
          if (lvl?.bitrate) bitrate = `${Math.round(lvl.bitrate / 1000)} kbps`;
          if (lvl?.attrs?.["FRAME-RATE"]) fps = `${lvl.attrs["FRAME-RATE"]} fps`;
          const bw = hls.bandwidthEstimate;
          if (bw) speed = `${(bw / 1_000_000).toFixed(2)} Mbps`;
        }
      } catch {}

      // Score persiste du lecteur actif. `C` est la confiance : tant qu'elle est
      // basse, le rang statique de lib/servers.js tient encore la barre.
      let perfScore = "—";
      let ttff = "—";
      let stallRate = "—";
      /* Les quatre etapes du demarrage, dans l'ordre. Lu hors du `if
         (serverName)` qui suit : le decoupage vaut aussi pour un lecteur qui
         n'a pas encore de score persiste, et c'est justement au premier
         chargement qu'on veut le voir.
         Un tiret la ou l'etape n'a pas eu lieu — un MP4 direct n'a ni
         manifeste ni segment, et un « 0 ms » se lirait comme instantane. */
      const ms = (v: number) => (v > 0 ? String(Math.round(v)) : "—");
      const startup = perf
        ? `${ms(perf.sourceMs.current)}·${ms(perf.manifestMs.current)}·` +
          `${ms(perf.frag1Ms.current)}·${ms(perf.frameMs.current)}`
        : "—";
      const pageMs =
        perf && perf.pageMs.current > 0
          ? `${Math.round(perf.pageMs.current)} ms`
          : "—";
      if (serverName) {
        const { final, measured, C } = getServerScore(serverName);
        perfScore =
          measured == null
            ? `${final.toFixed(0)} (statique)`
            : `${final.toFixed(0)} · C ${C.toFixed(2)}`;
        if (perf) {
          if (perf.ttffMs.current > 0) {
            ttff = `${Math.round(perf.ttffMs.current)} ms`;
          }
          const wall = perf.wallMs.current;
          stallRate =
            wall > 0
              ? `${((perf.stalledMs.current / wall) * 60).toFixed(1)} s/min` +
                (wall < 60_000 ? " (trop court)" : "")
              : "—";
        }
      }

      return {
        resolution: vw && vh ? `${vw}×${vh}` : "—",
        displayResolution: dispW && dispH ? `${dispW}×${dispH}` : "—",
        fps,
        buffered: `${bufferAhead.toFixed(1)} s`,
        bitrate,
        droppedFrames:
          dropped !== "—" ? `${dropped} / ${totalFrames}` : "—",
        connectionSpeed: speed,
        playbackRate: `${video.playbackRate.toFixed(2)}×`,
        volume: video.muted ? "muted" : `${Math.round(video.volume * 100)}%`,
        currentTime: fmtTime(video.currentTime),
        duration: fmtTime(video.duration),
        bufferHealth: `${bufferAhead.toFixed(1)} s`,
        server: serverName || "—",
        ttff,
        startup,
        pageMs,
        stallRate,
        perfScore,
      };
    };

    let last = 0;
    const loop = (ts: number) => {
      if (cancelled) return;
      if (ts - last > 500) {
        last = ts;
        setStats(read());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [playerRef, hlsRef, serverName, perf]);

  const rows: Array<[string, string]> = [
    [t("stats.server"), stats.server],
    [t("stats.resolution"), stats.resolution],
    [t("stats.displayResolution"), stats.displayResolution],
    [t("stats.fps"), stats.fps],
    [t("stats.bitrate"), stats.bitrate],
    [t("stats.connectionSpeed"), stats.connectionSpeed],
    [t("stats.bufferHealth"), stats.bufferHealth],
    [t("stats.droppedFrames"), stats.droppedFrames],
    [t("stats.playbackRate"), stats.playbackRate],
    [t("stats.volume"), stats.volume],
    [t("stats.time"), `${stats.currentTime} / ${stats.duration}`],
    /* Libelle en dur, comme les lignes de mise au point plus bas. */
    ["Image", frame ? `${fmtPrecise(frame.t)} · n° ${Math.round(frame.t * frame.fps)}` : "—"],
    /* Temps de la meme image dans l'horloge du FICHIER (PTS), celle du
       detecteur OP/ED : ne depend pas du point de reprise, contrairement a
       « Image » (cf. hlsInitPtsFound dans UniversalPlayer). */
    ["Flux", frame && hlsRef?.current?.__initPtsS != null
      ? fmtPrecise(frame.t + hlsRef.current.__initPtsS)
      : "—"],
    /* Variante reellement jouee et recalage : deux sessions ne sont
       comparables que si elles jouent la meme famille d'encodages (megaplay
       Railgun S : 1080p et 720/480p decales de 1,3 s). */
    ["Variante", (() => {
      try {
        const h = hlsRef?.current;
        const l = h?.levels?.[h.currentLevel];
        const u = String(l?.url?.[0] ?? l?.uri ?? "");
        const nom = decodeURIComponent(u).split("?")[0].split("/").pop() || "—";
        const ip = h?.__initPtsS;
        return `${nom}${ip != null ? ` · +${ip.toFixed(2)}` : ""}`;
      } catch {
        return "—";
      }
    })()],
    [t("stats.ttff"), stats.ttff],
    /* Libelles en dur : c'est un instrument de mise au point, pas une ligne de
       l'interface — les traduire supposerait qu'on les garde.
       « Page » est a part parce qu'il ne mesure pas la meme chose que les
       autres : tout ce qui precede la demande de source (navigation, hydratation,
       lecture des preferences), la ou les quatre suivants decoupent le chemin du
       flux lui-meme. Et c'est en general le plus gros. */
    ["Page → src", stats.pageMs],
    ["src·manif·seg1·img", stats.startup],
    [t("stats.stallRate"), stats.stallRate],
    [t("stats.perfScore"), stats.perfScore],
  ];

  return (
    <div
      data-state={etat}
      className="as-menu origin-top-left pointer-events-auto absolute left-3 top-3 z-[30] w-[248px] select-none rounded-lg text-[11px] leading-relaxed text-white shadow-2xl"
      style={{
        background: "rgba(10,12,16,0.92)",
        border: "1px solid rgba(255,255,255,0.1)",
        fontFamily:
          "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      }}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
        <span className="text-[11px] font-semibold tracking-wide text-white/90">
          {t("stats.title")}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("stats.close")}
          className="grid h-5 w-5 place-items-center rounded text-white/50 transition hover:bg-white/10 hover:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
            <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>
      <div className="space-y-0.5 px-3 py-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <span className="text-white/50">{k}</span>
            <span className="truncate text-right text-white/90">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
