#!/usr/bin/env node
/**
 * RELEVE des copies de lecteurs, sans aucune adresse de video : de quoi rejouer sur
 * le PC, hors base, l'alignement anime-sama et les ancres voir-anime. LECTURE SEULE.
 *
 *   gh workflow run bilan-vitesse.yml --ref <branche> -f quoi=lecteurs   (artefact `trous`)
 *   node tools/stats/releve-lecteurs.mjs --out=releve.json [--slugs=a,b]
 *
 * `--slugs` : fiches anime-sama dont on veut aussi la duree de chaque episode.
 */
import fs from "node:fs";
import { createClient } from "@libsql/client";
import { loadEnv } from "../turso/lib.mjs";
import { cleLien } from "../sondes/duree.mjs";
loadEnv();
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? "1"]; }));
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const lignes = async (sql, a = []) => (await db.execute({ sql, args: a })).rows;
const json = (x) => { try { return JSON.parse(x) || {}; } catch { return {}; } };
const slugs = new Set((args.slugs || "").split(",").filter(Boolean));

async function durees(cles) {
  const out = new Map(), l = [...new Set(cles)];
  for (let i = 0; i < l.length; i += 200) {
    const lot = l.slice(i, i + 200);
    for (const r of await lignes(`SELECT u, s FROM lien_duree WHERE u IN (${lot.map(() => "?").join(",")})`, lot)) out.set(String(r.u), Number(r.s));
  }
  return out;
}

const as = (await lignes("SELECT slug, dossier, langue, libelle, anilist_fiche, nb_ep, nb_vivants, liens FROM as_panneau")).map((r) => ({ ...r, liens: json(r.liens) }));
const va = (await lignes("SELECT slug, langue, romaji, natif, anglais, type, statut, debut, anilist, ancre, num_min, num_max, nb_ep, nb_vivants, episodes FROM va_page")).map((r) => ({ ...r, episodes: json(r.episodes) }));
const liensAs = (l) => (l || []).map((x) => x?.[3] || x?.[0]).filter((u) => /^https?:/.test(String(u || ""))).map(cleLien);
const d = await durees([
  ...as.filter((p) => slugs.has(p.slug)).flatMap((p) => Object.values(p.liens).flatMap(liensAs)),
  ...va.filter((p) => !p.anilist).flatMap((p) => Object.values(p.episodes).map((e) => e?.[1]).filter(Boolean).map(cleLien)),
]);
const releve = {
  as: as.map((p) => ({ ...p, liens: undefined, eps: Object.keys(p.liens).map(Number).sort((a, b) => a - b).filter((n) => p.liens[n]?.length),
    ...(slugs.has(p.slug) ? { durees: Object.fromEntries(Object.entries(p.liens).map(([n, l]) => [n, liensAs(l).map((k) => d.get(k)).find(Boolean) || null])) } : {}) })),
  va: va.map((p) => ({ ...p, episodes: undefined,
    ...(p.anilist ? {} : { durees: Object.fromEntries(Object.entries(p.episodes).map(([n, e]) => [n, (e?.[1] && d.get(cleLien(e[1]))) || null])) }) })),
  pm: await lignes("SELECT ani_id, source, lang, status, slug, season_dir, ep_offset, note FROM player_map"),
  runtimes: args.mal ? await lignes(`SELECT mal_id, lang, host, episode, seconds FROM episode_runtimes WHERE mal_id IN (${args.mal.split(",").map(Number).join(",")})`) : [],
};
fs.writeFileSync(args.out || "releve.json", JSON.stringify(releve));
console.log(`releve : ${releve.as.length} panneaux, ${releve.va.length} pages, ${releve.pm.length} correspondances, ${d.size} durees, ${releve.runtimes.length} durees par lecteur`);
