#!/usr/bin/env node
/**
 * Les ids MAL de tous les animes qu'AnimeThemes connait : sans reference, le
 * detecteur n'a rien a comparer. Entree de `export-oped-anime-list.mjs --animethemes`.
 *
 *   node tools/oped/animethemes-mal.mjs --out=mal.json
 *
 * ~50 pages, une toutes les 0,8 s (90 requetes / minute annoncees).
 */
import fs from "node:fs";
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6);
if (!out) { console.error("--out obligatoire"); process.exit(1); }
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const Q = `query($apres:String){animeConnection(pagination:{first:100,after:$apres}){pageInfo{hasNextPage endCursor} nodes{resourcesV2{site externalId}}}}`;
async function page(n, apres) {
  for (let essai = 0; essai < 15; essai++) {
    const r = await fetch("https://graphql.animethemes.moe/", {
      method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "AniScroll-oped-v2/0.1 (+https://aniscroll.com)" },
      body: JSON.stringify({ query: Q, variables: { apres } }), signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (j?.data?.animeConnection) return j.data.animeConnection;
    if (j?.errors) console.error(JSON.stringify(j.errors).slice(0, 300));
    await dors(Number(r?.headers.get("retry-after") || Math.min(30, 5 * (essai + 1))) * 1000 + Math.random() * 500);
  }
  throw new Error(`AnimeThemes : page ${n} illisible`);
}
const ids = new Set();
let pages = 0, apres = null;
while (true) {
  const p = await page(++pages, apres);
  for (const a of p.nodes) for (const r of a.resourcesV2 || []) if (r.site === "MAL" && r.externalId) ids.add(Number(r.externalId));
  if (!p.pageInfo.hasNextPage) break;
  if (!p.pageInfo.endCursor || p.pageInfo.endCursor === apres) throw new Error(`AnimeThemes : curseur bloque page ${pages}`);
  apres = p.pageInfo.endCursor;
  await dors(800);
}
if (ids.size < 3000) throw new Error(`seulement ${ids.size} ids : reponse incomplete, on n'ecrit rien`);
fs.writeFileSync(out, JSON.stringify([...ids]));
console.log(`${ids.size} ids MAL sur ${pages} pages -> ${out}`);
