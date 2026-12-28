#!/usr/bin/env node
/**
 * LE BILAN DE VITESSE (Luc, 25/12/2026) : ce qui est pret pour demarrer une video tout de suite, et
 * ce qui reste a remplir. LECTURE SEULE, que des nombres (les journaux GitHub sont publics).
 *
 *   node tools/stats/bilan-vitesse.mjs [--max=4500000]
 *
 * Le cout de chaque requete est mesure (`rows_read`). Les deux grosses tables sont d'abord lues sur
 * une tranche d'animes : si l'extrapolation depasse le plafond, elles sont sautees.
 */
import fs from "node:fs";
import { loadEnv } from "../turso/lib.mjs";

loadEnv();
const MAX = Number(/--max=(\d+)/.exec(process.argv.join(" "))?.[1] || 4_500_000);
const base = process.env.TURSO_DATABASE_URL.replace(/^libsql:/, "https:").replace(/\/$/, "");
let lus = 0;
let dernier = 0;
async function sql(q, args = []) {
  const r = await fetch(`${base}/v2/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TURSO_AUTH_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql: q, args: args.map((x) => ({ type: "integer", value: String(x) })) } }, { type: "close" }] }),
  });
  const res = (await r.json()).results?.[0];
  if (res?.type !== "ok") throw new Error(res?.error?.message ?? `HTTP ${r.status}`);
  const { cols, rows, rows_read } = res.response.result;
  lus += dernier = rows_read;
  return rows.map((l) => Object.fromEntries(l.map((c, i) => [cols[i].name, c.type === "null" ? null : c.type === "text" ? c.value : Number(c.value)])));
}
const dit = (nom, x) => console.log(`BILAN ${nom} ${JSON.stringify(x)} [${dernier} lignes lues]`);
const essaie = async (nom, f) => { try { await f(); } catch (e) { console.log(`BILAN ${nom} ERREUR ${e.message}`); } };
const json = (x) => { try { return JSON.parse(x); } catch { return null; } };
const S = Math.floor(Date.now() / 1000);

/* ── Les animes, et les episodes deja sortis ── */
const attendus = new Map();
let part = 1;
await essaie("animes", async () => {
  const l = await sql(`SELECT id, format, status, is_adult, json_extract(data,'$.episodes') ep, json_extract(data,'$.nextAiringEpisode.episode') prochain,
    json_extract(data,'$.idMal') mal, json_extract(data,'$.duration') duree, json_extract(data,'$.bannerImage') IS NOT NULL ban, json_extract(data,'$.trailer.id') IS NOT NULL ba,
    coalesce(length(json_extract(data,'$.description')),0) > 20 syn, substr(json_type(data,'$.description'),1,8) tsyn, json_extract(data,'$.coverImage.extraLarge') IS NOT NULL aff, json_extract(data,'$.averageScore') IS NOT NULL note, tmdb_id IS NOT NULL tmdb FROM anime`);
  const F = new Set(["TV", "TV_SHORT", "MOVIE", "ONA", "OVA", "SPECIAL"]);
  const sortis = l.filter((x) => F.has(x.format) && x.status !== "NOT_YET_RELEASED" && x.status !== "CANCELLED" && !x.is_adult);
  for (const x of sortis) { const n = x.prochain ? x.prochain - 1 : x.ep || 0; if (n > 0) attendus.set(x.id, n); }
  const nb = (k) => sortis.filter((x) => x[k]).length;
  console.log("BILAN synopsis, types", JSON.stringify(sortis.reduce((m, x) => ((m[x.tsyn] = (m[x.tsyn] || 0) + 1), m), {})));
  part = l.filter((x) => x.id < 3000).length / l.length;
  dit("animes", { total: l.length, sortis: sortis.length, episodesSortis: [...attendus.values()].reduce((a, b) => a + b, 0), avec: { nbEpisodes: nb("ep"), idMal: nb("mal"), duree: nb("duree"), banniere: nb("ban"), bandeAnnonce: nb("ba"), synopsis: nb("syn"), affiche: nb("aff"), note: nb("note"), tmdb: nb("tmdb") } });
});

/* ── Les adresses deja en main, par lecteur, et leur union par episode ── */
const prets = new Map(); // "ani:ep" -> bits : 1 VF, 2 VOSTFR
const marque = (id, ep, vf) => { const n = attendus.get(id); if (ep > 0 && (!n || ep <= n)) prets.set(`${id}:${ep}`, (prets.get(`${id}:${ep}`) || 0) | (vf ? 1 : 2)); };
const parLecteur = {};
await essaie("copies", async () => {
  const pm = await sql("SELECT ani_id, source, lang, slug, season_dir dir, ep_offset off FROM player_map WHERE status = 'verified'");
  const appris = new Set((await sql("SELECT n FROM as_lien")).map((x) => x.n));
  const as = new Map((await sql("SELECT slug, dossier, langue, liens FROM as_panneau")).map((x) => [`${x.slug}|${x.dossier}|${x.langue}`, json(x.liens) || {}]));
  const va = new Map((await sql("SELECT slug, episodes FROM va_page")).map((x) => [x.slug, json(x.episodes) || {}]));
  const c = (parLecteur.ansembed = { episodes: 0, adresse: 0, morts: 0 }), v = (parLecteur["vidmoly-va"] = { episodes: 0, adresse: 0, morts: 0 });
  for (const r of pm) {
    const off = Number(r.off) || 0;
    if (r.source === "animesama") for (const [n, l] of Object.entries(as.get(`${r.slug}|${r.dir}|${r.lang}`) || {})) {
      const bons = Array.isArray(l) ? l.filter((x) => /ansembed\.|\/aslien\//i.test(String(x?.[0]))) : [];
      if (!bons.length) continue;
      c.episodes++;
      if (bons.every((x) => x[1] === "mort")) { c.morts++; continue; }
      if (bons.some((x) => x[1] !== "mort" && ([x[3], x[0]].some((u) => /\/\/(www\.)?ansembed\.net\/embed-/.test(String(u || ""))) || appris.has(Number(/\/aslien\/(\d+)/.exec(String(x[0]))?.[1]))))) { c.adresse++; marque(r.ani_id, Number(n) - off, r.lang === "vf"); }
    }
    if (r.source === "voiranime") for (const [n, l] of Object.entries(va.get(r.slug) || {})) {
      if (!l?.[1]) continue;
      v.episodes++;
      if (l[2] === "mort") v.morts++;
      else if (l[2] === "vivant") { v.adresse++; marque(r.ani_id, Number(n) - off, r.lang === "vf"); }
    }
  }
  const az = await sql("SELECT m.ani_id id, e.ep, json_extract(e.data,'$.son') son FROM anizone_map m CROSS JOIN anizone_ep e ON e.slug = m.slug WHERE m.slug IS NOT NULL");
  parLecteur.anizone = { episodes: az.length, adresse: az.length, animes: new Set(az.map((x) => x.id)).size, avecVf: az.filter((x) => /"fr"/.test(x.son || "")).length };
  for (const x of az) { if (/"fr"/.test(x.son || "")) marque(x.id, x.ep, true); marque(x.id, x.ep, false); }
  const fr = await sql(`SELECT ani_id id, ep, server, checked_at > ${S - 2 * 86400} frais FROM frembed_ep`);
  parLecteur.frembed = { episodes: new Set(fr.map((x) => `${x.id}:${x.ep}`)).size, adresseFraiche: new Set(fr.filter((x) => x.frais).map((x) => `${x.id}:${x.ep}`)).size };
  for (const x of fr) if (x.frais) marque(x.id, x.ep, x.server === "frembed");
  const t = [...prets.values()], sur = [...prets.keys()].filter((k) => attendus.has(Number(k.split(":")[0]))).length;
  dit("adresses", { parLecteur, episodesPrets: t.length, dansLeCatalogueSorti: sur, avecVf: t.filter((x) => x & 1).length, animes: new Set([...prets.keys()].map((k) => k.split(":")[0])).size });
});

/* ── Les durees, lecteur par lecteur ── */
const grosse = async (nom, tranche, tout, f) => essaie(nom, async () => {
  await sql(tranche);
  const prevu = Math.round(dernier / Math.max(part, 0.02));
  console.log(`BILAN ${nom} : tranche ${dernier} lignes, prevu ${prevu}, deja lues ${lus}`);
  if (lus + prevu * 1.3 > MAX) return console.log(`BILAN ${nom} SAUTE : depasserait ${MAX}`);
  f(await sql(tout));
});
await grosse("durees",
  "SELECT count(*) n FROM episode_runtimes WHERE mal_id < 3000",
  `SELECT host, lang, count(*) n, count(DISTINCT mal_id) animes, sum(updated_at > ${S - 86400} AND updated_at < 100000000000 OR updated_at > ${(S - 86400) * 1000}) en24h,
     sum(updated_at > ${S - 7 * 86400} AND updated_at < 100000000000 OR updated_at > ${(S - 7 * 86400) * 1000}) en7j,
     sum(length(host) + length(lang) + length(source) + 26) octets FROM episode_runtimes GROUP BY host, lang ORDER BY n DESC`,
  (l) => dit("durees", { lignes: l.reduce((s, x) => s + x.n, 0), Mo: +(l.reduce((s, x) => s + x.octets, 0) / 1e6).toFixed(1), detail: l }));

/* ── Les generiques reconnus ── */
await essaie("generiques", async () => {
  const servis = await sql("SELECT kind, serve, source, count(*) n FROM oped_skips GROUP BY kind, serve, source ORDER BY n DESC");
  const hotes = await sql("SELECT host, lang, count(*) n FROM oped_host_skips GROUP BY host, lang ORDER BY n DESC");
  dit("generiques", { servis, hotes });
});

/* ── Les verdicts : quel lecteur a quel episode ── */
const IDS = [...fs.readFileSync(new URL("../../lib/servers.js", import.meta.url), "utf8").matchAll(/^\s+id: "([a-z-]+)"/gm)].map((m) => m[1]);
const col = (s) => s.replaceAll("-", "_");
const parEp = (ou) => `SELECT count(*) episodes, count(DISTINCT ani_id) animes, sum(m) avecLecteur, ${IDS.map((s) => `sum(o_${col(s)}) ok_${col(s)}, sum(k_${col(s)}) vus_${col(s)}`).join(", ")}
  FROM (SELECT ani_id, ep, max(ok) m, ${IDS.map((s) => `max(server='${s}' AND ok=1) o_${col(s)}, max(server='${s}') k_${col(s)}`).join(", ")} FROM ep_hosts ${ou} GROUP BY ani_id, sub, ep)`;
await grosse("verdicts", parEp("WHERE ani_id < 3000"), parEp(""), (l) => dit("verdicts", l[0]));

console.log(`BILAN total ${lus} lignes lues (${((lus / 5e8) * 100).toFixed(2)} % du mois)`);
