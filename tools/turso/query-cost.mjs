#!/usr/bin/env node
// LE COÛT DES REQUÊTES CHAUDES, MESURÉ — et un plafond par requête.
//
//   node tools/turso/query-cost.mjs          (lit .env / .env.local)
//
// Pourquoi (22/10/2026) : la requête des comptes d'illustrations du studio
// lisait 105 008 lignes par appel au lieu de ~1 000 — SQLite avait choisi
// l'index des étiquettes NSFW plutôt que celui de l'anime. Le code était
// juste, le plan ne l'était pas : 283 M de lignes en une semaine, 80 % du
// quota Turso du mois. Un test qui lit le code ne voit pas ça ; un test qui
// MESURE, si.
//
// Chaque cas reprend la requête telle que le code l'envoie, sur les animés les
// plus populaires (le pire cas : le plus d'images), et mesure `rows_read` par
// l'API HTTP de Turso. Au-dessus du plafond : sortie 1.
//
// Le SQL est COPIÉ ici, faute de pouvoir importer le TypeScript du site depuis
// un script nu. Pour que la copie ne dérive pas en silence, chaque cas nomme
// un fragment qui doit se trouver dans son fichier source : le changer là-bas
// fait échouer le test ici, et rappelle de mettre ce cas à jour.
//
// Coût d'une exécution : ~71 000 lignes lues (0,014 % du quota mensuel).
// Sans identifiants Turso (fork, clone neuf) : rien n'est mesuré, sortie 0.

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv, queryCost, DATABASES } from "./lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
loadEnv();

const missing = ["cache", "fanarts"].filter((k) => !process.env[DATABASES[k].url] || !process.env[DATABASES[k].token]);
if (missing.length) {
  console.log(`query-cost: identifiants Turso absents (${missing.join(", ")}) — rien à mesurer.`);
  process.exit(0);
}

/* Les animés de test : les plus populaires du cache, ceux qui ont le plus
   d'images — le pire cas d'une vraie liste. */
const top = await (async () => {
  const base = process.env.TURSO_DATABASE_URL.replace(/^libsql:/, "https:").replace(/\/$/, "");
  const r = await fetch(`${base}/v2/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TURSO_AUTH_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      requests: [
        { type: "execute", stmt: { sql: "SELECT id FROM anime WHERE popularity IS NOT NULL ORDER BY popularity DESC LIMIT 200" } },
        { type: "close" },
      ],
    }),
  }).then((x) => x.json());
  return r.results[0].response.result.rows.map((row) => Number(row[0].value));
})();
const ONE = top[0];
const ph = (n) => Array.from({ length: n }, () => "?").join(",");
const SAFE = ["safe", "safe-skipped", "manual-safe"];
/* Le score de lib/wallhaven/criteres.js (sqlScore) : sa forme compte pour le
   plan, pas ses coefficients exacts. */
const SCORE = `(w.favorites * CASE WHEN w.source IS NOT NULL AND w.source <> '' THEN 1.3 ELSE 1.0 END * CASE WHEN w.facet_type = 'illustration' THEN 1.2 ELSE 1.0 END)`;
const OK = "(w.serie_ok IS NULL OR w.serie_ok = 1)";

/* Le compte qui a le plus d'amis : le pire cas de la rangee « Tes amis regardent ». */
const AMIS = await (async () => {
  if (!process.env.TURSO_USERS_URL || !process.env.TURSO_USERS_TOKEN) return null;
  const r = await fetch(`${process.env.TURSO_USERS_URL.replace(/^libsql:/, "https:").replace(/\/$/, "")}/v2/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TURSO_USERS_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql: "SELECT user_id FROM friends WHERE state = 'friend' GROUP BY user_id ORDER BY COUNT(*) DESC LIMIT 1" } }, { type: "close" }] }),
  }).then((x) => x.json());
  return r.results?.[0]?.response?.result?.rows?.[0]?.[0]?.value ?? null;
})();

const CASES = [
  ...(AMIS
    ? [
        {
          /* Six lignes par ami au plus : amitie, compte, historique, reglages. */
          name: "ce que mes amis regardent (accueil)",
          db: "users",
          source: ["lib/auth/friends.ts", "ORDER BY d.updated_at DESC LIMIT ?`"],
          sql: `SELECT f.updated_at, u.id, u.profile_layout,
                 CASE WHEN u.profile_layout IS NULL THEN (SELECT json_extract(p.payload, '$."aniscroll:profileLayout"')
                   FROM user_data p WHERE p.user_id = u.id AND p.kind = 'prefs' AND json_valid(p.payload)) END AS disposition
          FROM friends f
          JOIN users u ON u.id = f.friend_id
          JOIN user_data d ON d.user_id = f.friend_id AND d.kind = 'recent'
          WHERE f.user_id = ? AND f.state = 'friend' AND u.status = 'active' AND d.updated_at > ?
          ORDER BY d.updated_at DESC LIMIT ?`,
          args: [AMIS, Date.now() - 30 * 86_400_000, 30],
          max: 1_500,
        },
      ]
    : []),
  {
    /* 24 episodes au plus, deux sources : 48 cles primaires. */
    name: "images des episodes de mes amis (accueil)",
    db: "fanarts",
    source: ["lib/db/tmdbStillsCache.ts", "SELECT cache_key, value FROM tmdb_stills_cache WHERE cache_key IN ("],
    sql: `SELECT cache_key, value FROM tmdb_stills_cache WHERE cache_key IN (${ph(48)})`,
    args: top.slice(0, 24).flatMap((id) => [`tmdbStills:v3:${id}`, `anizipStills:v1:${id}`]),
    max: 130,
  },
  {
    /* 24 animes au plus : 24 cles primaires. */
    name: "fonds des animes vus par mes amis (accueil)",
    db: "fanarts",
    source: ["lib/db/tmdbImagesCache.ts", "SELECT cache_key, value FROM tmdb_images_cache WHERE cache_key IN ("],
    sql: `SELECT cache_key, value FROM tmdb_images_cache WHERE cache_key IN (${ph(24)})`,
    args: top.slice(0, 24).map((id) => `tmdbImages:v3:${id}`),
    max: 60,
  },
  {
    name: "galerie fanart.tv d'un anime (loadFanarts)",
    db: "fanarts",
    source: ["lib/db/fanarts.ts", "AND +nsfw_label IN (${placeholders})"],
    sql: `SELECT type, url, language, likes, season, nsfw_label, nsfw_score FROM anime_fanarts
           WHERE anime_id = ? AND +nsfw_label IN (${ph(3)}) AND likes >= ? ORDER BY type, likes DESC`,
    args: [ONE, ...SAFE, 0],
    max: 3_000,
  },
  {
    name: "comptes fanart.tv de 200 animés (art-counts)",
    db: "fanarts",
    source: ["lib/db/fanarts.ts", "AND +nsfw_label IN ('safe', 'safe-skipped', 'manual-safe')"],
    sql: `SELECT anime_id, type, language FROM anime_fanarts
           WHERE anime_id IN (${ph(200)}) AND +nsfw_label IN ('safe', 'safe-skipped', 'manual-safe')`,
    args: top,
    max: 40_000,
  },
  {
    name: "comptes Wallhaven de 200 animés (art-counts)",
    db: "fanarts",
    source: ["lib/db/wallhavenImages.ts", "out[Number(row.anime_id)] = Math.min(Number(row.tout) || 0, TOP_PAR_TITRE)"],
    sql: `SELECT w.anime_id, COUNT(*) AS tout FROM wallhaven_image w
           WHERE w.anime_id IN (${ph(200)}) AND w.width >= ? AND w.height >= ? AND ${OK}
             AND ${SCORE} >= ? GROUP BY w.anime_id`,
    args: [...top, 1920, 1080, 10],
    /* 44 360 mesurées le 06/11/2026 sur les 200 plus populaires (une ligne
       par image). L'ancienne forme à ROW_NUMBER() en lisait ~4 par image :
       57 000 le 22/10, 186 000 le 03/11, la table grossissant. Le plafond
       garde la marge du remplissage en cours. */
    max: 100_000,
  },
  {
    name: "galerie Wallhaven d'un anime",
    db: "fanarts",
    source: ["lib/db/wallhavenImages.ts", "WHERE w.anime_id = ?"],
    sql: `SELECT w.wh_id, w.path, w.thumb FROM wallhaven_image w
           WHERE w.anime_id = ? AND w.width >= ? AND w.height >= ? AND ${OK}
           ORDER BY ${SCORE} DESC, w.wh_id LIMIT 60`,
    args: [ONE, 1920, 1080],
    max: 3_000,
  },
  {
    name: "cache TMDB de 200 animés (art-counts)",
    db: "fanarts",
    source: ["lib/tmdb/artworksCache.ts", "WHERE cache_key IN ("],
    sql: `SELECT cache_key, value, updated_at FROM tmdb_images_cache WHERE cache_key IN (${ph(200)})`,
    args: top.map(String),
    max: 1_000,
  },
  {
    name: "fiche d'un anime (getAnime)",
    db: "cache",
    source: ["lib/db/anime.ts", "FROM anime WHERE id = ?"],
    sql: "SELECT data, br FROM anime WHERE id = ?",
    args: [ONE],
    max: 10,
  },
  {
    name: "catalogue de secours, AniList muet (catalogueRepli)",
    db: "cache",
    source: ["lib/db/catalogueRepli.ts", "SELECT data, br FROM anime WHERE is_adult = 0 ORDER BY popularity DESC LIMIT ?"],
    sql: "SELECT data, br FROM anime WHERE is_adult = 0 ORDER BY popularity DESC LIMIT ?",
    args: [1500],
    max: 2_500,
  },
  {
    /* A la fabrication d'une page de playlist, une fois par jour. */
    name: "classements d'une playlist, pour sa page (pourLaPage)",
    db: "cache",
    source: ["lib/db/playlistRangs.ts", "SELECT tri, maj, data FROM playlist_rangs WHERE cle = ?"],
    sql: "SELECT tri, maj, data FROM playlist_rangs WHERE cle = ?",
    args: ["action"],
    max: 10,
  },
  {
    name: "un classement de playlist, « Voir plus » (rangDe)",
    db: "cache",
    source: ["lib/db/playlistRangs.ts", "SELECT tri, maj, data FROM playlist_rangs WHERE cle = ? AND tri = ?"],
    sql: "SELECT tri, maj, data FROM playlist_rangs WHERE cle = ? AND tri = ?",
    args: ["action", "note"],
    max: 4,
  },
  {
    name: "fiches de 12 animés (getCachedAnimeMany, paquet de fiches)",
    db: "cache",
    source: ["lib/db/anime.ts", "FROM anime WHERE id IN (${ids.map(() => \"?\").join(\",\")})"],
    sql: `SELECT id, status, data, br, last_fetched_at, expires_at
            FROM anime WHERE id IN (${ph(12)})`,
    args: top.slice(0, 12),
    max: 30,
  },
  {
    name: "synopsis traduits de 12 animés (getSynopsisTrMany, paquet de fiches)",
    db: "cache",
    source: ["lib/db/synopsisTr.ts", "FROM synopsis_tr WHERE lang = ? AND anime_id IN"],
    sql: `SELECT anime_id, src_hash, text FROM synopsis_tr
            WHERE lang = ? AND anime_id IN (${ph(12)})`,
    args: ["fr", ...top.slice(0, 12)],
    max: 30,
  },
  {
    name: "correspondance anizone d'un anime (getAnizoneMap)",
    db: "cache",
    source: ["lib/db/anizoneMap.ts", "FROM anizone_map WHERE ani_id = ?"],
    sql: "SELECT ani_id, slug, title, expires_at FROM anizone_map WHERE ani_id = ?",
    args: [ONE],
    max: 10,
  },
  {
    /* One Piece : le pire cas. Avec `episode` avant `host` dans la cle, la saison
       d'un lecteur lisait les lignes de tous (19/12/2026). */
    name: "durees d'une saison sur un lecteur (episode_runtimes)",
    db: "cache",
    source: ["lib/db/episodeRuntimes.ts", "WHERE mal_id = ? AND lang = ? AND host = ?"],
    sql: "SELECT episode, seconds FROM episode_runtimes WHERE mal_id = ? AND lang = ? AND host = ?",
    args: [21, "vostfr", "megaplay"],
    max: 2_000,
  },
  {
    name: "minutages OP/ED d'une saison sur un lecteur (oped_host_skips)",
    db: "cache",
    source: ["lib/db/opedHostSkips.ts", "WHERE mal_id = ? AND lang = ? AND host = ? AND serve = 1"],
    sql: "SELECT episode, op_start, op_end, ed_start, ed_end, duration, clock_offset FROM oped_host_skips WHERE mal_id = ? AND lang = ? AND host = ? AND serve = 1",
    args: [21, "vostfr", "megaplay"],
    max: 2_000,
  },
  {
    // Toutes les mesures d'un anime, lue seulement si le lecteur a des episodes sans
    // mesure (lib/skip/memeDuree.ts), puis gardee 6 h au CDN. One Piece = le pire cas.
    name: "minutages OP/ED d'un anime, tous lecteurs (reprise a duree egale)",
    db: "cache",
    source: ["lib/db/opedHostSkips.ts", "FROM oped_host_skips WHERE mal_id = ?`"],
    sql: "SELECT host, lang, episode, op_start, op_end, ed_start, ed_end, duration, clock_offset, serve FROM oped_host_skips WHERE mal_id = ?",
    args: [21],
    max: 12_000,
  },
  {
    name: "carte des lecteurs : verdicts (ep_hosts)",
    db: "cache",
    source: ["lib/db/carteLecteurs.ts", "FROM ep_hosts WHERE ani_id = ? AND sub = ? AND ep = ?"],
    sql: "SELECT server, ok, ver, checked_at FROM ep_hosts WHERE ani_id = ? AND sub = ? AND ep = ?",
    args: [ONE, "sub", 1],
    max: 50,
  },
  {
    name: "episodes du jour en retard (retards.mjs), 1 titre",
    db: "cache",
    source: ["tools/veille-lecteurs/retards.mjs", "FROM json_each(?) j CROSS JOIN player_map p ON p.ani_id = json_extract(j.value, '$[0]')"],
    sql: `SELECT p.slug, json_extract(v.episodes, '$."' || (CAST(json_extract(j.value, '$[1]') AS INTEGER) + p.ep_offset) || '"') l
  FROM json_each(?) j CROSS JOIN player_map p ON p.ani_id = json_extract(j.value, '$[0]')
  LEFT JOIN va_page v ON v.slug = p.slug
 WHERE +p.source = 'voiranime' AND +p.status = 'verified'`,
    args: [JSON.stringify([[ONE, 1]])],
    max: 50,
  },
  {
    name: "carte des lecteurs : fiche anime-sama sans VF",
    db: "cache",
    source: ["lib/db/carteLecteurs.ts", "SUM(a.langue LIKE 'vf%') vf"],
    sql: `SELECT COUNT(*) n, SUM(a.langue LIKE 'vf%') vf
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'`,
    args: [ONE],
    max: 100,
  },
  {
    name: "carte des lecteurs : frembed (frembed_catalog)",
    db: "cache",
    source: ["lib/db/carteLecteurs.ts", "SELECT 1 FROM frembed_catalog WHERE anilist_id = ?"],
    sql: "SELECT 1 FROM frembed_catalog WHERE anilist_id = ?",
    args: [ONE],
    max: 5,
  },
  {
    name: "carte des lecteurs : adresses apprises (as_lien)",
    db: "cache",
    source: ["lib/db/carteLecteurs.ts", "CROSS JOIN as_lien l ON l.n = CAST(substr(json_extract(j.value, '$[0]')"],
    sql: `SELECT l.n, l.u
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
  CROSS JOIN json_each(json_extract(a.liens, '$."' || (CAST(? AS INTEGER) + p.ep_offset) || '"')) j
  CROSS JOIN as_lien l ON l.n = CAST(substr(json_extract(j.value, '$[0]'), instr(json_extract(j.value, '$[0]'), '/aslien/') + 8) AS INTEGER)
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'
   AND json_extract(j.value, '$[1]') LIKE 'inconnu%'`,
    args: [1, ONE],
    max: 100,
  },
  {
    name: "carte des lecteurs : adresse frembed (frembed_ep)",
    db: "cache",
    source: ["lib/db/frembedEp.ts", "FROM frembed_ep WHERE ani_id = ? AND ep = ? AND checked_at > ?"],
    sql: "SELECT server, data, checked_at FROM frembed_ep WHERE ani_id = ? AND ep = ? AND checked_at > ?",
    args: [ONE, 1, 0],
    max: 5,
  },
  {
    name: "carte des lecteurs : anime-sama (as_panneau)",
    db: "cache",
    source: ["lib/db/carteLecteurs.ts", "a.langue = p.lang"],
    sql: `SELECT p.lang, p.ep_offset off, p.note, p.season_dir dir, a.slug, a.anilist_fiche fiche, a.nb_ep,
       json_extract(a.liens, '$."' || (CAST(? AS INTEGER) + p.ep_offset) || '"') l
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'`,
    args: [1, ONE],
    max: 50,
  },
  {
    name: "carte des lecteurs : voir-anime (va_page)",
    db: "cache",
    source: ["lib/db/carteLecteurs.ts", "CROSS JOIN va_page v ON v.slug = p.slug"],
    sql: `SELECT p.lang, p.ep_offset off, p.note, v.slug,
       json_extract(v.episodes, '$."' || (CAST(? AS INTEGER) + p.ep_offset) || '"') l
  FROM player_map p CROSS JOIN va_page v ON v.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'voiranime' AND +p.status = 'verified'`,
    args: [1, ONE],
    max: 50,
  },
  {
    name: "langues d'un anime (fiche) : anime-sama VF",
    db: "cache",
    source: ["lib/db/languesAnime.ts", "+p.source = 'animesama' AND +p.status = 'verified' AND +p.lang = 'vf'"],
    sql: `SELECT p.ep_offset off, p.season_dir dir, a.langue, a.liens
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified' AND +p.lang = 'vf'`,
    args: [ONE],
    max: 50,
  },
  {
    name: "langues d'un anime (fiche) : voir-anime",
    db: "cache",
    source: ["lib/db/languesAnime.ts", "SELECT p.lang, p.ep_offset off, v.episodes"],
    sql: `SELECT p.lang, p.ep_offset off, v.episodes
  FROM player_map p CROSS JOIN va_page v ON v.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'voiranime' AND +p.status = 'verified'`,
    args: [ONE],
    max: 50,
  },
  {
    name: "langues d'un anime (recherche) : anime-sama, VF et VOSTFR",
    db: "cache",
    source: ["lib/db/languesAnime.ts", "SUM(a.langue = 'vostfr' AND a.dossier = p.season_dir AND a.nb_ep > 0) vo"],
    sql: `SELECT COUNT(*) n, SUM(a.langue LIKE 'vf%') vf,
       SUM(a.langue = 'vostfr' AND a.dossier = p.season_dir AND a.nb_ep > 0) vo
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'`,
    args: [ONE],
    max: 100,
  },
  {
    // One Piece : le plus long, une ligne par episode.
    name: "langues d'un anime (fiche) : anizone, tous les episodes",
    db: "cache",
    source: ["lib/db/languesAnime.ts", "SELECT ep, json_extract(data, '$.son') son FROM anizone_ep"],
    sql: `SELECT ep, json_extract(data, '$.son') son FROM anizone_ep
 WHERE slug = (SELECT slug FROM anizone_map WHERE ani_id = ?)`,
    args: [21],
    max: 2_500,
  },
  {
    name: "langues d'un anime (fiche) : durees relevees",
    db: "cache",
    source: ["lib/db/languesAnime.ts", "SELECT lang, host, episode, seconds FROM episode_runtimes WHERE mal_id = ?"],
    sql: "SELECT lang, host, episode, seconds FROM episode_runtimes WHERE mal_id = ? AND lang IN ('vostfr', 'vf')",
    args: [21],
    max: 12_000,
  },
  {
    name: "langues d'un anime (fiche) : frembed",
    db: "cache",
    source: ["lib/db/languesAnime.ts", "SELECT ep, data FROM frembed_ep WHERE ani_id = ? AND +server = 'frembed'"],
    sql: "SELECT ep, data FROM frembed_ep WHERE ani_id = ? AND +server = 'frembed'",
    args: [21],
    max: 2_500,
  },
  {
    name: "carte des lecteurs : anizone (anizone_ep)",
    db: "cache",
    source: ["lib/db/carteLecteurs.ts", "(SELECT slug FROM anizone_map WHERE ani_id = ?)"],
    sql: `SELECT data, checked_at FROM anizone_ep
 WHERE slug = (SELECT slug FROM anizone_map WHERE ani_id = ?) AND ep = ?`,
    args: [ONE, 1],
    max: 50,
  },
  {
    name: "episode anizone range (lisEpisode)",
    db: "cache",
    source: ["lib/anizone/core.mjs", "FROM anizone_ep WHERE slug = ? AND ep = ?"],
    sql: "SELECT data FROM anizone_ep WHERE slug = ? AND ep = ?",
    args: ["mdkytdqp", 1],
    max: 10,
  },
  {
    name: "sous-titre anizone range (lisSousTitre)",
    db: "cache",
    source: ["lib/anizone/core.mjs", "FROM anizone_sub WHERE url = ?"],
    sql: "SELECT body FROM anizone_sub WHERE url = ?",
    args: ["https://seiryuu.vid-cdn.xyz/a7305a5d-5bc8-4944-843a-f8675561b940/subtitles/9_fr.ass"],
    max: 10,
  },
  {
    name: "rangée « populaires » (listAnime)",
    db: "cache",
    source: ["lib/db/anime.ts", 'orderBy: "popularity DESC NULLS LAST"'],
    sql: "SELECT data, br FROM anime WHERE is_adult = 0 AND data IS NOT NULL ORDER BY popularity DESC NULLS LAST LIMIT 15",
    max: 500,
  },
  {
    name: "rangée « tendances » (listAnime)",
    db: "cache",
    source: ["lib/db/anime.ts", "where: \"AND status = 'RELEASING'\""],
    sql: "SELECT data, br FROM anime WHERE is_adult = 0 AND data IS NOT NULL AND status = 'RELEASING' ORDER BY popularity DESC NULLS LAST LIMIT 15",
    max: 3_000,
  },
  {
    name: "rangée « mieux notés » (listAnime)",
    db: "cache",
    source: ["lib/db/anime.ts", 'orderBy: "average_score DESC NULLS LAST"'],
    sql: "SELECT data, br FROM anime WHERE is_adult = 0 AND data IS NOT NULL ORDER BY average_score DESC NULLS LAST LIMIT 15",
    max: 500,
  },
  {
    name: "recherche, préfixe court « na » (searchAnime)",
    db: "cache",
    source: ["lib/db/anime.ts", "WHERE anime_fts MATCH ?"],
    sql: `SELECT a.data, a.br FROM (SELECT rowid FROM anime_fts WHERE anime_fts MATCH ? ORDER BY rank LIMIT ?) f
            JOIN anime a ON a.id = f.rowid ORDER BY a.popularity DESC NULLS LAST LIMIT ?`,
    args: ['"na"*', 60, 20],
    max: 5_000,
  },
  {
    name: "bandes-annonces de 200 animés (anime.ts)",
    db: "cache",
    source: ["lib/db/anime.ts", "json_extract(data, '$.trailer.id')   AS tid"],
    sql: `SELECT id, json_extract(data, '$.trailer.id') AS tid, json_extract(data, '$.trailer.site') AS site
            FROM anime WHERE id IN (${ph(200)})`,
    args: top,
    max: 1_000,
  },
  {
    name: "personnages d'un anime (anime_characters)",
    db: "cache",
    source: ["lib/db/animeCharacters.ts", "SELECT * FROM anime_characters WHERE ani_id = ?"],
    sql: "SELECT * FROM anime_characters WHERE ani_id = ?",
    args: [ONE],
    max: 10,
  },
  {
    name: "animés d'un personnage (perso_animes)",
    db: "cache",
    source: ["lib/db/distribution.ts", "SELECT animes FROM perso_animes WHERE perso_id = ?"],
    sql: "SELECT animes FROM perso_animes WHERE perso_id = ?",
    args: [40882], // Eren Yeager
    max: 5,
  },
  {
    name: "rôles d'un comédien (comedien_roles)",
    db: "cache",
    source: ["lib/db/distribution.ts", "SELECT roles FROM comedien_roles WHERE staff_id = ?"],
    sql: "SELECT roles FROM comedien_roles WHERE staff_id = ?",
    args: [95672], // Yuuki Kaji
    max: 5,
  },
  {
    name: "titres et affiches de 200 animés (fenêtre d'un personnage)",
    db: "cache",
    source: ["lib/db/distribution.ts", "json_extract(data, '$.coverImage.large') AS cover"],
    sql: `SELECT id, format, season_year, popularity, json_extract(data, '$.title') AS title,
                 json_extract(data, '$.coverImage.large') AS cover, json_extract(data, '$.startDate') AS debut
            FROM anime WHERE id IN (${ph(200)}) AND is_adult = 0`,
    args: top,
    max: 1_000,
  },
  {
    name: "comptes de personnages de 200 animés (character-counts)",
    db: "cache",
    source: ["lib/db/animeCharacters.ts", "SELECT ani_id, with_image, total, complete FROM anime_characters"],
    sql: `SELECT ani_id, with_image, total, complete FROM anime_characters WHERE ani_id IN (${ph(200)})`,
    args: top,
    /* 400 mesurées le 24/10/2026. */
    max: 1_000,
  },
  {
    name: "musiques AniPlaylist d'un anime (anisongs)",
    db: "cache",
    source: ["lib/db/aniplaylistSongs.ts", "SELECT data FROM aniplaylist_songs WHERE ani_id = ?"],
    sql: "SELECT data FROM aniplaylist_songs WHERE ani_id = ?",
    args: [ONE],
    max: 10,
  },
  {
    name: "musiques AniPlaylist de 100 animés (theme-counts)",
    db: "cache",
    source: ["lib/db/aniplaylistSongs.ts", "SELECT ani_id, data FROM aniplaylist_songs WHERE n > 0 AND ani_id IN ("],
    sql: `SELECT ani_id, data FROM aniplaylist_songs WHERE n > 0 AND ani_id IN (${ph(100)})`,
    args: top.slice(0, 100),
    max: 500,
  },
  {
    name: "BGM d'un anime (anisongs)",
    db: "cache",
    source: ["lib/db/animeBgm.ts", "SELECT data FROM anime_bgm WHERE ani_id = ? AND n > 0"],
    sql: "SELECT data FROM anime_bgm WHERE ani_id = ? AND n > 0",
    args: [ONE],
    max: 10,
  },
  {
    name: "BGM de 100 animés (theme-counts)",
    db: "cache",
    source: ["lib/db/animeBgm.ts", "SELECT ani_id, n FROM anime_bgm WHERE n > 0 AND ani_id IN ("],
    sql: `SELECT ani_id, n FROM anime_bgm WHERE n > 0 AND ani_id IN (${ph(100)})`,
    args: top.slice(0, 100),
    max: 500,
  },
  {
    name: "lecteurs d'un anime (player_map)",
    db: "cache",
    source: ["lib/db/playerMap.ts", "FROM player_map"],
    sql: "SELECT * FROM player_map WHERE ani_id = ?",
    args: [ONE],
    max: 50,
  },
  {
    // Detective Conan : le plus de morceaux.
    name: "dossiers d'un anime en plusieurs parties (as_suite)",
    db: "cache",
    optional: true, // table creee par la parite de nuit
    source: ["lib/db/playerMap.ts", "SELECT lang, debut, fin, slug, dossier, decalage FROM as_suite WHERE ani_id = ?"],
    sql: "SELECT lang, debut, fin, slug, dossier, decalage FROM as_suite WHERE ani_id = ?",
    args: [235],
    max: 100,
  },
  {
    name: "carte des lecteurs : anime-sama en plusieurs parties (as_suite)",
    db: "cache",
    optional: true, // table creee par la parite de nuit
    source: ["lib/db/carteLecteurs.ts", "WHERE s.ani_id = ? AND ? BETWEEN s.debut AND COALESCE(s.fin, 99999)"],
    sql: `SELECT s.lang, s.decalage off, s.dossier dir, a.slug, a.anilist_fiche fiche, a.nb_ep,
       json_extract(a.liens, '$."' || (CAST(? AS INTEGER) + s.decalage) || '"') l
  FROM as_suite s CROSS JOIN as_panneau a ON a.slug = s.slug AND a.dossier = s.dossier AND a.langue = s.lang
 WHERE s.ani_id = ? AND ? BETWEEN s.debut AND COALESCE(s.fin, 99999)`,
    args: [500, 235, 500],
    max: 120,
  },
  {
    name: "langues d'un anime (fiche) : anime-sama VF en plusieurs parties (as_suite)",
    db: "cache",
    optional: true, // table creee par la parite de nuit
    source: ["lib/db/languesAnime.ts", "WHERE s.ani_id = ? AND s.lang = 'vf'"],
    sql: `SELECT s.debut, s.fin, s.decalage off, s.dossier dir, a.langue, a.liens
  FROM as_suite s CROSS JOIN as_panneau a ON a.slug = s.slug AND a.dossier = s.dossier AND a.langue = s.lang
 WHERE s.ani_id = ? AND s.lang = 'vf'`,
    args: [21],
    max: 100,
  },
  {
    name: "page voir-anime copiee (va_page par slug)",
    db: "cache",
    source: ["lib/db/vaPage.ts", "FROM va_page WHERE slug = ?"],
    sql: "SELECT slug, anilist, num_min, episodes FROM va_page WHERE slug = ?",
    args: ["one-piece"],
    max: 5,
  },
  {
    name: "page voir-anime ancree sur un anime (va_page par ancre)",
    db: "cache",
    source: ["lib/db/vaPage.ts", "FROM va_page WHERE anilist = ? AND langue = ? LIMIT 6"],
    sql: "SELECT slug, num_min, num_max, nb_ep FROM va_page WHERE anilist = ? AND langue = ? LIMIT 6",
    args: [21, "vostfr"],
    max: 5,
  },
  {
    name: "correspondance TMDB d'un anime (fribb_map)",
    db: "cache",
    source: ["lib/fribb/fribbMap.ts", "FROM fribb_map WHERE anilist_id = ? LIMIT 1"],
    sql: "SELECT * FROM fribb_map WHERE anilist_id = ? LIMIT 1",
    args: [ONE],
    max: 10,
  },
  {
    /* Lu à chaque lambda froide (memo 10 min) par /api/v2/source et
       /api/v2/frembed-catalog. 29 919 lignes le 24/11/2026 : SCAN de fribb_map
       côté films, faute d'index sur tmdb_movie_id. Avec idx_fribb_tmdb_movie
       et l'index partiel idx_frembed_probe_hosted : ~1 500 attendues. */
    name: "titres frembed sondés (getFrembedAnilistIds)",
    db: "cache",
    source: ["lib/db/frembedCatalog.ts", "JOIN fribb_map f ON f.tmdb_movie_id = p.tmdb_id"],
    sql: `SELECT f.anilist_id FROM frembed_probe p
          JOIN fribb_map f ON f.tmdb_tv_id = p.tmdb_id
          WHERE p.hosted = 1 AND p.kind = 'tv'
          UNION
          SELECT f.anilist_id FROM frembed_probe p
          JOIN fribb_map f ON f.tmdb_movie_id = p.tmdb_id
          WHERE p.hosted = 1 AND p.kind = 'movie'`,
    max: 5_000,
  },
  {
    /* Lue à chaque vue d'un profil qui montre heatmap, calendrier, objectif,
       bingo ou binge (03/11/2026). La clé primaire (user_id, kind) : 1 ligne. */
    name: "fil d'activité AniList d'un compte (getAnilistFeed)",
    db: "users",
    optional: true,
    source: ["lib/auth/userData.ts", "SELECT payload FROM user_data WHERE user_id = ? AND kind = ?"],
    sql: "SELECT payload FROM user_data WHERE user_id = ? AND kind = ?",
    args: ["query-cost", "anilist_feed"],
    max: 5,
  },
  {
    /* Lue a CHAQUE lecture de session cote serveur (25/12/2026) : une page, un appel du compte. */
    name: "l'appareil est-il toujours connecte (etatSession)",
    db: "users",
    optional: true,
    source: ["lib/auth/sessions.ts", "SELECT user_id, seen_at, confirmed_at, revoked_at FROM sessions WHERE id = ?"],
    sql: "SELECT user_id, seen_at, confirmed_at, revoked_at FROM sessions WHERE id = ?",
    args: ["query-cost"],
    max: 2,
  },
  {
    /* Les amis d'un compte (onglet Amis, bouton du profil, 03/11/2026). La
       clé primaire de `friends` (user_id, …) d'abord, puis users par son id.
       Un plan qui partirait de `users` lirait toute la table. */
    name: "amis d'un compte (listFriends)",
    db: "users",
    optional: true,
    source: ["lib/auth/friends.ts", "ORDER BY f.state = 'friend' DESC, f.updated_at DESC LIMIT ?"],
    sql: `SELECT f.state, f.updated_at, u.tag, u.username, u.anilist_name, u.avatar_url, u.anilist_avatar_url
          FROM friends f JOIN users u ON u.id = f.friend_id
          WHERE f.user_id = ? AND u.status = 'active'
          ORDER BY f.state = 'friend' DESC, f.updated_at DESC LIMIT 800`,
    args: ["query-cost"],
    max: 20,
  },
  {
    /* Blocages (29/11/2026) : à chaque profil visité par un compte connecté.
       Deux recherches sur clé primaire. */
    name: "relation avec un profil (relation)",
    db: "users",
    optional: true,
    source: ["lib/auth/friends.ts", "UNION ALL SELECT state FROM friends WHERE user_id = ? AND friend_id = ?"],
    sql: `SELECT 'blocked' AS state FROM friend_blocks WHERE user_id = ? AND blocked_id = ?
          UNION ALL SELECT state FROM friends WHERE user_id = ? AND friend_id = ? LIMIT 1`,
    args: ["query-cost", "x", "query-cost", "x"],
    max: 10,
  },
  {
    name: "comptes bloqués (listBlocked)",
    db: "users",
    optional: true,
    source: ["lib/auth/friends.ts", "FROM friend_blocks b JOIN users u ON u.id = b.blocked_id"],
    sql: `SELECT b.created_at, u.tag FROM friend_blocks b JOIN users u ON u.id = b.blocked_id
          WHERE b.user_id = ? AND u.status = 'active' LIMIT 500`,
    args: ["query-cost"],
    max: 20,
  },
  {
    /* Les plafonds de act() (amis, demandes reçues/envoyées) : un préfixe de
       la clé primaire, jamais la table. */
    name: "plafonds d'amis (act, count)",
    db: "users",
    optional: true,
    source: ["lib/auth/friends.ts", "SELECT COUNT(*) AS n FROM friends WHERE user_id = ? AND state = ?"],
    sql: `SELECT COUNT(*) AS n FROM friends WHERE user_id = ? AND state = ?`,
    args: ["query-cost", "in"],
    max: 20,
  },
  {
    /* Les goûts des amis (widget Affinité, onglet Amis). */
    name: "goûts des amis (friendTastes)",
    db: "users",
    optional: true,
    source: ["lib/auth/friends.ts", "JOIN user_data d ON d.user_id = f.friend_id AND d.kind ="],
    sql: `SELECT f.updated_at, u.tag, d.payload
          FROM friends f
          JOIN users u ON u.id = f.friend_id
          JOIN user_data d ON d.user_id = f.friend_id AND d.kind = 'taste'
          WHERE f.user_id = ? AND f.state = 'friend' AND u.status = 'active'
          LIMIT 500`,
    args: ["query-cost"],
    max: 20,
  },
  {
    /* Chercher un pseudo (onglet Amis) : une PLAGE sur idx_users_username,
       jamais un LIKE qui lirait toute la table. */
    name: "recherche de pseudo (searchUsers)",
    db: "users",
    optional: true,
    source: ["lib/auth/friends.ts", "WHERE u.username_lower >= ? AND u.username_lower < ? AND u.status = 'active'"],
    sql: `SELECT u.id, u.tag FROM users u
          WHERE u.username_lower >= ? AND u.username_lower < ? AND u.status = 'active'
          LIMIT 8`,
    args: ["zzzqc", "zzzqc\uffff"],
    max: 20,
  },
  {
    /* La même recherche sur le nom AniList : l'index d'expression
       idx_users_anilist_lower ne sert que si l'expression est identique. */
    name: "recherche de nom AniList (searchUsers, byName)",
    db: "users",
    optional: true,
    source: ["lib/auth/friends.ts", "WHERE lower(u.anilist_name) >= ? AND lower(u.anilist_name) < ? AND u.status = 'active'"],
    sql: `SELECT u.id, u.tag FROM users u
          WHERE lower(u.anilist_name) >= ? AND lower(u.anilist_name) < ? AND u.status = 'active'
          LIMIT 8`,
    args: ["zzzqc", "zzzqc\uffff"],
    max: 20,
  },
  {
    /* La cloche, a chaque synchro : seulement ce qui a bouge. Le compte qui a la
       plus grosse boite, tout deja lu : le cas de presque toutes les lectures. */
    name: "cloche, rien de neuf (lisBoite)",
    db: "notifs",
    optional: true,
    source: ["lib/db/boite.ts", "FROM boite WHERE user_id = ? AND maj > ? LIMIT 400"],
    sql: `SELECT cle, genre, donnees, cree_le, lu_le, retire_le, pousse_le, maj FROM boite
          WHERE user_id = (SELECT user_id FROM appareils LIMIT 1) AND maj > ? LIMIT 400`,
    args: [Date.now()],
    max: 10,
  },
  {
    /* Un appareil neuf : toute la boite, bornee a 200 lignes par le menage. */
    name: "cloche, appareil neuf (lisBoite)",
    db: "notifs",
    optional: true,
    source: ["lib/db/boite.ts", "const GARDE_MAX = 200;"],
    sql: `SELECT cle, genre, donnees, cree_le, lu_le, retire_le, pousse_le, maj FROM boite
          WHERE user_id = (SELECT user_id FROM appareils LIMIT 1) AND maj > ? LIMIT 400`,
    args: [0],
    max: 450,
  },
  ...(AMIS
    ? [
        {
          /* A chaque lecture de la cloche : une demande d'ami sans carte en recoit une. */
          name: "demandes d'ami en attente (rattrapeDemandes)",
          db: "users",
          optional: true,
          source: ["lib/auth/friends.ts", "f.state = 'in' ORDER BY f.updated_at DESC LIMIT 60"],
          sql: `SELECT f.friend_id, f.updated_at FROM friends f JOIN users u ON u.id = f.friend_id AND u.status = 'active'
                WHERE f.user_id = ? AND f.state = 'in' ORDER BY f.updated_at DESC LIMIT 60`,
          args: [AMIS],
          max: 800,
        },
      ]
    : []),
  {
    name: "cartes de demandes (rattrapeDemandes)",
    db: "notifs",
    optional: true,
    source: ["lib/auth/friends.ts", "cle >= 'ami:demande:' AND cle < 'ami:demande;'"],
    sql: `SELECT cle, cree_le, retire_le FROM boite
          WHERE user_id = (SELECT user_id FROM appareils LIMIT 1) AND cle >= 'ami:demande:' AND cle < 'ami:demande;'`,
    args: [],
    max: 100,
  },
];

let failed = 0;
const fmt = (n) => Number(n).toLocaleString("en-US");
for (const c of CASES) {
  /* Une base dont le workflow n'a pas les identifiants : rien à mesurer. */
  if (c.optional && (!process.env[DATABASES[c.db].url] || !process.env[DATABASES[c.db].token])) {
    console.log(`- ${c.name} — identifiants ${c.db} absents, non mesuré`);
    continue;
  }
  const [file, fragment] = c.source;
  let src = "";
  try {
    src = readFileSync(join(ROOT, file), "utf8");
  } catch {}
  if (!src.includes(fragment)) {
    console.log(`✗ ${c.name} — la requête a changé dans ${file} (fragment introuvable : ${fragment}) : mettre ce cas à jour`);
    failed++;
    continue;
  }
  try {
    const { rowsRead } = await queryCost(c.db, c.sql, c.args ?? []);
    const ok = rowsRead <= c.max;
    if (!ok) failed++;
    console.log(`${ok ? "✓" : "✗"} ${c.name} — ${fmt(rowsRead)} lignes lues (plafond ${fmt(c.max)})`);
  } catch (e) {
    /* Table creee par le site au premier appel : pas encore la au tout premier push. */
    if (c.optional && /no such table/i.test(e.message)) {
      console.log(`- ${c.name} — table pas encore creee, non mesuré`);
      continue;
    }
    console.log(`✗ ${c.name} — erreur : ${e.message}`);
    failed++;
  }
}
if (failed) {
  console.log(`\n${failed} requête(s) hors plafond. EXPLAIN QUERY PLAN dessus : un « SCAN » ou le mauvais index (cf. le + de lib/db/fanarts.ts).`);
  process.exit(1);
}
console.log("\nToutes les requêtes chaudes sont sous leur plafond.");
