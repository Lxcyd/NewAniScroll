#!/usr/bin/env node
/**
 * CE QUE COUTE UN TOUR DE LA VEILLE, ET CE QUE DISENT LES ANCIENS VERDICTS. LECTURE SEULE, que
 * des nombres (les journaux GitHub sont publics).
 *
 *   gh workflow run bilan-vitesse.yml --ref dev -f quoi=veille
 *
 * 1. les trois lectures de `travail()` (veille.mts) sur 10 titres populaires et 10 titres courants,
 *    `rows_read` exact, extrapolees au catalogue ;
 * 2. les verdicts en base par lecteur et par jour, contre les seuils de credible.mjs. Une absence y
 *    est souvent une premiere visite, pas une chute : c'est donc un majorant.
 */
import { createClient } from "@libsql/client";
import { loadEnv, queryCost } from "../turso/lib.mjs";
import { suspect } from "./credible.mjs";

loadEnv();
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
/* Les durees de quelques titres (ids AniList), a comparer a une seconde lecture. */
const pour = String(process.env.IDS || "").split(",").map(Number).filter((n) => n > 0).slice(0, 20);
if (pour.length) {
  const r = await db.execute({
    sql: `SELECT a.id, r.episode, r.lang, r.host, r.seconds, r.updated_at FROM anime a JOIN episode_runtimes r ON r.mal_id = json_extract(a.data,'$.idMal')
          WHERE a.id IN (${pour.map(() => "?").join(",")}) AND r.host IN ('megaplay', 'frembed')`, args: pour });
  for (const x of r.rows) console.log(`DUREE ${x.id} ${x.episode} ${x.lang} ${x.host} ${x.seconds} ${x.updated_at}`);
  process.exit(0);
}
const cout = async (sql, args) => Number((await queryCost("cache", sql, args)).rowsRead);
const titres = async (dec) => (await db.execute({
  sql: "SELECT id, json_extract(data,'$.idMal') mal FROM anime WHERE popularity < ? ORDER BY popularity DESC LIMIT 10", args: [dec] })).rows;
for (const [nom, dec] of [["populaires", 2 ** 31], ["courants", 20000], ["peu vus", 500]]) {
  const s = { hosts: 0, carte: 0, durees: 0 };
  for (const t of await titres(dec)) {
    s.hosts += await cout("SELECT ep, server, ok, checked_at FROM ep_hosts WHERE ani_id = ? AND sub = 'sub' AND source != 'oped'", [t.id]);
    s.carte += await cout("SELECT DISTINCT source, lang FROM player_map WHERE ani_id = ? AND +status = 'verified'", [t.id]);
    if (t.mal) s.durees += await cout("SELECT host, lang, episode FROM episode_runtimes WHERE mal_id = ? AND lang IN ('vostfr', 'vf') AND host IN ('megaplay', 'frembed')", [t.mal]);
  }
  console.log(`COUT 10 titres ${nom} ${JSON.stringify(s)}`);
}
const lignes = (await db.execute(`SELECT server, checked_at / 86400 j, SUM(ok) ok, SUM(ok = 0) non, COUNT(DISTINCT CASE WHEN ok = 0 THEN ani_id END) g
  FROM ep_hosts WHERE sub = 'sub' AND source != 'oped' GROUP BY 1, 2`)).rows;
const total = lignes.reduce((n, x) => n + Number(x.ok) + Number(x.non), 0);
console.log(`COUT un tour lit ep_hosts en entier : ${total} lignes sub`);
for (const x of lignes) {
  const m = { chutes: Number(x.non), groupes: Number(x.g), ok: Number(x.ok) };
  if (m.chutes + m.ok < 100) continue;
  const jour = new Date(Number(x.j) * 864e5).toISOString().slice(0, 10);
  console.log(`JOUR ${x.server} ${jour} ok ${m.ok} absents ${m.chutes} (${Math.round((100 * m.chutes) / (m.chutes + m.ok))} %) sur ${m.groupes} titres${suspect(m) ? " AU-DESSUS" : ""}`);
}
const manque = (await db.execute(`SELECT server, SUM(ok) ok FROM ep_hosts WHERE sub = 'sub' AND (server LIKE 'megaplay%' OR server LIKE 'frembed%') GROUP BY 1`)).rows;
const lus = (await db.execute("SELECT host, lang, COUNT(*) n FROM episode_runtimes GROUP BY 1, 2")).rows;
console.log("DUREES verifies", JSON.stringify(manque), "releves", JSON.stringify(lus));
process.exit(0);
