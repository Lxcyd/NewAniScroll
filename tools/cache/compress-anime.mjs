#!/usr/bin/env node
/**
 * Convertit les lignes `anime` encore claires au format compressé
 * (lib/db/animeData.mjs). Une fois, après la mise en prod du lecteur.
 *
 *   node tools/cache/compress-anime.mjs --dry     # compte et mesure, n'écrit rien
 *   node tools/cache/compress-anime.mjs           # convertit
 *
 * Refuse de tourner tant que ECRIRE_COMPRESSE est faux : c'est l'interrupteur
 * qui dit « la prod sait lire ce format ». Le basculer, pousser, PUIS lancer.
 *
 * Coût Turso : une ligne lue par titre parcouru (pages par clé primaire) et une
 * par titre réécrit, ~46 000 en tout pour 23 000 titres.
 */
import { config } from "dotenv";
import { createClient } from "@libsql/client";
import { lireData, ecrireData, ECRIRE_COMPRESSE } from "../../lib/db/animeData.mjs";

config({ path: ".env.local" });
config();

const DRY = process.argv.includes("--dry");
if (!ECRIRE_COMPRESSE && !DRY) {
  console.error("ECRIRE_COMPRESSE est faux (lib/db/animeData.mjs) : la prod ne lit pas encore ce format.");
  process.exit(1);
}
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

const PAGE = 200;
let apres = 0;
let vus = 0;
let faits = 0;
let avant = 0;
let gain = 0;
for (;;) {
  const r = await db.execute({
    sql: "SELECT id, data, br FROM anime WHERE id > ? ORDER BY id LIMIT ?",
    args: [apres, PAGE],
  });
  if (!r.rows.length) break;
  const ops = [];
  for (const row of r.rows) {
    vus++;
    apres = Number(row.id);
    const brut = String(row.data ?? "");
    if (!brut || brut.includes('"$br":1')) continue;
    const d = lireData(row.data, row.br);
    if (!d) continue;
    const e = ecrireData(d, true);
    avant += brut.length;
    gain += brut.length - e.data.length - e.br.length;
    faits++;
    ops.push({ sql: "UPDATE anime SET data = ?, br = ? WHERE id = ?", args: [e.data, e.br, apres] });
  }
  if (!DRY && ops.length) await db.batch(ops, "write");
  if (vus % 2000 < PAGE) console.log(`${vus} parcourus, ${faits} ${DRY ? "à convertir" : "convertis"}`);
}
console.log(
  `${vus} parcourus, ${faits} ${DRY ? "à convertir" : "convertis"} : ` +
    `${(avant / 1e6).toFixed(1)} Mo → ${((avant - gain) / 1e6).toFixed(1)} Mo`,
);
