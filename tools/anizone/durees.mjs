/**
 * Les durees des episodes anizone DEJA ranges (19/12/2026) — rattrapage.
 *
 *   node tools/anizone/durees.mjs [--titres=50] [--minutes=60] [--ecart=500]
 *
 * tools/anizone/seed.mjs releve la duree des nouveaux episodes ; ceux d'avant ne
 * sont jamais relus. Une requete par episode, au CDN seulement (la liste d'une
 * variante, dont l'adresse est en base) : leur site n'est pas sollicite.
 * Par popularite, reprend ou il s'est arrete (ce qui manque dans lien_duree).
 * Suite : node tools/sondes/durees-copies.mjs.
 *
 * --acces : par le meme acces que seed.mjs (tools/anizone/transport.mjs). GitHub en
 * a besoin, leur CDN y repond 403 en direct (19/12/2026) ; un PC, non.
 */
import { createClient } from "@libsql/client";
import { BASE } from "../../lib/anizone/core.mjs";
import { installe } from "./transport.mjs";
import { loadEnv } from "../turso/lib.mjs";
import { dureeListe, ecrisLiens, cleLien } from "../sondes/duree.mjs";

loadEnv();
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const TITRES = Number(args.titres || 1e9);
const ECART = Number(args.ecart || 500);
const FIN = Date.now() + Number(args.minutes || 60) * 60_000;
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

await ecrisLiens(db, new Map()); // rien a ecrire : la table nait avec le premier lot
const faits = new Set(
  (await db.execute("SELECT u FROM lien_duree WHERE u >= 'http' AND u < 'httq'").catch(() => ({ rows: [] }))).rows.map((x) => x.u),
);
const titres = (
  await db.execute({
    sql: `SELECT m.slug FROM anizone_map m JOIN anime a ON a.id = m.ani_id
           WHERE m.slug IS NOT NULL ORDER BY a.popularity DESC LIMIT ?`,
    args: [TITRES],
  })
).rows.map((x) => x.slug);

const acces = "acces" in args ? await installe() : null;
const lus = new Map();
const bilan = { titres: 0, dejaFaits: 0, lus: 0, rates: 0, statuts: {}, perimes: [] };
let deSuite = 0;
// 404 = fichier remplace chez eux (leur copie entiere a change d'adresse), pas un
// refus : trois dans un titre et on passe au suivant. Cinq titres de suite, la c'est une panne.
let perimesDeSuite = 0;
dehors: for (const slug of titres) {
  const eps = (
    await db.execute({
      sql: `SELECT ep, json_extract(data, '$.src') src, json_extract(data, '$.natif.variants[0].uri') v
              FROM anizone_ep WHERE slug = ? ORDER BY ep`,
      args: [slug],
    })
  ).rows;
  let absents = 0;
  for (const e of eps) {
    if (faits.has(cleLien(e.src))) {
      bilan.dejaFaits++;
      continue;
    }
    if (Date.now() > FIN || !e.v) {
      if (e.v) break dehors;
      continue;
    }
    let s = null;
    let statut = 0;
    try {
      const r = await fetch(e.v, { headers: { "User-Agent": UA, Referer: `${BASE}/` }, signal: AbortSignal.timeout(15_000) });
      statut = r.status;
      bilan.statuts[r.status] = (bilan.statuts[r.status] || 0) + 1;
      s = r.ok ? dureeListe(await r.text()) : null;
    } catch (x) {
      bilan.statuts[x.name] = (bilan.statuts[x.name] || 0) + 1;
    }
    if (s) {
      lus.set(cleLien(e.src), s);
      bilan.lus++;
      deSuite = 0;
      perimesDeSuite = 0;
    } else if (statut === 404) {
      bilan.rates++;
      await dors(ECART);
      if (++absents < 3) continue;
      bilan.perimes.push(slug);
      if (++perimesDeSuite >= 5) {
        console.log("5 titres de suite en 404 : arret (panne ou adresses changees)");
        break dehors;
      }
      break;
    } else {
      bilan.rates++;
      if (++deSuite >= 10) {
        console.log("10 echecs de suite : arret (refuse ou en panne), reprise au prochain lancement");
        break dehors;
      }
    }
    if (lus.size >= 100) await ecrisLiens(db, lus);
    await dors(ECART);
  }
  bilan.titres++;
}
await ecrisLiens(db, lus);
console.log(JSON.stringify(bilan));
await acces?.fermer().catch(() => {});
process.exit(0);
