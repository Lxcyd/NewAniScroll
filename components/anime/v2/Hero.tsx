import { logoEntranceDelay, logoEntranceStyle, logoLeft, MM_FADE_UP_CSS } from "@/lib/images/logoShown";
import { CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import {
  LIST_COLORS,
  STATUS_TO_LIST,
  compactNumber,
  extractSeasonFromTitle,
  formatAiredRange,
  prettySeason,
  prettyStatus,
  statusLabel as statusLabelI18n,
  listLabel,
  SeasonInfo,
  TitleImage,
} from "./helpers";
import { notify } from "@/lib/notifications/noticeStore";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { useTranslation } from "react-i18next";
import { genreLabel } from "@/lib/i18n/genreLabel";
import { watchCta, warmWatchPath, formatNextEpDate } from "@/lib/anime/watchCta";
import { useFanartSrc, fanartSrcNow, onFanartError } from "@/lib/images/fanartFallback";
import { useNavBackdrop } from "@/lib/color/navContrast";
import QueueButton from "./QueueButton";
import { heroBannerSrcSet } from "@/lib/images/heroBannerSrc";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

type HeroProps = {
  info: AniListInfoTypes;
  /** Pre-picked clearart / logo. Resolved at SSR so the <img> ships with
   *  the document — no client fetch, no random pick during hydration.
   *  Carries a cycle queue when multiple clearart are available. */
  titleImage: TitleImage | null;
  /** Season position in the franchise (e.g. S2 of 3). null when the
   *  anime isn't part of a multi-season series. */
  seasonInfo?: SeasonInfo;
  /** Resume URL (computed by the parent from progress / megaplay) */
  watchUrl?: string;
  /** Current list status from AniList for the signed-in user. */
  statusLabel: string | null;
  /** False while a signed-in user's list status is still loading. Until it's
   *  true we render a neutral placeholder instead of flashing "Add to List". */
  statusResolved?: boolean;
  /** True if the user has favourited this title. */
  fav: boolean;
  /** Parent opens the existing modal-based list editor. */
  onOpenListEditor: () => void;
  /** Parent toggles favourite via AniList mutation. */
  onToggleFav: () => void;
  /** Rank #N for the rating ranking (overall / season pulled from data). */
  ratingRank?: number | null;
  favRank?: number | null;
};

export default function Hero({
  info,
  titleImage,
  seasonInfo,
  watchUrl,
  statusLabel,
  statusResolved = true,
  fav,
  onOpenListEditor,
  onToggleFav,
  ratingRank,
  favRank,
}: HeroProps) {
  const titlePref = useTitlePref();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const title = pickTitle(info.title, titlePref);
  const seasonPill = prettySeason(info);

  const studios = (info.studios?.edges || []).filter((e) => e.isMain);
  const producers = (info.studios?.edges || []).filter((e) => !e.isMain);

  const rating = info.averageScore != null ? (info.averageScore / 10).toFixed(2) : null;
  /* Episode count display logic:
     - airing with a known total           → "7/12"   (aired so far / total)
     - airing with an unknown total        → "1102+"  (open-ended series like One Piece)
     - finished / not yet aired with total → "12"     (just the number)
     - nothing known                       → "N/A"
     `nextAiringEpisode.episode` is the *next* episode to air, so episodes
     aired so far = that number - 1. */
  const airedSoFar = info.nextAiringEpisode?.episode
    ? Math.max(0, info.nextAiringEpisode.episode - 1)
    : null;
  const isAiring = info.status === "RELEASING";
  const epLabel = isAiring
    ? airedSoFar != null && info.episodes
      ? `${airedSoFar}/${info.episodes}`
      : airedSoFar != null
      ? `${airedSoFar}+`
      : info.episodes
      ? `${info.episodes}`
      : "N/A"
    : info.episodes
    ? `${info.episodes}`
    : "N/A";
  const durLabel = info.duration ? `EP · ${info.duration}min` : "EP";

  const list = (statusLabel && STATUS_TO_LIST[statusLabel]) || "Add to List";
  const listColor = LIST_COLORS[list] || "#8a8fa3";
  // While a signed-in user's status is still loading, show a neutral "…"
  // placeholder instead of "Add to List" so the button doesn't flash the
  // wrong label then flip once AniList answers.
  const listDisplay = statusResolved ? listLabel(t, list) : "…";

  /* Libelle, cible et prechauffage du bouton « Regarder » : lib/anime/watchCta.ts,
     partage avec la fiche mobile. Pas encore sorti -> « Bientot » + date (un
     episode 1 n'existe pas encore : 404) ; termine -> reprise a l'episode 1 ;
     sinon la reprise calculee par la page (progression + 1). Le prechauffage
     (route, code du lecteur, liste des episodes, embed du lecteur prevu) part
     au survol ou a l'appui : la personne est a un clic de la lecture. */
  const cta = watchCta(info, watchUrl, statusLabel, t);
  const { isNotYetReleased, isCompleted, epNum, comingSoonLine } = cta;
  const watchLabel = cta.label;
  const watchHref = cta.href;
  /* Repréchauffé à chaque intention passé 40 s (10/12/2026) : l'extraction
     du lecteur et ses manifestes ne valent qu'une minute — un « une seule
     fois par page » laissait cliquer, après une longue lecture, sur une
     préparation périmée. */
  const warmedRef = useRef(0);
  const warmWatch = () => {
    if (Date.now() - warmedRef.current < 40_000) return;
    warmedRef.current = Date.now();
    warmWatchPath(info, cta, router);
  };

  /* L'HEURE, quand AniList la connaît (17/10/2026) : `airingAt` est un instant
     exact, `startDate` seulement un jour. Posée APRÈS le montage, dans le
     fuseau du visiteur — calculée au rendu serveur, elle serait celle du
     fuseau de Vercel, et l'hydratation la contredirait. */
  const [airTime, setAirTime] = useState<string | null>(null);
  const airingAtSec = isNotYetReleased ? info.nextAiringEpisode?.airingAt : null;
  useEffect(() => {
    if (!airingAtSec) {
      setAirTime(null);
      return;
    }
    setAirTime(
      new Date(airingAtSec * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    );
  }, [airingAtSec]);

  /* A jour d'une serie en cours : le bouton annonce le prochain episode et sa
     date (le clic mene au dernier diffuse). Date posee apres le montage pour
     la meme raison (fuseau du visiteur). */
  const [nextEpDate, setNextEpDate] = useState<string | null>(null);
  const nextEpAt = cta.nextEp?.airingAt;
  useEffect(() => {
    setNextEpDate(nextEpAt ? formatNextEpDate(nextEpAt, i18n.language, { short: true, capitalize: true }) : null);
  }, [nextEpAt, i18n.language]);

  /* ── Clearart cycle ─────────────────────────────────────────────────
     When SSR shipped multiple clearart, expose a queue: each click on
     the title art advances to the next image (wrapping). We use a
     single <img> and animate opacity: fade out → wait for next image
     to be decoded → swap src → fade in.

     The earlier version pre-fetched only `cycleIdx + 1`, which doesn't
     help if the user clicks twice in a row before the second image is
     fully cached. We now pre-fetch the ENTIRE queue once the component
     mounts — clearart files are small enough (~50-200 KB each, browser
     deduplicates by URL) that warming the cache up-front gives us
     instant swaps for every click after that.

     We also use `img.decode()` to wait for the new image to be ready
     before fading it back in. Without that, React mounts the new src
     and React triggers `setFading(false)` on the SAME frame, but the
     browser hasn't finished decoding yet — so for ~100-300ms the
     <img> renders the PREVIOUS bitmap (still in memory) at full
     opacity, looking like the swap "didn't work". `decode()` resolves
     when the bitmap is paint-ready. */
  const cycleQueue = titleImage?.queue || [];
  const canCycle = titleImage?.kind === "clearart" && cycleQueue.length > 1;
  const [cycleIdx, setCycleIdx] = useState(0);
  const [fading, setFading] = useState(false);
  // URL currently *visible* in the DOM (may lag cycleIdx during fade).
  /* Le premier logo DES le premier rendu (03/12/2026) : pose seulement par
     l'effet plus bas, il n'etait ni dans le HTML du serveur ni dans le premier
     rendu client, et apparaissait un temps apres la fiche. L'effet garde le
     changement de titre ; a valeur egale il ne rend rien de plus. */
  const [renderedUrl, setRenderedUrl] = useState<string | null>(() =>
    !titleImage
      ? null
      : titleImage.kind === "clearart" && cycleQueue.length > 0
        ? cycleQueue[0]
        : titleImage.url,
  );
  // The mmFadeUp entrance animation is bound to a key that changes
  // every time the anime changes. Using the URL as `key` on the <img>
  // forces React to remount it, which restarts the CSS animation
  // from frame 0 — works even when the image is already cached.
  // We don't need a "firstPainted" state: the animation just plays
  // once per mount, and cycle clicks reuse the same <img> element
  // (handled by setRenderedUrl mutating `src`, not by key change).

  // Prefetch the next clearart, but ONLY after the visible one (idx 0)
  // has finished loading. Otherwise it would compete for one of the
  // browser's 6 connection slots and slow down first paint of the only
  // image the user actually sees on arrival. CF cache makes idx 2+ cheap
  // (~70ms TTFB) so on-demand at click time is fine.
  useEffect(() => {
    if (!canCycle) return;
    // fanartSrcNow (imperative, in-effect): skip the proxy once it 429'd.
    const first = fanartSrcNow(cycleQueue[0]);
    const next = fanartSrcNow(cycleQueue[1]);
    if (!first || !next) return;

    let cancelled = false;
    const prefetchNext = () => {
      if (cancelled) return;
      const img = new Image();
      img.src = next;
      img.decode?.().catch(() => {});
    };

    // Wait for idx 0 to be in cache. We probe by creating an Image
    // pointing at the same URL — onload fires from cache immediately
    // if idx 0 has finished, otherwise it fires when the network load
    // completes (browser dedupes the request).
    const probe = new Image();
    probe.onload = prefetchNext;
    probe.onerror = prefetchNext; // proceed anyway on error
    probe.src = first;

    return () => {
      cancelled = true;
    };
  }, [canCycle, cycleQueue]);

  // Reset the cycle whenever the anime changes. Next.js SPA-navigates
  // between info pages without remounting the Hero component, so
  // without this reset the previous anime's clearart would stick on
  // screen until the user clicked through the entire (now-stale)
  // queue. Identity test on titleImage.url is the most reliable signal
  // we have that we're looking at a different anime.
  useEffect(() => {
    if (!titleImage) {
      setRenderedUrl(null);
      setCycleIdx(0);
      setFading(false);
      return;
    }
    const firstUrl =
      titleImage.kind === "clearart" && cycleQueue.length > 0
        ? cycleQueue[0]
        : titleImage.url;
    setRenderedUrl(firstUrl);
    setCycleIdx(0);
    setFading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleImage?.url]);

  async function handleCycleClick() {
    if (!canCycle || fading) return;
    const nextIdx = (cycleIdx + 1) % cycleQueue.length;
    const nextUrl = fanartSrcNow(cycleQueue[nextIdx]);

    setFading(true);

    // Off-DOM decode of the next image. Resolves only when the bitmap
    // is paint-ready — guarantees the swap shows the new artwork, not
    // a stale frame. Decode in parallel with the fade-out animation so
    // they overlap.
    const decode = (async () => {
      try {
        const img = new Image();
        img.src = nextUrl;
        await img.decode?.();
      } catch {
        /* decode unsupported or failed — proceed anyway, browser will
           still render once the image loads via the <img> tag below. */
      }
    })();

    // Wait for BOTH the fade-out to complete AND the new image to be
    // decoded before swapping. Whichever is slower drives the timing.
    await Promise.all([
      new Promise<void>((r) => window.setTimeout(r, 180)),
      decode,
    ]);

    // Swap to the new image. Because it's pre-decoded, the very next
    // frame paints the new bitmap instead of a stale one.
    setCycleIdx(nextIdx);
    setRenderedUrl(nextUrl);
    // Next frame: lift the fade so opacity transitions back to 1 with
    // the new image already on screen.
    requestAnimationFrame(() => setFading(false));
  }

  // Hydration-safe: proxy URL on SSR + first client render, swaps to origin
  // only after mount if the session flagged the CF quota as exhausted.
  const currentTitleUrl = useFanartSrc(renderedUrl);
  /* L'entrée du logo, une fois par ouverture (lib/images/logoShown). Le style
     rendu la lance à zéro (le HTML du serveur la joue dès sa peinture) ; si le
     squelette ou le haut de la pop-up l'a déjà lancée, elle est REPRISE au
     même instant. Mesuré au montage, juste avant la peinture, pas au rendu :
     le rendu de la fiche entière dure plusieurs centaines de ms, l'instant
     calculé là était déjà passé. Par logo : naviguer d'une fiche à l'autre
     garde ce composant monté. */
  const logoWrap = useRef<HTMLSpanElement>(null);
  useIsoLayoutEffect(() => {
    const el = logoWrap.current;
    if (!el || !renderedUrl) return;
    const urls = [renderedUrl, fanartSrcNow(renderedUrl)];
    const d = logoEntranceDelay(urls);
    if (d !== 0) el.style.animation = logoEntranceStyle(d) ?? "none";
    // Le haut de fiche de la pop-up passe le relais à la fiche entière.
    return () => logoLeft(urls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleImage?.url, !!currentTitleUrl]);

  // The navbar floats over the top of the banner: tell it what it's sitting on
  // so it can flip to dark chrome over light artwork.
  useNavBackdrop(info.bannerImage);

  // Single-episode entries (movies, specials, short OVAs) don't have a
  // meaningful "EP NN" or "S<n>" — they're standalone units. Detect them
  // and collapse the button to a single big "WATCH NOW" / "REWATCH" line.
  // MOVIE format always counts; SPECIAL/OVA only when episodes ≤ 1.
  const isSingleEpisode =
    info.format === "MOVIE" ||
    ((info.format === "SPECIAL" || info.format === "OVA") &&
      (info.episodes ?? 1) <= 1);

  // Some AniList entries split a season into "cours" with separate IDs
  // (e.g. "That Time I Got Reincarnated as a Slime Season 2 Part 2").
  // AniList exposes no structured "part" field — the only signal is in
  // the title. We sniff a trailing "Part N" / "Cour N" / "Part II" and
  // append it to the season tag so the user can tell which half they're
  // on without reading the full title.
  const partSuffix = (() => {
    const candidates = [info.title.english, info.title.romaji].filter(
      Boolean
    ) as string[];
    for (const t of candidates) {
      const m = t.match(/\b(?:Part|Cour)\s+(\d+|[IVX]+)\b/i);
      if (m) return ` Part ${m[1].toUpperCase()}`;
    }
    return "";
  })();

  // Pick the most reliable season number we can get:
  //   1. Title-based extraction — works for "Season 2", "2nd Season",
  //      "S2", "II", "2期". Robust against AniList splitting cours into
  //      separate entries (a "Season 2 Part 2" entry has the number 2
  //      baked in its title, while a naive PREQUEL-walk would count
  //      Part 1 as a prior season and label it S3).
  //   2. Otherwise fall back to the SSR-computed relation walk.
  const seasonNumber =
    extractSeasonFromTitle(info.title) ?? seasonInfo?.number ?? null;

  // Append " · S<n>[ Part N]" to the episode pill when we know this anime
  // is part of a multi-season series — but only for series formats, never
  // for movies/specials that happen to be tied to a parent franchise.
  //
  // Suppress "· S1" for a SINGLE-season franchise: a standalone anime, or a
  // remake we've correctly isolated from its original's timeline (Gundam
  // Origin), has no real "season" — showing "S1" there is misleading. We only
  // badge a season when the franchise actually has more than one (total > 1).
  const isMultiSeasonFranchise = (seasonInfo?.total ?? 0) > 1;
  const seasonSuffix =
    !isSingleEpisode && isMultiSeasonFranchise && seasonNumber != null && seasonNumber > 0
      ? ` · S${seasonNumber}${partSuffix}`
      : !isSingleEpisode && partSuffix
      ? ` ·${partSuffix}`
      : "";

  return (
    <section style={hStyles.hero}>
      {/* Entrance animation for the very first paint of the clearart.
          Subsequent cycle clicks use the opacity cross-fade above and
          skip this keyframe — we toggle the className off once the
          first paint has happened. */}
      <style>{MM_FADE_UP_CSS}</style>
      {/* Banner. The navbar floats over its top ~72px with white chrome — see
          the useNavBackdrop call above, which flips it to dark chrome when this
          artwork is light. */}
      {/* LA BANNIERE RESTE EN PLACE AU DEFILEMENT (15/12/2026, Luc) : le
          contenu glisse par-dessus et un voile noir monte sur l'image
          (globals.css, as-hero-fixe / as-hero-voile, pilotes par le defilement
          au compositeur). Le calque est decoupe a la boite du Hero (`clip`, qui
          n'est pas un conteneur de defilement) : l'image descendue ne deborde
          pas sur les onglets. Sans animation-timeline (Firefox), rien ne
          change. */}
      <div style={hStyles.bannerClip} aria-hidden>
        <div style={hStyles.banner} className="as-hero-fixe">
          {info.bannerImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={info.bannerImage}
              srcSet={heroBannerSrcSet(info.bannerImage) ?? undefined}
              sizes="100vw"
              alt=""
              style={hStyles.bannerImg}
            />
          )}
          <div style={hStyles.bannerFade} />
          <div className="as-hero-voile" />
        </div>
      </div>
      <div style={{ height: hStyles.banner.height }} />

      <div style={hStyles.contentWrap}>
        <div style={hStyles.grid} className="anime-hero-grid">
          {/* COL 1 — cover + watch button */}
          <div style={hStyles.leftCol}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={info.coverImage?.extraLarge || info.coverImage?.large || ""}
              alt={title}
              style={hStyles.cover}
            />
            <a
              href={watchHref}
              onPointerEnter={warmWatch}
              onPointerDown={warmWatch}
              onFocus={warmWatch}
              onClick={(e) => {
                /* Coming-soon button is informational only — short-
                   circuit the navigation that the "#" href would
                   otherwise trigger (which jumps to top of page). */
                if (isNotYetReleased) {
                  e.preventDefault();
                  return;
                }
                /* SPA-navigate instead of a full page load. Keeping the
                   React tree mounted preserves the client prefetch caches
                   (info / episode list / source) the watch page reads, so
                   the player can render with zero network wait. Respect
                   modifier-clicks (open-in-new-tab) by falling through to
                   the native <a> in that case. */
                if (
                  e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ||
                  e.button !== 0
                ) {
                  return;
                }
                e.preventDefault();
                router.push(watchHref);
              }}
              style={
                {
                  ...hStyles.watchBtn,
                  textDecoration: "none",
                  ...(isNotYetReleased ? hStyles.watchBtnDisabled : null),
                } as CSSProperties
              }
              aria-disabled={isNotYetReleased || undefined}
            >
              <div style={hStyles.watchPlay}>
                {isNotYetReleased || cta.nextEp ? (
                  /* Calendar / clock glyph instead of the play triangle */
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2}>
                    <circle cx="12" cy="12" r="9" />
                    <polyline points="12 7 12 12 15 14" />
                  </svg>
                ) : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="white">
                    <polygon points="5 3 19 12 5 21" />
                  </svg>
                )}
              </div>
              {isNotYetReleased ? (
                /* Two layouts depending on whether we have an air date:
                   - date known → small label + date underneath
                   - date unknown → big single-line "COMING SOON"
                   (no "TBA" because that just looks like an error). */
                comingSoonLine ? (
                  <div style={{ display: "flex", flexDirection: "column", textAlign: "left" }}>
                    <div style={hStyles.watchLabel}>{watchLabel}</div>
                    <div style={hStyles.watchEp}>
                      {comingSoonLine}
                      {airTime ? ` · ${airTime}` : ""}
                    </div>
                  </div>
                ) : (
                  <div style={hStyles.watchSingleLabel}>{watchLabel}</div>
                )
              ) : cta.nextEp ? (
                <div style={{ display: "flex", flexDirection: "column", textAlign: "left" }}>
                  <div style={hStyles.watchLabel}>{t("anime.nextEpCta", { num: cta.nextEp.num })}</div>
                  <div style={hStyles.watchEp}>{nextEpDate || " "}</div>
                </div>
              ) : isSingleEpisode ? (
                /* Movies / specials with one playable unit: collapse the
                   two-line label into a single, larger "WATCH NOW" so the
                   button doesn't read as a half-empty episode picker. */
                <div style={hStyles.watchSingleLabel}>{watchLabel}</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", textAlign: "left" }}>
                  <div style={hStyles.watchLabel}>{watchLabel}</div>
                  <div style={hStyles.watchEp}>
                    EP {String(epNum).padStart(2, "0")}
                    {seasonSuffix}
                  </div>
                </div>
              )}
            </a>
          </div>

          {/* COL 2 — title art + stats + chips */}
          <div style={hStyles.centerCol}>
            {titleImage && currentTitleUrl ? (
              /* Wrapper carries the entrance animation. Putting it on
                 the <img> directly is unreliable: the <img> has a
                 `mask-image` and in Chromium `transform` interacts
                 oddly with masked elements (the mask is re-rasterised
                 each frame, sometimes cancelling visible translation).
                 The wrapper has no mask so the transform reads cleanly.
                 `key` forces remount per anime so the animation
                 restarts even when the image is browser-cached. */
              <span
                key={titleImage.url}
                ref={logoWrap}
                style={{
                  display: "inline-block",
                  animation: logoEntranceStyle(0),
                  willChange: "transform, opacity",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentTitleUrl}
                  alt={title}
                  /* CF transformation quota exhausted → proxied URL 429s →
                     retry the original assets.fanart.tv file (untransformed,
                     quota-free) instead of showing a broken image. */
                  onError={onFanartError}
                  onClick={canCycle ? handleCycleClick : undefined}
                  role={canCycle ? "button" : undefined}
                  aria-label={canCycle ? t("anime.showNextArtwork") : undefined}
                  title={canCycle ? t("anime.clickForAnotherArtwork") : undefined}
                  /* Plus de masque de bords sur la clearart (15/12/2026, Luc :
                     « enleve le truc de transparence ») : il la rendait
                     translucide sur trois cotes. hStyles.titleArt reste
                     defini, en attendant le choix d'un vrai adoucissement. */
                  style={{
                    ...(titleImage.kind === "clearart"
                      ? { ...hStyles.titleArtPlain, filter: undefined }
                      : hStyles.titleArtPlain),
                    cursor: canCycle ? "pointer" : undefined,
                    opacity: fading ? 0 : 1,
                    transition: "opacity 180ms ease",
                  }}
                  loading="eager"
                  // @ts-expect-error fetchpriority is not in lib.dom yet
                  fetchpriority="high"
                  decoding="async"
                />
              </span>
            ) : (
              <h1 style={hStyles.titleFallback}>{title}</h1>
            )}

            <div style={hStyles.statsRow}>
              {rating && (
                <>
                  <div style={hStyles.statBlock}>
                    <div style={hStyles.statTop}>
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="#f6c544">
                        <polygon points="12 2 15 9 22 9 17 14 19 21 12 17 5 21 7 14 2 9 9 9" />
                      </svg>
                      <span style={{ ...hStyles.statBig, color: "#f6c544" }} className="display">
                        {rating}
                      </span>
                      <span style={hStyles.statTiny}>/10</span>
                    </div>
                    <div style={hStyles.statLabel}>
                      {ratingRank ? t("anime.rated", { rank: ratingRank }) : t("anime.average")}
                    </div>
                  </div>
                  <div style={hStyles.statSep} />
                </>
              )}
              {info.favourites != null && (
                <>
                  <div style={hStyles.statBlock}>
                    <div style={hStyles.statTop}>
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="#ff3b5c">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                      </svg>
                      <span style={hStyles.statBig} className="display">
                        {/*
                          Formatted against the ACTIVE UI language, never the
                          ambient one.

                          A bare toLocaleString() asks the environment, and the
                          two environments disagree: Node on Vercel resolves
                          en-US and writes "1,604", a French browser writes
                          "1 604". React sees the text it hydrates differ from
                          the text the server sent — error #425 — and its cure
                          is to discard the whole server HTML and re-render the
                          page on the client (#418, #423). Every French visitor
                          was paying that on any anime with a four-figure
                          favourite count; below a thousand there is no
                          separator, which is why it looked page-dependent.

                          `i18n.language` is "en" on the server AND on the
                          client's first render (see lib/i18n/I18nProvider), so
                          hydration matches; the French formatting arrives with
                          the language switch, after.
                        */}
                        {info.favourites.toLocaleString(i18n.language)}
                      </span>
                    </div>
                    <div style={hStyles.statLabel}>
                      FAVORITES{favRank ? ` · #${favRank}` : ""}
                    </div>
                  </div>
                  <div style={hStyles.statSep} />
                </>
              )}
              <div style={hStyles.statBlock}>
                <div style={{ ...hStyles.statTop, color: "var(--txt-1)" }}>
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m10 9 5 3-5 3z" fill="currentColor" />
                  </svg>
                  <span style={hStyles.statBig} className="display">
                    {epLabel}
                  </span>
                  <span style={hStyles.statTiny}>{durLabel}</span>
                </div>
                <div style={hStyles.statLabel}>{statusLabelI18n(t, info.status).toUpperCase()}</div>
              </div>
            </div>

            <div style={hStyles.chipsRow}>
              {(info.genres || []).slice(0, 4).map((g) => (
                <span key={g} style={hStyles.genreChip}>
                  {genreLabel(t, g)}
                </span>
              ))}
              {(studios.length > 0 || producers.length > 0) && (
                <span style={{ width: 1, height: 16, background: "var(--line-2)" }} />
              )}
              {studios.slice(0, 2).map((s) => (
                <span key={s.node.id} style={hStyles.studioChip}>
                  {s.node.name}
                </span>
              ))}
              {studios.length === 0 &&
                producers.slice(0, 2).map((s) => (
                  <span key={s.node.id} style={hStyles.studioChip}>
                    {s.node.name}
                  </span>
                ))}
            </div>
          </div>

          {/* COL 3 — list status + fav + share */}
          <div style={hStyles.rightCol}>
            <div style={hStyles.actionsPanel}>
              <button
                onClick={onOpenListEditor}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "17px 20px",
                  background: `${listColor}1a`,
                  border: `1px solid ${listColor}66`,
                  borderRadius: 13,
                  color: listColor,
                  fontSize: 16,
                  fontWeight: 600,
                  width: "100%",
                  cursor: "pointer",
                }}
              >
                <span
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 5,
                    background: listColor,
                    boxShadow: `0 0 6px ${listColor}b3, 0 0 2px ${listColor}`,
                    flexShrink: 0,
                  }}
                />
                <span style={{ flex: 1, textAlign: "left" }}>{listDisplay}</span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              <div style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={onToggleFav}
                  style={{
                    flex: "0 0 auto",
                    width: 56,
                    height: 56,
                    display: "grid",
                    placeItems: "center",
                    borderRadius: 11,
                    background: fav ? "rgba(255,59,92,0.08)" : "rgba(255,255,255,0.04)",
                    border: fav
                      ? "1px solid rgba(255,59,92,0.3)"
                      : "1px solid var(--line-2)",
                    color: fav ? "var(--accent)" : "var(--txt-1)",
                    cursor: "pointer",
                    transition:
                      "background .25s ease, border-color .25s ease, color .25s ease",
                  }}
                  aria-label={fav ? t("anime.removeFromFavourites") : t("anime.addToFavourites")}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill={fav ? "currentColor" : "none"}
                    stroke="currentColor"
                    strokeWidth={2}
                    style={{
                      // No pop animation: the favourite state is known up
                      // front (whole-list cache), so the heart should just be
                      // there instantly rather than animating on every load.
                      transition: "fill .2s ease",
                    }}
                  >
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                </button>
                <QueueButton
                  mediaId={info.id}
                  title={info.title}
                  coverImage={
                    info.coverImage?.large || info.coverImage?.extraLarge || null
                  }
                />
                <button
                  onClick={() => {
                    if (typeof navigator !== "undefined" && navigator.share) {
                      navigator.share({ title, url: window.location.href }).catch(() => {});
                    } else if (typeof navigator !== "undefined") {
                      navigator.clipboard?.writeText(window.location.href);
                      notify.success(t("anime.linkCopied"));
                    }
                  }}
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 12,
                    padding: "14px 20px",
                    borderRadius: 11,
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid var(--line-2)",
                    color: "var(--txt-0)",
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                  {t("anime.share")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const hStyles: Record<string, CSSProperties> = {
  /* Force the hero (and its banner) to span the full viewport width,
     and bleed one extra pixel on each side. On Windows at non-integer
     device-pixel ratios (125%/150%) a sub-pixel seam can appear
     between the navbar layer and the banner layer; the 1px bleed
     hides it without affecting the visible content. */
  hero: {
    position: "relative",
    width: "calc(100% + 2px)",
    marginLeft: -1,
    marginRight: -1,
    // No border-bottom: the banner fade already resolves to var(--bg-0), so a
    // 1px line here just reintroduces the hard seam we're trying to avoid.
  },
  /* Le calque DEBORDE du Hero, vers le bas (Luc, 15/12 : decoupee au bas du
     Hero, l'image « passait derriere un voile » au lieu de s'assombrir — son
     bord montait avec la page). Elle reste donc entiere derriere les onglets
     et le synopsis : le bloc qui suit le Hero est en `position: relative`
     (InfoPage, FicheSheet), donc peint APRES ce calque, sans z-index ni
     contexte d'empilement (la visionneuse d'Artworks, `fixed` sans portail,
     garde sa place au-dessus de la barre). Le bas du calque fond l'image
     quand la page a beaucoup defile. */
  bannerClip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1600,
    overflow: "clip",
    pointerEvents: "none",
    maskImage: "linear-gradient(to bottom, #000 calc(100% - 400px), transparent)",
    WebkitMaskImage: "linear-gradient(to bottom, #000 calc(100% - 400px), transparent)",
  },
  banner: {
    position: "relative",
    width: "100%",
    height: 360,
    overflow: "hidden",
  },
  bannerImg: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "center 35%",
  },
  bannerFade: {
    position: "absolute",
    inset: 0,
    /* Banner-to-page fade — long and soft, NO hard edge. The image may stay
       fairly clear up top; the point is that it dissolves smoothly all the way
       into the page background with no visible seam. Steady ramp, many stops to
       avoid banding, resolving to exactly bg-0 at the very bottom. */
    background:
      "linear-gradient(180deg, rgba(6,6,9,0) 0%, rgba(6,6,9,0.06) 22%, rgba(6,6,9,0.16) 40%, rgba(6,6,9,0.34) 56%, rgba(6,6,9,0.58) 70%, rgba(6,6,9,0.82) 84%, var(--bg-0) 100%)",
  },
  seasonPill: {
    position: "absolute",
    top: 20,
    right: 28,
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "6px 12px",
    background: "rgba(10,11,16,0.65)",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    border: "1px solid rgba(126,200,255,0.3)",
    borderRadius: 999,
    color: "#7ec8ff",
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.08em",
  },
  contentWrap: {
    maxWidth: 1380,
    margin: "0 auto",
    padding: "0 28px 36px",
    // Overlaps the banner. Kept in step with the banner height (360) + fade so
    // the poster/title sit at the same visual spot: when the banner grew from
    // 280→360 (+80) this moved -160→-240 to hold that position.
    marginTop: -240,
    position: "relative",
    zIndex: 2,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "240px minmax(0,1fr) auto",
    columnGap: 32,
    alignItems: "stretch",
  },
  leftCol: { display: "flex", flexDirection: "column", gap: 14, alignSelf: "flex-start" },
  cover: {
    width: 240,
    height: "auto",
    /* La place d'une affiche (2/3) tant que l'image n'est pas là, son ratio
       réel ensuite : sans elle, la couverture faisait 2 px puis poussait le
       bouton Regarder vers le bas à son arrivée. */
    aspectRatio: "auto 2 / 3",
    display: "block",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.1)",
    boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
    position: "relative",
    zIndex: 3,
  },
  watchBtn: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "15px 17px",
    background:
      "linear-gradient(135deg, var(--brand-primary, #ff3b5c) 0%, color-mix(in srgb, var(--brand-primary, #e8294b) 82%, #000) 100%)",
    borderRadius: 12,
    color: "white",
    boxShadow:
      "0 12px 30px -10px color-mix(in srgb, var(--brand-primary, #ff3b5c) 70%, transparent), inset 0 1px 0 rgba(255,255,255,0.2)",
    cursor: "pointer",
  },
  /* Coming-soon variant: cooler palette so it visually reads as
     "scheduled / informational" rather than the brand-red CTA. No glow
     shadow because there's nothing to click through to. */
  watchBtnDisabled: {
    background: "linear-gradient(135deg, #2b3147 0%, #1a1f30 100%)",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
    cursor: "default",
  },
  watchPlay: {
    width: 40,
    height: 40,
    borderRadius: 11,
    background: "rgba(255,255,255,0.18)",
    display: "grid",
    placeItems: "center",
    paddingLeft: 3,
    flexShrink: 0,
  },
  watchLabel: { fontSize: 10.5, fontWeight: 700, letterSpacing: "0.14em", opacity: 0.9 },
  watchEp: { fontSize: 14.5, fontWeight: 600 },
  /* Single-line variant for movies / one-shot specials. Larger, fills
     the visual weight that the EP+season line normally provides. */
  watchSingleLabel: {
    fontSize: 16,
    fontWeight: 700,
    letterSpacing: "0.1em",
  },
  centerCol: {
    display: "flex",
    flexDirection: "column",
    gap: 18,
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    paddingTop: 75,
    minWidth: 0,
  },
  titleArt: (() => {
    /* Subtle fade on LEFT + RIGHT + BOTTOM edges, top stays opaque.
       Implementation: three stacked CSS linear-gradient masks with
       `mask-composite: source-in` (= the spec's `intersect`, but the
       `source-in` spelling actually works on Chromium where the
       intersect keyword has been broken for years).

       Each gradient is white in the "keep" band and fades to a very
       dark grey at the cropped edge — never pure black, so the fade
       is a soft hint rather than a chunky vignette. */
    const masks = [
      // left edge fade
      "linear-gradient(to right, #222 0%, #fff 5%, #fff 100%)",
      // right edge fade
      "linear-gradient(to left, #222 0%, #fff 5%, #fff 100%)",
      // bottom edge fade (top stays opaque)
      "linear-gradient(to top, #222 0%, #fff 10%, #fff 100%)",
    ].join(", ");
    return {
      maxHeight: 300,
      maxWidth: "100%",
      width: "auto",
      objectFit: "contain",
      marginTop: -40,
      maskImage: masks,
      WebkitMaskImage: masks,
      maskSize: "100% 100%",
      WebkitMaskSize: "100% 100%",
      maskRepeat: "no-repeat",
      WebkitMaskRepeat: "no-repeat",
      maskMode: "luminance",
      WebkitMaskMode: "luminance",
      // `source-in` = paint the source only where ALL masks are
      // visible. Composite is applied between adjacent layers, so
      // with N sources we need N-1 composite ops — `source-in` for
      // all of them yields the AND of every gradient.
      maskComposite: "intersect",
      WebkitMaskComposite: "source-in",
    } as CSSProperties;
  })(),
  /* No mask: used for `logo` titleImages (stylised title typography)
     where any edge fade would chew letters. */
  titleArtPlain: {
    maxHeight: 300,
    maxWidth: "100%",
    width: "auto",
    objectFit: "contain",
    marginTop: -40,
    filter: "drop-shadow(0 14px 36px rgba(0,0,0,0.7))",
  } as CSSProperties,
  titleFallback: {
    fontSize: 56,
    fontWeight: 800,
    margin: 0,
    marginTop: -20,
    color: "var(--txt-0)",
    letterSpacing: "-0.02em",
    textShadow: "0 14px 36px rgba(0,0,0,0.7)",
    fontFamily: "Space Grotesk, Inter, sans-serif",
    maxWidth: "100%",
    lineHeight: 1.1,
  },
  statsRow: {
    display: "flex",
    alignItems: "center",
    gap: 24,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  statBlock: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    /* Center the icon+number row over the label below it. Asymmetric
       alignment (label left-aligned under a centered icon) looks broken
       — the label has to sit under the visual centroid of the stat. */
    alignItems: "center",
    textAlign: "center",
  },
  statTop: { display: "flex", alignItems: "center", gap: 8 },
  statBig: { fontSize: 22, fontWeight: 700, color: "var(--txt-0)", lineHeight: 1 },
  statTiny: { fontSize: 11.5, color: "var(--txt-2)", fontWeight: 500 },
  statLabel: {
    fontSize: 10,
    color: "var(--txt-3)",
    letterSpacing: "0.1em",
    fontWeight: 600,
    textAlign: "center",
  },
  statSep: { width: 1, height: 40, background: "var(--line)" },
  chipsRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  genreChip: {
    padding: "5px 11px",
    background: "color-mix(in srgb, var(--brand-primary, #ff3b5c) 12%, transparent)",
    border: "1px solid color-mix(in srgb, var(--brand-primary, #ff3b5c) 35%, transparent)",
    borderRadius: 999,
    color: "color-mix(in srgb, var(--brand-primary, #ff7a91) 75%, #fff)",
    fontSize: 12,
    fontWeight: 600,
  },
  studioChip: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 11px",
    background: "rgba(74,143,255,0.1)",
    border: "1px solid rgba(74,143,255,0.3)",
    borderRadius: 999,
    color: "#7ec8ff",
    fontSize: 12,
    fontWeight: 600,
  },
  rightCol: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignSelf: "stretch",
    paddingTop: 120,
  },
  actionsPanel: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
    minWidth: 320,
    alignItems: "stretch",
    paddingTop: 24,
  },
};

// suppress unused compactNumber to keep helpers happy
void compactNumber;
void formatAiredRange;
