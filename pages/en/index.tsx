import { aniListData, aniListHomepageBatch } from "@/lib/anilist/AniList";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Head from "next/head";
import Link from "next/link";
import Footer from "@/components/shared/footer";
import Content from "@/components/home/content";
import CarouselSkeleton from "@/components/home/CarouselSkeleton";
import { useTranslation } from "react-i18next";
import { useTranslatedText, prefetchTranslations } from "@/lib/i18n/useTranslatedText";
import { getLang } from "@/lib/i18n/languagePref";

// `m` + LazyMotion(domAnimation) instead of `motion`: every animation here is
// initial/animate/exit/variants/whileInView — no layout or drag — so the
// layout/drag features `motion` bundles are dead weight on the home page.
// Features load ASYNCHRONOUSLY since 07/12/2026 (lib/ui/framerFeatures): the
// only `m.*` left are the hero's, under `AnimatePresence initial={false}`, so
// the server HTML already shows their final state; only the slide cross-fades
// wait for the chunk. (The sections below used to fade in from opacity 0 and
// needed it synchronously; they are plain elements now.)
import { m, AnimatePresence, LazyMotion } from "framer-motion";

const loadMotionFeatures = () => import("@/lib/ui/framerFeatures").then((r) => r.default);

import { signOut, useSession } from "next-auth/react";
import Genres from "@/components/home/genres";
import Schedule from "@/components/home/schedule";
import getUpcomingAnime, { UPCOMING_CACHE_KEY } from "@/lib/anilist/getUpcomingAnime";

import GetMedia from "@/lib/anilist/getMedia";
import { getGreetingKey } from "@/lib/utils/getGreetings";
import { redis } from "@/lib/redis";
import { Navbar } from "@/components/shared/NavBar";
import { useNavFondu } from "@/components/anime/v2/CalqueBarre";
import { useRouter } from "next/router";
import { loadFanarts } from "@/lib/db/fanarts";
import {
  pickHeroLogo,
  tmdbTitleImage,
  TitleImage,
} from "@/components/anime/v2/helpers";
import { getTmdbAnimeImages } from "@/lib/tmdb/animeImages";
import { fanartSrcNow, useFanartSrc, onFanartError } from "@/lib/images/fanartFallback";
import { previewAnchor } from "@/lib/preview/anchor";
import { watchHref } from "@/lib/prefs/clickTarget";
import { useSheetCovering, useUnderAsleep } from "@/lib/fiche/popupLinks";
import { coverUrl } from "@/lib/images/cover";
import { heroAccueilSrcSet } from "@/lib/images/heroBannerSrc";
import { useAfterLoadAll } from "@/lib/ui/afterLoad";
import { dejaVenu, FRAIS_MS, gardeProps, gardeRecent, recentConnu, vue } from "@/lib/home/homeStore";

/* Which titles get the hero, and in what order — Hayase's algorithm
   (hayase-app/interface, src/lib/components/ui/banner/full-banner.svelte,
   `shuffleAndFilter`), extended from their 5 slots to our 8.

   TWO HALVES, and the pool matters more than the sort. The pool is built by
   `heroPool` in lib/anilist/AniList.js — the CURRENT SEASON's best-scored
   titles, which is Hayase's own query, not the trending list. Ranking the
   trending list is what kept One Piece and Bleach welded to the front; they
   are permanently trending and never leave. Scoping to the season is what
   actually rotates the hero, because the season itself rotates.

   Then the sort: a Knuth multiplicative hash of the id
   (`id * 2654435761 >>> 0`, the 32-bit golden-ratio constant). A stable
   pseudo-random permutation — unrelated to score, identical for every visitor
   and every render, so a title ranked 12th by score can open the carousel.
   Verified 2026-08-08 against Hayase's live output: with this pool and this
   sort, THE GHOST IN THE SHELL (AniList 177699) lands first, exactly as it
   does in their app.

   Determinism is the point, not a limitation — SSR and hydration must agree,
   and a `Math.random()` order would swap the hero under the visitor's cursor
   on every re-render.

   `id * 2654435761` reaches ~5.6e14 for a 6-digit AniList id — comfortably
   inside 2^53, so the multiplication is exact before `>>> 0` folds it to
   uint32. No overflow to guard against.

   The `bannerImage ?? trailer?.id` filter is theirs too: an entry with neither
   has no artwork to put behind the hero. Our homepage query doesn't request
   `trailer`, so today it reads as "has a banner" — kept in full so it stays
   correct if that field is ever added. NOT_YET_RELEASED is our own filter and
   stays: a "BIENTÔT" entry in the hero can't be watched, and the dedicated
   Upcoming section is where those belong. */
const HERO_SLOTS = 8;

/* Key bumped whenever the payload gains a field the page reads.
   v2 → v3 (2026-08-08): `heroPool` joined it. A v2 blob has no such key, so the
   hero would silently keep falling back to trending for up to 2 h — the same
   "cache outlives the change" trap already hit three times that day (TMDB
   artwork, episode lists, discover). */
const HOME_KEY = "index_server_v3";
const HOME_TTL = 60 * 60 * 2;

/* The same payload built WITHOUT AniList (Turso fallback: no heroPool, no
   season, no movies). Separate key so it can never overwrite a healthy blob,
   short TTL so it can never outlive the outage by more than two minutes. */
const HOME_KEY_DEGRADED = "index_server_v3:degraded";
const HOME_TTL_DEGRADED = 120;

function heroHash(id: number): number {
  return (id * 2654435761) >>> 0;
}

export function pickHeroRotation(items: any[]): any[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it?.status !== "NOT_YET_RELEASED")
    .filter((it) => it?.bannerImage ?? it?.trailer?.id)
    .slice()
    .sort((a, b) => heroHash(Number(a?.id)) - heroHash(Number(b?.id)))
    .slice(0, HERO_SLOTS);
}

/* Props boundary only — the Redis blob keeps every field. The carousels read
   id / title / cover / status / episode fields; `description`, `bannerImage`
   and `idMal` of these rows were serialised into __NEXT_DATA__ (~50 KB raw
   with the unused `genre` block) and never read: the hero has its own props
   (`heroEntries`, `firstTrend`, picked BEFORE this trim) and the hover card
   fetches by id. */
function slimRow<T extends { data?: any[] } | null | undefined>(row: T): T {
  if (!row || !Array.isArray(row.data)) return row;
  return {
    ...row,
    data: row.data.map((it: any) => {
      if (!it || typeof it !== "object") return it;
      const { description, bannerImage, idMal, ...rest } = it;
      return rest;
    }),
  };
}

export async function getServerSideProps(ctx: any) {
  // Edge-cache the home page aggressively. The response is identical for
  // every visitor (anonymous AND logged-in — the personalised carousels
  // hydrate client-side, the SSR'd content is trending/popular/genre
  // which is anonymous data). Split headers so browsers keep a short
  // cache (1 min — fresh on hard refresh) while Vercel's edge holds it
  // for 2 h + 24 h stale-while-revalidate. Trending/popular only really
  // shifts once a day so 2 h fresh is plenty.
  ctx?.res?.setHeader?.("Cache-Control", "public, max-age=60");
  ctx?.res?.setHeader?.(
    "CDN-Cache-Control",
    "public, s-maxage=7200, stale-while-revalidate=86400",
  );
  let cachedData;

  // A dead/unreachable Redis (e.g. a rotated REDIS_URL an older deployment
  // never picked up) must NOT take the whole homepage down — swallow the error
  // and treat it as a cache miss so we fall through to a live AniList fetch.
  //
  // Two keys, read in ONE command: the healthy blob, then the degraded one.
  // The degraded blob (see the write below) is a strictly worse page, so it is
  // only ever consulted when the good one has expired or was never written.
  // The upcoming carousel's key rides in the same MGET: getUpcomingAnime would
  // otherwise spend its own GET on every render, on both branches below.
  // `undefined` (Redis failed / absent) lets it do its own read as before.
  let upcomingRaw: string | null | undefined = undefined;
  if (redis) {
    const [fresh, degraded, upcoming] = await redis
      .mget(HOME_KEY, HOME_KEY_DEGRADED, UPCOMING_CACHE_KEY)
      .catch(() => [null, null, undefined]);
    cachedData = fresh || degraded;
    upcomingRaw = upcoming;
  }

  // Resolve the hero entries (HD logo for the top trending titles) outside
  // the Redis branch — fanart is cheap (single Turso row each) and keeping
  // it out of the homepage cache lets us swap in new logos as fanart
  // entries are reviewed without waiting 2 h for the cache to expire.
  // We deliberately pull LOGO only (pickHeroLogo) — clearart character
  // cut-outs fight the banner behind them; the stylised title text reads
  // cleanly on top of any background.
  const resolveHeroEntries = async (
    items: any[],
  ): Promise<Array<HeroEntry>> => {
    if (!Array.isArray(items)) return [];
    const slice = pickHeroRotation(items);
    return Promise.all(
      slice.map(async (it) => {
        const id = Number(it?.id);
        // Both are per-title lookups with their own cache, so run them
        // together rather than serially: fanart is one Turso row, TMDB is one
        // Turso row warm / one HTTP call cold (30-day TTL).
        const [fanarts, tmdb] = await Promise.all([
          loadFanarts(id).catch(() => null),
          getTmdbAnimeImages(id, true).catch(() => ({ backdrop: null, logo: null, poster: null })),
        ]);
        return {
          id: it?.id,
          title: it?.title || { english: null, romaji: null },
          coverImage: it?.coverImage || null,
          // TMDB backdrop FIRST — this is the whole point of the integration.
          // AniList's bannerImage is a 1900×400 letterbox crop the 21:9 hero
          // has to stretch; a TMDB backdrop is native 1280×720 key art.
          bannerImage: tmdb.backdrop || it?.bannerImage || null,
          /* Telephone : l'affiche sans texte ; sinon le grand fond, en taille
             d'origine (recadre en hauteur, 1 280 px n'en laissent que 720). */
          mobileImage: tmdb.poster || tmdb.backdrop?.replace("/w1280/", "/original/") || null,
          description: it?.description || "",
          status: it?.status || null,
          /* TMDB logo FIRST, fanart.tv behind it (user decision, 2026-08-08).
             I had it the other way round and argued for it — fanart.tv is
             NSFW-filtered, likes-ranked and edge-cached — but that reasoning
             was about delivery, not about the image. Hayase renders TMDB's
             logo, this hero is a copy of theirs, and the two must match.
             fanart.tv still covers everything TMDB has no logo for, which is
             a lot, so nothing is lost by demoting it to second. */
          titleImage: tmdbTitleImage(tmdb.logo) ?? pickHeroLogo(fanarts),
        };
      }),
    );
  };

  // First trending entry that has actually aired — used for the hero's initial
  // banner / "Watch" button so it never lands on a not-yet-released title.
  const pickFirstTrend = (items: any[]): any =>
    (Array.isArray(items)
      ? items.find((it) => it?.status !== "NOT_YET_RELEASED")
      : null) ||
    (Array.isArray(items) ? items[0] : null) ||
    null;

  if (cachedData) {
    const { detail, populars, thisSeason, movies, heroPool } =
      JSON.parse(cachedData);
    const firstTrend = pickFirstTrend(detail?.data || []);
    const [upComing, heroEntries] = await Promise.all([
      getUpcomingAnime(upcomingRaw),
      /* `?? detail` is a safety net, not a design: a blob written by an older
         deploy has no `heroPool`, and a hero of trending titles beats no hero
         at all for the few minutes before the key bump takes effect.

         Le repli se decide sur la LONGUEUR, pas sur la verite de l'objet. Un
         tableau vide est truthy : `[] || detail.data` rend `[]`, donc le filet
         ne se declenchait jamais dans le seul cas ou il servait — un blob ecrit
         pendant une panne AniList, ou `heroPool` est present mais vide. Le
         carrousel tombait alors a UNE entree (le repli visuel `firstTrend`) au
         lieu de huit, pour les deux heures du cache. Symptome signale le
         29/08/2026 ; AniList etait deja revenu depuis longtemps. */
      resolveHeroEntries(
        heroPool?.data?.length ? heroPool.data : detail?.data || [],
      ),
    ]);
    return {
      props: {
        detail: slimRow(detail),
        populars: slimRow(populars),
        upComing,
        firstTrend,
        heroEntries,
        thisSeason: slimRow(thisSeason) || null,
        movies: slimRow(movies) || null,
      },
    };
  } else {
    // Single batched GraphQL request fetches trending+popular+genre+season+
    // movies in ONE AniList token cost.
    const [batch, upComing] = await Promise.all([
      aniListHomepageBatch(),
      Promise.race([
        getUpcomingAnime(upcomingRaw).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
      ]),
    ]);
    const trendingDetail = batch.trending;
    const popularDetail = batch.popular;
    const genreDetail = batch.genre;
    const seasonDetail = batch.thisSeason;
    const moviesDetail = batch.movies;

    /* Un lot DEGRADE s'ecrit AUSSI, mais brievement et a part.

       L'entree du 29/08 refusait de l'ecrire, et elle avait raison sur son cas :
       une panne AniList de trente secondes gelait une page amputee (heroPool /
       thisSeason / movies vides) pour deux heures, longtemps apres le retour du
       service. Mais «ne pas ecrire» n'est pas le seul remede a «ecrire trop
       longtemps», et sur une panne LONGUE il se retourne : le repli Turso de
       `aniListHomepageBatch` balaie la table `anime` en entier, et le refus
       d'ecrire le faisait recommencer a CHAQUE rendu. Mesure pendant la panne du
       02/09/2026 : ~45 000 lignes lues par vue d'accueil, 60 M par jour, 87 % du
       quota mensuel Turso mange en huit jours.

       Deux cles plutot qu'une seule a TTL court : sinon un lot amputé ecraserait
       un lot sain encore valide. Et 120 s plutot que 2 h : c'est le delai au
       bout duquel le retour d'AniList redevient visible — le souci du 29/08,
       reduit de deux heures a deux minutes au lieu d'etre paye par un balayage
       par visiteur. */
    // Best-effort cache write — a failing Redis must not crash SSR. Awaited
    // together with the hero lookups below instead of before them.
    const cacheWrite = !redis
      ? Promise.resolve()
      : redis
        .set(
          batch.degraded ? HOME_KEY_DEGRADED : HOME_KEY,
          JSON.stringify({
            genre: genreDetail.props,
            detail: trendingDetail.props,
            populars: popularDetail.props,
            firstTrend: trendingDetail.props.data?.[0] || null,
            thisSeason: seasonDetail.props,
            movies: moviesDetail.props,
            heroPool: batch.heroPool?.props ?? null,
          }),
          "EX",
          batch.degraded ? HOME_TTL_DEGRADED : HOME_TTL,
        )
        .catch(() => {});

    // Meme piege du tableau vide truthy que dans la branche en cache ci-dessus.
    const [heroEntries] = await Promise.all([
      resolveHeroEntries(
        batch.heroPool?.props?.data?.length
          ? batch.heroPool.props.data
          : trendingDetail.props.data || [],
      ),
      cacheWrite,
    ]);

    return {
      props: {
        detail: slimRow(trendingDetail.props),
        populars: slimRow(popularDetail.props),
        upComing,
        firstTrend: pickFirstTrend(trendingDetail.props.data || []),
        heroEntries,
        thisSeason: slimRow(seasonDetail.props),
        movies: slimRow(moviesDetail.props),
      },
    };
  }
}

type HeroEntry = {
  id: number;
  title: { english: string | null; romaji: string | null };
  coverImage: { extraLarge?: string; color?: string } | null;
  /** Image en hauteur du telephone, en haute definition. */
  mobileImage?: string | null;
  bannerImage: string | null;
  description: string;
  status: string | null;
  titleImage: TitleImage | null;
};

type HomeProps = {
  detail: any;
  populars: any;
  upComing: any;
  firstTrend: any;
  heroEntries: HeroEntry[];
  thisSeason: any;
  movies: any;
};

/* ── Cinematic hero ──────────────────────────────────────────────────
   Full-bleed banner background, HD logo overlay (clearart deliberately
   excluded — see pickHeroLogo), side preview thumbnails of the next four
   trending titles, and large edge arrows for manual navigation. Hovering
   pauses the 8 s auto-advance; clicking a side thumb or an arrow swaps
   focus. The whole block fades into the page below via a tall bottom
   gradient so there's no visible seam.
   Hidden < lg so phones keep their lighter layout below.                */
const HERO_AUTO_INTERVAL_MS = 8000;
const STATUS_TAG: Record<string, { labelKey: string; dot: string }> = {
  RELEASING: { labelKey: "home.tagAiring", dot: "bg-emerald-400" },
  FINISHED: { labelKey: "home.tagFinished", dot: "bg-zinc-400" },
  NOT_YET_RELEASED: { labelKey: "home.tagSoon", dot: "bg-sky-400" },
  CANCELLED: { labelKey: "home.tagCancelled", dot: "bg-red-400" },
  HIATUS: { labelKey: "home.tagHiatus", dot: "bg-amber-400" },
};

/** La boite du heros : le fond, son double sous la barre et le contenu la partagent. */
const HERO_BOX =
  "as-hero-box as-bord-a-bord relative h-[calc(100svh-3rem)] max-h-[900px] min-h-[520px] max-lg:h-[calc(min(74svh,620px)+var(--as-nav-h))] max-lg:min-h-[calc(460px+var(--as-nav-h))] w-full";

/** L'affiche en hauteur pour un ecran en hauteur, l'image large sinon : couche, le
    telephone n'en montrait qu'une bande (24/12/2026, Luc). */
const HAUT = "(max-width: 1023px) and (orientation: portrait)";
const LARGE = "(min-width: 1024px), (orientation: landscape)";

/** Le fond de la diapo : image, degrades, voile du defilement. */
/** L'affiche sans texte du telephone, sur PC aussi (24/12/2026, Luc) ; l'image large
    seulement quand TMDB n'a pas d'affiche (`mobileImage` est alors ce fond). */
const heroLarge = (e: HeroEntry) =>
  e.mobileImage && !e.mobileImage.includes("/original/") ? e.mobileImage : e.bannerImage || e.coverImage?.extraLarge || null;

function HeroFond({ active, covering, preload }: { active: HeroEntry; covering: boolean; preload: boolean }) {
  // Fall back to coverImage when there's no banner (rare for top trending
  // but happens on brand-new entries). Cover stretched is uglier but still
  // gives us something to layer the gradient on.
  const bg = heroLarge(active);
  const accent = active.coverImage?.color || "#E94560";
  const mobileBg = active.mobileImage || active.coverImage?.extraLarge || active.bannerImage || null;
  const bgSet = heroAccueilSrcSet(bg);
  return (
    <>
      {/* Background banner. Keyed on the entry id so React swaps the
          <img> cleanly; framer-motion cross-fades + slow Ken-Burns zoom. */}
      {/* initial={false}: the slide present at first render is drawn at
          its final state, so the server HTML shows the banner instead of
          an opacity-0 box that waited for hydration + a 0.8 s fade (it was
          the page's LCP element). Later slides still cross-fade. */}
      <AnimatePresence mode="popLayout" initial={false}>
        <m.div
          key={`bg-${active.id}`}
          // Opacity-only crossfade. The previous 8 s Ken-Burns `scale`
          // animation ran continuously behind ~6 backdrop-blur layers
          // (badges, buttons, pills) — every animated frame forced the
          // browser to recompute all those blurs, which is what made the
          // hero stutter badly on first load (before images/layers were
          // warm). A static background lets the blurs composite once.
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
          /* 2 px de moins en bas : pendant le fondu, l'image depassait le degrade
             d'une fraction de pixel et tracait une ligne (23/12/2026, Luc). Le bas
             est deja opaque, rien d'autre ne change. */
          className="absolute inset-0 max-lg:bottom-[2px]"
        >
          {bg && !covering ? (
            /* <picture> with a desktop-only <source>: this hero lives in a
               `hidden lg:block` box, and next/image's `priority` preloaded
               its w1280 banner on phones too, where it is never shown and
               competed with the real mobile LCP. Below lg the <img> keeps a
               1×1 transparent GIF, so nothing is fetched. The preload is
               re-declared with the same media query. */
            <>
              {preload && (
                <Head>
                  <link
                    rel="preload"
                    as="image"
                    href={bg}
                    {...(bgSet ? { imageSrcSet: bgSet, imageSizes: "100vw" } : {})}
                    media={LARGE}
                    // @ts-expect-error fetchPriority not in the link typings
                    fetchpriority="high"
                  />
                  {mobileBg && (
                    <link
                      rel="preload"
                      as="image"
                      href={mobileBg}
                      media={HAUT}
                      // @ts-expect-error fetchPriority not in the link typings
                      fetchpriority="high"
                    />
                  )}
                </Head>
              )}
              <picture>
                <source media={LARGE} srcSet={bgSet ?? bg} sizes="100vw" />
                {/* Telephone : l'affiche sans texte de TMDB (`mobileImage`), a
                    defaut la pochette. La banniere AniList, 4,75:1, recadree en
                    hauteur, n'en montrait qu'un morceau flou. */}
                {mobileBg && <source media={HAUT} srcSet={mobileBg} />}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="
                  alt=""
                  decoding="async"
                  /* L'affiche est verticale : sur un ecran large, on en montre la tranche ou
                     sont les visages. */
                  className={`absolute inset-0 h-full w-full object-cover object-center ${bg === active.mobileImage ? "lg:object-[50%_20%] landscape:object-[50%_20%]" : ""}`}
                />
              </picture>
            </>
          ) : (
            <div
              className="absolute inset-0"
              style={{ backgroundColor: accent }}
            />
          )}
        </m.div>
      </AnimatePresence>

      {/* Cinematic gradients. Left fade boosts text contrast on the
          logo + CTA stack. */}
      <div className="absolute inset-0 bg-gradient-to-r from-primary via-primary/55 to-transparent max-lg:hidden" />
      {/* Tall bottom fade — the seam-killer. Uses EXPLICIT primary
          (#0c0d10) colour stops, not pure black, so it melts into the
          identically-coloured page below with no visible line. The
          bottom 20% is solid primary across the FULL width (both edges),
          then fades up — identical left and right, no asymmetric dark
          patch (the old bottom-left black vignette caused that). */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[70%]"
        style={{
          backgroundImage:
            "linear-gradient(to top, #0c0d10 0%, #0c0d10 20%, rgba(12,13,16,0.65) 48%, rgba(12,13,16,0) 100%)",
        }}
      />
      {/* Le meme fondu en haut, sous l'heure et la batterie : l'image y etait
          coupee net (telephone et tablette). */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[calc(var(--as-nav-h)+22%)] lg:hidden"
        style={{
          backgroundImage:
            "linear-gradient(to bottom, #0c0d10 0%, rgba(12,13,16,0.82) 22%, rgba(12,13,16,0.38) 58%, rgba(12,13,16,0) 100%)",
        }}
      />
      <div className="as-hero-voile" />
    </>
  );
}

function HeroBanner({
  entries,
  firstTrend,
  onPlay,
  stripDescription,
}: {
  entries: HeroEntry[];
  firstTrend: any;
  onPlay: () => void;
  stripDescription: (s: string) => string;
}) {
  const { t, i18n } = useTranslation();
  // Sous une fiche adoptée : rien à montrer, l'image attend la fermeture.
  const covering = useSheetCovering();
  // La barre reste transparente au-dessus de l'image, sur PC seulement : sur
  // telephone le heros commence sous elle.
  const [grandEcran, setGrandEcran] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const lit = () => setGrandEcran(mq.matches);
    lit();
    mq.addEventListener("change", lit);
    return () => mq.removeEventListener("change", lit);
  }, []);
  useNavFondu(grandEcran);
  // Stable list: SSR-provided entries, falling back to a single entry
  // synthesised from firstTrend when the fanart fetch returned empty.
  const list: HeroEntry[] =
    entries && entries.length > 0
      ? entries
      : firstTrend
        ? [
            {
              id: firstTrend.id,
              title: firstTrend.title,
              coverImage: firstTrend.coverImage,
              bannerImage: firstTrend.bannerImage || null,
              description: firstTrend.description || "",
              status: firstTrend.status || null,
              titleImage: null,
            },
          ]
        : [];

  // De retour sur l'accueil : la diapo qu'on regardait (lib/home/homeStore.ts).
  const [idx, setIdx] = useState(() => (dejaVenu() && vue.diapo < list.length ? vue.diapo : 0));
  useEffect(() => {
    vue.diapo = idx;
  }, [idx]);
  // `dir` drives the slide direction of the entrance animation so manual
  // prev/next feel directional (content slides in from the side you came
  // from) while the auto-advance always slides left→right.
  const [dir, setDir] = useState(1);

  const go = (next: number, direction: number) => {
    setDir(direction);
    setIdx(((next % list.length) + list.length) % list.length);
  };
  const prev = () => go(idx - 1, -1);
  const next = () => go(idx + 1, 1);

  /**
   * The rotation is HELD while the pointer is working the right rail.
   *
   * The rail covers are hover-preview anchors, and an auto-advance during a
   * preview is not merely a distraction: it reorders the rail under the
   * pointer, so the poster being inspected is replaced mid-hover by a
   * different title — the preview then belongs to an anime the user never
   * pointed at, and its anchor element is gone from the DOM.
   *
   * NOT a hover-pause on the hero as a whole, which is the thing this file
   * has always refused to do and still refuses: the hero is a viewport-sized
   * banner, the cursor rests on it by default, and pausing there would stop
   * the carousel for good. The rail is a 126px target that has to be aimed at.
   */
  const [railHeld, setRailHeld] = useState(false);
  const releaseRail = useCallback(() => setRailHeld(false), []);
  /**
   * What is LEFT of the current slide's time, so a hold suspends the countdown
   * instead of resetting it.
   *
   * A setTimeout cannot be paused, and re-running the effect on release with
   * the full interval is the same as restarting the slide — six seconds of
   * waiting thrown away because the pointer passed over a poster. So the
   * deadline is tracked in wall-clock time: entering the hold freezes whatever
   * remains of it, leaving it arms a timer for exactly that much.
   *
   * The pill needs no equivalent: its fill is a CSS animation and
   * `animation-play-state` resumes it where it stopped, which is the behaviour
   * this ref reproduces for the timer. The two are paused and resumed in the
   * same render, so they stay on the same clock.
   */
  const remainingRef = useRef(HERO_AUTO_INTERVAL_MS);
  const deadlineRef = useRef(0);
  /** Distinguishes "the slide changed" (full interval) from "the hold ended". */
  const timedIdxRef = useRef(idx);
  /* Sous une fiche ouverte (docs/FICHE-POIDS-PLAN.md §A) : le héros s'arrête
     comme sous un survol du rail, et reprend où il en était à la fermeture —
     plus de bannière suivante téléchargée pour une page que personne ne voit. */
  const asleep = useUnderAsleep();
  const held = railHeld || asleep;

  /**
   * What ENDS the hold, and why it isn't `onPointerLeave` on the rail.
   *
   * The preview card is portalled to <body> and opens centred on the poster,
   * which means it covers the very element the pointer is on: the rail sees a
   * leave the moment the preview it caused appears, and the rotation would
   * resume exactly when it must not. So the hold ends on a pointer that is
   * over neither the rail nor any preview popup — the two together are one
   * region, whatever the DOM thinks.
   */
  useEffect(() => {
    if (!railHeld) return;
    const onOver = (e: Event) => {
      const node = e.target as Element | null;
      if (!node || typeof node.closest !== "function") return;
      if (node.closest("[data-hero-rail]") || node.closest("[data-preview-popup]")) return;
      releaseRail();
    };
    document.addEventListener("pointerover", onOver, true);
    // Pointer gone from the window entirely: no further pointerover arrives,
    // so nothing else would ever release the hold.
    document.addEventListener("mouseleave", releaseRail);
    window.addEventListener("blur", releaseRail);
    return () => {
      document.removeEventListener("pointerover", onOver, true);
      document.removeEventListener("mouseleave", releaseRail);
      window.removeEventListener("blur", releaseRail);
    };
  }, [railHeld, releaseRail]);

  // Auto-advance. `idx` is in the deps so the countdown restarts from the full
  // interval whenever the slide changes — manual prev/next/dot clicks included
  // — keeping the cadence in sync with the progress-pill fill animation (which
  // also restarts each slide). `railHeld` is in there to suspend and RESUME it;
  // see remainingRef for why that is not the same as re-arming it.
  useEffect(() => {
    if (list.length < 2) return;
    // A new slide gets its whole interval; a released hold gets what was left.
    if (timedIdxRef.current !== idx) {
      timedIdxRef.current = idx;
      remainingRef.current = HERO_AUTO_INTERVAL_MS;
    }
    if (held) {
      // The previous run's cleanup has already cleared the timer, so all that
      // is left to do is remember how much of it had not elapsed.
      remainingRef.current = Math.max(0, deadlineRef.current - Date.now());
      return;
    }
    const wait = remainingRef.current;
    deadlineRef.current = Date.now() + wait;
    const t = window.setTimeout(() => {
      setDir(1);
      setIdx((i) => (i + 1) % list.length);
    }, wait);
    return () => window.clearTimeout(t);
  }, [list.length, idx, held]);

  /* LA DIAPO SUIVANTE, PRETE AVANT SON TOUR (19/12/2026) : son fond et son logo
     ne partaient qu'au changement, et le heros passait par un fond vide. Une
     seule a la fois, apres le chargement de la page, jamais sous une fiche. */
  const charge = useAfterLoadAll();
  useEffect(() => {
    if (!charge || asleep || covering || list.length < 2) return;
    if ((navigator as any).connection?.saveData) return;
    const e = list[(idx + 1) % list.length];
    // La meme image que <picture> prendra (HeroFond).
    const large = heroLarge(e);
    const fond = window.matchMedia(LARGE).matches
      ? window.innerWidth * (window.devicePixelRatio || 1) > 1280
        ? heroAccueilSrcSet(large)?.split(", ")[1].split(" ")[0] || large
        : large
      : e.mobileImage || e.coverImage?.extraLarge || e.bannerImage;
    void Promise.all([import("@/lib/fiche/store"), import("@/lib/fiche/scheduler")]).then(([{ decodeImage }, { P }]) => {
      for (const u of [fond, fanartSrcNow(e.titleImage?.url)]) if (u) void decodeImage(u, P.INTENT_IMG).catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charge, asleep, covering, idx, entries]);

  // Pre-translate EVERY carousel synopsis up front (the moment the list +
  // language are known), in parallel, so by the time the carousel auto-
  // advances to each slide its French text is already cached and renders
  // with zero English flash. Fire-and-forget; results land in the shared
  // translation cache that useTranslatedText reads from.
  // La langue DÉTECTÉE (getLang), pas celle d'i18next : celle-ci ne bascule
  // qu'après le chargement du fichier de langue, deux images après
  // l'hydratation, et le synopsis du héros restait en anglais ~1,1 s à la
  // première visite (docs/AFFICHAGE-DIAGNOSTIC.md). Les traductions partent
  // donc dès l'hydratation et sont souvent arrivées à la bascule.
  useEffect(() => {
    const lang = i18n.language !== "en" ? i18n.language : getLang();
    if (!list.length || lang === "en") return;
    prefetchTranslations(
      list.map((e) => stripDescription(e.description || "")),
      lang,
    );
  }, [list, i18n.language, stripDescription]);

  // Compute the active entry's synopsis BEFORE any early return so the
  // translation hook is always called in the same order (rules-of-hooks).
  // Guarded against an empty list (the early return below handles render).
  const safeActive = list.length ? list[idx % list.length] : null;
  const localizedDescription = useTranslatedText(
    safeActive ? stripDescription(safeActive.description || "") : "",
  );
  // Same rules-of-hooks discipline: call useFanartSrc BEFORE the early return,
  // off the guarded `safeActive`, so the hook order is stable across renders.
  // Hydration-safe: proxy URL on SSR + first client render, swaps to origin
  // after mount when the CF quota is flagged exhausted.
  const heroLogoSrc = useFanartSrc(safeActive?.titleImage?.url);

  if (list.length === 0) return null;
  const activeIdx = idx % list.length;
  const active = list[activeIdx];
  // Rail order: the CURRENTLY-FEATURED anime's cover first, then the rest
  // following the cycle order (wrap-around). Up to 5 thumbnails fit the
  // right rail without overflowing; the dots below still represent all 8.
  const RAIL_COUNT = Math.min(list.length, 5);
  const railEntries = Array.from(
    { length: RAIL_COUNT },
    (_, k) => list[(activeIdx + k) % list.length],
  );

  const title =
    active.title?.english || active.title?.romaji || "Untitled";
  const statusInfo = active.status ? STATUS_TAG[active.status] : null;

  /* Telephone : la meme vitrine, pas une autre. Elle etait `hidden lg:block`,
     l'accueil mobile commencait directement aux rangees. Tout ce qui l'adapte
     porte un prefixe `max-lg:` (le PC ne change pas), et un balayage du doigt
     passe au titre suivant / precedent — les fleches du rail sont lg-only. */
  const swipe = { x: 0, y: 0 };
  return (
    <div
      className="relative w-full"
      onTouchStart={(e) => {
        swipe.x = e.touches[0].clientX;
        swipe.y = e.touches[0].clientY;
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - swipe.x;
        const dy = e.changedTouches[0].clientY - swipe.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : prev)();
      }}
    >
      {/* L'IMAGE RESTE EN PLACE AU DEFILEMENT (19/12/2026, Luc : le meme effet que
          la banniere de la fiche, components/anime/v2/Hero.tsx). Sur PC : le
          contenu glisse dessus, un voile l'assombrit, et le calque fixe la
          repeint sous la barre (globals.css, as-hero-fixe / as-hero-voile /
          as-calque-barre). `-z-10` la met sous les rangees, dans le plan de la
          page (`isolate` sur son conteneur). Pas de bord visible en bas : a
          2000 px le voile est plein depuis longtemps. */}
      <div className="pointer-events-none as-coupe-bord absolute inset-x-0 top-0 -z-10 h-[2000px] overflow-clip" aria-hidden>
        <div className={`as-hero-fixe as-hero-accueil ${HERO_BOX}`}>
          <HeroFond active={active} covering={covering} preload={idx === 0} />
        </div>
      </div>
      {grandEcran && (
        <div className="as-calque-barre as-hero-accueil" aria-hidden>
          <div className={`${HERO_BOX} bg-primary`}>
            <HeroFond active={active} covering={covering} preload={false} />
          </div>
        </div>
      )}
      {/* Height is tied to the VIEWPORT, not to an aspect ratio, and that is the
          whole point: the fold has to land between the "Recently Watched"
          heading and its first row of cards. A fixed 780px box couldn't promise
          that — on a 900px-tall screen the cards poked above the fold, which is
          exactly what reads as clutter.

          calc(100svh - 3rem) leaves 48px below the hero, and the next section
          spends it as `lg:mt-6` (24px) plus its heading (~40px): the heading
          stays visible as the cue that there IS more page, and the cards start
          ~16px BELOW the fold. svh, not vh, so a mobile-style collapsing URL bar
          can't make the hero jump (irrelevant today — this block is lg-only —
          but vh is the wrong unit to leave behind).

          max-h caps it so an ultra-tall monitor doesn't get a 1400px hero; past
          ~950px of viewport the cards creep back into view, which is the
          deliberate trade — a hero taller than that looks worse than a sliver of
          the next row. min-h keeps a short laptop from crushing the text block.

          NOT measured in a browser: the 3rem comes from the heading's own
          type scale. If the cards still show, this is the number to raise. */}
      <div className={`${HERO_BOX} overflow-hidden`}>
        {/* Content column */}
        <div className="absolute inset-0 flex">
          {/* justify-END, not justify-between: the whole block (logo, tags,
              synopsis, CTAs) sits at the BOTTOM of the hero, immediately above
              the progress pills, with `gap-5` as the only space between them.

              justify-between pinned the logo under the navbar and let the
              column's height push everything apart, which left a large dead
              band across the middle of a 780px-tall hero and detached the text
              from its controls. Packing to the bottom also lines the block up
              with the cover rail on the right, which is bottom-anchored too
              (both still share pb-2).

              pt-16 stays as a floor, not as a position: it only matters when a
              very long synopsis would otherwise grow up under the navbar.

              gap-8 (32px), and the number accounts for something a purely
              structural reading misses. Above the buttons the boxes are 28px
              apart (the stack's `gap-5` = 20px, plus the CTA block's `mt-2` =
              8px) — but the synopsis is a PARAGRAPH, and its line box is taller
              than its glyphs: `text-lg` is an 18px font in a 28px line, so ~5px
              of half-leading sits below the last line, INSIDE the box. The
              visible gap under the text is therefore ~33px, not 28px.

              Below the buttons there is no such phantom space: a button's box
              ends where its background ends. So matching the two structurally
              (gap-7) left the lower gap looking tighter, which is exactly what
              it looked like. gap-8 (32px) matches the ~33px the eye actually
              sees, to within a pixel.

              NOT measured in a browser — derived from the Tailwind line-height
              (`text-lg` → 1.75rem). If this still reads unevenly, the value to
              tune is this one, and the reason it isn't a round number is the
              half-leading above. */}
          <div className="as-bord-texte flex w-full xl:w-[60%] lg:w-[65%] flex-col justify-end gap-8 pt-16 pb-2 pl-[7%] pr-8 max-lg:gap-4 max-lg:px-4 max-lg:pb-1">
            <AnimatePresence mode="wait" custom={dir} initial={false}>
              <m.div
                key={`stack-${active.id}`}
                custom={dir}
                variants={{
                  enter: (d: number) => ({ opacity: 0, x: d * 40 }),
                  center: { opacity: 1, x: 0 },
                  exit: (d: number) => ({ opacity: 0, x: d * -40 }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.45, ease: "easeOut" }}
                className="flex flex-col gap-5"
              >
                {/* HD logo (stylised title text). Falls back to a styled
                    <h1> when no logo fanart is available. */}
                {active.titleImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={heroLogoSrc}
                    alt={title}
                    width={680}
                    height={280}
                    /* CF transformation quota exhausted → proxied URL 429/502s
                       → fall back to the original fanart.tv file. */
                    onError={onFanartError}
                    /* Plain <img>, NOT next/image: with `priority` next/image
                       injects a <link rel=preload as=image> pinned to this
                       src. When onError swaps the src to assets.fanart.tv the
                       preload goes unconsumed → Chrome's "preloaded but not
                       used" warning. loading=eager + fetchPriority=high give
                       the same first-paint priority with no auto-preload. */
                    loading={idx === 0 ? "eager" : "lazy"}
                    // @ts-expect-error fetchPriority not in lib.dom yet
                    fetchpriority={idx === 0 ? "high" : undefined}
                    decoding="async"
                    className="h-auto w-auto max-h-[200px] max-w-[68%] max-lg:max-h-[110px] max-lg:max-w-[82%] object-contain object-left drop-shadow-[0_10px_30px_rgba(0,0,0,0.7)]"
                  />
                ) : (
                  <h1 className="font-outfit font-extrabold text-white text-5xl xl:text-6xl max-lg:text-3xl leading-[1.05] max-w-[85%] drop-shadow-[0_4px_16px_rgba(0,0,0,0.7)]">
                    {title}
                  </h1>
                )}

                {/* Metadata row */}
                <div className="flex items-center gap-2.5 flex-wrap">
                  {statusInfo && (
                    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-karla font-semibold tracking-wider text-white/90 backdrop-blur-sm border border-white/10">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${statusInfo.dot}`}
                      />
                      {t(statusInfo.labelKey)}
                    </span>
                  )}
                  <span className="rounded-full bg-action/20 px-3 py-1 text-xs font-karla font-semibold tracking-wider text-action border border-action/40 backdrop-blur-sm">
                    {t("home.trending")} #{idx + 1}
                  </span>
                </div>

                {/* Description (2 lines) */}
                <p className="font-roboto font-light text-base xl:text-lg max-lg:text-sm line-clamp-2 max-w-[88%] max-lg:max-w-full text-white/80">
                  {localizedDescription}
                </p>

                {/* CTAs + progress bar share a w-fit column so the bar
                    below the buttons is exactly as wide as the button row
                    (w-full on the bar = the column's content width = the
                    CTA row). Both live inside the per-slide motion stack so
                    the active pill remounts fresh each slide → the fill
                    animation restarts cleanly and the pills never vanish. */}
                <div className="flex flex-col gap-3 mt-2 w-fit">
                  <div className="flex items-center gap-3">
                    {/* Un LIEN, pas un bouton : l'intention de lecture (survol,
                        appui, lib/watch/watchInstant) ne reconnait que les liens
                        et prepare la video avant le clic. Le defilement s'arrete
                        sous la souris (meme retenue que le rail) : sinon chaque
                        anime qui passe dessous serait prepare a son tour. */}
                    <Link
                      href={watchHref(active.id)}
                      prefetch={false}
                      data-hero-rail=""
                      data-regarder=""
                      onPointerEnter={(e) => e.pointerType === "mouse" && setRailHeld(true)}
                      onClick={onPlay}
                      className="inline-flex items-center gap-2 rounded-full bg-action px-7 py-3 max-lg:px-5 font-karla font-semibold text-white text-sm tracking-wider shadow-lg shadow-action/40 outline-none focus:outline-none focus-visible:outline-none transition-[transform,background-color] hover:bg-action/90 hover:scale-[1.03]"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        className="h-8 w-8 max-lg:h-6 max-lg:w-6"
                      >
                        <path d="M8 5v14l11-7z" />
                      </svg>
                      {t("anime.watchNowCta")}
                    </Link>
                    <Link
                      href={`/en/anime/${active.id}`}
                      className="inline-flex items-center gap-2 rounded-full bg-white/10 px-7 py-3 max-lg:px-5 font-karla font-semibold text-white text-sm tracking-wider border border-white/15 backdrop-blur-sm outline-none focus:outline-none focus-visible:outline-none transition-colors hover:bg-white/20"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        className="h-8 w-8 max-lg:h-6 max-lg:w-6"
                      >
                        <path d="M11 17h2v-6h-2v6zm1-15C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zM11 9h2V7h-2v2z" />
                      </svg>
                      {t("anime.moreInfoCta")}
                    </Link>
                  </div>

                </div>
              </m.div>
            </AnimatePresence>

            {/* Segmented progress bar — outside AnimatePresence so it
                stays mounted across slide transitions. w-fit matches the
                CTA button row; flex-1 pills distribute evenly. Last child of
                a justify-end column, so it sits at the very bottom with the
                info block resting directly on top of it, and its bottom edge
                still aligns with the cover thumbnails on the right rail
                (both share pb-2). */}
            <div className="flex w-fit gap-2">
              {list.map((_, i) => {
                const isActive = i === idx % list.length;
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Go to trending ${i + 1}`}
                    onClick={() => go(i, i > idx ? 1 : -1)}
                    className={`relative h-1.5 w-12 max-lg:w-7 overflow-hidden rounded-full transition-colors ${
                      isActive ? "bg-white/20" : "bg-white/30 hover:bg-white/50"
                    }`}
                  >
                    {isActive && (
                      <span
                        className="absolute inset-y-0 left-0 w-full rounded-full bg-action"
                        style={{
                          transformOrigin: "left",
                          transform: list.length > 1 ? "scaleX(0)" : "scaleX(1)",
                          animation:
                            list.length > 1
                              ? `heroProgress ${HERO_AUTO_INTERVAL_MS}ms linear forwards`
                              : undefined,
                          // The pill is the visible half of the countdown, so it
                          // stops when the countdown does — a bar still filling
                          // with no advance behind it is a broken promise. And
                          // it RESUMES where it stopped, which is the whole
                          // point: `paused` freezes the fill, it never rewinds
                          // it, and the timer is made to match (remainingRef).
                          animationPlayState: held ? "paused" : "running",
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right rail — side preview thumbnails with the prev/next
              arrows sitting to their LEFT. Anchored to the lower right
              above the bottom gradient. Clicking a thumb jumps focus in
              the natural direction (right = forward). */}
          <div className="hidden lg:flex w-[35%] xl:w-[40%] flex-col items-end justify-end pb-2 pr-[5%]">
            {railEntries.length > 0 && (
              <div
                // The whole strip holds the rotation, arrows included: reaching
                // for "next" is aiming at this carousel too, and a slide that
                // fires on its own while you do is the same surprise.
                data-hero-rail
                className="flex items-center gap-3"
                onPointerEnter={() => setRailHeld(true)}
              >
                {/* Prev / next arrows — stacked to the left of the covers. */}
                {list.length > 1 && (
                  <div className="z-20 flex flex-col gap-2">
                    <button
                      type="button"
                      aria-label="Previous trending"
                      onClick={prev}
                      className="grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white backdrop-blur-md outline-none focus:outline-none transition-[transform,background-color] hover:bg-action hover:scale-110"
                    >
                      <svg viewBox="0 0 24 24" fill="currentColor" className="h-6 w-6">
                        <path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      aria-label="Next trending"
                      onClick={next}
                      className="grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white backdrop-blur-md outline-none focus:outline-none transition-[transform,background-color] hover:bg-action hover:scale-110"
                    >
                      <svg viewBox="0 0 24 24" fill="currentColor" className="h-6 w-6">
                        <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
                      </svg>
                    </button>
                  </div>
                )}
                {railEntries.map((e, k) => {
                  // k === 0 is the currently-featured anime (shown first per
                  // request) — highlight it with an action-coloured ring.
                  const realIdx = (activeIdx + k) % list.length;
                  const isCurrent = k === 0;
                  return (
                    <button
                      key={`${e.id}-${k}`}
                      type="button"
                      // Previewable like every other poster on the site. The
                      // rotation is what made this impossible before, not the
                      // markup — see railHeld.
                      {...previewAnchor(e.id)}
                      onClick={() => go(realIdx, k === 0 ? 0 : 1)}
                      /* Sous 1280 px, cinq affiches passaient sur « Plus d'infos » et
                         le resume (iPad couche, petite fenetre) : deux y tiennent. */
                      className={`${k > 1 ? "max-xl:hidden " : ""}group relative h-[180px] w-[126px] shrink-0 overflow-hidden rounded-xl shadow-xl outline-none focus:outline-none transition-[transform,border-color] duration-300 hover:scale-[1.06] ${
                        isCurrent
                          ? "border-2 border-action"
                          : "border border-white/10 hover:border-action/60"
                      }`}
                    >
                      {e.coverImage?.extraLarge && !covering ? (
                        // La taille de la case (126 px) : 230 px suffisent, la
                        // grande (460 px, ~110 Ko) pour un ecran haute densite.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverUrl(e.coverImage, "card") ?? e.coverImage.extraLarge}
                          srcSet={`${coverUrl(e.coverImage, "card") ?? e.coverImage.extraLarge} 1x, ${e.coverImage.extraLarge} 2x`}
                          loading="lazy"
                          decoding="async"
                          alt={
                            e.title?.english ||
                            e.title?.romaji ||
                            "thumbnail"
                          }
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-white/5" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 p-2.5">
                        <span className="block truncate text-[11px] font-karla font-semibold text-white">
                          {e.title?.english || e.title?.romaji || ""}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface SessionTypes {
  name: string;
  picture: Picture;
  sub: string;
  token: string;
  id: number;
  image: Image;
  list: string[];
  version: string;
  iat: number;
  exp: number;
  jti: string;
}

interface Picture {
  large: string;
  medium: string;
}

interface Image {
  large: string;
  medium: string;
}

/** L'historique de l'appareil, un anime par ligne, le plus recent d'abord. */
function readLocalHistory(): any[] {
  let parsed: Record<string, any> | null = null;
  try {
    const raw = localStorage.getItem("artplayer_settings");
    parsed = raw ? JSON.parse(raw) : null;
  } catch {}
  if (!parsed || typeof parsed !== "object") return [];
  const arr = (Object.values(parsed) as any[]).sort(
    (a: any, b: any) =>
      new Date(b?.createdAt || 0).getTime() -
      new Date(a?.createdAt || 0).getTime(),
  );
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  return arr.filter((entry: any) => {
    if (entry?.aniId) {
      const key = String(entry.aniId);
      if (seenIds.has(key)) return false;
      seenIds.add(key);
      return true;
    }
    const titleKey = String(entry?.aniTitle || "").toLowerCase().trim();
    if (!titleKey || seenTitles.has(titleKey)) return false;
    seenTitles.add(titleKey);
    return true;
  });
}

export default function Home(pageProps: HomeProps) {
  const {
    detail,
    populars,
    upComing,
    firstTrend,
    heroEntries,
    thisSeason,
    movies,
  } = pageProps;
  /* Tout ce que la page affiche est dans son PREMIER rendu quand on y revient :
     sinon sa hauteur change apres coup et Retour tombe au mauvais endroit. */
  useEffect(() => {
    gardeProps({ detail, populars, upComing, firstTrend, heroEntries, thisSeason, movies });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail]);
  const { data: sessions }: any = useSession();
  const userSession: SessionTypes = sessions?.user;
  const { t } = useTranslation();

  /* UNE requete AniList au lieu de trois. Il y avait un appel filtre sur
     CURRENT, un sur PLANNING et un sans filtre — or le troisieme contient deja
     les deux autres : AniList range chaque statut dans sa propre liste
     (`status` de la liste), triee pareil (UPDATED_TIME_DESC). Les deux lectures
     plus bas cherchent la liste par son statut, elles voient donc les memes
     entrees. Deux allers-retours de moins par accueil connecte, sur le quota
     AniList du visiteur (90 req/min par IP). */
  const {
    anime: release,
    recommendations,
    loading: releaseLoading,
  }: {
    anime: CurrentMediaTypes[];
    recommendations: CurrentMediaTypes[];
    loading: boolean;
  } = GetMedia(sessions, {
    // Only this call feeds a carousel from the recommendations page.
    withRecs: true,
  });
  const currentLoading = releaseLoading;
  const planLoading = releaseLoading;

  const router = useRouter();

  const [schedules, setSchedules] = useState(null);
  const [anime, setAnime] = useState<any[]>(() => (dejaVenu() && upComing) || []);

  const [recentAdded, setRecentAdded] = useState<any[]>(() => recentConnu()?.data ?? []);

  async function getRecent() {
    const data = await fetch(`/api/v2/etc/recent/1`)
      .then((res) => res.json())
      .catch((err) => console.log(err));

    // Un echec, ou une liste vide (AniList en panne), garde ce qui est affiche.
    if (!data?.results?.length) return;
    gardeRecent(data.results);
    setRecentAdded(data.results);
  }

  useEffect(() => {
    if (userSession?.version) {
      if (userSession?.version !== "1.0.1") {
        signOut({ redirect: true });
      }
    }
  }, [userSession?.version]);

  useEffect(() => {
    const connu = recentConnu();
    if (!connu || Date.now() - connu.at > FRAIS_MS) getRecent();
  }, []);

  const update = () => {
    setAnime((prevAnime) => prevAnime.slice(1));
  };

  useEffect(() => {
    if (upComing && upComing.length > 0) {
      setAnime(upComing);
    }
  }, [upComing]);

  const [releaseData, prog] = useMemo(() => {
    const releasingAnime: any[] = [];
    const progress: any[] = [];
    const seenIds = new Set<number>();
    ((release || []) as any[]).forEach((list: any) => {
      list.entries.forEach((entry: any) => {
        if (entry.media.status === "RELEASING" && !seenIds.has(entry.media.id)) {
          releasingAnime.push(entry.media);
          seenIds.add(entry.media.id);
        }
        progress.push(entry);
      });
    });
    return [releasingAnime, progress];
  }, [release]);

  const [listAnime, planned] = useMemo(() => {
    const de = (status: string): any[] =>
      (userSession?.name && (release || []).find((l) => l.status === status)?.entries.map(({ media }) => media).filter(Boolean)) || [];
    return [de("CURRENT"), de("PLANNING")];
  }, [release, userSession?.name]);

  const [user, setUser] = useState<any[] | null>(() => (dejaVenu() ? readLocalHistory() : null));
  const [removed, setRemoved] = useState();

  const popular = populars?.data;

  /* La ligne Postgres du compte (reglage « profil prive »), creee une fois :
     retenue par appareil, renvoyee chaque semaine. */
  useEffect(() => {
    const name = userSession?.name;
    if (!name) return;
    const ensuredKey = `as:userEnsured:${name}`;
    try {
      if (Date.now() - Number(localStorage.getItem(ensuredKey) || 0) < 7 * 24 * 3600 * 1000) return;
    } catch {}
    fetch(`/api/user/profile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    })
      .then((r) => {
        if (r.ok) {
          try {
            localStorage.setItem(ensuredKey, String(Date.now()));
          } catch {}
        }
      })
      .catch(() => {});
  }, [userSession?.name]);

  /* « Continuer » = l'historique de l'appareil, que cloudSync garde egal a celui
     du compte (19/12/2026). L'accueil attendait avant lui une fonction Vercel et
     Postgres (0,2 a 1,2 s, a chaque retour) pour des lignes sans anime, ni titre,
     ni image (368 sur 368, plus ecrites depuis le 30/07) : jamais affichables. */
  useEffect(() => {
    const lis = () => setUser(readLocalHistory());
    lis();
    // Le compte vient de rendre l'historique d'un autre appareil.
    window.addEventListener("aniscroll:cloudPull", lis);
    return () => window.removeEventListener("aniscroll:cloudPull", lis);
  }, [removed]);

  function removeHtmlTags(text: string): string {
    return text?.replace(/<[^>]+>/g, "");
  }

  return (
    <LazyMotion features={loadMotionFeatures}>
      <Head>
        <title>AniScroll • Beta</title>
        <meta charSet="UTF-8"></meta>
        <link rel="icon" type="image/png" href="/icon-64.png" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta
          name="description"
          content="Discover your new favorite anime or manga title! AniScroll offers a vast library of high-quality content, accessible on multiple devices and without any interruptions. Start using AniScroll today!"
        />
        <meta
          name="keywords"
          content="anime, anime streaming, anime streaming website, anime streaming free, anime streaming website free, anime streaming website free english subbed, anime streaming website free english dubbed, anime streaming website free english subbed and dubbed, anime streaming webs
          ite free english subbed and dubbed download, anime streaming website free english subbed and dubbed"
        />
        <meta name="robots" content="index, follow" />

        <meta property="og:type" content="website" />
        <meta
          property="og:title"
          content="AniScroll - Free Anime and Manga Streaming"
        />
        <meta
          property="og:description"
          content="Discover your new favorite anime or manga title! AniScroll offers a vast library of high-quality content, accessible on multiple devices and without any interruptions. Start using AniScroll today!"
        />
        <meta property="og:image" content="/logo.png" />
        <meta property="og:site_name" content="AniScroll" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta
          name="twitter:title"
          content="AniScroll - Free Anime and Manga Streaming"
        />
        <meta
          name="twitter:description"
          content="Discover your new favorite anime or manga title! AniScroll offers a vast library of high-quality content, accessible on multiple devices and without any interruptions. Start using AniScroll today!"
        />
        <meta name="twitter:image" content="/logo.png" />
      </Head>

      <Navbar withNav={true} home={true} />
      <div className="isolate h-auto w-screen bg-primary text-[#dbdcdd] as-bleed">
        <HeroBanner
          entries={heroEntries}
          firstTrend={firstTrend}
          onPlay={() => {
            /* « Coup de projecteur » : lancer un episode depuis le carrousel de
               l'accueil. Pose au CLIC et non a la fin de l'episode -- c'est ici,
               et seulement ici, qu'on sait d'ou vient la lecture ; la page de
               lecture, elle, ne saura jamais par quelle porte on est entre. */
            import("@/lib/badges/facts")
              .then((f) => f.recordFlag("spotlight"))
              .catch(() => {});
          }}
          stripDescription={removeHtmlTags}
        />


        {sessions && (
          <div className="flex items-center justify-center lg:bg-none mt-4 lg:mt-0 w-screen">
            <div className="lg:w-[85%] w-screen px-5 lg:px-0 lg:text-4xl flex items-center gap-3 text-2xl font-bold font-karla">
              <>
                {t(getGreetingKey())},
                <h1 className="lg:hidden">{sessions?.user.name}</h1>
              </>
              <button
                onClick={() => signOut()}
                className="hidden text-center relative lg:flex justify-center group"
              >
                {sessions?.user.name}
                <span className="absolute text-sm z-50 w-20 text-center bottom-11 text-white shadow-lg opacity-0 bg-secondary p-1 rounded-md font-karla font-light invisible group-hover:visible group-hover:opacity-100 duration-300 transition-[opacity,visibility]">
                  Sign Out
                </span>
              </button>
            </div>
          </div>
        )}

        {/* lg:mt-6, not mt-16: this wrapper holds EVERY section below the hero,
            so its top margin is the hero-to-"Recently Watched" gap and nothing
            else — shrinking it slides the whole column up without touching the
            spacing BETWEEN sections (that lives in each section's own margins).
            The hero's own bottom padding (pb-2) is already at its floor, so
            this is the only remaining lever on that gap. */}
        {/* Sections VISIBLES dès le HTML (07/12/2026, passe vitesse) : elles
            étaient des m.div/m.section framer à `initial={{ opacity: 0 }}`, donc
            rendues transparentes par le serveur et montrées seulement après le
            chargement du code + l'hydratation + l'entrée à l'écran — plusieurs
            secondes sur téléphone. Le glissement à l'apparition est retiré. */}
        <div className="lg:mt-6 mt-5 flex flex-col items-center">
          <div
            className="w-screen flex-none lg:w-[95%] xl:w-[87%]"
          >
            {user && user?.length > 0 && user?.some((i) => i?.watchId || i?.aniId) && (
              <section
                key="recentlyWatched"
              >
                <Content
                  ids="recentlyWatched"
                  section="Recently Watched"
                  userData={user}
                  userName={userSession?.name}
                  setRemoved={setRemoved}
                />
              </section>
            )}

            {sessions && releaseData?.length > 0 && (
              <section
                key="onGoing"
              >
                <Content
                  ids="onGoing"
                  section="On-Going Anime"
                  data={releaseData}
                  og={prog}
                  userName={userSession?.name}
                />
              </section>
            )}
            {/* Reserve the row's height while the signed-in user's lists are
                still loading, so the carousel doesn't pop in and shove the
                sections below it down the page. */}
            {sessions && releaseLoading && releaseData?.length === 0 && (
              <CarouselSkeleton variant="landscape" />
            )}

            {sessions && listAnime && listAnime?.length > 0 && (
              <section
                key="listAnime"
              >
                <Content
                  ids="listAnime"
                  section="Your Watch List"
                  data={listAnime}
                  og={prog}
                  userName={userSession?.name}
                />
              </section>
            )}
            {sessions && currentLoading && !listAnime?.length && (
              <CarouselSkeleton />
            )}

            {recommendations.length > 0 && (
              <section
                key="recommendationAnime"
              >
                <Content
                  ids="recommendationAnime"
                  section="Recommendations"
                  data={recommendations}
                />
              </section>
            )}
            {sessions && currentLoading && recommendations.length === 0 && (
              <CarouselSkeleton />
            )}

            {/* SECTION 2 */}
            {sessions && planned && planned?.length > 0 && (
              <section
                key="plannedAnime"
              >
                <Content
                  ids="plannedAnime"
                  section="Your Plan"
                  data={planned}
                  userName={userSession?.name}
                />
              </section>
            )}
            {sessions && planLoading && !planned?.length && (
              <CarouselSkeleton />
            )}
          </div>

          <div
            className="w-screen flex-none lg:w-[95%] xl:w-[87%]"
          >
            {/* SECTION 3 */}
            {recentAdded?.length > 0 && (
              <section
                key="recentAdded"
              >
                <Content
                  ids="recentAdded"
                  section="Freshly Added"
                  data={recentAdded}
                />
              </section>
            )}

            {/* SECTION 4 */}
            {detail && (
              <section
                key="trendingAnime"
              >
                <Content
                  ids="trendingAnime"
                  section="Trending Now"
                  data={detail.data}
                />
              </section>
            )}

            {/* This Season — current-quarter anime by popularity */}
            {thisSeason?.data?.length > 0 && (
              <section
                key="thisSeason"
              >
                <Content
                  ids="thisSeason"
                  section="This Season"
                  data={thisSeason.data}
                />
              </section>
            )}
            {/* <div className="w-full h-[150px] bg-white flex-center my-5 text-black">
              ad banner
            </div> */}

            {/* Schedule */}
            {anime.length > 0 && (
              <section
                key="schedule"
              >
                <Schedule
                  data={anime[0]}
                  anime={anime}
                  update={update}
                  scheduleData={schedules}
                />
              </section>
            )}

            {/* SECTION 5 */}
            {popular && (
              <section
                key="popularAnime"
              >
                <Content
                  ids="popularAnime"
                  section="Popular Anime"
                  data={popular}
                />
              </section>
            )}

            {/* Popular Movies — MOVIE-format anime by popularity */}
            {movies?.data?.length > 0 && (
              <section
                key="popularMovies"
              >
                <Content
                  ids="popularMovies"
                  section="Popular Movies"
                  data={movies.data}
                />
              </section>
            )}

            <section
              key="Genres"
            >
              <Genres />
            </section>
          </div>
        </div>
      </div>
      <Footer />
    </LazyMotion>
  );
}

export interface CurrentMediaTypes {
  status?: string;
  name: string;
  entries: Entry[];
}

export interface Entry {
  id: number;
  mediaId: number;
  status: string;
  progress: number;
  score: number;
  media: Media;
}

export interface Media {
  id: number;
  status: string;
  nextAiringEpisode: any;
  title: Title;
  episodes: number;
  coverImage: CoverImage;
}

export interface Title {
  english: string;
  romaji: string;
}

export interface CoverImage {
  large: string;
}

export interface UserDataType {
  id: string;
  name: string;
  setting: Setting;
  WatchListEpisode: WatchListEpisode[];
}

export interface Setting {
  CustomLists: boolean;
}

export interface WatchListEpisode {
  id: string;
  aniId?: string;
  title?: string;
  aniTitle?: string;
  image?: string;
  episode?: number;
  timeWatched?: number;
  duration?: number;
  provider?: string;
  nextId?: string;
  nextNumber?: number;
  dub?: boolean;
  createdDate: string;
  userProfileId: string;
  watchId: string;
}
