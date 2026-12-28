#!/usr/bin/env node
/**
 * LES EPISODES DU JOUR QUE NOS COPIES N'ONT PAS ENCORE (14/12/2026).
 *
 *   node tools/veille-lecteurs/retards.mjs [--jours=3] [--max=40]
 *
 * AniList dit ce qui vient de sortir ; `player_map` dit quel panneau anime-sama et
 * quelle page voir-anime servent ce titre. Ceux dont la copie s'arrete avant cet
 * episode, ou ne l'a pas controle, sortent en deux listes pour les copies :
 *   as=slug/dossier/langue,…   -> tools/anime-sama/copie.mjs --panneaux=
 *   va=slug,…                  -> tools/voir-anime/copie.mjs --slugs=
 * (console, et $GITHUB_OUTPUT). N'ecrit rien. anizone a deja ses « suites ».
 *
 * Mesure du 14/12 : sur 49 series en cours, 10 derniers episodes sans adresse prete,
 * parce que la copie passe une fois par jour. Le visiteur du jour J tombait dessus.
 */
import { appendFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { loadEnv } from "../turso/lib.mjs";

loadEnv();
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, "").split("=");
  return [k, v ?? "1"];
}));
const JOURS = Number(args.jours || 3);
const MAX = Number(args.max || 40);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const maintenant = Math.floor(Date.now() / 1000);

/** Ce qui est sorti depuis JOURS jours, du plus recent au plus ancien. */
async function sortis() {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const r = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        query: `query($p:Int,$a:Int,$b:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage} airingSchedules(airingAt_greater:$a,airingAt_lesser:$b,sort:TIME_DESC){episode mediaId media{isAdult}}}}`,
        variables: { p: page, a: maintenant - JOURS * 86400, b: maintenant },
      }),
    });
    if (r.status === 429) { await dors(60_000); page--; continue; }
    if (!r.ok) throw new Error(`AniList ${r.status}`);
    const p = (await r.json()).data.Page;
    for (const x of p.airingSchedules) if (!x.media?.isAdult) out.push([x.mediaId, x.episode]);
    await dors(2500); // 30 points/min
    if (!p.pageInfo.hasNextPage) break;
  }
  return out;
}

/* json_each d'abord, puis des cles primaires : ~5 lignes lues par episode. Meme
   `+` et CROSS JOIN que lib/db/carteLecteurs.ts, pour la meme raison. */
export const SQL_AS = `
SELECT j.key ordre, p.slug || '/' || p.season_dir || '/' || p.lang cle,
       json_extract(a.liens, '$."' || (CAST(json_extract(j.value, '$[1]') AS INTEGER) + p.ep_offset) || '"') l
  FROM json_each(?) j CROSS JOIN player_map p ON p.ani_id = json_extract(j.value, '$[0]')
  LEFT JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
 WHERE +p.source = 'animesama' AND +p.status = 'verified' AND p.season_dir IS NOT NULL`;
export const SQL_VA = `
SELECT j.key ordre, p.slug cle,
       json_extract(v.episodes, '$."' || (CAST(json_extract(j.value, '$[1]') AS INTEGER) + p.ep_offset) || '"') l
  FROM json_each(?) j CROSS JOIN player_map p ON p.ani_id = json_extract(j.value, '$[0]')
  LEFT JOIN va_page v ON v.slug = p.slug
 WHERE +p.source = 'voiranime' AND +p.status = 'verified'`;

const lu = (x) => { try { return JSON.parse(String(x)) || []; } catch { return []; } };
/** Un lien controle, vivant ou mort : rien a refaire. Sinon (absent, inconnu) : en retard. */
const regleAs = (l) => lu(l).some((x) => x[1] === "mort" || (x[1] === "vivant" && (x[3] || !/\/aslien\//.test(x[0]))));
const regleVa = (l) => ["vivant", "mort"].includes(lu(l)[2]);

const eps = await sortis();
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const j = JSON.stringify(eps);
const [as, va] = await db.batch([{ sql: SQL_AS, args: [j] }, { sql: SQL_VA, args: [j] }], "read");
const retards = (r, regle) => {
  const tous = [...new Set(r.rows.filter((x) => !regle(x.l)).sort((a, b) => Number(a.ordre) - Number(b.ordre)).map((x) => String(x.cle)))];
  return { total: r.rows.length, n: tous.length, liste: tous.slice(0, MAX) };
};
const A = retards(as, regleAs);
const V = retards(va, regleVa);
console.log(`${eps.length} episode(s) sortis en ${JOURS} j`);
console.log(`anime-sama : ${A.n} panneau(x) en retard sur ${A.total}`, A.liste.join(" "));
console.log(`voir-anime : ${V.n} page(s) en retard sur ${V.total}`, V.liste.join(" "));
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `as=${A.liste.join(",")}\nva=${V.liste.join(",")}\n`);
