/**
 * Le catalogue AniList dans la table `anime` : LA requête et LA mise à jour,
 * communes à la tâche de nuit (refresh-cache.mjs) et au surveillant
 * (tools/veille/). Une seule copie, sinon elles divergent — le 05/12/2026 une
 * requête allégée réécrivait les copies complètes de la page.
 */

// ─── Fields: the PAGE's query (lib/graphql/query.js mediaInfoQuery), plus ────
// the catalogue's own extras (trending, streamingEpisodes, updatedAt, …).
//
// 05/12/2026 (decided by Luc): this job used to ask for a lighter shape — no
// `isGeneralSpoiler` on tags, no score/year on recommendations, no studio
// `siteUrl`, no `siteUrl`, no voice actors — and REWROTE the full copy the page
// had stored. `hasInfoShape` (lib/anime/ficheProps.ts) then refused the row, so
// the fiche route (/api/v2/fiche) answered « missing why=info » and these
// titles could never be preloaded: a click on one of them paid a full AniList
// render (~1.5 s). Measured on FMA Brotherhood's recommendations: 4-8 of 19.
// Every row this job writes is now a full fiche. Keep the two queries in step:
// a field the page reads and this job omits brings the problem back.
export const FIELDS = `
  id idMal type format status description(asHtml:false)
  season seasonYear episodes duration
  startDate { year month day } endDate { year month day }
  countryOfOrigin source(version: 3) hashtag isAdult siteUrl
  averageScore meanScore popularity favourites trending
  genres synonyms
  title { romaji english native userPreferred }
  coverImage { extraLarge large medium color }
  bannerImage
  trailer { id site thumbnail }
  tags { id name description rank category isMediaSpoiler isGeneralSpoiler }
  studios { edges { isMain node { id name siteUrl } } }
  externalLinks { id url site type language color icon }
  streamingEpisodes { title thumbnail url site }
  nextAiringEpisode { airingAt episode timeUntilAiring }
  rankings { id rank type format year season allTime context }
  relations {
    edges {
      id
      relationType(version: 2)
      node {
        id format type status(version: 2) episodes seasonYear
        title { romaji english native userPreferred }
        bannerImage
        coverImage { extraLarge large color }
      }
    }
  }
  characters(sort: [ROLE, RELEVANCE], perPage: 24) {
    edges {
      role
      node {
        id
        image { large medium }
        name { full userPreferred }
      }
      voiceActors(language: JAPANESE) {
        id
        name { full userPreferred }
        image { medium }
      }
    }
  }
  recommendations(sort: RATING_DESC, perPage: 16) {
    nodes {
      mediaRecommendation {
        id
        title { romaji english userPreferred }
        seasonYear
        averageScore
        coverImage { extraLarge large color }
      }
    }
  }
  updatedAt
`;

import { ecrireData } from "../../lib/db/animeData.mjs";

export const HOUR = 3600;
export const DAY = 86400;
export function ttlForStatus(s) {
  switch (s) {
    case "RELEASING":         return HOUR;
    case "NOT_YET_RELEASED":  return DAY;
    case "FINISHED":          return 30 * DAY;
    case "CANCELLED":
    case "HIATUS":            return 7 * DAY;
    default:                  return 7 * DAY;
  }
}

/** Les écritures d'un lot de titres : la ligne `anime` et son index plein texte. */
export function upsertOps(mediaList) {
  const now = Math.floor(Date.now() / 1000);
  const ops = [];
  for (const m of mediaList) {
    if (!m?.id) continue;
    const expiresAt = now + ttlForStatus(m.status);
    const { data: dataJson, br } = ecrireData(m);
    const synonymsStr = (m.synonyms || []).join(" ");
    ops.push({
      sql: `INSERT INTO anime
              (id, id_mal, status, format, type, season, season_year,
               popularity, average_score, is_adult, data, br,
               anilist_updated_at, last_fetched_at, expires_at, last_accessed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              id_mal             = COALESCE(excluded.id_mal,             anime.id_mal),
              status             = COALESCE(excluded.status,             anime.status),
              format             = COALESCE(excluded.format,             anime.format),
              type               = COALESCE(excluded.type,               anime.type),
              season             = COALESCE(excluded.season,             anime.season),
              season_year        = COALESCE(excluded.season_year,        anime.season_year),
              popularity         = COALESCE(excluded.popularity,         anime.popularity),
              average_score      = COALESCE(excluded.average_score,      anime.average_score),
              is_adult           = excluded.is_adult,
              data               = excluded.data,
              br                 = excluded.br,
              anilist_updated_at = COALESCE(excluded.anilist_updated_at, anime.anilist_updated_at),
              last_fetched_at    = excluded.last_fetched_at,
              expires_at         = excluded.expires_at,
              last_accessed_at   = COALESCE(anime.last_accessed_at,      excluded.last_accessed_at)`,
      args: [
        m.id, m.idMal ?? null, m.status ?? null, m.format ?? null, m.type ?? null,
        m.season ?? null, m.seasonYear ?? null,
        m.popularity ?? null, m.averageScore ?? null,
        m.isAdult ? 1 : 0,
        dataJson, br,
        m.updatedAt ?? null, now, expiresAt, now,
      ],
    });
    ops.push({ sql: "DELETE FROM anime_fts WHERE rowid = ?", args: [m.id] });
    ops.push({
      sql: `INSERT INTO anime_fts (rowid, romaji, english, native, synonyms)
              VALUES (?, ?, ?, ?, ?)`,
      args: [
        m.id,
        m.title?.romaji ?? "",
        m.title?.english ?? "",
        m.title?.native ?? "",
        synonymsStr,
      ],
    });
  }
  return ops;
}
