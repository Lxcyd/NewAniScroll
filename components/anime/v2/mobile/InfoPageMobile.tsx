/**
 * Mobile layout for the anime info page.
 *
 * Visual reference: the standalone mockup shipped as
 * `mobile.jsx + Anime Info Mobile.html`. We keep the same vocabulary
 * (MTopBar / MHero / MTabs / MOverview / MEpisodes / MCharacters /
 * MArtworks / MRecs) but wire every section to the real props the
 * desktop `InfoPage` already receives — no separate fetch / store.
 *
 * Components are dense by design — they're all single-purpose
 * presentational pieces with no shared state beyond the parent's
 * `tab` toggle. Splitting into per-file modules would just add
 * import noise.
 */
import Link from "next/link";
import { loadTagDescriptions, tagDescription, useTagDescriptions } from "@/lib/anime/tagDescriptions";
import { useEffect, useMemo, useRef, useState } from "react";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import {
  FanartsMeta,
  SeasonInfo,
  TitleImage,
  formatAiredRange,
  LIST_COLORS,
  prettyFormat,
  prettySource,
  prettySeason,
  stripHtml,
  compactNumber,
  statusLabel as statusLabelI18n,
  STATUS_TO_LIST,
  listLabel,
  countryLabel,
  malDetails,
} from "../helpers";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { genreLabel } from "@/lib/i18n/genreLabel";
import { useTrailerBlocked } from "@/lib/preview/useTrailerBlocked";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { translateTag } from "@/lib/i18n/animeTags";
import { hexToCssFilter } from "@/lib/color/hexToCssFilter";
import { useEdgeFade } from "@/lib/ui/edgeFade";
import { useNavBackdrop } from "@/lib/color/navContrast";
import { useFanartSrc, fanartSrcNow, onFanartError } from "@/lib/images/fanartFallback";
import type { SeasonEntry } from "@/lib/anilist/seasonChain";
import type { FilmVariant } from "@/lib/anilist/resolveSeason";
import {
  CharactersTab,
  Episodes,
  Artworks,
  ScoresTab,
  preloadTabBodies,
} from "../lazyTabs";
import QueueButton from "../QueueButton";
import dynamic from "next/dynamic";
import { previewAnchor } from "@/lib/preview/anchor";
/* Le graphe (et dagre) dans son propre chunk : il ne dessine rien avant le
   montage, inutile de le mettre dans le premier chargement de la page. */
const AfficheEnGrand = dynamic(() => import("@/components/mobile/AfficheEnGrand"), { ssr: false });
const RelationsGraph = dynamic(() => import("../RelationsGraph"), { ssr: false });
import { cardSrcSet, coverUrl } from "@/lib/images/cover";
import { youtubeTrailerId } from "@/lib/preview/trailerId";
import { useLangues } from "@/lib/watch/useLangues";
import TrailerTile from "@/components/anime/v2/TrailerTile";
import tokenStyles from "../styles.module.css";
import { replaceUrlPreservingState } from "@/lib/navigation/replaceUrl";
import { watchCta, warmWatchPath, formatNextEpCourt } from "@/lib/anime/watchCta";
import { notify } from "@/lib/notifications/noticeStore";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import { useRouter } from "next/router";

/** Les titres de section sont ecrits en capitales dans les traductions (PC). */
const titre = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** Place a garder au-dessus du contenu des onglets : leur barre et l'encoche. */
function placeOnglets(body: HTMLElement) {
  const bar = body.previousElementSibling as HTMLElement | null;
  return (bar?.offsetHeight ?? 0) + (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
}

type Props = {
  info: AniListInfoTypes;
  /** Fanart COUNTS only — the rows are fetched by whichever tab body needs
   *  them, i.e. on click. See FanartsMeta. */
  fanartsMeta: FanartsMeta | null;
  initialTitleImage: TitleImage | null;
  seasonInfo: SeasonInfo;
  seasonList: SeasonEntry[];
  bonusFilms?: FilmVariant[];
  statusLabel: string | null;
  statusResolved?: boolean;
  fav: boolean;
  progress: number;
  watchUrl?: string;
  onOpenListEditor: () => void;
  onToggleFav: () => void;
};

type TabId = "overview" | "episodes" | "scores" | "characters" | "artworks";
const VALID_TABS: TabId[] = ["overview", "episodes", "scores", "characters", "artworks"];

export default function InfoPageMobile({
  info,
  fanartsMeta,
  initialTitleImage,
  seasonInfo,
  seasonList,
  bonusFilms,
  statusLabel,
  statusResolved = true,
  fav,
  progress,
  watchUrl,
  onOpenListEditor,
  onToggleFav,
}: Props) {
  const titlePref = useTitlePref();
  const title = pickTitle(info.title, titlePref) || "Anime";
  const [tab, setTabState] = useState<TabId>("overview");
  const scrollRef = useRef<HTMLDivElement>(null);

  /* L'onglet suit l'URL, comme sur PC (Tabs.tsx) : `#episodes` partage ouvre
     les episodes, recharger garde l'onglet, precedent/suivant aussi. Lu apres
     le montage (le serveur n'a pas le hash). */
  useEffect(() => {
    const sync = () => {
      // Gardee sous une autre fiche : l'adresse n'est pas la sienne.
      if (scrollRef.current?.closest("[data-gardee]")) return;
      const h = window.location.hash.replace(/^#/, "") as TabId;
      setTabState(VALID_TABS.includes(h) ? h : "overview");
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [info.id]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const setTab = (next: TabId) => {
    if (next === tab) return;
    setTabState(next);
    // Plus bas que les onglets : on y remonte, le nouveau commence en haut.
    const body = bodyRef.current;
    if (body) {
      const top = body.getBoundingClientRect().top + window.scrollY - placeOnglets(body);
      if (window.scrollY > top) window.scrollTo({ top, behavior: "instant" as ScrollBehavior });
    }
    const hash = next === "overview" ? "" : `#${next}`;
    replaceUrlPreservingState(window.location.pathname + window.location.search + hash);
  };

  useSwipeTabs(bodyRef, VALID_TABS, tab, setTab);

  /* `characters` is stripped from the SSR payload; the SSR ships this count
     instead so the badge is right without the rows. */
  const charCount =
    ((info as any).charactersCount as number | undefined) ??
    (info.characters?.edges?.length as number | undefined) ??
    0;
  // Real loaded count reported by <Episodes>; falls back to AniList metadata /
  // aired-so-far before the tab has loaded.
  const [loadedEpCount, setLoadedEpCount] = useState<number | null>(null);
  useEffect(() => setLoadedEpCount(null), [info.id]);
  // Corps d'onglets en chunks separes (../lazyTabs) : precharges au repos.
  useEffect(() => preloadTabBodies(), []);
  const epCount =
    loadedEpCount ??
    info.episodes ??
    (info.nextAiringEpisode?.episode ? info.nextAiringEpisode.episode - 1 : 0);
  const artCount = fanartsMeta?.total || 0;

  return (
    /* `styles.fiche` : les variables de couleur du design (--accent, --line,
       --bg-2…). Les corps d'onglets partages avec le PC (Episodes, ScoresTab,
       CharactersTab, Artworks, RelationsGraph) les lisent, et sans elles leurs
       bordures tombaient sur currentColor (blanc) et leurs fonds a rien. */
    <div className={`as-bleed ${tokenStyles.fiche}`} style={S.root}>
      {/* No mobile top bar here: the shared <Navbar> (z-[9999]) already
          renders the logo / nav / avatar across the top on this page, so a
          second sticky bar only poked its back button out from behind the
          navbar logo. The shared navbar's logo is the home affordance and
          the browser/OS provides back, so the redundant bar is dropped. */}
      <div ref={scrollRef} className="as-coupe-bord" style={S.scroller}>
        <MBanniere info={info} />
        {/* Positionne, sans z-index : peint par-dessus la banniere, sans devenir
            un plan a part (les menus de la bande-annonce y resteraient pris). */}
        <div style={{ position: "relative", marginTop: `calc(-1 * ${HAUT_BANNIERE})` }}>
        <MHero
          info={info}
          title={title}
          titleImage={initialTitleImage}
          seasonInfo={seasonInfo}
          progress={progress}
          watchUrl={watchUrl}
          statusLabel={statusLabel}
          statusResolved={statusResolved}
          fav={fav}
          onOpenListEditor={onOpenListEditor}
          onToggleFav={onToggleFav}
        />
        <MTabs
          tab={tab}
          setTab={setTab}
          counts={{
            episodes: epCount,
            characters: charCount,
            artworks: artCount,
          }}
        />
        {/* Assez haut pour que changer d'onglet ne fasse pas remonter la page. */}
        <div ref={bodyRef} style={{ minHeight: "calc(100dvh - 180px)" }}>
        {tab === "overview" && <MOverview info={info} seasonList={seasonList} />}
        {tab === "episodes" && (
          <div style={S.tabBox}>
            <Episodes
              info={info}
              progress={progress}
              seasonList={seasonList}
              bonusFilms={bonusFilms}
              onEpisodeCount={setLoadedEpCount}
            />
          </div>
        )}
        {tab === "scores" && (
          <div style={S.tabBox}>
            <ScoresTab info={info} seasonList={seasonList} />
          </div>
        )}
        {tab === "characters" && (
          <div style={S.tabBox}>
            <CharactersTab info={info} />
          </div>
        )}
        {tab === "artworks" && (
          <div style={S.tabBox}>
            <Artworks
              animeId={info.id}
              coverFallback={
                info.coverImage?.extraLarge ||
                info.coverImage?.large ||
                null
              }
              bannerFallback={info.bannerImage || null}
            />
          </div>
        )}
        </div>
        <MRecs info={info} />
        <div style={{ height: 40 }} />
        </div>
      </div>
    </div>
  );
}

const HAUT_BANNIERE = "calc(260px + var(--as-nav-extra))";

/**
 * La banniere ne bouge pas : le contenu passe dessus et elle s'assombrit, comme
 * sur PC (24/12/2026, Luc). `sticky` tient sur tous les iPhone ; le voile est
 * calcule ici.
 */
function MBanniere({ info }: { info: AniListInfoTypes }) {
  const banner = info.bannerImage || info.coverImage?.extraLarge;
  // The shared <Navbar> floats over the top of this banner with white chrome —
  // let it flip to dark when the artwork is light (lib/color/navContrast).
  useNavBackdrop(banner);
  const voile = useRef<HTMLDivElement>(null);
  /* Toujours calcule, jamais laisse au CSS (24/12/2026, Luc : « il ne doit pas se
     casser ») : `animation-timeline` se perdait quand la page changeait de hauteur
     (une autre section) ou de defilement sans geste. Au retour d'une page gardee,
     la fiche envoie elle-meme un `scroll` (components/fiche/FicheSheet). */
  useEffect(() => {
    const el = voile.current;
    if (!el) return;
    let image = 0;
    let vu = -1;
    const suit = () => {
      image = 0;
      // Une fiche gardee sous une autre garde son ombre.
      if (el.closest("[data-gardee], [data-pulled]")) return;
      const y = Math.max(0, window.scrollY);
      const o = Math.round((y < 190 ? (y / 190) * 0.88 : Math.min(1, 0.88 + (y - 190) / 1080)) * 1000) / 1000;
      if (o !== vu) el.style.opacity = String((vu = o));
    };
    const demande = () => (image ||= requestAnimationFrame(suit));
    suit();
    // La page change de hauteur : le navigateur peut ramener le defilement sans le dire.
    const taille = new ResizeObserver(demande);
    taille.observe(document.body);
    const evts = ["scroll", "resize", "pageshow", "touchend", "hashchange"];
    evts.forEach((n) => window.addEventListener(n, demande, { passive: true }));
    return () => {
      taille.disconnect();
      evts.forEach((n) => window.removeEventListener(n, demande));
      cancelAnimationFrame(image);
    };
  }, []);
  return (
    <div className="as-fiche-banniere as-bord-a-bord" style={{ height: HAUT_BANNIERE }} aria-hidden>
      {/* L'image seule, un peu cachee derriere l'heure. Ni decalee, ni recopiee a l'envers
          (essaye le 25/12, refuse par Luc le 26/12/2026). */}
      {banner && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={banner}
          alt=""
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 30%" }}
        />
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          // Long, soft banner-to-page fade (matches the desktop Hero): no
          // hard edge — the image dissolves smoothly all the way into the page
          // background, resolving to bg at the very bottom.
          background:
            "linear-gradient(180deg, rgba(14,14,22,0) 0%, rgba(14,14,22,0.06) 22%, rgba(14,14,22,0.16) 40%, rgba(14,14,22,0.34) 56%, rgba(14,14,22,0.58) 70%, rgba(14,14,22,0.82) 84%, var(--bg-0) 100%)",
        }}
      />
      <div ref={voile} className="as-fiche-voile" />
    </div>
  );
}

/* ─── Hero ────────────────────────────────────────────────── */
function MHero({
  info,
  title,
  titleImage,
  seasonInfo,
  progress,
  watchUrl,
  statusLabel,
  statusResolved = true,
  fav,
  onOpenListEditor,
  onToggleFav,
}: {
  info: AniListInfoTypes;
  title: string;
  titleImage: TitleImage | null;
  seasonInfo: SeasonInfo;
  progress: number;
  watchUrl?: string;
  statusLabel: string | null;
  statusResolved?: boolean;
  fav: boolean;
  onOpenListEditor: () => void;
  onToggleFav: () => void;
}) {
  const { t, i18n } = useTranslation();
  const cover =
    info.coverImage?.extraLarge || info.coverImage?.large;
  /* L'affiche en grand, d'un appui ou en restant appuye. */
  const affiche = useRef<HTMLImageElement>(null);
  const [enGrand, setEnGrand] = useState(false);
  const appuiLong = useRef(0);
  const lache = () => window.clearTimeout(appuiLong.current);
  useEffect(() => () => window.clearTimeout(appuiLong.current), []);
  // Hydration-safe: proxy URL on SSR + first client render, swaps to origin
  // only after mount if the CF quota is flagged exhausted.
  // Appui sur le logo : le suivant, comme sur PC (Hero.tsx). L'image est decodee
  // pendant le fondu, sinon l'ancienne reapparait un instant.
  const queue = titleImage?.kind === "clearart" ? titleImage.queue || [] : [];
  const canCycle = queue.length > 1;
  const [logo, setLogo] = useState({ of: titleImage?.url, i: 0, fading: false });
  const logoAt = logo.of === titleImage?.url ? logo.i : 0;
  const titleImageSrc = useFanartSrc(canCycle ? queue[logoAt] : titleImage?.url);
  const nextLogo = async () => {
    if (logo.fading) return;
    const of = titleImage?.url;
    const i = (logoAt + 1) % queue.length;
    setLogo({ of, i: logoAt, fading: true });
    const img = new Image();
    img.src = fanartSrcNow(queue[i]) as string;
    await Promise.all([new Promise((r) => window.setTimeout(r, 180)), img.decode().catch(() => {})]);
    setLogo({ of, i, fading: false });
  };
  const rating =
    typeof info.averageScore === "number" ? (info.averageScore / 10).toFixed(2) : "—";
  const ratingRank =
    info.rankings?.find((r) => r.type === "RATED" && r.allTime)?.rank ?? null;
  const favourites = (info as any).favourites as number | undefined;
  const genres = (info.genres || []).slice(0, 4);
  const studios = (info.studios?.edges || [])
    .filter((e: any) => e?.isMain)
    .map((e: any) => e.node?.name)
    .filter(Boolean)
    .slice(0, 2);
  // Bouton « Regarder » : meme logique que le PC (lib/anime/watchCta.ts).
  const router = useRouter();
  const cta = watchCta(info, watchUrl, statusLabel, t);
  // Repréchauffé passé 40 s, comme le PC (Hero.tsx).
  const warmed = useRef(0);
  const warm = () => {
    if (Date.now() - warmed.current < 40_000) return;
    warmed.current = Date.now();
    warmWatchPath(info, cta, router);
  };
  // A jour d'une serie en cours : le bouton annonce le prochain episode et sa
  // date (le clic mene au dernier diffuse), date posee apres le montage
  // (fuseau du visiteur), comme le PC.
  const [nextEpDate, setNextEpDate] = useState<string | null>(null);
  const nextEpAt = cta.nextEp?.airingAt;
  useEffect(() => {
    setNextEpDate(nextEpAt ? formatNextEpCourt(nextEpAt, i18n.language) : null);
  }, [nextEpAt, i18n.language]);
  // Episodes, comme le PC (Hero.tsx) : « 7/12 » en cours de diffusion, « 1102+ »
  // pour une serie sans fin connue.
  const sortis = info.nextAiringEpisode?.episode ? Math.max(0, info.nextAiringEpisode.episode - 1) : null;
  const epLabel =
    info.status === "RELEASING" && sortis != null
      ? info.episodes
        ? `${sortis}/${info.episodes}`
        : `${sortis}+`
      : info.episodes
        ? `${info.episodes}`
        : "?";
  /* Le trait entre genres et studio : seulement s'ils sont sur la meme ligne. Il
     garde sa place une fois cache, sinon le retour a la ligne changerait. */
  const puces = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = puces.current;
    const trait = el?.querySelector<HTMLElement>("[data-trait]");
    if (!el || !trait) return;
    const lis = () => {
      const avant = trait.previousElementSibling as HTMLElement;
      const apres = trait.nextElementSibling as HTMLElement;
      trait.style.visibility = Math.abs(avant.offsetTop - apres.offsetTop) < 4 ? "" : "hidden";
    };
    const ro = new ResizeObserver(lis);
    ro.observe(el);
    return () => ro.disconnect();
  }, [info.id, i18n.language, genres.length, studios.length]);
  return (
    <section style={{ position: "relative" }}>
      {/* La place de la banniere : elle est dessous, fixe ; le logo, lui, defile. */}
      <div style={{ position: "relative", height: HAUT_BANNIERE }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 22,
            display: "flex",
            justifyContent: "center",
            padding: "0 24px",
          }}
        >
          {titleImage?.url ? (
            <img
              src={titleImageSrc}
              alt={title}
              /* CF transformation quota exhausted → proxied URL 429s →
                 fall back to the original fanart.tv file. */
              onError={onFanartError}
              onClick={canCycle ? nextLogo : undefined}
              role={canCycle ? "button" : undefined}
              aria-label={canCycle ? t("anime.showNextArtwork") : undefined}
              style={{
                opacity: logo.fading ? 0 : 1,
                transition: "opacity 180ms ease",
                maxHeight: 130,
                maxWidth: "80%",
                objectFit: "contain",
                filter: "drop-shadow(0 12px 32px rgba(0,0,0,0.75))",
              }}
            />
          ) : (
            <h1
              style={{
                fontFamily: "Outfit, sans-serif",
                fontSize: 28,
                fontWeight: 800,
                textAlign: "center",
                margin: 0,
                textShadow: "0 12px 32px rgba(0,0,0,0.75)",
              }}
            >
              {title}
            </h1>
          )}
        </div>
      </div>

      {/* Stats row */}
      <div style={{ padding: "14px 16px 0" }}>
        <div
          style={{
            /* Trois colonnes egales : chaque valeur est centree dans la sienne. */
            display: "grid",
            gridTemplateColumns: "1fr 1px 1fr 1px 1fr",
            alignItems: "center",
          }}
        >
          <Stat
            top={
              <>
                <Star fill="var(--gold)" />
                <span style={{ fontSize: 18, fontWeight: 700, color: "var(--gold)" }}>{rating}</span>
                <span style={{ fontSize: 11, color: "var(--txt-2)" }}>/10</span>
              </>
            }
            label={ratingRank ? t("anime.rated", { rank: ratingRank }) : t("anime.average")}
          />
          <Divider />
          <Stat
            top={
              <>
                <Heart fill="#ff3b5c" />
                <span style={{ fontSize: 17, fontWeight: 700 }}>
                  {compactNumber(favourites ?? null) || "—"}
                </span>
              </>
            }
            label={t("anime.statFavorites").toUpperCase()}
          />
          <Divider />
          <Stat
            top={
              <>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ position: "relative", top: 1, color: "var(--txt-1)" }} aria-hidden>
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m10 9 5 3-5 3z" fill="currentColor" />
                </svg>
                <span style={{ fontSize: 17, fontWeight: 700 }}>{epLabel}</span>
                <span style={{ fontSize: 11, color: "var(--txt-2)" }}>EP</span>
              </>
            }
            label={statusLabelI18n(t, info.status || null).toUpperCase()}
          />
        </div>

        <div
          ref={puces}
          style={{ display: "flex", justifyContent: "center", alignItems: "center", flexWrap: "wrap", gap: 5, marginTop: 14 }}
        >
          {genres.map((g) => (
            <span key={g} style={S.chipPink}>
              {genreLabel(t, g)}
            </span>
          ))}
          {genres.length > 0 && studios.length > 0 && (
            <span data-trait="" aria-hidden style={{ width: 1, height: 16, margin: "0 3px", background: "rgb(255 255 255 / 0.28)" }} />
          )}
          {studios.map((s: string) => (
            <span key={s} style={S.chipBlue}>
              {s}
            </span>
          ))}
        </div>

        {/* Cover + actions */}
        <div
          style={{
            marginTop: 16,
            display: "flex",
            gap: 14,
            alignItems: "stretch",
          }}
        >
          <div
            className="as-pochette"
            style={{
              width: 120,
              flexShrink: 0,
              borderRadius: 11,
              overflow: "hidden",
              border: "1px solid rgba(255,255,255,0.1)",
              boxShadow: "0 18px 40px rgba(0,0,0,0.6)",
              aspectRatio: "3/4",
              background: "var(--bg-3)",
            }}
          >
            {cover && (
              <img
                ref={affiche}
                src={cover}
                alt=""
                role="button"
                aria-label={title}
                onClick={() => setEnGrand(true)}
                onTouchStart={() => {
                  lache();
                  appuiLong.current = window.setTimeout(() => setEnGrand(true), 380);
                }}
                onTouchMove={lache}
                onTouchEnd={lache}
                onTouchCancel={lache}
                style={{
                  width: "100%",
                  height: "100%",
                  display: "block",
                  objectFit: "cover",
                }}
              />
            )}
            {enGrand && cover && <AfficheEnGrand source={affiche} src={cover} alt={title} onClose={() => setEnGrand(false)} />}
          </div>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {(watchUrl || cta.isNotYetReleased || cta.isCompleted) && (
              <Link
                href={cta.href}
                onPointerDown={warm}
                onClick={(e) => {
                  // Rien a lire avant la diffusion : le bouton annonce la date.
                  if (cta.isNotYetReleased) e.preventDefault();
                }}
                aria-disabled={cta.isNotYetReleased || undefined}
                style={{
                  ...(cta.isNotYetReleased ? { filter: "saturate(0.55)", cursor: "default" } : null),
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 14px",
                  borderRadius: 11,
                  background:
                    "linear-gradient(135deg, var(--accent) 0%, color-mix(in srgb, var(--accent) 88%, #000) 100%)",
                  color: "white",
                  boxShadow:
                    "0 12px 30px -10px color-mix(in srgb, var(--accent) 70%, transparent), inset 0 1px 0 rgba(255,255,255,0.2)",
                  textDecoration: "none",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.18)",
                    display: "grid",
                    placeItems: "center",
                    paddingLeft: 3,
                    flexShrink: 0,
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
                    <polygon points="5 3 19 12 5 21" />
                  </svg>
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    minWidth: 0,
                    flex: 1,
                    gap: 2,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: "0.14em",
                      opacity: 0.9,
                    }}
                  >
                    {cta.nextEp
                      ? t("anime.nextEpCta", { num: cta.nextEp.num })
                      : cta.isNotYetReleased || cta.isCompleted || progress <= 0
                      ? cta.label
                      : t("anime.resumeCta")}
                  </div>
                  <div
                    style={{
                      fontSize: 13.5,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {cta.isNotYetReleased
                      ? cta.comingSoonLine || "—"
                      : cta.nextEp
                      ? nextEpDate || " "
                      : `${seasonInfo.number ? `S${seasonInfo.number} · ` : ""}EP ${String(cta.epNum).padStart(2, "0")}`}
                  </div>
                </div>
              </Link>
            )}
            <MActions
              statusLabel={statusLabel}
              statusResolved={statusResolved}
              fav={fav}
              onOpenListEditor={onOpenListEditor}
              onToggleFav={onToggleFav}
              mediaId={info.id}
              mediaTitle={info.title}
              mediaCover={info.coverImage?.large || info.coverImage?.extraLarge || null}
              info={info}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function MActions({
  statusLabel,
  statusResolved = true,
  fav,
  onOpenListEditor,
  onToggleFav,
  mediaId,
  mediaTitle,
  mediaCover,
  info,
}: {
  info?: any;
  statusLabel: string | null;
  statusResolved?: boolean;
  fav: boolean;
  onOpenListEditor: () => void;
  onToggleFav: () => void;
  mediaId: number;
  mediaTitle?: any;
  mediaCover?: string | null;
}) {
  const { t } = useTranslation();
  // Keep the English label as the color key (LIST_COLORS), translate display.
  const label = (statusLabel && STATUS_TO_LIST[statusLabel]) || "Add to List";
  // Show a neutral placeholder while a signed-in user's status is still loading
  // so the button doesn't flash "Add to list" then flip to the real status.
  const labelDisplay = !statusResolved
    ? "…"
    : listLabel(t, label);
  const color = LIST_COLORS[label] || "#8a8fa3";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button
        onClick={onOpenListEditor}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "11px 13px",
          background: `${color}1a`,
          border: `1px solid ${color}66`,
          borderRadius: 11,
          color,
          fontSize: 13,
          fontWeight: 600,
          minWidth: 0,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            background: color,
            boxShadow: `0 0 6px ${color}b3, 0 0 2px ${color}`,
            flexShrink: 0,
          }}
        />
        <span
          style={{
            flex: 1,
            textAlign: "left",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {labelDisplay}
        </span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={onToggleFav}
          aria-label={t("anime.favourite")}
          style={{
            width: 44,
            height: 44,
            display: "grid",
            placeItems: "center",
            borderRadius: 11,
            flexShrink: 0,
            background: fav
              ? "rgba(255,59,92,0.08)"
              : "var(--btn)",
            border: fav
              ? "1px solid rgba(255,59,92,0.3)"
              : "1px solid var(--btn-line)",
            color: fav ? "#ff3b5c" : "var(--txt-1)",
            transition:
              "background .25s ease, border-color .25s ease, color .25s ease",
          }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill={fav ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="2"
            style={{
              // No pop animation — the favourite state is known up front, so
              // the heart appears instantly instead of animating on load.
              transition: "fill .2s ease",
            }}
          >
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>
        <QueueButton mediaId={mediaId} title={mediaTitle} coverImage={mediaCover} size={44} />
        <button
          onClick={() => {
            /* « Episode partage » : partager, ou copier le lien -- les deux
               chemins comptent, c'est le meme geste selon ce que le navigateur
               sait faire. */
            import("@/lib/badges/facts")
              .then((f) => f.recordFlag("copyLink"))
              .catch(() => {});
            if (typeof navigator !== "undefined" && (navigator as any).share) {
              (navigator as any)
                .share({ title: document.title, url: location.href })
                .catch(() => {});
            } else if (typeof navigator !== "undefined" && navigator.clipboard) {
              navigator.clipboard.writeText(location.href);
              notify.success(t("anime.linkCopied"));
            }
          }}
          style={{
            flex: 1,
            height: 44,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            borderRadius: 11,
            background: "var(--btn)",
            border: "1px solid var(--btn-line)",
            color: "var(--txt-0)",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
  );
}

/* ─── Tabs ────────────────────────────────────────────────── */
function MTabs({
  tab,
  setTab,
  counts,
}: {
  tab: TabId;
  setTab: (next: TabId) => void;
  counts: { episodes: number; characters: number; artworks: number };
}) {
  const { t } = useTranslation();
  const tabs: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "overview", label: t("anime.overview") },
    { id: "episodes", label: t("anime.episodes"), count: counts.episodes || undefined },
    { id: "scores", label: t("anime.scores") },
    {
      id: "characters",
      label: t("anime.characters"),
      count: counts.characters || undefined,
    },
    { id: "artworks", label: t("anime.artworks"), count: counts.artworks || undefined },
  ];
  const bar = useRef<HTMLDivElement>(null);
  const bulle = useRef<HTMLSpanElement>(null);
  /* La bulle rose glisse d'une section a l'autre. Posee d'un coup au montage et
     quand la barre change de largeur ; animee seulement quand la section change. */
  const posee = useRef<TabId | null>(null);
  useEffect(() => {
    const el = bar.current;
    const b = bulle.current;
    if (!el || !b) return;
    const place = (anime: boolean) => {
      const mot = el.querySelector<HTMLElement>('[aria-selected="true"] > .as-fiche-onglet');
      if (!mot || !mot.offsetWidth) return;
      const bouton = mot.parentElement as HTMLElement;
      b.style.transition = anime ? "" : "none";
      b.style.width = `${mot.offsetWidth}px`;
      b.style.height = `${mot.offsetHeight}px`;
      b.style.transform = `translate3d(${bouton.offsetLeft + mot.offsetLeft}px,${bouton.offsetTop + mot.offsetTop}px,0)`;
      b.style.opacity = "1";
    };
    place(posee.current !== null && posee.current !== tab);
    posee.current = tab;
    let premier = true;
    const ro = new ResizeObserver(() => {
      if (!premier) place(false);
      premier = false;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tab]);
  useEffect(() => {
    // `overflow-x: hidden` fait de <body> un conteneur de defilement : la
    // banniere n'y collerait pas.
    document.body.setAttribute("data-fiche-tabs", "");
    return () => {
      if (!document.querySelector(".as-fiche-tabs")) document.body.removeAttribute("data-fiche-tabs");
    };
  }, []);
  return (
    <div
      ref={bar}
      role="tablist"
      /* Les cinq onglets tiennent toujours a l'ecran : la barre ne defile dans
         aucun sens (23/12/2026, Luc). */
      className="as-fiche-tabs"
      style={{
        display: "flex",
        padding: "0 6px",
        marginTop: 18,
        borderBottom: "1px solid var(--line)",
      }}
    >
      <span ref={bulle} className="as-fiche-bulle" aria-hidden />
      {tabs.map((t) => {
        const active = tab === t.id;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => setTab(t.id)}
            style={{
              flex: "1 1 auto",
              minHeight: 46,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              position: "relative",
              padding: 0,
              fontSize: "clamp(11px, 3.2vw, 14px)",
              fontWeight: 600,
              color: active ? "#fff" : "var(--txt-2)",
              transition: "color 0.2s ease-out",
              whiteSpace: "nowrap",
              background: "none",
              cursor: "pointer",
            }}
          >
            <span className="as-fiche-onglet">{t.label}</span>
            {t.count != null && (
              <span
                className="as-fiche-compte"
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "1px 6px",
                  borderRadius: 4,
                  fontFamily: "ui-monospace, monospace",
                  background: active ? "var(--accent-soft)" : "var(--bg-3)",
                  color: active ? "var(--accent-2)" : "var(--txt-3)",
                }}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ─── Overview ────────────────────────────────────────────── */
function MOverview({
  info,
  seasonList,
}: {
  info: AniListInfoTypes;
  seasonList?: SeasonEntry[];
}) {
  const { t, i18n } = useTranslation();
  const titlePref = useTitlePref();
  const [exp, setExp] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const langues = useLangues(info.id, info.idMal);
  // MAL's synopsis stands in only when AniList has none (see withMalMeta).
  const description = useTranslatedText(
    stripHtml(info.description || "") || info.malMeta?.synopsis || "",
  );
  const aired = formatAiredRange(info);
  const premiered = prettySeason(info);
  const studios = (info.studios?.edges || [])
    .filter((e: any) => e?.isMain)
    .map((e: any) => e.node?.name)
    .filter(Boolean)
    .join(", ");
  const producers = (info.studios?.edges || [])
    .filter((e: any) => e && !e.isMain)
    .map((e: any) => e.node?.name)
    .filter(Boolean)
    .slice(0, 3)
    .join(", ");
  const details: Array<[string, string | null]> = [
    [t("anime.detailFormat"), prettyFormat(info.format || null)],
    [t("anime.detailStatus"), statusLabelI18n(t, info.status || null)],
    [t("anime.detailSource"), prettySource((info as any).source || null)],
    [t("anime.detailAired"), aired],
    [t("anime.detailPremiered"), premiered],
    [t("anime.detailLangues"), t(!langues?.vf ? "anime.languesVo" : langues.vo === false ? "anime.langueVf" : "anime.languesVf")],
    [t("anime.detailStudios"), studios || null],
    [t("anime.detailProducers"), producers || null],
    [t("anime.detailCountry"), countryLabel(t, (info as any).countryOfOrigin || null)],
    ...malDetails(info, t, i18n.language),
  ].filter(([, v]) => !!v) as Array<[string, string]>;

  /* Les spoilers derriere un bouton, et en tete une fois montres. */
  const [spoilers, setSpoilers] = useState(false);
  const isSpoiler = (x: any) => x.isMediaSpoiler || x.isGeneralSpoiler;
  const hasSpoilers = (info.tags || []).some(isSpoiler);
  const byRank = (a: any, b: any) => (b.rank || 0) - (a.rank || 0);
  const tagsFull = [
    ...(spoilers ? (info.tags || []).filter(isSpoiler).sort(byRank) : []),
    ...(info.tags || []).filter((x: any) => !isSpoiler(x)).sort(byRank),
  ];

  const externalLinks = (info as any).externalLinks || [];
  const trailer = info.trailer;
  const popularity = (info as any).popularity as number | undefined;
  const favourites = (info as any).favourites as number | undefined;
  const popRank =
    info.rankings?.find((r) => r.type === "POPULAR" && r.allTime)?.rank ??
    null;
  const ratingRank =
    info.rankings?.find((r) => r.type === "RATED" && r.allTime)?.rank ??
    null;
  const seasonalRank =
    info.rankings?.find((r) => r.type === "RATED" && r.season)?.rank ?? null;
  const popularityStats: Array<[string, string, string]> = [
    [t("anime.popularity"), popRank ? `#${popRank}` : compactNumber(popularity ?? null) || "—", "#ff7a91"],
    [t("anime.rating"), ratingRank ? `#${ratingRank}` : "—", "var(--gold)"],
    [t("anime.seasonal"), seasonalRank ? `#${seasonalRank}` : "—", "#2dd47a"],
    [t("anime.members"), compactNumber(favourites ?? null) || "—", "#7ec8ff"],
  ];

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 26,
        padding: "20px 16px 0",
      }}
    >
      {description && (
        <section>
          <div style={S.kicker}>{titre(t("anime.sectionSynopsis"))}</div>
          <p
            data-copiable=""
            style={{
              fontSize: 13.5,
              lineHeight: 1.65,
              color: "var(--txt-1)",
              margin: 0,
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: exp ? "unset" : 4,
              overflow: "hidden",
            }}
          >
            {description}
          </p>
          <button
            onClick={() => setExp((e) => !e)}
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "var(--accent)",
              // 44 px sous le doigt, sans ecarter la section suivante.
              minHeight: 44,
              padding: "0 16px 0 0",
              marginBottom: -14,
              display: "flex",
              alignItems: "center",
              gap: 4,
              background: "none",
              border: "none",
              cursor: "pointer",
            }}
          >
            {exp ? t("anime.readLess") : t("anime.readMore")}
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ transform: exp ? "rotate(180deg)" : undefined }}>
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </section>
      )}

      {trailer?.id && trailer?.site && (
        /* Isolee : le halo (z-index -1) passait sous le fond de la fiche. */
        <section style={{ isolation: "isolate" }}>
          <div style={S.kicker}>{titre(t("anime.sectionTrailer"))}</div>
          <MTrailer trailer={trailer} bannerFallback={info.bannerImage} title={pickTitle(info.title, titlePref)} />
        </section>
      )}

      {(Array.isArray(info.relations?.edges) && info.relations.edges.length > 0) ||
      (seasonList && seasonList.length > 1) ? (
        /* Le graphe de la franchise DANS la page, comme sur PC (Overview.tsx) —
           il remplace le carrousel de cartes qui listait les voisins directs
           sans ordre. Au doigt : un doigt fait defiler la page, un appui ouvre
           une carte, ⤢ passe en plein ecran ou l'on deplace et pince a volonte
           (cf. les gestes tactiles de RelationsGraph). */
        <section>
          <RelationsGraph
            embedded
            heading={
              <div style={{ ...S.kicker, marginBottom: 0 }}>
                {titre(t("anime.sectionRelations"))}
              </div>
            }
            open={graphOpen}
            onExpand={() => setGraphOpen(true)}
            onClose={() => setGraphOpen(false)}
            currentId={info.id}
          />
        </section>
      ) : null}

      <section>
        <div style={S.kicker}>{titre(t("anime.sectionPopularity"))}</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, 1fr)",
            gap: 8,
          }}
        >
          {popularityStats.map(([k, v, c]) => (
            <div
              key={k}
              style={{
                padding: "12px 14px",
                background: "var(--bg-2)",
                border: "1px solid var(--line)",
                borderRadius: 10,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  color: "var(--txt-3)",
                  letterSpacing: "0.1em",
                  fontWeight: 600,
                }}
              >
                {k.toUpperCase()}
              </div>
              <div
                style={{
                  fontFamily: "Outfit, sans-serif",
                  fontSize: 22,
                  fontWeight: 700,
                  marginTop: 4,
                  letterSpacing: "-0.02em",
                  color: c,
                }}
              >
                {v}
              </div>
            </div>
          ))}
        </div>
      </section>

      {details.length > 0 && (
        <section>
          <div style={S.kicker}>{titre(t("anime.sectionDetails"))}</div>
          <div
            style={{
              background: "var(--bg-2)",
              border: "1px solid var(--line)",
              borderRadius: 12,
              padding: "4px 14px",
            }}
          >
            {details.map(([k, v], i) => (
              <div
                key={k}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 0",
                  borderBottom:
                    i < details.length - 1 ? "1px solid var(--line)" : "none",
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--txt-3)" }}>{k}</span>
                <span
                  style={{
                    fontSize: 13,
                    color: "var(--txt-0)",
                    fontWeight: 500,
                    textAlign: "right",
                  }}
                >
                  {v}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tagsFull.length > 0 && (
        <section>
          <div className="as-fiche-tete">
            <div style={S.kicker}>{titre(t("anime.sectionTags"))}</div>
            {hasSpoilers && (
              <button type="button" className="as-fiche-spoilers" aria-pressed={spoilers} onClick={() => setSpoilers((v) => !v)}>
                {/* Le meme oeil que sur PC (Overview.tsx). */}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {spoilers ? (
                    <>
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </>
                  ) : (
                    <>
                      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </>
                  )}
                </svg>
                {t(spoilers ? "anime.hideSpoilers" : "anime.showSpoilers")}
              </button>
            )}
          </div>
          <MTags tags={tagsFull} isSpoiler={isSpoiler} />
        </section>
      )}

      {externalLinks.length > 0 && (
        <section>
          <div style={S.kicker}>{titre(t("anime.sectionExternalSites"))}</div>
          <div
            style={{ display: "flex", flexDirection: "column", gap: 7 }}
          >
            {externalLinks.map((s: any) => {
              const color = siteColor(s.color);
              return (
                <a
                  key={s.url}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 11,
                    padding: "11px 13px",
                    background: "var(--bg-site)",
                    border: "1px solid var(--line-site)",
                    borderRadius: 10,
                    borderLeft: `3px solid ${color}`,
                    textDecoration: "none",
                    color: "var(--txt-0)",
                  }}
                >
                  <MSiteLogo site={s} color={color} />
                  <span
                    style={{
                      flex: 1,
                      fontSize: 13,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {s.site === "Official Site" ? t("anime.officialSite") : s.site}
                  </span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: "var(--txt-3)", flexShrink: 0 }}>
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </a>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

// Inherently full-colour brand icons we must never tint to a single colour.
// Verbatim from the reference project's _colorfulIconSites + _neverRecolorSites.
const M_COLORFUL_ICON_SITES = new Set(
  [
    "Alpha Manga", "AlphaPolis", "Asacomi", "Bandai Channel", "Carlsen Manga!",
    "Ciao Plus", "Disney Plus", "Disney+", "Dongman Manhua", "FEEL web",
    "Flower Comics", "Gau Gau", "Ichijin Plus", "Kana", "Kanmanhua",
    "Manga UP!", "MangaPlaza", "Manman Manhua", "Nico Nico Seiga", "ONO",
    "Piccoma", "Pixiv Comic", "Pixiv", "Pocket Magazine", "Renta!",
    "Rimacomi Plus", "SORAJIMA TOON", "Star+", "SuBLime", "Takecomic",
    "Tencent Comics", "Viki", "WeComics", "Weekly CoroCoro Comic", "Yanmaga",
    "Yawaraka Spirits", "Young Animal",
  ].map((s) => s.toLowerCase()),
);

/* ─── External-site logo ──────────────────────────────────────
   AniList serves its external-link icons as monochrome grey+alpha PNGs. We
   recolour them to the brand colour with a white→colour CSS filter — unless
   the site is an inherently full-colour brand (Disney+, Viki, …). No icon →
   a brand-coloured play-button glyph (no favicon lookup). Mirrors the
   reference project's AnimeDetailPopup icon logic and the desktop SiteLogo. */
/** X et TikTok declarent du noir : invisible sur ce fond. */
function siteColor(c?: string | null): string {
  if (!c) return "#4a8fff";
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (!m) return c;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return 0.3 * r + 0.59 * g + 0.11 * b < 45 ? "#e6e8ee" : c;
}

function MSiteLogo({ site, color }: { site: any; color: string }) {
  const [failed, setFailed] = useState(false);
  const icon: string | null = site.icon || null;
  const usableColor =
    typeof color === "string" && color.startsWith("#") && color !== "#000000";
  const recolor =
    !!site.icon &&
    usableColor &&
    !M_COLORFUL_ICON_SITES.has((site.site || "").toLowerCase());
  const filter = useMemo(
    () => (recolor ? hexToCssFilter(color) : null),
    [recolor, color],
  );
  const hasIcon = !!icon && !failed;

  return (
    <div
      style={{
        width: 30,
        height: 30,
        borderRadius: 7,
        display: "grid",
        placeItems: "center",
        fontSize: 13,
        fontWeight: 700,
        background: color + "22",
        color,
        flexShrink: 0,
        overflow: "hidden",
      }}
    >
      {hasIcon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={icon as string}
          alt=""
          width={18}
          height={18}
          loading="lazy"
          style={{
            width: 18,
            height: 18,
            objectFit: "contain",
            borderRadius: 4,
            ...(filter ? { filter } : null),
          }}
          onError={() => setFailed(true)}
        />
      ) : (
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="2" y="2" width="20" height="20" rx="4" />
          <polygon points="10,8 16,12 10,16" fill={color} stroke="none" />
        </svg>
      )}
    </div>
  );
}

/* ─── Trailer ─────────────────────────────────────────────── */
function MTrailer({
  trailer,
  bannerFallback,
  title,
}: {
  trailer: { id: string | null; site: string | null; thumbnail: string | null };
  bannerFallback?: string | null;
  title: string;
}) {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  /**
   * Same rule as the desktop overview: a video that cannot be watched from this
   * region makes this block a tile that opens onto an error. The answer comes
   * from a hidden embed asked at idle — see lib/preview/useTrailerBlocked.
   */
  // Cleaned, not just stringified: AniList ships ids with whitespace stapled on
  // (see youtubeTrailerId), and one of those builds an embed URL and a thumbnail
  // URL that both 404.
  const ytId = trailer.site === "youtube" ? youtubeTrailerId(trailer.id) : null;
  const blocked = useTrailerBlocked(ytId);
  // After the hooks, never before: an early return above them would change the
  // hook order between renders, which React treats as a broken component.
  if (!trailer.id || !trailer.site || blocked) return null;
  /* YouTube : lue sur place, avec notre lecteur (11/12/2026, cf. TrailerTile). */
  if (ytId) return <TrailerTile ytId={ytId} thumb={trailer.thumbnail} title={title} />;
  const embed =
    trailer.site === "youtube" && ytId
      ? `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`
      : trailer.site === "dailymotion"
      ? `https://www.dailymotion.com/embed/video/${trailer.id}?autoplay=1`
      : null;
  const thumb =
    trailer.thumbnail ||
    (trailer.site === "youtube" && ytId
      ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
      : null) ||
    bannerFallback ||
    null;

  if (playing && embed) {
    return (
      <div
        style={{
          position: "relative",
          aspectRatio: "16/9",
          borderRadius: 12,
          overflow: "hidden",
          border: "1px solid var(--line)",
          background: "#000",
        }}
      >
        <iframe
          src={embed}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
        />
      </div>
    );
  }
  return (
    <button
      onClick={() => setPlaying(true)}
      style={{
        position: "relative",
        aspectRatio: "16/9",
        borderRadius: 12,
        overflow: "hidden",
        border: "1px solid var(--line)",
        background: "#000",
        padding: 0,
        cursor: "pointer",
        width: "100%",
        display: "block",
      }}
    >
      {thumb && (
        <img
          src={thumb}
          alt=""
          loading="lazy"
          decoding="async"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          background:
            "radial-gradient(circle at center, rgba(0,0,0,0.15), rgba(0,0,0,0.55))",
        }}
      >
        <span
          style={{
            width: 54,
            height: 54,
            borderRadius: 28,
            background: "color-mix(in srgb, var(--accent) 95%, transparent)",
            display: "grid",
            placeItems: "center",
            boxShadow: "0 12px 30px color-mix(in srgb, var(--accent) 40%, transparent)",
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="white" style={{ marginLeft: 2 }}>
            <polygon points="5 3 19 12 5 21" />
          </svg>
        </span>
      </div>
      <div
        style={{
          position: "absolute",
          left: 14,
          bottom: 12,
          right: 14,
          textAlign: "left",
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: "rgba(255,255,255,0.7)",
            letterSpacing: "0.12em",
            fontWeight: 700,
            fontFamily: "ui-monospace, monospace",
          }}
        >
          {t("anime.officialTrailer").toUpperCase()}
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, marginTop: 3 }}>
          {t("anime.watchOnSite", { site: trailer.site === "youtube" ? "YouTube" : trailer.site })}
        </div>
      </div>
    </button>
  );
}

/* ─── Recommendations ─────────────────────────────────────── */
function MRecs({ info }: { info: AniListInfoTypes }) {
  const titlePref = useTitlePref();
  const { t } = useTranslation();
  const recs = (info.recommendations?.nodes || [])
    .map((n: any) => n.mediaRecommendation)
    .filter(Boolean)
    .slice(0, 12);
  const rangee = useRef<HTMLDivElement>(null);
  const bords = useEdgeFade(rangee, recs.length);
  if (!recs.length) return null;
  return (
    <section style={{ padding: "28px 16px 0" }}>
      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
        }}
      >
        <div>
          <div style={S.kicker}>{titre(t("anime.sectionRecommendations"))}</div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
            {t("anime.becauseWatching", { title: pickTitle(info.title, titlePref) })}
          </div>
        </div>
      </div>
      <div
        ref={rangee}
        onScroll={bords}
        className="hide-scroll as-fade-x"
        style={{
          display: "flex",
          gap: 11,
          overflowX: "auto",
          padding: "14px 0 4px",
        }}
      >
        {recs.map((r: any) => {
          const t = pickTitle(r.title, titlePref) || "Untitled";
          const cover = coverUrl(r.coverImage, "card");
          const score = typeof r.averageScore === "number"
            ? (r.averageScore / 10).toFixed(1)
            : null;
          return (
            <Link
              key={r.id}
              href={`/en/anime/${r.id}`}
              {...previewAnchor(r.id)}
              style={{
                flex: "0 0 124px",
                display: "flex",
                flexDirection: "column",
                gap: 6,
                textDecoration: "none",
                color: "inherit",
              }}
            >
              <div
                style={{
                  position: "relative",
                  aspectRatio: "3/4",
                  borderRadius: 9,
                  overflow: "hidden",
                  border: "1px solid var(--line)",
                  background: "var(--bg-3)",
                }}
              >
                {cover && (
                  <img
                    src={cover}
                    srcSet={cardSrcSet(r.coverImage)}
                    onError={(e) => e.currentTarget.removeAttribute("srcset")}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                )}
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical",
                  WebkitLineClamp: 2,
                  overflow: "hidden",
                }}
              >
                {t}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  color: "var(--txt-3)",
                }}
              >
                {r.seasonYear && <span>{r.seasonYear}</span>}
                {r.seasonYear && score && (
                  <span
                    style={{
                      width: 2,
                      height: 2,
                      borderRadius: 1,
                      background: "var(--txt-3)",
                    }}
                  />
                )}
                {score && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                    <Star fill="var(--gold)" size={8} />
                    {score}
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/* ─── Utility components ──────────────────────────────────── */
function Stat({ top, label }: { top: React.ReactNode; label: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minWidth: 0, padding: "0 6px", textAlign: "center" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 5, height: 24, lineHeight: "24px" }}>
        {top}
      </div>
      <div
        style={{
          fontSize: 11,
          color: "var(--txt-3)",
          letterSpacing: "0.1em",
          fontWeight: 600,
        }}
      >
        {label}
      </div>
    </div>
  );
}
function Divider() {
  return <div style={{ width: 1, height: 32, background: "rgb(255 255 255 / 0.2)" }} />;
}
function Star({ fill = "var(--gold)", size = 13 }: { fill?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      style={{ position: "relative", top: 1 }}
    >
      <polygon points="12 2 15 9 22 9 17 14 19 21 12 17 5 21 7 14 2 9 9 9" />
    </svg>
  );
}
function Heart({ fill = "#ff3b5c" }: { fill?: string }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill={fill} style={{ position: "relative", top: 1 }}>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

const TAGS_D_ABORD = 8;

/* Les tags comme sur PC : nom, barre, pourcentage (24/12/2026, Luc). La
   description y est une infobulle au survol ; au doigt, un appui la deplie sous sa
   ligne (et un second la replie). */
function MTags({
  tags,
  isSpoiler,
}: {
  tags: any[];
  isSpoiler: (tag: any) => boolean;
}) {
  const { t, i18n } = useTranslation();
  const [pick, setPick] = useState<string | null>(null);
  const [tout, setTout] = useState(false);
  /* La description vient du dictionnaire des tags, chargé au premier appui
     (lib/anime/tagDescriptions, FICHE-POIDS-PLAN §C). */
  const descs = useTagDescriptions();
  const reste = tags.length - TAGS_D_ABORD;
  return (
    <>
      <div className="as-fiche-tags">
        {(tout ? tags : tags.slice(0, TAGS_D_ABORD)).map((tag) => {
          const desc = pick === tag.name ? tagDescription(tag, descs) : null;
          return (
            <button
              key={tag.name}
              type="button"
              className="as-fiche-tag"
              data-spoiler={isSpoiler(tag) || undefined}
              aria-expanded={pick === tag.name}
              onClick={() => {
                void loadTagDescriptions();
                setPick((v) => (v === tag.name ? null : tag.name));
              }}
            >
              <span>{translateTag(tag.name, i18n.language)}</span>
              <i>
                <i style={{ width: `${tag.rank || 0}%` }} />
              </i>
              <b>{tag.rank || 0}%</b>
              {desc && <em>{desc}</em>}
            </button>
          );
        })}
      </div>
      {reste > 0 && (
        <button type="button" className="as-fiche-plus" style={{ marginTop: 4 }} aria-expanded={tout} onClick={() => setTout((v) => !v)}>
          {tout ? t("common.showLess") : `${t("common.showMore")} (${reste})`}
        </button>
      )}
    </>
  );
}

/* ─── styles ──────────────────────────────────────────────── */
const S: Record<string, React.CSSProperties> = {
  root: {
    position: "relative",
    width: "100%",
    minHeight: "100vh",
    background: "var(--bg-0)",
    color: "var(--txt-0)",
    display: "flex",
    flexDirection: "column",
  },
  scroller: {
    flex: 1,
    // `clip` et pas `hidden` : c'est la fenetre qui defile, et un ancetre
    // defilant empecherait la barre d'onglets de coller.
    overflowX: "clip",
  },
  tabBox: {
    padding: "20px 16px 0",
  },
  /* Titres de section blancs, comme le site de reference (23/12/2026, Luc). */
  kicker: {
    fontSize: 15,
    fontWeight: 700,
    color: "var(--txt-0)",
    marginBottom: 10,
  },
  chipPink: {
    flexShrink: 0,
    padding: "3px 9px",
    borderRadius: 999,
    background: "var(--accent-soft)",
    border: "1px solid color-mix(in srgb, var(--accent) 35%, transparent)",
    color: "var(--accent-2)",
    fontSize: 11,
    fontWeight: 600,
  },
  chipBlue: {
    flexShrink: 0,
    padding: "3px 9px",
    borderRadius: 999,
    background: "rgba(102,126,234,0.12)",
    border: "1px solid rgba(102,126,234,0.35)",
    color: "var(--blue)",
    fontSize: 11,
    fontWeight: 600,
  },
};
