import { listAnime } from "../db/anime";
import { anilistFetch } from "./anilistFetch";
import { boundedSet } from "../boundedSet";

const HOMEPAGE_TTL = 30 * 60 * 1000;

// Manual outage simulator — set MOCK_ANILIST_DOWN=1 in .env.local to test the
// Turso fallback path without actually breaking AniList.
const MOCK_DOWN = process.env.MOCK_ANILIST_DOWN === "1";

/**
 * Map AniList Media JSON pulled from Turso into the shape the homepage
 * components expect. Turso stores the full Tier-1 payload so the shape is
 * already very close — we just trim down to the same fields the live
 * query returns.
 */
function shapeFromCache(media) {
  return {
    id: media.id,
    idMal: media.idMal ?? null,
    status: media.status ?? null,
    title: media.title ?? { romaji: null, english: null },
    bannerImage: media.bannerImage ?? null,
    coverImage: media.coverImage ?? { extraLarge: null, color: null },
    description: media.description ?? "",
  };
}

/**
 * Last-resort fallback when AniList is unreachable. Pulls the requested
 * number of anime from Turso in the requested sort order. Returns null
 * when Turso is empty or unconfigured (caller falls back to []).
 */
async function fallbackFromDb(sort, perPage = 15) {
  try {
    const rows = await listAnime(sort, perPage);
    if (!rows || rows.length === 0) return null;
    return rows.map(shapeFromCache);
  } catch (e) {
    console.warn("Turso fallback failed:", e.message);
    return null;
  }
}

/**
 * Batch fetch ALL homepage data in ONE GraphQL request using aliases.
 * Since 23/11/2026 each aliased `Page` counts toward AniList's rate limit: this
 * request costs 6 of the 30 points per minute (anilistFetch counts them). Its
 * result is cached, so it stays rare.
 */
const HOMEPAGE_BATCH_QUERY = `
  query HomeBatch($perPage: Int!, $season: MediaSeason!, $seasonYear: Int!, $noteeSaison: MediaSeason!, $noteeAn: Int!, $jour: FuzzyDateInt!, $bientot: FuzzyDateInt!, $avant: FuzzyDateInt!) {
    trending: Page(page: 1, perPage: $perPage) {
      media(sort: TRENDING_DESC, type: ANIME) {
        id idMal status
        title { romaji english }
        bannerImage
        coverImage { extraLarge color }
        description
      }
    }
    # The hero carousel's pool — Hayase's exact query
    # (hayase-app/interface, src/lib/components/ui/banner/banner.svelte):
    # the current season's best-SCORED titles, minus what hasn't aired.
    #
    # NOT the trending list, and that distinction is the whole point. Trending
    # is dominated by evergreens — One Piece, Bleach, Naruto — which is what
    # made the hero feel frozen. Scoping to the season and ranking by score
    # gives "what's good right now", which is what a hero is for.
    # La bande-annonce compte : Hayase garde un titre sans banniere s'il a une bande-annonce.
    # Notre ecart avec Hayase (Luc, 01/01/2027) : au moins 2000 personnes sur AniList.
    # Les premiers jours d'une saison, moins de 15 titres sont sortis : tous passaient,
    # meme les inconnus. En pleine saison, ce seuil ne change rien.
    heroPool: Page(page: 1, perPage: $perPage) {
      media(season: $season, seasonYear: $seasonYear, status_not: NOT_YET_RELEASED, format_not: MUSIC, genre_not_in: ["Hentai"], popularity_greater: 1999, sort: SCORE_DESC, type: ANIME) {
        id idMal status
        title { romaji english }
        bannerImage
        coverImage { extraLarge color }
        description
        trailer { id site }
      }
    }
    # « Les meilleurs de la saison » : la saison qui a deja des notes (saisonNotee).
    best: Page(page: 1, perPage: $perPage) {
      media(season: $noteeSaison, seasonYear: $noteeAn, status_not: NOT_YET_RELEASED, isAdult: false, sort: SCORE_DESC, type: ANIME) {
        id status episodes averageScore bannerImage
        title { romaji english }
        coverImage { extraLarge color }
      }
    }
    # « Prochainement » : les premiers episodes des semaines a venir.
    upcoming: Page(page: 1, perPage: 30) {
      media(status: NOT_YET_RELEASED, startDate_greater: $jour, startDate_lesser: $bientot, isAdult: false, sort: POPULARITY_DESC, type: ANIME) {
        id status format
        title { romaji english }
        coverImage { extraLarge color }
        nextAiringEpisode { episode airingAt }
      }
    }
    # « Saison terminee, a enchainer » : finies depuis moins de trois mois.
    finished: Page(page: 1, perPage: $perPage) {
      media(status: FINISHED, format: TV, endDate_greater: $avant, isAdult: false, sort: POPULARITY_DESC, type: ANIME) {
        id status episodes duration
        title { romaji english }
        coverImage { extraLarge color }
      }
    }
    # Complete « Animes en cours » (lib/home/enCours.ts) et donne l'heure des
    # episodes a qui n'a pas de compte AniList (components/home/NouveauxEpisodes).
    airing: Page(page: 1, perPage: 50) {
      media(status: RELEASING, isAdult: false, sort: POPULARITY_DESC, type: ANIME) {
        id status episodes
        title { romaji english }
        coverImage { extraLarge color }
        nextAiringEpisode { episode airingAt }
      }
    }
  }
`;

// AniList's MediaSeason enum is keyed by calendar quarter. Returns the
// current { season, seasonYear } for the "This Season" carousel.
function currentSeason(now = new Date()) {
  const m = now.getMonth(); // 0-11
  const season =
    m <= 2 ? "WINTER" : m <= 5 ? "SPRING" : m <= 8 ? "SUMMER" : "FALL";
  return { season, seasonYear: now.getFullYear() };
}

/** Au debut d'une saison presque rien n'est note : on garde la precedente 25 jours. */
export const saisonNotee = () => currentSeason(new Date(Date.now() - 25 * 86_400_000));

/** Une date en `FuzzyDateInt` d'AniList, a `jours` d'ici. */
function fuzzy(jours) {
  const d = new Date(Date.now() + jours * 86_400_000);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

let homepageCache = null;

export async function aniListHomepageBatch() {
  if (homepageCache && Date.now() - homepageCache.t < HOMEPAGE_TTL) {
    return homepageCache.value;
  }

  const { season, seasonYear } = currentSeason();
  const notee = saisonNotee();

  try {
    if (MOCK_DOWN) throw new Error("MOCK_ANILIST_DOWN");
    const json = await anilistFetch({
      query: HOMEPAGE_BATCH_QUERY,
      variables: { perPage: 15, season, seasonYear, noteeSaison: notee.season, noteeAn: notee.seasonYear, jour: fuzzy(-1), bientot: fuzzy(75), avant: fuzzy(-85) },
      timeoutMs: 5000,
      label: "homepageBatch",
      // The home page keeps the result under its own key for longer than the
      // 30 min response cache: that SET (~60 KB) could never be read.
      cacheSuccess: false,
    });
    if (!json) throw new Error("anilistFetch returned null");
    const value = {
      trending: { props: { data: json?.data?.trending?.media || [] } },
      heroPool: { props: { data: json?.data?.heroPool?.media || [] } },
      best: json?.data?.best?.media || [],
      upcoming: json?.data?.upcoming?.media || [],
      finished: json?.data?.finished?.media || [],
      airing: { props: { data: json?.data?.airing?.media || [] } },
    };
    if (value.trending.props.data.length > 0) {
      homepageCache = { t: Date.now(), value };
    }
    return value;
  } catch (e) {
    console.warn("AniList homepage batch error:", e.message);
    if (homepageCache) return homepageCache.value;
    // Trending comes from Turso; null if Turso is empty/unreachable → [].
    const trendingRows = await fallbackFromDb("TRENDING_DESC", 15);
    return {
      /* Ce lot est DEGRADE : il vient de Turso, pas d'AniList, et la moitie
         saison (heroPool / best / upcoming / finished) est vide faute de repli fiable.
         Le drapeau existe pour une seule raison : l'appelant ne doit pas
         ECRIRE ce lot dans le cache Redis de deux heures. Sans lui, une panne
         AniList de trente secondes gelait une page d'accueil amputee pour deux
         heures, longtemps apres le retour du service. */
      degraded: true,
      trending: { props: { data: trendingRows || [] } },
      // No reliable Turso fallback for these — left empty so the sections
      // simply don't render rather than show wrong data.
      heroPool: { props: { data: [] } },
      best: [],
      upcoming: [],
      finished: [],
      airing: { props: { data: [] } },
    };
  }
}
