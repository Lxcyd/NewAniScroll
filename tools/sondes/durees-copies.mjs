/**
 * LES DUREES RELEVEES PAR LES COPIES → episode_runtimes (19/12/2026).
 *
 *   node tools/sondes/durees-copies.mjs [--jours=3] [--dry]
 *
 * Les copies d'anime-sama, de voir-anime et d'anizone lisent la duree de chaque
 * LIEN (table lien_duree) ; elles ne connaissent pas l'episode AniList. Ici on
 * relie les deux par `player_map` (verifie) et son decalage, avec les memes
 * exclusions que la page (lib/db/carteLecteurs.ts, lisCopies) : un lien que la
 * page ne servirait pas a coup sur ne donne pas de duree.
 *
 * Aucune requete aux lecteurs. `--jours` : seulement les liens lus depuis.
 */
import { createClient } from "@libsql/client";
import { getEpisodeParts } from "../../lib/multipartEpisodes.js";
import { loadEnv } from "../turso/lib.mjs";
import { cleLien, sqlDuree } from "./duree.mjs";

loadEnv();
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const JOURS = Number(args.jours || 3);
const DRY = "dry" in args;
/* --anizone : ce lecteur seulement, apres son semis (8 fois par jour). Le calcul complet relisait
   tout pour ~30 durees nouvelles ; la copie de nuit le fait deja, sur 3 jours (01/01/2027). */
const ANIZONE = "anizone" in args;
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const lignes = async (sql, a = []) => (await db.execute({ sql, args: a })).rows;

const duree = new Map(
  (await lignes("SELECT u, s FROM lien_duree WHERE vu > ?", [Math.floor(Date.now() / 1000) - JOURS * 86400])).map((x) => [
    x.u,
    Number(x.s),
  ]),
);
if (!duree.size) {
  console.log("aucune duree recente");
  process.exit(0);
}

const out = new Map(); // "ani|ep|lang|host" -> secondes
const pose = (ani, ep, lang, host, s) => {
  if (ep >= 1 && s) out.set(`${ani}|${ep}|${lang}|${host}`, s);
};
const langue = (l) => (l === "vf" ? "vf" : "vostfr");
const pm = ANIZONE ? [] : await lignes("SELECT ani_id, source, lang, slug, season_dir, ep_offset, note FROM player_map WHERE status = 'verified'");

// anime-sama → ansembed
const panneaux = new Map(
  (ANIZONE ? [] : await lignes("SELECT slug, dossier, langue, liens FROM as_panneau")).map((x) => [`${x.slug}/${x.dossier}/${x.langue}`, x.liens]),
);
for (const p of pm) {
  if (p.source !== "animesama" || !/^(saison\d+|film|oav)$/i.test(p.season_dir || "")) continue;
  if (p.lang === "vf" && p.slug === "one-piece") continue; // pistes VF multiples
  const brut = panneaux.get(`${p.slug}/${p.season_dir}/${p.lang}`);
  if (!brut) continue;
  for (const [n, liens] of Object.entries(JSON.parse(brut))) {
    // La page ne sert qu'un lien donne pour ansembed (pas un vidmoly.to).
    const l = liens.find((x) => x[1] === "vivant" && /ansembed\./i.test(String(x[0])));
    if (l) pose(p.ani_id, Number(n) - Number(p.ep_offset || 0), langue(p.lang), "ansembed", duree.get(cleLien(l[3] || l[0])));
  }
}

// voir-anime → vidmoly-va
const pages = new Map((ANIZONE ? [] : await lignes("SELECT slug, episodes FROM va_page")).map((x) => [x.slug, x.episodes]));
for (const p of pm) {
  if (p.source !== "voiranime" || !pages.has(p.slug)) continue;
  // Sans alignement constate, le site recalcule le decalage : episode incertain.
  if (!/^(verify:alignement-voir-anime|manuel)/.test(String(p.note || "")) && !(Number(p.ep_offset) > 0)) continue;
  for (const [n, e] of Object.entries(JSON.parse(pages.get(p.slug)))) {
    const ep = Number(n) - Number(p.ep_offset || 0);
    if (e[2] !== "vivant" || getEpisodeParts(p.ani_id, "voiranime", p.lang, ep)) continue;
    pose(p.ani_id, ep, langue(p.lang), "vidmoly-va", duree.get(cleLien(e[1])));
  }
}

// anizone : un fichier pour toutes les pistes
const az = await lignes(
  "SELECT m.ani_id, e.ep, json_extract(e.data, '$.src') src FROM anizone_map m JOIN anizone_ep e ON e.slug = m.slug",
);
for (const x of az) for (const l of ["vf", "vostfr"]) pose(x.ani_id, Number(x.ep), l, "anizone", duree.get(cleLien(x.src)));

/* L'identifiant MAL (la cle de la table) et le nombre d'episodes : un panneau
   couvre souvent deux saisons, ses derniers numeros ne sont pas a celle-ci. */
const ids = [...new Set([...out.keys()].map((k) => Number(k.split("|")[0])))];
const anime = new Map();
for (let i = 0; i < ids.length; i += 200) {
  const lot = ids.slice(i, i + 200);
  const r = await lignes(
    `SELECT id, json_extract(data, '$.idMal') mal, json_extract(data, '$.episodes') eps FROM anime
      WHERE id IN (${lot.map(() => "?").join(",")})`,
    lot,
  );
  for (const x of r) anime.set(Number(x.id), { mal: Number(x.mal) || 0, eps: Number(x.eps) || Infinity });
}
const ops = [];
const parHote = {};
for (const [k, s] of out) {
  const [ani, ep, lang, host] = k.split("|");
  const a = anime.get(Number(ani));
  if (!a?.mal || Number(ep) > a.eps) continue;
  ops.push(sqlDuree(a.mal, Number(ep), lang, host, s));
  parHote[`${host} ${lang}`] = (parHote[`${host} ${lang}`] || 0) + 1;
}
let ecrites = 0;
for (let i = 0; i < ops.length && !DRY; i += 200)
  for (const r of await db.batch(ops.slice(i, i + 200), "write")) ecrites += r.rowsAffected;
console.log(`${duree.size} liens, ${ops.length} durees d'episode, ${ecrites} ecrites${DRY ? " (--dry)" : ""}`, parHote);
process.exit(0);
