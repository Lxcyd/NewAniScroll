import {
  type MediaPlayerInstance,
  useMediaState,
} from "@vidstack/react";
import { useWatchProvider } from "@/lib/context/watchPageProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { usePresence } from "@/lib/hooks/usePresence";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
// Skip prefetch + shared cache live in a Vidstack-free module so the watch
// page can warm the cache without pulling this (dynamic) chunk into its
// bundle. We reuse the same SKIP_MEMO here so a page-level prefetch is a
// synchronous hit on remount.
import { Icone } from "./icones";
import { nettoieSkips } from "@/lib/watch/chapitres";
import { SKIP_MEMO, skipMemoKey, prefetchSkips } from "@/lib/skip/prefetchSkips";
import { useTranslation } from "react-i18next";
import { navigateToEpisode } from "@/lib/player/episodeTransition";
import { isPlayerFullscreen } from "@/lib/player/playerFullscreen";

const SEGMENT_LABEL_KEY: Record<string, string> = {
  op: "player.skipIntro",
  ed: "player.skipOutro",
};

const NEXT_EP_TAIL_SECONDS = 30;
/** Compte a rebours avant l'episode suivant automatique, pendant l'outro. */
const COMPTE_S = 5;
// Rate-popup trigger on the final episode. Driven by TIME REMAINING, not a
// percentage: a flat fraction misfires on short runtimes (88% of a 15min ep
// fires with ~108s left, which feels early) and on long ones (88% of a 2h film
// is 14min early). Firing a fixed number of seconds before the end is uniform
// across every runtime — ~90s left on a 15min ep, a 24min ep and a 2h film
// alike. We also keep a small percentage floor so it never fires before the
// episode is genuinely near its end on unusually short clips.
const RATE_PROMPT_TAIL_SECONDS = 90;
// Don't ever prompt before this fraction is reached (guards very short clips
// where 90s would be a large chunk of the runtime).
const RATE_PROMPT_MIN_FRACTION = 0.85;
// Single-episode works (films / OVAs): prompt a touch later, at the very end.
const RATE_PROMPT_SINGLE_TAIL_SECONDS = 45;
// Preload the next episode's route a short lead BEFORE the Next button appears,
// so the route + player chunk are already cached by the time the button shows
// and the user clicks. Relative to the button's own appearance window
// (NEXT_EP_TAIL_SECONDS), not an absolute time from the end — so it scales to
// short episodes too. Route-level prefetch only (no source extraction), so it
// costs no worker calls.
const NEXT_EP_PRELOAD_LEAD_SECONDS = 10;
const SKIP_PRELOAD_LEAD_MS = 250;
type Skip = { start: number; end: number; type: string; pts?: number };

type Props = {
  playerRef: React.RefObject<MediaPlayerInstance>;
  /** MAL id of the anime: the key of our OP/ED timings. The overlay is a
   *  no-op when this is missing. */
  malId?: number | null;
  /** AniList id: key of the local watch history (OP skipped). */
  aniListId?: number | null;
  /** 1-based episode number. */
  episode?: number;
  /** Active server id (lib/servers.js). Pins the exact encode: the OP's
   *  absolute start is encode-specific. No server, no timing. */
  server?: string;
  /** Pre-computed URL for the next episode. */
  nextEpisodeHref?: string | null;
  /** Appele quand le « suivant » devient imminent (debut de l'ED, ou fin de
   *  l'episode) : la page en profite pour preparer le FLUX du prochain
   *  episode, enchainement automatique compris. */
  onPrepareNext?: () => void;
  /** Set to true when a non-Vidstack popover (subtitle picker, etc.)
   *  is open inside the player — same hide behaviour as Vidstack's
   *  native menus. */
  externalMenuOpen?: boolean;
  /** True when this is the final episode of the anime. */
  isFinalEpisode?: boolean;
  /** True when the anime is a single-episode work (film / OVA). The rate popup
   *  waits until the very end (95%) for these — no ED/preview tail to skip. */
  isSingleEpisode?: boolean;
  /** Fired once a few seconds before the final episode ends (rate popup). */
  onFinalEpisodeNearEnd?: () => void;
};

/**
 * Chapter gaps in the seek bar + Skip + Next buttons, from OUR detector's
 * timings (lib/skip/prefetchSkips.ts). `nettoieSkips` does the last sanity pass
 * once the real duration is known.
 */
export default function SkipOverlay({
  playerRef,
  malId,
  aniListId,
  episode,
  server,
  nextEpisodeHref,
  onPrepareNext,
  externalMenuOpen = false,
  isFinalEpisode = false,
  isSingleEpisode = false,
  onFinalEpisodeNearEnd,
}: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const currentTime = useMediaState("currentTime", playerRef);
  const duration = useMediaState("duration", playerRef);
  const watchCtx = useWatchProvider();
  const playerPrefs = usePlayerPrefs();

  /* Locally cache the OP/ED timings so we can also push it into
     watchCtx.skipTimes (other components — currently none, but the
     contract from the previous iteration — may listen for it). */
  const [skips, setSkips] = useState<Skip[]>([]);
  /* Raw API response, kept separate from `skips` so we can fire the
     network request as soon as malId/episode are known (in parallel
     with the video metadata load) and only run the duration-dependent
     clamp/filter when the player reports its real duration. Previously
     the fetch waited for duration > 0, which added 2–3 s of perceived
     lag between "video starts" and "chapter pills appear". */
  const [rawSkips, setRawSkips] = useState<Skip[]>([]);

  // Fire the skip fetch the moment malId/episode are known — runs in
  // parallel with the video loading its metadata. A module-level memo
  // returns immediately on remount (server change) without any network.
  useEffect(() => {
    setSkips([]);
    setRawSkips([]);
    watchCtx?.setSkipTimes?.([]);
    if (!malId || !episode) return;
    const memoKey = skipMemoKey(malId, episode, server);
    const memoed = SKIP_MEMO.get(memoKey);
    if (memoed) {
      setRawSkips(memoed);
      return;
    }
    let cancelled = false;
    (async () => {
      // Shared with the watch page's eager prefetch: if it already ran (or is
      // in flight) for this episode+server, this resolves from the memo / the
      // same request instead of issuing a second one.
      const arr = await prefetchSkips(malId, episode, server);
      if (!cancelled) setRawSkips(arr);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [malId, episode, server]);

  /* Bornes v2 (`pts`) : dans l'horloge du FICHIER. L'heure du lecteur en
     differe du recalage que hls.js a pose sur le premier segment charge
     (variante jouee, point de reprise) : t_lecteur = t_fichier - initPTS.
     Hors hls.js (MP4, HLS natif), a defaut : t_fichier - pts (debut du flux).
     Mesure au banc tools/browser-check/frame-truth.mjs (Railgun S, 3 lecteurs). */
  const [initPts, setInitPts] = useState<number | null>(null);
  useEffect(() => {
    const video =
      (playerRef.current?.el as HTMLElement | undefined)?.querySelector<HTMLVideoElement>("video") || null;
    setInitPts(null);
    if (!video) return;
    const lire = () => {
      const v = (video as any).__initPtsS;
      if (typeof v === "number" && Number.isFinite(v)) setInitPts(v);
    };
    lire();
    video.addEventListener("aniscroll:initpts", lire);
    video.addEventListener("loadeddata", lire);
    return () => {
      video.removeEventListener("aniscroll:initpts", lire);
      video.removeEventListener("loadeddata", lire);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, duration > 0]);

  // Clamp/filter against the real duration once the player reports it.
  // Cheap CPU work — runs in microseconds, so the chapter pills appear
  // the same tick `duration` lands.
  useEffect(() => {
    if (duration <= 0 || !rawSkips.length) {
      setSkips([]);
      watchCtx?.setSkipTimes?.([]);
      return;
    }
    const sorted = nettoieSkips(rawSkips, duration, initPts);
    setSkips(sorted);
    watchCtx?.setSkipTimes?.(sorted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawSkips, duration, initPts]);

  /* Active segment = the one (if any) whose [start, end] window
     contains currentTime. */
  const active = useMemo(() => {
    if (duration <= 0) return null;
    for (const s of skips) {
      if (currentTime >= s.start && currentTime < s.end) return s;
    }
    return null;
  }, [skips, currentTime, duration]);

  const isInOutro = active?.type === "ed";
  const isNearEnd =
    duration > 0 && currentTime >= duration - NEXT_EP_TAIL_SECONDS;
  const showNext = (isInOutro || isNearEnd) && !!nextEpisodeHref;

  // Preload the next episode's route a short lead BEFORE the Next button
  // appears, so clicking it paints the next page instantly (no cold
  // route/chunk fetch). The button shows at the outro or within
  // NEXT_EP_TAIL_SECONDS of the end; we start the preload
  // NEXT_EP_PRELOAD_LEAD_SECONDS earlier than that. Route prefetch only —
  // deliberately no source pre-extraction, so it spends zero worker calls on
  // an episode the user might not advance to.
  const shouldPreloadNext =
    !!nextEpisodeHref &&
    (isInOutro ||
      (duration > 0 &&
        currentTime >=
          duration - (NEXT_EP_TAIL_SECONDS + NEXT_EP_PRELOAD_LEAD_SECONDS)));
  useEffect(() => {
    if (!shouldPreloadNext || !nextEpisodeHref) return;
    try {
      router.prefetch(nextEpisodeHref, undefined, { priority: true });
    } catch {
      /* prefetch unsupported — the click still works, just not warmed */
    }
    // Warm the player chunk too (idempotent dynamic import).
    void import("@/components/watch/primary/UniversalPlayer").catch(() => {});
    /* …et le FLUX de l'episode suivant, pas seulement sa page. C'est le moment
       ou jamais : le jeton du master est lie a l'IP et a l'instant, donc le
       preparer plus tot ne servirait a rien, et le preparer au survol du bouton
       laisserait l'enchainement AUTOMATIQUE partir a froid — il ne survole
       rien. La page se charge du detail (cf. `prepareEpisode`). */
    onPrepareNext?.();
  }, [shouldPreloadNext, nextEpisodeHref, router, onPrepareNext]);

  /* Player root portal target — for the floating buttons. Must be
     inside the element the Fullscreen API hands off, otherwise the
     buttons vanish in native fullscreen mode. */
  const [playerEl, setPlayerEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let raf = 0;
    const find = () => {
      const el = (playerRef.current?.el as HTMLElement | undefined) || null;
      if (el) {
        setPlayerEl(el);
        return;
      }
      raf = requestAnimationFrame(find);
    };
    find();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [playerRef]);

  /* Conteneur A NOUS dans la racine du lecteur. Monter le portail directement
     sur la racine, dont Vidstack deplace lui-meme les enfants, faisait planter
     React (« removeChild: the node to be removed is not a child ») quand la
     page s'ouvrait EN PLEIN passage a sauter (bouton rendu des le montage) :
     lien ?t= / ?tf= dans un OP ou un ED, Railgun S ep1 (01/10/2026). La page
     se remontait et repartait de 0. `display: contents` : aucune boite, le
     positionnement des boutons reste relatif a la racine du lecteur. */
  const [portalEl, setPortalEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!playerEl) return;
    const d = document.createElement("div");
    d.className = "as-skip-portal";
    d.style.display = "contents";
    playerEl.appendChild(d);
    setPortalEl(d);
    return () => {
      setPortalEl(null);
      d.remove();
    };
  }, [playerEl]);

  /* Track whether Vidstack's control bar is currently visible.
     Vidstack exposes this as `useMediaState("controlsVisible")`
     which fires re-renders whenever the auto-hide timer flips it.
     When the bar is hidden the buttons drop to the very bottom of
     the player frame; when it's visible they sit above it. */
  const controlsVisible = useMediaState("controlsVisible", playerRef);

  /* Hide the Skip / Next buttons whenever a player menu (chapters,
     settings, captions, …) is open — they cover the bottom-right
     of the chrome and overlap the menu visually. Vidstack flips
     `aria-hidden="false"` on `.vds-menu-items` when a menu opens,
     so a MutationObserver on the player root catches all of them
     without us having to enumerate menu types. */
  const [menuOpen, setMenuOpen] = useState(false);
  /* Hide the Skip / Next buttons while the user is hovering the
     time slider — Vidstack's chapter hover-preview tooltip pops
     up right where these buttons sit and the overlap looks messy.
     Attached on the slider itself (not the bottom band of the
     player) so the buttons stay visible when the cursor is over
     the controls but NOT on the seek bar. */
  const [scrubbing, setScrubbing] = useState(false);
  useEffect(() => {
    const el = playerEl;
    if (!el) return;
    let slider: Element | null = null;
    let attached = false;
    const onEnter = () => setScrubbing(true);
    const onLeave = () => setScrubbing(false);
    const attach = () => {
      const found = el.querySelector(".vds-time-slider");
      if (!found || found === slider) return;
      if (slider && attached) {
        slider.removeEventListener("pointerenter", onEnter);
        slider.removeEventListener("pointerleave", onLeave);
      }
      slider = found;
      slider.addEventListener("pointerenter", onEnter);
      slider.addEventListener("pointerleave", onLeave);
      attached = true;
    };
    attach();
    // Vidstack may swap the slider node out (e.g. when the chapters
    // VTT loads), so keep watching the DOM and re-attach on change.
    const mo = new MutationObserver(attach);
    mo.observe(el, { subtree: true, childList: true });
    return () => {
      mo.disconnect();
      if (slider && attached) {
        slider.removeEventListener("pointerenter", onEnter);
        slider.removeEventListener("pointerleave", onLeave);
      }
    };
  }, [playerEl]);
  useEffect(() => {
    const el = playerEl;
    if (!el) return;
    const check = () => {
      const open = !!el.querySelector(
        '.vds-menu-items[aria-hidden="false"]',
      );
      setMenuOpen(open);
    };
    check();
    const mo = new MutationObserver(check);
    mo.observe(el, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-hidden"],
      childList: true,
    });
    return () => mo.disconnect();
  }, [playerEl]);

  const skipTo = (endSeconds: number, type?: string) => {
    /* « Jamais l'opening » se juge EN NEGATIF : on n'enregistre pas les
       openings regardes -- ce serait un par episode de tout le catalogue --
       mais les rares fois ou l'un est saute. L'ensemble des exceptions est
       minuscule la ou celui des observations serait sans fin. */
    if (type === "op" && aniListId != null && episode != null) {
      import("@/lib/badges/facts")
        .then((f) => f.recordOpSkipped(aniListId, episode))
        .catch(() => {});
    }
    const player = playerRef.current;
    if (!player) return;
    let target = Math.max(0, endSeconds - SKIP_PRELOAD_LEAD_MS / 1000);
    // Clamp so we never seek to or past the very end. A measured outro `end` can
    // exceed the actual video length (a host that re-encoded since) — seeking
    // to >= duration makes the browser fire `ended`, which on some servers
    // wraps the playhead back to 0 ("skip outro sent me to the start"). Staying
    // ~1s inside the video avoids that entirely.
    if (duration > 0) {
      target = Math.min(target, duration - 1);
      if (target < 0) target = 0;
    }
    player.currentTime = target;
    try {
      player.play?.();
    } catch {
      /* programmatic play rejection on browsers that block it — harmless */
    }
  };

  const goToNextEpisode = () => {
    // STAY in fullscreen across the change. This used to exit fullscreen first,
    // because the next page otherwise loaded underneath a frozen fullscreen
    // frame and the button looked broken. Fullscreen now lives on <html> (see
    // lib/player/playerFullscreen) so the navigation can't drop it, and
    // navigateToEpisode raises a black + pink-loading-bar host meanwhile.
    navigateToEpisode(router, nextEpisodeHref, isPlayerFullscreen());
  };

  /* ── Auto-skip intro/outro ───────────────────────────────────────
     When the matching pref is on we jump past a segment the moment it
     becomes active — same destination as clicking its Skip button.

     Crucially we record each segment we auto-skipped (by a stable
     start-end-type key) so that if the user manually seeks BACK into
     it we don't fight them by skipping again — they clearly wanted to
     watch it. The record is per-episode: it resets whenever the skips
     array changes (new episode / server). */
  const autoSkippedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    // New episode / refreshed segments → forget what we auto-skipped.
    autoSkippedRef.current = new Set();
  }, [skips]);
  useEffect(() => {
    if (!active) return;
    const wantSkip =
      (active.type === "op" && playerPrefs.autoSkipIntro) ||
      (active.type === "ed" && playerPrefs.autoSkipOutro);
    if (!wantSkip) return;
    const key = `${active.type}:${active.start}-${active.end}`;
    if (autoSkippedRef.current.has(key)) return; // already auto-skipped once
    autoSkippedRef.current.add(key);
    /* Le saut AUTOMATIQUE compte comme un saut, et ce n'est pas une severite :
       quelqu'un qui a active « passer l'opening » ne regarde pas les openings.
       Lui donner « Jamais l'opening » viderait le badge de son sens. */
    skipTo(active.end, active.type);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, playerPrefs.autoSkipIntro, playerPrefs.autoSkipOutro]);

  /* ── Episode suivant automatique ─────────────────────────────────
     Outro connu : un compte a rebours, avec « Annuler ». Sinon (ou annule, ou
     outro saute), a la VRAIE fin de la video : partir 30 s avant coupait la
     derniere scene (30/12/2026). Une seule fois par episode. */
  const paused = useMediaState("paused", playerRef);
  const ended = useMediaState("ended", playerRef);
  const autoAdvancedRef = useRef(false);
  const [annule, setAnnule] = useState(false);
  useEffect(() => {
    autoAdvancedRef.current = false;
    setAnnule(false);
  }, [nextEpisodeHref]);
  const auto = playerPrefs.autoNextEpisode && !!nextEpisodeHref;
  // Un menu ouvert cache le compte : il ne tourne pas dans le dos du visiteur.
  const compte =
    auto && isInOutro && !playerPrefs.autoSkipOutro && !annule && !paused && !menuOpen && !externalMenuOpen && !scrubbing;
  const [reste, setReste] = useState(COMPTE_S);
  useEffect(() => {
    setReste(COMPTE_S);
    if (!compte) return;
    const id = window.setInterval(() => setReste((n) => n - 1), 1000);
    return () => window.clearInterval(id);
  }, [compte]);
  const partir = auto && ((compte && reste <= 0) || (ended && isNearEnd));
  useEffect(() => {
    if (!partir || autoAdvancedRef.current) return;
    autoAdvancedRef.current = true;
    goToNextEpisode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partir]);

  /* ── Rate popup on the final episode ─────────────────────────────
     Surface the rate popup a fixed lead before the end of the last episode
     (~90s for series, ~45s for films/OVAs) — late enough that they've
     effectively finished the story, early enough to still be watching when it
     pops. A fixed time-remaining lead (not a flat %) keeps the timing uniform
     across short (~15min) episodes and long films alike. Fires once/episode. */
  const ratePromptedRef = useRef(false);
  useEffect(() => {
    ratePromptedRef.current = false;
  }, [episode]);
  useEffect(() => {
    if (!isFinalEpisode || !onFinalEpisodeNearEnd) return;
    if (ratePromptedRef.current) return;
    if (duration <= 0) return;
    // Fire a fixed number of seconds before the end (≈90s for series, ≈45s for
    // single-episode films/OVAs that have no ED tail) so the timing is uniform
    // regardless of runtime — fixes "too early" on short (~15min) episodes,
    // where a flat 88% left over a minute and a half. The percentage floor
    // guards unusually short clips so we never prompt before they're near done.
    const tail = isSingleEpisode
      ? RATE_PROMPT_SINGLE_TAIL_SECONDS
      : RATE_PROMPT_TAIL_SECONDS;
    const threshold = Math.max(
      duration - tail,
      duration * RATE_PROMPT_MIN_FRACTION,
    );
    if (currentTime >= threshold) {
      ratePromptedRef.current = true;
      onFinalEpisodeNearEnd();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTime, duration, isFinalEpisode, isSingleEpisode, onFinalEpisodeNearEnd]);

  /* Entree et sortie en fondu ; pendant la sortie, les boutons gardent ce qu'ils disaient. Rien avant la
     premiere lecture : « Passer l'intro » n'a pas de sens sur un lecteur a l'arret (Luc, 30/12/2026). */
  const started = useMediaState("started", playerRef);
  const aSauter = active && SEGMENT_LABEL_KEY[active.type] ? active : null;
  const montre = started && (!!aSauter || showNext);
  const sortie = usePresence(montre, 150);
  const dernier = useRef<{ saut: typeof aSauter; suivant: boolean }>({ saut: null, suivant: false });
  if (montre) dernier.current = { saut: aSauter, suivant: showNext };
  const { saut, suivant } = dernier.current;
  const cache = !montre || menuOpen || externalMenuOpen || scrubbing;

  const buttonStack = sortie.mounted ? (
    <div
      /* Prises pour styles/mobile.css : sur le petit format de Vidstack les
         commandes du bas sont plus basses, et les 92 px du PC plantaient le
         bouton au milieu de l'image, sur le gros bouton lecture. */
      className="as-skip-stack"
      data-controls={controlsVisible ? "on" : "off"}
      style={{
        position: "absolute",
        right: 24,
        /* Sit ABOVE the Vidstack control row when controls are
           visible (92 px clears the time slider + button row),
           drop to the bottom edge with a small inset when
           controls auto-hide. Transition matches Vidstack's own
           controls fade so the buttons feel locked to the chrome.
           Opacity drops to 0 while the user is hovering the seek
           bar — the chapter hover-preview tooltip pops up over
           these buttons and the overlap reads as ugly. */
        bottom: controlsVisible ? 92 : 24,
        zIndex: 30,
        display: "flex",
        gap: 10,
        pointerEvents: cache ? "none" : "auto",
        opacity: cache ? 0 : 1,
        transition: "bottom 200ms ease, opacity 150ms ease",
      }}
    >
      {saut && (
        <button
          type="button"
          onClick={() => skipTo(saut.end, saut.type)}
          className="aniscroll-skip-btn as-no-live-blur as-touch-44"
          style={btnStyle}
        >
          {t(SEGMENT_LABEL_KEY[saut.type])}
          <Icone name="next" className="-mr-1 h-5 w-5" />
        </button>
      )}
      {suivant && compte && (
        <button
          type="button"
          onClick={() => setAnnule(true)}
          className="aniscroll-skip-btn as-no-live-blur as-touch-44"
          style={btnStyle}
        >
          {t("common.cancel")}
        </button>
      )}
      {suivant && (
        <button
          type="button"
          onClick={goToNextEpisode}
          className="aniscroll-next-btn as-no-live-blur as-touch-44"
          style={{
            ...btnStyle,
            background: "linear-gradient(135deg, #ff3b5c 0%, #e8294b 100%)",
          }}
        >
          {compte ? t("player.nextEpisodeIn", { n: Math.max(1, reste) }) : t("player.nextEpisodeBtn")}
          <Icone name="next" className="-mr-1 h-5 w-5" />
        </button>
      )}
    </div>
  ) : null;

  /* Chapter cuts in the bar are no longer drawn here — they come
     from Vidstack's native <Track kind="chapters"> system, fed by a
     dynamically-generated WebVTT in UniversalPlayer (see
     `buildChaptersVtt` there). Vidstack splits the seek bar into
     `vds-slider-chapter` divs that globals.css rounds into
     individual pills, exactly matching the Miruro reference.

     This component now only owns the floating Skip / Next Episode
     buttons. */
  return (
    <>{buttonStack && portalEl && createPortal(buttonStack, portalEl)}</>
  );
}

const btnStyle: React.CSSProperties = {
  padding: "10px 18px",
  borderRadius: 8,
  background: "rgba(20, 22, 30, 0.85)",
  backdropFilter: "blur(8px)",
  WebkitBackdropFilter: "blur(8px)",
  border: "1px solid rgba(255,255,255,0.18)",
  color: "white",
  fontFamily: "var(--font-karla, Karla), sans-serif",
  fontWeight: 600,
  fontSize: 14,
  letterSpacing: "0.02em",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  gap: 8,
  boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
  transition:
    "color 150ms ease, background 150ms ease, transform 150ms ease, box-shadow 150ms ease",
};
