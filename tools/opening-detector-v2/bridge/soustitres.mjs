/* Les sous-titres d'un episode des deux cotes, pour soustitres.py. Une demande
   JSON par ligne sur stdin {id, mal, ep, slug, azep, mpep}, une reponse par ligne.
   AniZone : NOTRE BASE seulement (anizone_ep / anizone_sub, ranges par anizone-seed),
   aucune requete vers AniZone. Megaplay : page + API + un .vtt par langue utile. */
import { createInterface } from "node:readline";
import { createClient } from "@libsql/client";
import { lisSousTitre } from "../../../lib/anizone/core.mjs";
import { extractMegaplay } from "../../../lib/extractors.js";

const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const court = (l) => (/^(fr|fre|fra|french)/i.test(l || "") ? "fr" : /^(en|eng|english)/i.test(l || "") ? "en" : null);

async function lit({ mal, slug, azep, ep, mpep }) {
  const r = await db.execute({ sql: "SELECT data FROM anizone_ep WHERE slug = ? AND ep = ?", args: [slug, azep] });
  if (!r.rows[0]) return { non: "episode anizone pas en base" };
  const d = JSON.parse(r.rows[0].data);
  // Panneaux et versions « signs » n'ont pas les repliques.
  const pistes = (d.subtitles || []).filter((s) => court(s.language) && !/sign|forced|song/i.test(s.title || "") && !s.forced).slice(0, 6);
  const az = [];
  for (const s of pistes) { const b = await lisSousTitre(db, s.file); if (b) az.push({ l: court(s.language), t: s.title, b: b.split("\n").filter((x) => x.startsWith("Dialogue:") || /-->/.test(b)).join("\n") }); }
  if (!az.length) return { non: "pas de sous-titres anizone" };
  const m = await extractMegaplay(`https://megaplay.buzz/stream/mal/${mal}/${mpep}/sub`);
  if (m.error) return m.absent ? { non: m.error } : { panne: m.error };
  const veut = new Set(az.map((x) => x.l)), mp = [];
  for (const s of m.subtitles || []) {
    const l = court(s.language) || court(s.label);
    if (!veut.has(l) || /forced/i.test(s.label || "") || mp.length >= 3) continue;
    const f = await fetch(s.file, { headers: { Referer: "https://megaplay.buzz/" }, signal: AbortSignal.timeout(15000) });
    if (f.ok) mp.push({ l, t: s.label, b: await f.text() });
    else if (f.status !== 404) return { panne: `vtt HTTP ${f.status}` };
  }
  if (!mp.length) return { non: "pas de sous-titres megaplay" };
  const t = await db.execute({ sql: "SELECT seconds FROM episode_runtimes WHERE mal_id = ? AND host = 'anizone' AND lang = 'vostfr' AND episode = ?", args: [mal, ep] });
  return { az, mp, son: d.son || [], duree: t.rows[0] ? Number(t.rows[0].seconds) : null };
}

for await (const l of createInterface({ input: process.stdin })) {
  const q = JSON.parse(l);
  let r;
  try { r = await lit(q); } catch (e) { r = { panne: String(e.message).slice(0, 160) }; }
  process.stdout.write(JSON.stringify({ id: q.id, ...r }) + "\n");
}
process.exit(0);
