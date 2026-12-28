#!/usr/bin/env node
/**
 * CE QUE LA BASE CONTIENT, PAR SOURCE. LECTURE SEULE, que des nombres (les journaux
 * GitHub sont publics). ~150 000 lignes Turso lues.
 *
 *   gh workflow run bilan-vitesse.yml --ref dev -f quoi=lecteurs
 *
 * Suivi des deux parites en rapport seul : la liste des panneaux que l'alignement
 * ne place pas part en artefact.
 */
import { createClient } from "@libsql/client";
import { loadEnv, queryCost } from "../turso/lib.mjs";
loadEnv();
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const Q = {
  "anizone (titres, episodes)": "SELECT count(DISTINCT slug) titres, count(*) episodes FROM anizone_ep",
  "anizone (correspondances)": "SELECT count(*) cherches, sum(slug IS NOT NULL) trouves FROM anizone_map",
  "anime-sama (copie)": "SELECT count(DISTINCT slug) fiches, count(*) panneaux, sum(nb_ep) episodes, sum(nb_vivants) vivants, sum(nb_morts) morts FROM as_panneau",
  "voir-anime (copie)": "SELECT count(*) pages, sum(anilist IS NOT NULL) ancrees, sum(nb_ep) episodes, sum(nb_vivants) vivants, sum(nb_morts) morts FROM va_page",
  "player_map": "SELECT source, lang, status, count(*) n FROM player_map GROUP BY source, lang, status",
  "oped_host_skips": "SELECT host, lang, count(*) lignes, sum(serve) servies, count(DISTINCT mal_id) animes, max(batch_id) lot FROM oped_host_skips GROUP BY host, lang",
  "anime": "SELECT count(*) total, sum(status IN ('FINISHED','RELEASING') AND is_adult = 0) regardables FROM anime",
};
let lues = 0;
for (const [nom, sql] of Object.entries(Q)) {
  try {
    const r = await db.execute(sql);
    lues += Number((await queryCost("cache", sql)).rowsRead);
    console.log(`BASE ${nom}`);
    for (const x of r.rows) console.log(`  ${JSON.stringify(x)}`);
  } catch (e) { console.log(`BASE ${nom} : ${e.message}`); }
}
console.log(`cout : ${lues} lignes lues (x2, mesure comprise)`);
