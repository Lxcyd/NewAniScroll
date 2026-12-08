/**
 * Compresse les sous-titres anizone deja ranges (07/12/2026).
 *
 *   node tools/anizone/compress-subs.mjs --dry      mesure un paquet, n'ecrit rien
 *   node tools/anizone/compress-subs.mjs [--max N]  convertit (N paquets au plus)
 *
 * anizone_sub faisait 2,45 Go sur les 5 Go du plan Turso : du texte brut, dont
 * des .ass anglais a karaoke de 1 a 2 Mo (brotli /36). Chaque ligne passe en
 * `br` (BLOB brotli) avec `body = ''`. Le lecteur (lib/anizone/core.mjs
 * `lisSousTitre`) lit les deux formes ; il doit etre EN PROD avant de lancer ceci
 * (prod et dev partagent la base).
 *
 * Sur : chaque ligne est decompressee et comparee au texte d'origine AVANT son
 * UPDATE ; une difference = la ligne reste telle quelle. Reprend ou il s'est
 * arrete (`br IS NULL`). Cout : une lecture + une ecriture par ligne
 * (~19,5 k en tout, quota 500 M / 10 M).
 */
import { createClient } from "@libsql/client";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { loadEnv } from "../turso/lib.mjs";

loadEnv();
const DRY = process.argv.includes("--dry");
const iMax = process.argv.indexOf("--max");
const MAX = iMax > 0 ? Number(process.argv[iMax + 1]) : Infinity;
const PAQUET = 20;
/* Un paquet de .ass lourds fait ~40 Mo a lire : une coupure reseau
   (ECONNABORTED, vu le 07/12) se reessaie, la reprise est sure. */
async function essaie(f) {
  for (let i = 1; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= 5) throw e;
      console.warn(`
  echec (${e?.code || e?.message}), nouvel essai ${i}/4`);
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

const compresse = (t) =>
  brotliCompressSync(Buffer.from(t, "utf8"), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: Buffer.byteLength(t) },
  });

let dernier = 0;
let paquets = 0;
let lignes = 0;
let avant = 0;
let apres = 0;
let refus = 0;
const t0 = Date.now();

while (paquets < MAX) {
  const r = await essaie(() => db.execute({
    sql: "SELECT rowid, body FROM anizone_sub WHERE rowid > ? AND br IS NULL AND body != '' ORDER BY rowid LIMIT ?",
    args: [dernier, PAQUET],
  }));
  if (!r.rows.length) break;
  const maj = [];
  for (const row of r.rows) {
    dernier = Number(row.rowid);
    const texte = row.body;
    if (typeof texte !== "string" || !texte) continue;
    const br = compresse(texte);
    if (brotliDecompressSync(br).toString("utf8") !== texte) {
      refus++;
      continue;
    }
    avant += Buffer.byteLength(texte);
    apres += br.length;
    maj.push({ sql: "UPDATE anizone_sub SET br = ?, body = '' WHERE rowid = ? AND br IS NULL", args: [br, dernier] });
  }
  lignes += maj.length;
  paquets++;
  if (!DRY && maj.length) await essaie(() => db.batch(maj, "write"));
  process.stdout.write(
    `\rpaquets ${paquets}  lignes ${lignes}  ${(avant / 1e6).toFixed(1)} Mo -> ${(apres / 1e6).toFixed(1)} Mo  refus ${refus}  ${Math.round((Date.now() - t0) / 1000)} s`,
  );
  if (DRY) break;
}
console.log(`\n${DRY ? "A BLANC : rien ecrit." : "fini."} rapport ${(avant / Math.max(apres, 1)).toFixed(1)}x`);
