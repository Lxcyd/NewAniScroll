import { useTouchUI } from "@/lib/mobile/useTouchUI";
import Sheet from "@/components/mobile/Sheet";
import {
  CSSProperties,
  ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import styles from "./styles.module.css";
import type { SeasonEntry } from "@/lib/anilist/seasonChain";
import type { FilmVariant } from "@/lib/anilist/resolveSeason";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { useCacheSpoiler } from "@/lib/prefs/spoilerPrefs";
import { seasonName } from "@/lib/i18n/mediaLabel";
import { infoHref, seasonSubtitle, slugifyTitle } from "./helpers";
import {
  buildEpisodeImagePool,
  pickEpisodeImage,
} from "@/lib/images/episodeImagePool";
import { onFanartError, originalFanartUrl } from "@/lib/images/fanartFallback";
import OpEdPanel, { useOpEdThemes } from "./OpEdPanel";
import FilmsPanel from "./FilmsPanel";
import { useFanarts } from "@/lib/hooks/useFanarts";
import { getPrefetchedEpisodes, prefetchEpisodeList } from "@/lib/watch/episodePrefetch";
import { airedAhead, checkAiredAhead, subscribeAiredAhead } from "@/lib/watch/airedAhead";
import { peekLocalEntry } from "@/lib/list/localList";
import { assemble, dureeAmbigue, episodeReel, fusionDe, voisinAilleurs, type Reel } from "@/lib/anilist/saisonsFusionnees";
import { useTranslation } from "react-i18next";
import ScrollGrip from "@/components/shared/ScrollGrip";
import { VIGNETTE_MAX_MS, vignetteEpisode } from "@/lib/images/vignetteEpisode";
import { useLangueChoisie, useLangues } from "@/lib/watch/useLangues";
import ViewModeIcon from "@/components/shared/ViewModeIcon";

/** Episode title to display — a neutral "Episode N" when spoilers are hidden. */
function epTitle(ep: { number: number; title: string }, hide: boolean): string {
  return hide ? `Episode ${ep.number}` : ep.title;
}

/** MAL air date (YYYY-MM-DD) → "20 oct. 1999" in the UI language. */
function formatAired(iso: string, lang: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export type EpisodeRow = {
  number: number;
  id: string;
  title: string;
  /** False when `title` is our "Episode N" placeholder — MAL's may replace it. */
  ownTitle: boolean;
  duration: number | null;
  img: string | null;
  /** From MAL (AniList has no per-episode equivalent). */
  kind?: "filler" | "recap";
  aired?: string;
  /** Saison reunie : la vraie fiche et le vrai numero (`number` est celui de l'ecran). */
  reel?: Reel;
};

/* MAL per-episode facts for one season (/api/v2/episode-meta): filler / recap
   flags, title, first air date. Keyed by MAL id and memoised for the session —
   switching seasons back and forth costs one request per season. */
type MalEp = { n: number; t?: string; a?: string; f?: 1; r?: 1 };
const malEpsCache = new Map<number, Promise<Map<number, MalEp>>>();

export function loadMalEpisodes(idMal: number): Promise<Map<number, MalEp>> {
  let p = malEpsCache.get(idMal);
  if (!p) {
    p = fetch(`/api/v2/episode-meta/${idMal}`)
      .then((r) => (r.ok ? r.json() : { episodes: [] }))
      .then((j) => new Map<number, MalEp>((j.episodes || []).map((e: MalEp) => [e.n, e])))
      .catch(() => {
        malEpsCache.delete(idMal); // a network blip must not stick for the session
        return new Map<number, MalEp>();
      });
    malEpsCache.set(idMal, p);
  }
  return p;
}

function useMalEpisodes(idMal: number | null | undefined): Map<number, MalEp> | null {
  const [data, setData] = useState<{ id: number; map: Map<number, MalEp> } | null>(null);
  useEffect(() => {
    if (!idMal) return;
    let cancelled = false;
    loadMalEpisodes(idMal).then((map) => {
      if (!cancelled) setData({ id: idMal, map });
    });
    return () => {
      cancelled = true;
    };
  }, [idMal]);
  // Never hand back the previous season's map while the new one loads.
  return idMal && data?.id === idMal ? data.map : null;
}

/** Laces MAL's facts into the provider rows. The provider's own title wins;
 *  MAL's only fills the "Episode N" placeholder. */
function withMal(eps: EpisodeRow[], mal: Map<number, MalEp> | null): EpisodeRow[] {
  if (!mal || mal.size === 0) return eps;
  return eps.map((e) => {
    const m = mal.get(e.number);
    if (!m) return e;
    return {
      ...e,
      title: !e.ownTitle && m.t ? m.t : e.title,
      kind: m.f ? "filler" : m.r ? "recap" : undefined,
      aired: m.a,
    };
  });
}

/** "Filler" / "Recap" pill — shared by the detailed and compact rows. */
function KindTag({ kind }: { kind?: EpisodeRow["kind"] }) {
  const { t } = useTranslation();
  if (!kind) return null;
  return (
    <span style={kind === "filler" ? tStyles.fillerTag : tStyles.recapTag}>
      {t(kind === "filler" ? "anime.epFiller" : "anime.epRecap")}
    </span>
  );
}

/**
 * Windowing hook: given the scroll container's live scrollTop, the row height,
 * the viewport height and how many items sit per row, returns the slice of item
 * indices to actually render (plus the top spacer height + total height).
 *
 * This is what makes One Piece's 1100+ episodes render instantly: mounting ~15
 * DOM rows instead of 1100 kills the multi-hundred-ms jank when switching back
 * to the episodes panel from Films / OP-ED. Row height / viewport height are
 * fixed per view mode, so plain arithmetic windowing is enough — no measuring.
 */
function useWindowedSlice(
  scrollTop: number,
  count: number,
  rowHeight: number,
  maxHeight: number,
  perRow = 1,
  overscan = 4,
): { start: number; end: number; padTop: number; totalHeight: number } {
  const rows = Math.ceil(count / perRow);
  const totalHeight = rows * rowHeight;
  const firstRow = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleRows = Math.ceil(maxHeight / rowHeight) + overscan * 2;
  const lastRow = Math.min(rows, firstRow + visibleRows);
  return {
    start: firstRow * perRow,
    end: Math.min(count, lastRow * perRow),
    padTop: firstRow * rowHeight,
    totalHeight,
  };
}

type ViewMode = "detailed" | "compact" | "grid";

/* The three views, in cycle order — the switch is ONE button that steps
   through them rather than three side by side. */
const VIEW_ORDER: ViewMode[] = ["detailed", "compact", "grid"];
const VIEW_LABEL_KEY: Record<ViewMode, string> = {
  detailed: "anime.detailedView",
  compact: "anime.compactList",
  grid: "anime.gridOfNumbers",
};


/* Which source the episode panel is showing. "episodes" = one season id.
   "films" = one or more MOVIE ids, concatenated into a single numbered list. */
type ActiveSource =
  | { kind: "episodes"; id: number }
  | { kind: "films"; ids: number[]; labels: string[] };

type Props = {
  info: AniListInfoTypes;
  progress: number;
  /** fanart.tv artwork for this anime, already loaded SSR for the Artworks
   *  tab. Used to give each episode row a different image when AniList has no
   *  per-episode thumbnails (see lib/images/episodeImagePool.ts). Optional:
   *  callers without it (watch sidebar) just fall back to the banner. */
  /** Other seasons of the same franchise (current included). */
  seasonList?: SeasonEntry[];
  /** Franchise bonus films (SIDE_STORY movies — HxH: Phantom Rouge). Rendered
   *  in a SEPARATE "Films" dropdown; empty/absent hides it. */
  bonusFilms?: FilmVariant[];
  /** Reports the real loaded episode count up to the Tabs bar so the "Épisodes"
   *  tab can show a badge (like Personnages / Illustrations). AniList's
   *  info.episodes is null for long-running airing shows (One Piece), so the
   *  actual fetched list length is the reliable count. */
  onEpisodeCount?: (count: number) => void;
};

/* Scroll budget: show roughly N rows in each mode before the box
   starts scrolling. We measure in CSS px so a long-running anime
   (One Piece, 1100+ eps) doesn't blow up the page height. */
const VISIBLE_ROWS = {
  detailed: 6, // big thumb rows are ~90px each → ~540px box
  compact: 12, // small rows are ~44px each → ~530px box
  grid: 12, // 4 cols × 3 rows of ~170px tiles → ~510px box
} as const;

const ROW_HEIGHT = {
  detailed: 90,
  compact: 44,
};

export default function Episodes({ info, progress, seasonList, bonusFilms, onEpisodeCount }: Props) {
  /* Fanart rows are no longer inlined in the page (see FanartsMeta). This body
     only mounts once the Episodes tab is selected, so the fetch here IS the
     lazy load; the hook memoises across tab switches and shares its result
     with <Artworks>. Thumbnails fall back to AniList art until it resolves. */
  const { fanarts } = useFanarts(info.id);
  const titlePref = useTitlePref();
  /* Built once per anime, not per row: buildEpisodeImagePool walks every
     fanart type and collectArtworks re-sorts them, which is wasted work on a
     1100-episode list. */
  const imagePool = useMemo(
    () => buildEpisodeImagePool(info, fanarts),
    [info, fanarts],
  );
  const { t } = useTranslation();
  const [eps, setEps] = useState<EpisodeRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("detailed");
  // Live scroll offset of the episode list container, feeding the windowing
  // (only the visible rows are rendered — see useWindowedSlice).
  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [filter, setFilter] = useState("");

  /* Les episodes deja en ligne avant la date AniList (lib/watch/airedAhead) :
     la liste se redessine quand une preuve arrive — celle de la page de
     lecture, gardee une semaine, ou l'instantane de disponibilite du PROCHAIN
     episode, demande ici une fois (cache au bord). `classifyEp` la lit. */
  const [, setAiredTick] = useState(0);
  useEffect(() => subscribeAiredAhead(() => setAiredTick((n) => n + 1)), []);
  const nextEp = Number(info?.nextAiringEpisode?.episode);
  useEffect(() => {
    if (info?.id && Number.isFinite(nextEp)) checkAiredAhead(info.id, nextEp);
  }, [info?.id, nextEp]);

  /* The page's own anime IS one of the franchise's bonus films — e.g. viewing
     Attack on Titan ~Chronicle~ (a whole-franchise digest) on its own page. It
     re-anchors to the franchise (season dropdown lists the real seasons), and we
     open the Films panel by default so the digest the user came for is front and
     centre instead of its lone 1-episode list. */
  const selfIsBonusFilm = !!bonusFilms?.some((f) => f.id === info.id);

  /* Which episode id the season control starts on. Normally the page's own
     anime, BUT for a digest-movie page (selfIsBonusFilm) the movie isn't in the
     season list — so we anchor to the FIRST real season instead. That makes the
     season pill read "Season 1" (not the movie title) and its episodes/watch
     links point at a real season rather than the recap's lone entry. */
  const defaultEpisodeId =
    selfIsBonusFilm && seasonList && seasonList.length > 0
      ? seasonList[0].id
      : info.id;

  /* Active source — defaults to the current anime's episodes. Switching just
     swaps which AniList id(s) we fetch episodes for; the list re-renders below.
     Each entry's `id` IS an AniList anime id, so /api/v2/episode/<id> works
     without changes.

     Dual-format: a season may be watched as EPISODES (one id) or as FILMS
     (one or more MOVIE ids). In "films" mode we fetch every film id and
     concatenate the results into one panel — "Film 1", "Film 2", … — so the
     two movies read as a single continuous watch order. `activeSeasonId` stays
     the primary id (the first film in films mode) for the child views. */
  const [source, setSource] = useState<ActiveSource>({
    kind: "episodes",
    id: defaultEpisodeId,
  });
  const activeSeasonId =
    source.kind === "episodes" ? source.id : source.ids[0];

  /* Les langues de la saison affichee, et celle qu'on y ouvre (lib/watch/useLangues). */
  const langues = useLangues(activeSeasonId, activeSeasonId === info.id ? info.idMal : seasonList?.find((s) => s.id === activeSeasonId)?.idMal);
  const [langue, choisisLangue] = useLangueChoisie(activeSeasonId);
  const fusion = source.kind === "episodes" ? fusionDe(source.id) : null;
  const autreId = fusion?.membres.find((m) => m.id !== activeSeasonId)?.id ?? null;
  const languesAutre = useLangues(autreId);
  /* Ce qui s'ouvrira : sans VF, un episode part en VOSTFR. */
  const seulementVf = !!langues?.vf && langues.vo === false;
  /** Les langues de la fiche ou se lit cet episode, et son vrai numero. */
  const langueDe = (n: number) => {
    const r = episodeReel(activeSeasonId, n);
    return { l: r.id === activeSeasonId ? langues : languesAutre, id: r.id, num: r.num };
  };
  const enVf = (n: number) => {
    const { l, num } = langueDe(n);
    return source.kind === "episodes" && (langue === "vf" || seulementVf) && !!l?.vf && (l.eps?.has(num) ?? true);
  };
  const lang: LangueEp = {
    vf: enVf,
    minutes: (n) => {
      const { l, id, num } = langueDe(n);
      return source.kind === "episodes" && !dureeAmbigue(id, num) ? l?.min?.[enVf(n) ? "vf" : "vo"][num] : null;
    },
  };

  /* Which panel the main list area shows. The season selector drives the
     "episodes" panel; the Films / OP-ED tab buttons swap the whole list out for
     their own content (mutually exclusive with episodes). */
  const [panel, setPanel] = useState<"episodes" | "films" | "oped">(
    selfIsBonusFilm ? "films" : "episodes",
  );

  useEffect(() => {
    setSource({ kind: "episodes", id: defaultEpisodeId });
    setPanel(selfIsBonusFilm ? "films" : "episodes");
  }, [info.id, selfIsBonusFilm, defaultEpisodeId]);

  // Clear the search when swapping panels — an episode query shouldn't linger
  // and silently filter the Films / OP-ED list (each panel searches its own).
  useEffect(() => {
    setFilter("");
  }, [panel]);

  // OP/ED themes for the whole franchise, fetched once here so the tab button
  // can show its count and the panel can render without refetching.
  const {
    loading: opedLoading,
    data: opedData,
    opCount,
    edCount,
  } = useOpEdThemes(info, seasonList || []);
  const hasOpEd = opCount + edCount > 0;
  const hasBonusFilms = !!(bonusFilms && bonusFilms.length > 0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const mapProvider = (payload: any): EpisodeRow[] => {
      if (!Array.isArray(payload)) return [];
      const provider =
        payload.find((p: any) => p?.providerId === "megaplay") || payload[0];
      return (provider?.episodes || []).map((e: any) => ({
        number: e.number,
        id: e.id,
        title: e.title || `${t("common.episode")} ${e.number}`,
        ownTitle: !!e.title,
        duration: info.duration ?? null,
        img: e.img || null,
      }));
    };

    const epUrl = (id: number, releasing: boolean) =>
      `/api/v2/episode/${id}?releasing=${releasing ? "true" : "false"}`;

    if (source.kind === "films") {
      // Fetch each film, then flatten into one numbered "Film N" list. Every
      // returned entry of a film keeps its film's label; multi-part films still
      // group under the same "Film N" heading.
      Promise.all(
        source.ids.map((id) =>
          fetch(epUrl(id, false))
            .then((r) => r.json())
            .then(mapProvider)
            .catch(() => [] as EpisodeRow[])
        )
      )
        .then((perFilm) => {
          if (cancelled) return;
          const flat: EpisodeRow[] = [];
          perFilm.forEach((rows, fi) => {
            const filmLabel =
              source.labels[fi] ||
              t("anime.formatFilmNumbered", {
                n: fi + 1,
                defaultValue: `Film ${fi + 1}`,
              });
            const multiPart = rows.length > 1;
            rows.forEach((r, ri) => {
              flat.push({
                ...r,
                number: flat.length + 1,
                title: multiPart ? `${filmLabel} · ${r.title}` : filmLabel,
              });
            });
          });
          setEps(flat);
          setLoading(false);
        })
        .catch((e) => {
          if (cancelled) return;
          setError(e?.message || "Failed to load films");
          setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    /* Saison reunie : les listes de ses fiches, bout a bout. */
    const f = fusionDe(source.id);
    if (f) {
      const pose = (listes: (any[] | null)[]) => {
        const parId = new Map(f.membres.map((m, i) => [m.id, mapProvider(listes[i])]));
        setEps(
          assemble<EpisodeRow>(
            f,
            (id) => parId.get(id),
            (id, number) => ({ number, id: `${id}-${number}`, title: "", ownTitle: false, duration: null, img: null }),
          ).map((e) => ({
            ...e,
            title: e.ownTitle && !/^Episode \d+$/.test(e.title) ? e.title : `${t("common.episode")} ${e.number}`,
            ownTitle: e.ownTitle && !/^Episode \d+$/.test(e.title),
            duration: f.membres.find((m) => m.id === e.reel.id)?.duree ?? null,
          })),
        );
        setLoading(false);
      };
      const pretes = f.membres.map((m) => getPrefetchedEpisodes(m.id, false));
      if (pretes.every(Boolean)) pose(pretes);
      else Promise.all(f.membres.map((m) => prefetchEpisodeList(m.id))).then((l) => !cancelled && pose(l));
      return () => {
        cancelled = true;
      };
    }

    // The page already fetched this exact list in the background (Hero /
    // [...id] prefetchEpisodeList): paint it now instead of issuing the same
    // request and flashing the loading rows while it comes back from cache.
    const warm =
      source.id === info.id ? getPrefetchedEpisodes(info.id, false) : null;
    if (warm) {
      setEps(mapProvider(warm));
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const releasing =
      info.status === "RELEASING" && source.id === info.id;
    // Meme liste que le prefetch de Hero : la rejoindre s'il est encore en vol
    // plutot que de doubler la requete (20/11). Sinon, le fetch direct garde
    // le message d'erreur de l'API.
    (source.id === info.id
      ? prefetchEpisodeList(info.id, { releasing })
      : Promise.resolve(null)
    )
      .then((shared) => shared ?? fetch(epUrl(source.id, releasing)).then((r) => r.json()))
      .then((payload: any) => {
        if (cancelled) return;
        if (!Array.isArray(payload)) {
          if (payload?.error) setError(String(payload.error));
          setEps([]);
          setLoading(false);
          return;
        }
        setEps(mapProvider(payload));
        setLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e?.message || "Failed to load episodes");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [source, info.id, info.status, info.duration, t]);

  // Reset the windowed scroll to the top when the shown set changes (mode,
  // filter, season/source) so we don't stay scrolled into empty space.
  useEffect(() => {
    if (scrollBoxRef.current) scrollBoxRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [view, filter, source, panel]);

  // Report the main episode panel's real length to the Tabs bar (badge). Only
  // when showing the episodes source — films/OP-ED reuse `eps` for their own
  // lists and shouldn't overwrite the "Épisodes" tab count.
  useEffect(() => {
    if (source.kind === "episodes" && eps) onEpisodeCount?.(eps.length);
  }, [eps, source.kind, onEpisodeCount]);

  // MAL facts only apply to a real season (films are concatenated MOVIE ids,
  // renumbered "Film N" — MAL's numbering would not line up).
  const activeIdMal =
    source.kind === "episodes"
      ? source.id === info.id
        ? info.idMal
        : seasonList?.find((s) => s.id === source.id)?.idMal
      : null;
  const malEps = useMalEpisodes(activeIdMal);
  const rows = useMemo(() => (eps ? withMal(eps, malEps) : null), [eps, malEps]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        String(e.number).padStart(2, "0").includes(q)
    );
  }, [rows, filter]);

  /* The scroll container's max-height drives "show N at a time". We
     compute it from the row geometry so detailed/compact/grid modes
     each stop at their own N. */
  const touch = useTouchUI();
  /* Au doigt, la liste laisse toujours voir la page autour d'elle : assez de place
     pour faire defiler la page et non la liste (23/12/2026, Luc). */
  const [plafond, setPlafond] = useState(Infinity);
  useEffect(() => {
    if (!touch) return setPlafond(Infinity);
    const mesure = () => setPlafond(Math.max(260, Math.round(window.innerHeight * 0.58)));
    mesure();
    window.addEventListener("resize", mesure);
    return () => window.removeEventListener("resize", mesure);
  }, [touch]);
  const maxHeight = Math.min(plafond, useMemo(() => {
    if (view === "detailed") return VISIBLE_ROWS.detailed * ROW_HEIGHT.detailed + 8;
    if (view === "compact") return VISIBLE_ROWS.compact * ROW_HEIGHT.compact + 8;
    // grid mode: roughly 3 rows of ~170px (cover + label)
    return 3 * 175 + 8;
  }, [view]));

  return (
    <div>
      {/* Header row */}
      <div style={tStyles.seasonRow}>
        {/* Season selector + Films / OP-ED tab buttons, glued together on the
            left. The season control is a dropdown (drives the episode list); the
            Films and OP-ED controls are toggle buttons that swap the whole list
            out for their own inline panel. */}
        <div style={tStyles.pickerGroup}>
          {/* Season selector (dropdown) + Films / OP-ED TAB BUTTONS. The season
              dropdown drives the episode list; the two buttons swap the whole
              list out for their own inline panel (mutually exclusive). Picking a
              season or a per-season source snaps the view back to episodes. */}
          <SeasonPicker
            key="season"
            info={info}
            eps={eps}
            seasonList={seasonList || []}
            activeSeasonId={activeSeasonId}
            activeKind={source.kind}
            onPickSource={(s) => {
              setSource(s);
              setPanel("episodes");
            }}
            onActivate={() => setPanel("episodes")}
            highlight={panel === "episodes"}
          />
          {hasBonusFilms && (
            <TabButton
              active={panel === "films"}
              onClick={() =>
                setPanel((p) => (p === "films" ? "episodes" : "films"))
              }
              label={t("anime.formatFilmsPlural", {
                count: bonusFilms!.length,
                defaultValue: "Films",
              })}
              sub={t("anime.filmCount", {
                count: bonusFilms!.length,
                defaultValue: `${bonusFilms!.length} films`,
              })}
              count={bonusFilms!.length}
            />
          )}
          {hasOpEd && (
            <TabButton
              active={panel === "oped"}
              onClick={() =>
                setPanel((p) => (p === "oped" ? "episodes" : "oped"))
              }
              label={t("anime.opEd", { defaultValue: "Opening / Ending" })}
              sub={[
                opCount > 0
                  ? t("anime.opCount", { count: opCount, defaultValue: `${opCount} OP` })
                  : null,
                edCount > 0
                  ? t("anime.edCount", { count: edCount, defaultValue: `${edCount} ED` })
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              count={opCount + edCount}
            />
          )}
        </div>

        {/* Right side: search + language + view modes. The SEARCH works for every
            panel (episodes, films, OP-ED) — each filters its own list; the
            sub/dub toggle and view modes only make sense for the episode list. */}
        <div className="as-ep-tools" style={tStyles.epActions}>
          {/* Search */}
          <div style={tStyles.searchWrap}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              style={{ color: "var(--txt-3)", flexShrink: 0 }}
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={
                panel === "films"
                  ? t("anime.filterFilms", { defaultValue: "Filter films…" })
                  : panel === "oped"
                    ? t("anime.filterThemes", {
                        defaultValue: "Filter openings & endings…",
                      })
                    : t("anime.filterEpisodes")
              }
              style={tStyles.searchInput}
            />
          </div>

          {/* La langue de cet anime, seulement s'il y a le choix. */}
          {panel === "episodes" && langues?.vf && !seulementVf && (
            <span className="as-langue" role="group" aria-label={t("anime.detailLangues")} data-vf={langue === "vf" || undefined}>
              {(["vo", "vf"] as const).map((l) => (
                <button key={l} type="button" aria-pressed={langue === l} data-langue={l} onClick={() => choisisLangue(l)}>
                  {t(l === "vf" ? "anime.langueVf" : "anime.epSub")}
                </button>
              ))}
            </span>
          )}

          {/* View-mode switch — applies to every panel (episodes, films,
              OP-ED). ONE button that cycles detailed → compact → grid: three
              side-by-side buttons spent the width of three controls to express
              a single choice among three, and the mode you're in is already
              obvious from the list right below. The icon shows the CURRENT
              view and the label names it plus the action, so the button still
              says where you are, not only where clicking leads. */}
          <button
            style={{
              display: "grid",
              placeItems: "center",
              width: 34,
              height: 32,
              background: "var(--bg-2)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              color: "var(--txt-0)",
              cursor: "pointer",
              transition: "all 0.12s",
            }}
            onClick={() => setView(VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length])}
            title={`${t(VIEW_LABEL_KEY[view])} · ${t("anime.changeView")}`}
            aria-label={`${t(VIEW_LABEL_KEY[view])} · ${t("anime.changeView")}`}
          >
            <ViewModeIcon view={view} />
          </button>
        </div>
      </div>

      {/* Films panel — replaces the episode list. Movies + Compilations sections. */}
      {panel === "films" && hasBonusFilms && (
        <FilmsPanel films={bonusFilms!} filter={filter} view={view} />
      )}

      {/* OP/ED panel — replaces the episode list. Grouped by season, plays clips. */}
      {panel === "oped" && (
        <OpEdPanel data={opedData} loading={opedLoading} filter={filter} view={view} />
      )}

      {/* Episode list */}
      {panel === "episodes" && (
      <>
      {loading && <SkeletonList />}
      {error && (
        <div
          style={{
            padding: 16,
            background: "var(--bg-2)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            color: "var(--txt-2)",
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}
      {!loading && !error && eps && eps.length === 0 && (
        <div
          style={{
            padding: 16,
            background: "var(--bg-2)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            color: "var(--txt-3)",
            fontSize: 13,
          }}
        >
          {t("anime.noEpisodesYet")}
        </div>
      )}

      {!loading && !error && eps && eps.length > 0 && (
        <>
        <div
          ref={scrollBoxRef}
          onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
          className="as-grip-host"
          style={{
            maxHeight,
            overflowY: "auto",
            paddingRight: 8,
            /* Layered scroll fade so the bottom edge hints "more below"
               without occluding the last visible row. */
            background:
              filtered.length > VISIBLE_ROWS[view]
                ? "linear-gradient(to bottom, var(--bg-0) 0%, transparent 30px), linear-gradient(to top, var(--bg-0) 0%, transparent 30px) bottom"
                : undefined,
            backgroundRepeat: "no-repeat",
            backgroundSize: "100% 30px",
            backgroundAttachment: "local, local",
          }}
        >
          {filtered.length === 0 ? (
            <div
              style={{
                padding: 16,
                color: "var(--txt-3)",
                fontSize: 13,
                textAlign: "center",
              }}
            >
              No episode matches “{filter}”.
            </div>
          ) : view === "grid" ? (
            <GridView
              eps={filtered}
              progress={progress}
              info={info}
              lang={lang}
              activeAnimeId={activeSeasonId}
              otherSeason={activeSeasonId !== info.id}
              scrollTop={scrollTop}
              maxHeight={maxHeight}
            />
          ) : view === "compact" ? (
            <CompactList
              eps={filtered}
              progress={progress}
              info={info}
              lang={lang}
              activeAnimeId={activeSeasonId}
              otherSeason={activeSeasonId !== info.id}
              scrollTop={scrollTop}
              maxHeight={maxHeight}
            />
          ) : (
            <DetailedList
              eps={filtered}
              progress={progress}
              info={info}
              imagePool={imagePool}
              lang={lang}
              activeAnimeId={activeSeasonId}
              otherSeason={activeSeasonId !== info.id}
              scrollTop={scrollTop}
              maxHeight={maxHeight}
            />
          )}
        </div>
        <ScrollGrip target={scrollBoxRef} />
        </>
      )}
      </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* View modes                                                         */
/* ------------------------------------------------------------------ */

/** La langue ou s'ouvre un episode, et sa vraie duree dans cette langue. */
type LangueEp = { vf: (n: number) => boolean; minutes: (n: number) => number | null | undefined };

type ListProps = {
  eps: EpisodeRow[];
  progress: number;
  info: AniListInfoTypes;
  /** Landscape art to vary episode thumbs with, built once by <Episodes>.
   *  Only DetailedList renders thumbs, so compact/grid leave it unset. */
  imagePool?: string[];
  lang: LangueEp;
  /** Forwarded to watchHref so episode links go to the active season's
   *  AniList id rather than the page's own id. */
  activeAnimeId: number;
  /** True when the user picked a different season than the page's own
   *  in the season switcher. */
  otherSeason: boolean;
  /** Live scroll offset of the shared scroll container + its viewport height —
   *  the two inputs the windowing needs to pick which rows to render. */
  scrollTop: number;
  maxHeight: number;
};

function watchHref(
  info: AniListInfoTypes,
  ep: EpisodeRow,
  /** When set, navigate to the watch page for this AniList id rather
   *  than info.id — used by the season switcher so clicking an episode
   *  of S2 from the S1 info page sends the user to the right player. */
  overrideAnimeId?: number
) {
  const id = ep.reel?.id ?? overrideAnimeId ?? info.id;
  // Second path segment is now the human-readable anime slug (was "megaplay").
  // It's cosmetic for routing; the watch page re-canonicalizes it from the
  // loaded metadata, so when an override season is picked the slug self-heals
  // to that season's title on arrival. Falls back to "watch" when unresolved.
  const slug = slugifyTitle(info?.title) || "watch";
  return `/en/anime/watch/${id}/${slug}?id=${ep.id}&num=${ep.reel?.num ?? ep.number}`;
}

function classifyEp(
  info: AniListInfoTypes,
  ep: EpisodeRow,
  progress: number,
  /** When true, we're viewing another season than the page's own —
   *  `progress` and `info.nextAiringEpisode` belong to the page's
   *  anime, not the season being shown, so we suppress the watched
   *  / current / locked badges to avoid lying to the user. */
  otherSeason: boolean = false,
  activeAnimeId?: number,
) {
  if (ep.reel) {
    // Saison reunie : chaque ligne suit la progression de SA fiche. « A suivre » est la
    // premiere pas vue apres une vue (ou la toute premiere).
    const vuReel = (r: Reel) => (r.id === info.id ? progress : peekLocalEntry(r.id)?.progress ?? 0) >= r.num;
    const vu = vuReel(ep.reel);
    if (otherSeason) return { watched: false, current: false, locked: false, vu };
    const avant = ep.reel.num > 1 ? { id: ep.reel.id, num: ep.reel.num - 1 } : voisinAilleurs(ep.reel.id, ep.reel.num, -1);
    return { watched: vu, current: !vu && (!avant || vuReel(avant)), locked: false, vu };
  }
  if (otherSeason) {
    // `vu` ne sert qu'aux spoilers : la liste de l'appareil connait aussi les autres saisons.
    return { watched: false, current: false, locked: false, vu: (peekLocalEntry(activeAnimeId ?? 0)?.progress ?? 0) >= ep.number };
  }
  const watched = progress >= ep.number;
  const current = progress === ep.number - 1;
  /* Comme la page de lecture (components/watch/secondary/episodeLists) : un
     episode qu'un lecteur a DEJA n'attend pas la date AniList — Steel Ball
     Run ep 5 se lisait sur la page de lecture et restait « Pas encore sorti »
     ici (21/10/2026 ; c'etait le decalage du 1st STAGE, cf.
     lib/watch/airedAhead.ts). Meme borne : un episode au plus au-dela du
     calendrier. */
  const next = info.nextAiringEpisode?.episode;
  const borne =
    next != null ? Math.max(next, Math.min(airedAhead(info.id), next + 1) + 1) : null;
  const locked = borne != null && ep.number >= borne;
  return { watched, current, locked, vu: watched };
}

/* Season picker.
   - Single-season anime → renders the original info pill (title +
     status + EP count), unchanged behaviour.
   - Multi-season anime → renders a clickable pill that opens a
     dropdown listing every sibling season. Picking one swaps which
     anime id we hit /api/v2/episode for, without leaving the page. */
function SeasonPicker({
  info,
  eps,
  seasonList,
  activeSeasonId,
  activeKind,
  onPickSource,
  onActivate,
  highlight = true,
}: {
  info: AniListInfoTypes;
  eps: EpisodeRow[] | null;
  seasonList: SeasonEntry[];
  activeSeasonId: number;
  activeKind: ActiveSource["kind"];
  onPickSource: (s: ActiveSource) => void;
  /** Re-select the episodes panel without changing the active season. Fired when
   *  the season pill is clicked while a Films / OP-ED tab owns the list, so a
   *  single-season anime (One Piece: no dropdown to pick from) can still return
   *  to its episodes. */
  onActivate: () => void;
  /** True when the season/episodes panel is the one currently displayed. When a
   *  Films / OP-ED tab is active instead we dim the season control so the active
   *  tab reads as selected. */
  highlight?: boolean;
}) {
  const seasonTitlePref = useTitlePref();
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);

  /**
   * The anime of the page, as a row of the menu, when the season list left it
   * out — which happens on a film page whose film is a franchise bonus (Ghost
   * in the Shell 1995, Phantom Rouge): the list then holds the OTHER works, and
   * the thing you are actually looking at is missing from its own picker.
   *
   * With it there, a page that used to offer one destination offers two, and
   * the pill becomes a real dropdown instead of a link that only ever went one
   * way. Coming BACK was what you could not do before.
   */
  const list = useMemo<SeasonEntry[]>(() => {
    if (seasonList.some((s) => s.id === info.id)) return seasonList;
    const self: SeasonEntry = {
      id: info.id,
      number: 0,
      label: pickTitle(info.title, seasonTitlePref),
      year: info.seasonYear ?? info.startDate?.year ?? null,
      episodes: info.episodes ?? null,
      format: info.format ?? null,
      status: info.status ?? null,
      title: info.title as any,
      coverImage: info.coverImage as any,
      variants: null,
    };
    // In the chronology, like every other row — a film that opens the franchise
    // has to read as coming first.
    return [...seasonList, self].sort(
      (a, b) => (a.year ?? Infinity) - (b.year ?? Infinity)
    );
  }, [seasonList, info, seasonTitlePref]);

  // Show the picker when there are multiple seasons OR any season also offers a
  // film variant (dual-format: even a single season becomes two menu rows).
  const filmVariantCount = list.reduce(
    (n, s) => n + (s.variants?.length ?? 0),
    0
  );
  const hasMany = list.length + filmVariantCount > 1;
  const active =
    list.find((s) => s.id === activeSeasonId) || null;

  // Redirect case: the menu would hold exactly ONE row and it's a DIFFERENT
  // anime than the one being viewed. Clicking then navigates to that anime's
  // page instead of opening a pointless one-item menu. Rare now that the page's
  // own anime joins the list — it takes a season list that is empty of it AND
  // of everything else.
  const loneRedirectId =
    list.length === 1 && filmVariantCount === 0 && list[0].id !== info.id
      ? list[0].id
      : null;

  // Close on outside click / Escape.
  const touch = useTouchUI();
  useEffect(() => {
    if (!open || touch) return; // le panneau du bas se ferme lui-meme
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClick = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    // capture so we close before the click handler on the trigger
    // re-opens us. Use a microtask to skip the click that opened us.
    setTimeout(() => window.addEventListener("click", onClick), 0);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
    };
  }, [open, touch]);

  // "Season N" is only meaningful when the franchise actually has multiple
  // seasons. For a single-entry franchise (a standalone anime, or a remake we
  // pulled out of its original's timeline like Gundam Origin), show the anime's
  // TITLE instead of a misleading "Season 1".
  const isMultiSeason = seasonList.length > 1;
  // Re-anchored film page (selfIsBonusFilm): the active season is a DIFFERENT
  // anime than the page itself (the franchise SERIES, not this film). Show that
  // series' real TITLE — e.g. on Phantom Rouge's page the pill must read
  // "Hunter x Hunter (2011)", not the film's own title nor a bare "Season 1".
  const headerLabel =
    active && active.id !== info.id
      ? pickTitle(active.title ?? info.title, seasonTitlePref)
      : isMultiSeason && active?.label
        ? active.label
        : pickTitle(info.title, seasonTitlePref);
  const headerSub = active
    ? `${active.year ?? ""}${active.episodes ? ` · ${active.episodes} EP` : ""}`.trim()
    : `${info.status === "RELEASING" ? t("status.airing") : t("list.completed")}${
        info.seasonYear ? ` · ${info.seasonYear}` : ""
      }`;

  // Active = this pill's episode panel is the one currently shown (or its menu
  // is open). Drives the same accent treatment the Films / OP-ED buttons use.
  const isActive = highlight || open;

  const triggerInner = (
    <>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 1,
          minWidth: 0,
        }}
      >
        <span
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: isActive ? "var(--accent)" : "var(--txt-0)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            maxWidth: 240,
          }}
        >
          {headerLabel}
        </span>
        <span style={{ fontSize: 10.5, color: "var(--txt-3)" }}>
          {headerSub}
        </span>
      </div>
      <span className="mono" style={tStyles.seasonCount}>
        {eps ? `${eps.length}` : "—"}
      </span>
      {(hasMany || loneRedirectId) && (
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          style={{
            color: "var(--txt-3)",
            transform: !loneRedirectId && open ? "rotate(180deg)" : "none",
            transition: "transform 0.15s",
          }}
        >
          {loneRedirectId ? (
            <polyline points="9 18 15 12 9 6" />
          ) : (
            <polyline points="6 9 12 15 18 9" />
          )}
        </svg>
      )}
    </>
  );

  // Same visual treatment as the Films / OP-ED TabButtons so the three read as
  // one set: accent tint + accent border when active, neutral bg-3 + line-2
  // otherwise. (No more 0.7 opacity dimming — that made ONE PIECE look "off"
  // next to the full-opacity Films / OP-ED buttons.)
  const triggerStyle: CSSProperties = {
    ...tStyles.seasonTab,
    background: isActive ? "var(--accent-soft)" : "var(--bg-3)",
    borderColor: isActive ? "var(--accent)" : "var(--line-2)",
    // Clickable when it opens a menu, redirects, OR can return from a Films /
    // OP-ED panel back to its own episode list (single-season case).
    cursor: hasMany || loneRedirectId || !highlight ? "pointer" : "default",
    textDecoration: "none",
  };

  const rows = open || touch ? (
    <>
          {list.map((s) => {
            const films = s.variants ?? [];
            const grouped = films.length > 0;

            const seasonSub = seasonSubtitle(t, s);

            // Simple case — no films: one flat row per season.
            if (!grouped) {
              const rowActive =
                activeKind === "episodes" && s.id === activeSeasonId;
              return (
                <button
                  key={String(s.id)}
                  type="button"
                  onClick={() => {
                    onPickSource({ kind: "episodes", id: s.id });
                    setOpen(false);
                  }}
                  style={{
                    ...tStyles.seasonMenuItem,
                    background: rowActive ? "var(--accent-soft)" : "transparent",
                    color: rowActive ? "var(--accent)" : "var(--txt-0)",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{seasonName(s.label)}</span>
                    <span style={{ fontSize: 10.5, color: "var(--txt-3)" }}>{seasonSub}</span>
                  </div>
                  {rowActive && (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} style={{ marginLeft: "auto" }}>
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              );
            }

            // Dual-format — the season can be watched as EPISODES or as FILMS.
            // Render a season header, then a "Watch in:" block with two radio
            // options tied by an accent bar. Picking "Films" hands ALL film ids
            // to the panel, which concatenates them into "Film 1", "Film 2", …
            const filmIds = films.map((v) => v.id);
            const filmLabels = films.map((v) =>
              v.index
                ? t("anime.formatFilmNumbered", {
                    n: v.index,
                    defaultValue: `Film ${v.index}`,
                  })
                : t("anime.formatFilm", { defaultValue: "Film" })
            );
            const filmYears = films
              .map((v) => v.year)
              .filter(Boolean) as number[];
            const yearPart = filmYears.length
              ? filmYears.length > 1
                ? `${Math.min(...filmYears)}–${Math.max(...filmYears)}`
                : String(filmYears[0])
              : "";
            const countPart = t("anime.filmCount", {
              count: films.length,
              defaultValue: films.length > 1 ? `${films.length} films` : "1 film",
            });
            const filmSub = [yearPart, countPart].filter(Boolean).join(" · ");

            const epsActive =
              activeKind === "episodes" && s.id === activeSeasonId;
            // Films-active must be PER SEASON, not global: `activeKind==="films"`
            // alone lit up EVERY season's "Films" row (and the first-listed
            // season's films looked selected even when the user picked another
            // season's). In films mode `activeSeasonId` is the first film id of
            // the chosen season, so a season owns the active films only when one
            // of ITS film ids is that active id.
            const filmsActive =
              activeKind === "films" &&
              films.some((v) => v.id === activeSeasonId);

            const radioRow = (
              key: string,
              on: boolean,
              label: ReactNode,
              sub: string,
              onClick: () => void
            ) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  onClick();
                  setOpen(false);
                }}
                style={{
                  ...tStyles.formatItem,
                  background: on ? "var(--accent-soft)" : "transparent",
                }}
              >
                <span
                  style={{
                    ...tStyles.formatDot,
                    borderColor: on ? "var(--accent)" : "var(--txt-3)",
                    background: on ? "var(--accent)" : "transparent",
                    boxShadow: on ? "0 0 0 2px var(--accent-soft)" : "none",
                  }}
                />
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: on ? 600 : 500,
                    color: on ? "var(--accent)" : "var(--txt-0)",
                  }}
                >
                  {label}
                </span>
                <span style={{ fontSize: 10, color: "var(--txt-3)", marginLeft: "auto" }}>
                  {sub}
                </span>
              </button>
            );

            return (
              <div key={`grp-${s.id}`} style={tStyles.seasonGroup}>
                <div style={tStyles.formatSeasonHeader}>{seasonName(s.label)}</div>
                <div style={tStyles.formatWrap}>
                  <div style={tStyles.formatLabel}>
                    {t("anime.watchIn", { defaultValue: "Watch in" })}
                  </div>
                  {radioRow(
                    `${s.id}-eps`,
                    epsActive,
                    t("anime.formatEpisodes", { defaultValue: "Episodes" }),
                    seasonSub,
                    () => onPickSource({ kind: "episodes", id: s.id })
                  )}
                  {radioRow(
                    `${s.id}-films`,
                    filmsActive,
                    t("anime.formatFilmsPlural", {
                      count: films.length,
                      defaultValue: films.length > 1 ? "Films" : "Film",
                    }),
                    filmSub,
                    () =>
                      onPickSource({
                        kind: "films",
                        ids: filmIds,
                        labels: filmLabels,
                      })
                  )}
                </div>
              </div>
            );
          })}
    </>
  ) : null;

  return (
    <div style={{ ...tStyles.seasonTabs, position: "relative" }}>
      {loneRedirectId ? (
        <Link href={infoHref(loneRedirectId, i18n.language)} style={triggerStyle}>
          {triggerInner}
        </Link>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            // A Films / OP-ED tab owns the list right now → clicking the season
            // pill returns to the episode list (its own content). Multi-season
            // anime ALSO open the dropdown so a season can be picked; a
            // single-season anime (One Piece) has no dropdown but must still be
            // able to come back here, which this handles.
            if (!highlight) onActivate();
            if (hasMany) setOpen((o) => !o);
          }}
          style={triggerStyle}
        >
          {triggerInner}
        </button>
      )}

      {hasMany && touch && (
        <Sheet open={open} onClose={() => setOpen(false)} title={t("anime.season")} contentClassName={`${styles.fiche} as-season-sheet px-3 pb-6`}>
          {rows}
        </Sheet>
      )}
      {open && hasMany && !touch && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={tStyles.seasonMenu}
        >
          {rows}
        </div>
      )}
    </div>
  );
}


/* Thumbnail box with multi-tier fallback chain.
   Priority: ep.img → this episode's pick from the image pool →
   info.bannerImage → info.coverImage → gradient.
   Each <img> upgrade is gated on `onError` so a 404/blocked image
   silently moves to the next source instead of leaving a broken icon. */
function EpisodeThumb({
  ep,
  info,
  imagePool,
  current,
  locked,
  vu,
}: {
  ep: EpisodeRow;
  info: AniListInfoTypes;
  imagePool: string[];
  current: boolean;
  locked: boolean;
  vu: boolean;
}) {
  const touch = useTouchUI();
  // Ordered list of URLs to try. Skip duplicates so we don't retry the
  // same broken url twice.
  const sources = useMemo(() => {
    const out: string[] = [];
    const push = (brute: string | null | undefined) => {
      const u = brute && touch ? vignetteEpisode(brute) : brute;
      if (u && !out.includes(u)) out.push(u);
    };
    push(ep.img);
    // Deterministic per-episode pick — what makes rows differ when AniList
    // has no per-episode thumbnail. Banner/cover stay below it as onError
    // rungs, so a dead fanart URL still lands on something.
    push(pickEpisodeImage(imagePool, ep.number));
    push(info.bannerImage);
    push(info.coverImage?.extraLarge);
    push(info.coverImage?.large);
    return out;
  }, [
    touch,
    ep.img,
    ep.number,
    imagePool,
    info.bannerImage,
    info.coverImage?.extraLarge,
    info.coverImage?.large,
  ]);

  const [idx, setIdx] = useState(0);
  const src = sources[idx];
  const cache = useCacheSpoiler();
  /* Une source muette laissait la ligne vide sans jamais echouer : la suivante. */
  const image = useRef<HTMLImageElement>(null);
  const reste = idx < sources.length - 1;
  useEffect(() => {
    if (!touch || !reste) return;
    const t = window.setTimeout(() => {
      if (image.current && !image.current.complete) setIdx((i) => i + 1);
    }, VIGNETTE_MAX_MS);
    return () => window.clearTimeout(t);
  }, [touch, reste, src]);

  return (
    <div style={tStyles.epThumb}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          // Re-key on src so a fresh <img> mounts for each fallback —
          // avoids the previous broken state lingering.
          key={src}
          ref={image}
          src={src}
          alt=""
          style={{
            ...tStyles.epThumbBg,
            objectFit: "cover",
            filter: cache(vu) ? "blur(14px)" : undefined,
          }}
          /* Au doigt, seules les lignes visibles et leurs voisines sont montees : rien a differer. */
          loading={touch ? "eager" : "lazy"}
          decoding="async"
          onError={(e) => {
            /* Pool images come from the fanart CF proxy, which 429s once the
               month's transform quota is spent. onFanartError swaps that URL
               to assets.fanart.tv in place — so when it applies, DON'T bump
               idx: advancing would remount a fresh <img> (keyed on src) and
               throw the recovery away. Only skip to the next source when
               there's no origin URL to fall back to. */
            if (originalFanartUrl(e.currentTarget.src)) {
              onFanartError(e);
              return;
            }
            setIdx((i) => i + 1);
          }}
        />
      ) : (
        /* All sources exhausted (or none) — show the deterministic
           hue gradient so each tile still has a distinct colour. */
        <div
          style={{
            ...tStyles.epThumbBg,
            background: `linear-gradient(135deg, hsl(${
              (ep.number * 30) % 360
            }, 30%, 18%), hsl(${(ep.number * 30 + 40) % 360}, 40%, 28%))`,
          }}
        />
      )}
      <div style={tStyles.epThumbScrim} />
      <span className="mono" style={tStyles.epThumbN}>
        {String(ep.number).padStart(2, "0")}
      </span>
      {current && (
        <div style={tStyles.epPlayOverlay}>
          <div style={tStyles.epPlayBtn}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
              <polygon points="5 3 19 12 5 21" />
            </svg>
          </div>
        </div>
      )}
      {locked && (
        <div style={tStyles.epLockOverlay}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15 14" />
          </svg>
        </div>
      )}
    </div>
  );
}

/* DETAILED — original card-with-thumb-and-meta row. Windowed: only the visible
   rows are rendered (thumb row ≈ 90px + 8px gap = 98px per row). */
const DETAILED_ROW = 98;
/* Exportees : les explications des parametres montrent les vraies listes (components/settings/aides). */
export function DetailedList({
  eps,
  progress,
  info,
  imagePool = [],
  lang,
  activeAnimeId,
  otherSeason,
  scrollTop,
  maxHeight,
}: ListProps) {
  const { t, i18n } = useTranslation();
  const cache = useCacheSpoiler();
  const { start, end, padTop, totalHeight } = useWindowedSlice(
    scrollTop,
    eps.length,
    DETAILED_ROW,
    maxHeight,
  );
  return (
    <div style={{ height: totalHeight, position: "relative" }}>
      <div style={{ ...tStyles.epList, position: "absolute", top: padTop, left: 0, right: 0 }}>
        {eps.slice(start, end).map((ep) => {
          const { watched, current, locked, vu } = classifyEp(info, ep, progress, otherSeason, activeAnimeId);
          const duree = lang.minutes(ep.number) || ep.duration;
          return (
            <Link
              key={ep.number}
              href={locked ? "#" : watchHref(info, ep, activeAnimeId)}
              className="as-ep-row"
              style={{
                ...tStyles.epRow,
                height: DETAILED_ROW - 8, // fixed so windowing math stays exact
                boxSizing: "border-box",
                opacity: locked ? 0.55 : 1,
                borderColor: current ? "color-mix(in srgb, var(--accent) 40%, transparent)" : "var(--line)",
                background: current
                  ? "linear-gradient(90deg, color-mix(in srgb, var(--accent) 6%, transparent), var(--bg-2-solid, var(--bg-2)))"
                  : "var(--bg-2)",
                textDecoration: "none",
                color: "inherit",
                pointerEvents: locked ? "none" : "auto",
              }}
            >
              <EpisodeThumb
                ep={ep}
                info={info}
                imagePool={imagePool}
                current={current}
                locked={locked}
                vu={vu}
              />
              <div style={tStyles.epInfo}>
                <div style={tStyles.epHead}>
                  <span className="mono" style={tStyles.epNum}>
                    EP {String(ep.number).padStart(2, "0")}
                  </span>
                  {watched && <span style={tStyles.watchedTag}>✓ {t("anime.watched")}</span>}
                  {current && <span style={tStyles.currentTag}>● {t("anime.upNext")}</span>}
                  <KindTag kind={ep.kind} />
                </div>
                <div style={tStyles.epTitle}>{epTitle(ep, cache(vu))}</div>
                <div className="as-ep-meta" style={tStyles.epMeta}>
                  {duree && <span>{duree} min</span>}
                  {duree && <span style={tStyles.dotSep} />}
                  <span>{t(lang.vf(ep.number) ? "anime.epVf" : "anime.epSub")}</span>
                  {ep.aired && <span style={tStyles.dotSep} />}
                  {ep.aired && <span>{formatAired(ep.aired, i18n.language)}</span>}
                </div>
              </div>
              <span className={locked ? undefined : "as-ep-play"} style={{ ...tStyles.epPlay, pointerEvents: "none" }}>
                {locked ? t("anime.notReleased") : current ? t("anime.resume") : watched ? t("anime.replay") : t("anime.play")}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* COMPACT — small single-line rows: [number] title  ✓/●  Play. Windowed:
   ~42px row + 4px gap = 46px per row. */
const COMPACT_ROW = 46;
export function CompactList({
  eps,
  progress,
  info,
  activeAnimeId,
  otherSeason,
  scrollTop,
  maxHeight,
}: ListProps) {
  const cache = useCacheSpoiler();
  const { start, end, padTop, totalHeight } = useWindowedSlice(
    scrollTop,
    eps.length,
    COMPACT_ROW,
    maxHeight,
  );
  return (
    <div style={{ height: totalHeight, position: "relative" }}>
      <div style={{ ...tStyles.compactList, position: "absolute", top: padTop, left: 0, right: 0 }}>
        {eps.slice(start, end).map((ep) => {
        const { watched, current, locked, vu } = classifyEp(info, ep, progress, otherSeason, activeAnimeId);
        return (
          <Link
            key={ep.number}
            href={locked ? "#" : watchHref(info, ep, activeAnimeId)}
            style={{
              ...tStyles.compactRow,
              height: COMPACT_ROW - 4,
              minHeight: 0,
              boxSizing: "border-box",
              opacity: locked ? 0.55 : 1,
              borderColor: current ? "color-mix(in srgb, var(--accent) 40%, transparent)" : "var(--line)",
              background: current
                ? "linear-gradient(90deg, color-mix(in srgb, var(--accent) 6%, transparent), var(--bg-2-solid, var(--bg-2)))"
                : "var(--bg-2)",
              pointerEvents: locked ? "none" : "auto",
            }}
          >
            <span className="mono" style={tStyles.compactNum}>
              {String(ep.number).padStart(2, "0")}
            </span>
            <span style={tStyles.compactTitle} title={epTitle(ep, cache(vu))}>
              {epTitle(ep, cache(vu))}
            </span>
            <KindTag kind={ep.kind} />
            {watched && <span style={tStyles.compactBadge}>✓</span>}
            {current && (
              <span style={{ ...tStyles.compactBadge, color: "var(--accent)" }}>
                ●
              </span>
            )}
            {locked && (
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                style={{ color: "var(--txt-3)" }}
              >
                <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15 14" />
              </svg>
            )}
          </Link>
        );
      })}
      </div>
    </div>
  );
}

/* GRID — number-only tiles, useful for One Piece-sized series. Windowed by
   rows: tiles are ~56px min with 6px gap and auto-fill columns. We can't know
   the column count without measuring, so we assume a conservative fixed tile
   pitch and pack `GRID_PER_ROW` tiles per virtual row; overscan hides the small
   inaccuracy. */
const GRID_TILE = 56 + 6; // tile min-width + gap
function GridView({
  eps,
  progress,
  info,
  activeAnimeId,
  otherSeason,
  scrollTop,
  maxHeight,
}: ListProps) {
  const { t } = useTranslation();
  const cache = useCacheSpoiler();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [perRow, setPerRow] = useState(8);
  // Measure how many tiles fit per row from the actual container width so the
  // windowing rows line up with the CSS grid's auto-fill columns.
  useEffect(() => {
    const measure = () => {
      const w = wrapRef.current?.clientWidth ?? 0;
      if (w > 0) setPerRow(Math.max(1, Math.floor(w / GRID_TILE)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const { start, end, padTop, totalHeight } = useWindowedSlice(
    scrollTop,
    eps.length,
    GRID_TILE,
    maxHeight,
    perRow,
    2,
  );
  return (
    <div ref={wrapRef} style={{ height: totalHeight, position: "relative" }}>
      <div style={{ ...tStyles.gridWrap, position: "absolute", top: padTop, left: 0, right: 0 }}>
      {eps.slice(start, end).map((ep) => {
        const { watched, current, locked, vu } = classifyEp(info, ep, progress, otherSeason, activeAnimeId);
        return (
          <Link
            key={ep.number}
            href={locked ? "#" : watchHref(info, ep, activeAnimeId)}
            style={{
              ...tStyles.gridTile,
              opacity: locked ? 0.55 : 1,
              borderColor: current
                ? "var(--accent)"
                : watched
                ? "rgba(45,212,122,0.3)"
                : ep.kind === "filler"
                ? "rgba(240,180,41,0.45)"
                : "var(--line)",
              // Filler / recap tiles: dashed, so a filler arc reads as a block.
              borderStyle: ep.kind ? "dashed" : undefined,
              background: current
                ? "var(--accent-soft)"
                : watched
                ? "rgba(45,212,122,0.06)"
                : "var(--bg-2)",
              color: current
                ? "var(--accent)"
                : watched
                ? "#2dd47a"
                : "var(--txt-0)",
              pointerEvents: locked ? "none" : "auto",
            }}
            title={
              epTitle(ep, cache(vu)) +
              (ep.kind ? ` · ${t(ep.kind === "filler" ? "anime.epFiller" : "anime.epRecap")}` : "")
            }
          >
            {ep.number}
          </Link>
        );
      })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small components                                                   */
/* ------------------------------------------------------------------ */

/* Tab button for Films / OP-ED — same pill shape as the season control, but a
   toggle that swaps the whole list panel. Reads as selected (accent border)
   when its panel is active. */
function TabButton({
  active,
  onClick,
  label,
  sub,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  sub: string;
  count: number;
}) {
  return (
    <div style={{ ...tStyles.seasonTabs }}>
      <button
        type="button"
        onClick={onClick}
        style={{
          ...tStyles.seasonTab,
          background: active ? "var(--accent-soft)" : "var(--bg-3)",
          borderColor: active ? "var(--accent)" : "var(--line-2)",
          cursor: "pointer",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 1,
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: active ? "var(--accent)" : "var(--txt-0)",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </span>
          <span style={{ fontSize: 10.5, color: "var(--txt-3)" }}>{sub}</span>
        </div>
        <span className="mono" style={tStyles.seasonCount}>
          {count}
        </span>
      </button>
    </div>
  );
}

/* ViewBtn (one button per view, highlighted when active) lived here. The
   switch is a single cycling button now, so nothing is left to highlight. */

function SkeletonList() {
  return (
    <div style={tStyles.epList}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          style={{
            ...tStyles.epRow,
            borderColor: "var(--line)",
            background: "var(--bg-2)",
          }}
        >
          <div
            style={{
              ...tStyles.epThumb,
              background: "var(--bg-3)",
            }}
          />
          <div style={{ ...tStyles.epInfo, gap: 8 }}>
            <div style={{ width: 80, height: 11, background: "var(--bg-3)", borderRadius: 4 }} />
            <div style={{ width: "60%", height: 14, background: "var(--bg-3)", borderRadius: 4 }} />
            <div style={{ width: 120, height: 11, background: "var(--bg-3)", borderRadius: 4 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Styles                                                             */
/* ------------------------------------------------------------------ */

const tStyles: Record<string, CSSProperties> = {
  seasonRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
    flexWrap: "wrap",
  },
  /* Season + Films dropdowns stay glued together on the left; space-between on
     the row then pushes only the action cluster to the far right. */
  pickerGroup: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  /* Cover thumbnail in a Films dropdown row. */
  filmCover: {
    width: 34,
    height: 48,
    borderRadius: 4,
    overflow: "hidden",
    background: "var(--bg-2)",
    flexShrink: 0,
  },
  /* Transparent layout wrapper — each pill carries its own bg + border (see
     seasonTab), so the wrapper must NOT add a second frame around every button
     (that "box-in-a-box" look was what made the three pills read as mismatched). */
  seasonTabs: {
    display: "flex",
  },
  seasonTab: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 12px",
    minHeight: 46,
    boxSizing: "border-box",
    border: "1px solid",
    borderRadius: 9,
    transition: "all 0.15s",
  },
  seasonCount: {
    fontSize: 10,
    color: "var(--txt-3)",
    letterSpacing: "0.05em",
    padding: "2px 6px",
    background: "var(--bg-0)",
    borderRadius: 4,
  },
  seasonMenu: {
    position: "absolute",
    top: "calc(100% + 6px)",
    left: 0,
    minWidth: 260,
    maxHeight: 320,
    overflowY: "auto",
    padding: 6,
    background: "var(--bg-2)",
    border: "1px solid var(--line-2)",
    borderRadius: 10,
    boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
    zIndex: 20,
    display: "flex",
    flexDirection: "column",
    gap: 2,
  },
  seasonMenuItem: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "9px 10px",
    border: "none",
    borderRadius: 7,
    textAlign: "left",
    cursor: "pointer",
    fontFamily: "inherit",
    width: "100%",
    background: "transparent",
  },
  // Dual-format: a season watchable as Episodes OR Films. The two format
  // options sit under a "Watch in" label, tied to the season by an accent bar,
  // so they read as one mutually-exclusive choice (not additive content).
  seasonGroup: {
    display: "flex",
    flexDirection: "column",
    borderRadius: 7,
  },
  formatSeasonHeader: {
    fontSize: 12.5,
    fontWeight: 600,
    color: "var(--txt-0)",
    padding: "9px 10px 2px",
  },
  formatWrap: {
    display: "flex",
    flexDirection: "column",
    borderLeft: "2px solid var(--accent)",
    margin: "0 10px 4px 16px",
    paddingLeft: 2,
  },
  formatLabel: {
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--txt-3)",
    padding: "4px 8px 2px",
  },
  formatItem: {
    display: "flex",
    alignItems: "center",
    gap: 9,
    padding: "7px 8px",
    border: "none",
    borderRadius: 6,
    textAlign: "left",
    cursor: "pointer",
    fontFamily: "inherit",
    width: "100%",
    background: "transparent",
  },
  formatDot: {
    width: 9,
    height: 9,
    borderRadius: "50%",
    border: "1.5px solid var(--txt-3)",
    flex: "none",
  },
  epActions: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "6px 10px",
    background: "var(--bg-2)",
    border: "1px solid var(--line)",
    borderRadius: 8,
    minWidth: 180,
  },
  searchInput: {
    flex: 1,
    background: "transparent",
    border: "none",
    outline: "none",
    color: "var(--txt-0)",
    fontSize: 12,
    fontFamily: "inherit",
    minWidth: 0,
  },
  smallBtn: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "8px 12px",
    fontSize: 12,
    color: "var(--txt-1)",
    background: "var(--bg-2)",
    border: "1px solid var(--line)",
    borderRadius: 8,
    cursor: "pointer",
  },
  /* viewSwitch (the three-button strip) and viewBtn (one segment of it) lived
     here. The switch is a single cycling button now and carries its own style
     inline, next to the cycle logic it belongs to. */

  /* Detailed view (default) */
  epList: { display: "flex", flexDirection: "column", gap: 8 },
  epRow: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: 10,
    border: "1px solid",
    borderRadius: 10,
    transition: "all 0.15s",
  },
  epThumb: {
    position: "relative",
    width: 124,
    height: 70,
    borderRadius: 7,
    overflow: "hidden",
    flexShrink: 0,
  },
  epThumbBg: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
  },
  epThumbScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "55%",
    background:
      "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.7) 100%)",
    pointerEvents: "none",
  },
  epThumbN: {
    position: "absolute",
    bottom: 6,
    left: 8,
    fontSize: 16,
    fontWeight: 700,
    color: "rgba(255,255,255,0.85)",
  },
  epPlayOverlay: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    background: "rgba(0,0,0,0.4)",
  },
  epPlayBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    background: "color-mix(in srgb, var(--accent) 90%, transparent)",
    display: "grid",
    placeItems: "center",
    paddingLeft: 2,
  },
  epLockOverlay: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    background: "rgba(0,0,0,0.5)",
    color: "var(--txt-3)",
  },
  epInfo: { flex: 1, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 },
  epHead: { display: "flex", alignItems: "center", gap: 8 },
  epNum: { fontSize: 10.5, color: "var(--txt-3)", letterSpacing: "0.08em" },
  watchedTag: {
    fontSize: 9.5,
    fontWeight: 600,
    color: "#2dd47a",
    padding: "2px 6px",
    background: "rgba(45,212,122,0.1)",
    borderRadius: 3,
    letterSpacing: "0.04em",
  },
  fillerTag: {
    fontSize: 9.5,
    fontWeight: 600,
    color: "#f0b429",
    padding: "2px 6px",
    background: "rgba(240,180,41,0.12)",
    borderRadius: 3,
    letterSpacing: "0.04em",
    flexShrink: 0,
  },
  recapTag: {
    fontSize: 9.5,
    fontWeight: 600,
    color: "var(--txt-2)",
    padding: "2px 6px",
    background: "rgba(150,160,180,0.14)",
    borderRadius: 3,
    letterSpacing: "0.04em",
    flexShrink: 0,
  },
  currentTag: {
    fontSize: 9.5,
    fontWeight: 600,
    color: "var(--accent)",
    padding: "2px 6px",
    background: "var(--accent-soft)",
    borderRadius: 3,
    letterSpacing: "0.04em",
  },
  epTitle: {
    fontSize: 14,
    fontWeight: 600,
    color: "var(--txt-0)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  epMeta: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 11.5,
    color: "var(--txt-3)",
  },
  dotSep: { width: 3, height: 3, borderRadius: 2, background: "var(--txt-3)" },
  epPlay: {
    padding: "8px 16px",
    background: "var(--bg-3)",
    border: "1px solid var(--line-2)",
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 600,
    color: "var(--txt-0)",
  },

  /* Compact view */
  compactList: { display: "flex", flexDirection: "column", gap: 4 },
  compactRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 12px",
    border: "1px solid",
    borderRadius: 8,
    textDecoration: "none",
    color: "var(--txt-0)",
    minHeight: 40,
    transition: "background 0.12s",
  },
  compactNum: {
    fontSize: 11,
    color: "var(--txt-3)",
    letterSpacing: "0.08em",
    width: 28,
    flexShrink: 0,
    textAlign: "right",
  },
  compactTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: 500,
    color: "var(--txt-0)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  compactBadge: {
    fontSize: 12,
    fontWeight: 600,
    color: "#2dd47a",
    flexShrink: 0,
  },

  /* Grid view */
  gridWrap: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(56px, 1fr))",
    gap: 6,
  },
  gridTile: {
    display: "grid",
    placeItems: "center",
    aspectRatio: "1/1",
    border: "1px solid",
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 600,
    textDecoration: "none",
    transition: "all 0.12s",
    cursor: "pointer",
  },
};
