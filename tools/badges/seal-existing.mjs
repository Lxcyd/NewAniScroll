/**
 * LE SCEAU D'OFFICE DES BADGES DÉJÀ EN BASE (28/11/2026, décision de Luc).
 *
 * Depuis le sceau serveur (lib/badges/seal.ts), un badge mesurable sur la liste
 * et NON scellé n'est montré aux visiteurs que si la liste servie le justifie.
 * Les badges obtenus AVANT ce correctif n'ont pas de sceau : sans ce script, un
 * vrai badge dont le compteur est redescendu (titres retirés de la liste)
 * disparaîtrait chez les visiteurs. Ils sont donc scellés d'office, une fois.
 *
 * EN DEUX TEMPS (V3-B-3, 29/11/2026), pour ne pas sceller les badges forgés
 * entre la mise en prod et le script :
 *   node tools/badges/check-catalog.mjs            (compile le catalogue utilisé ici)
 *   node tools/badges/seal-existing.mjs --measure 10        lecture seule : coût + aperçu sur 10 comptes
 *   node tools/badges/seal-existing.mjs --snapshot <f>      lecture seule, AVANT la mise en prod :
 *       écrit dans <f> les badges obtenus et non scellés de chaque compte
 *       (fichier local à ne pas commiter ; refusé s'il existe déjà)
 *   node tools/badges/seal-existing.mjs --apply --from <f>  APRÈS la mise en prod :
 *       scelle `sealed[id] = maintenant`, seulement les ids présents dans <f>
 *
 * Un badge gagné entre le snapshot et la mise en prod n'est pas scellé d'office :
 * le serveur le scelle à l'envoi suivant si la liste le justifie. Lancer le
 * snapshot juste avant la release.
 *
 * COÛT (CLAUDE.md, quota Turso) — à mesurer d'abord avec --measure :
 *   - --snapshot : `kind` n'est pas en tête de la clé primaire (user_id, kind),
 *     donc UN balayage de user_data entier (rows_read ≈ nombre de lignes de la
 *     table, affiché exactement par queryCost) ;
 *   - --apply : par compte du snapshot, une lecture par clé primaire, et une
 *     UPDATE par clé primaire s'il reste quelque chose à sceller.
 * Au-dessus de 20 M de lignes lues : ne pas lancer sans l'accord de Luc.
 *
 * Sûreté : l'UPDATE ne passe que si la ligne n'a pas bougé depuis sa lecture
 * (`AND payload = <lu>`) et monte la révision (V3-B-4 : sans quoi un putData
 * concurrent, conditionné sur `rev`, effaçait les sceaux). `badges` est une
 * catégorie fusionnée côté appareil : la révision montée ne pose aucune
 * question à l'utilisateur. Une ligne modifiée entre-temps est comptée « à
 * refaire » ; relancer est sans danger (un badge déjà scellé garde sa date).
 */

import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadEnv, queryCost } from "../turso/lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const measure = argv.includes("--measure") ? Number(argv[argv.indexOf("--measure") + 1]) || 10 : 0;
const after = (flag) => {
  const i = argv.indexOf(flag);
  const v = i >= 0 ? argv[i + 1] : null;
  return v && !v.startsWith("--") ? v : null;
};
const snapshot = after("--snapshot");
const from = after("--from");
const apply = argv.includes("--apply");
if ([measure, snapshot, apply].filter(Boolean).length !== 1 || apply !== !!from) {
  console.error("usage : node tools/badges/seal-existing.mjs --measure <N> | --snapshot <fichier> | --apply --from <fichier>");
  process.exit(2);
}
if (snapshot && existsSync(snapshot)) {
  console.error(`${snapshot} existe déjà : un snapshot repris après la mise en prod scellerait des badges forgés`);
  process.exit(2);
}

const CACHE = join(ROOT, "node_modules", ".cache", "badges-check", "lib", "badges");
if (!existsSync(join(CACHE, "catalog.mjs"))) {
  console.error("catalogue compilé absent : lancer d'abord node tools/badges/check-catalog.mjs");
  process.exit(2);
}
const { BADGES } = await import(pathToFileURL(join(CACHE, "catalog.mjs")).href);
const { parseBadgeState } = await import(pathToFileURL(join(CACHE, "store.mjs")).href);
const CATALOG = new Set(BADGES.map((b) => b.id));

loadEnv();
const { createClient } = createRequire(join(ROOT, "package.json"))("@libsql/client");
const db = createClient({ url: process.env.TURSO_USERS_URL, authToken: process.env.TURSO_USERS_TOKEN });

/** Les sceaux à poser sur une ligne `badges`, ou null si rien ne change.
 *  `only` : les ids du snapshot (les autres ne sont pas scellés d'office). */
function sealsFor(raw, now, only) {
  let p;
  try {
    p = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!p || typeof p !== "object") return null;
  const got = parseBadgeState(typeof p["aniscroll:badges"] === "string" ? p["aniscroll:badges"] : null).got;
  const sealed = p.sealed && typeof p.sealed === "object" && !Array.isArray(p.sealed) ? { ...p.sealed } : {};
  const added = [];
  for (const id of Object.keys(got)) {
    if (!CATALOG.has(id) || Number(sealed[id]) > 0 || (only && !only.has(id))) continue;
    sealed[id] = now;
    added.push(id);
  }
  if (!added.length) return null;
  const ordered = Object.fromEntries(Object.keys(sealed).sort().map((k) => [k, sealed[k]]));
  return { payload: JSON.stringify({ ...p, sealed: ordered }), added };
}

const SCAN = "SELECT user_id, payload FROM user_data WHERE kind = 'badges'";

if (measure) {
  /* Lecture seule : le coût exact des deux formes de lecture, puis l'aperçu. */
  const n = Math.max(1, Math.min(measure, 1000));
  const part = await queryCost("users", `${SCAN} LIMIT ?`, [n]);
  const full = await queryCost("users", "SELECT COUNT(*) FROM user_data WHERE kind = 'badges'");
  const rows = (await db.execute({ sql: `${SCAN} LIMIT ?`, args: [n] })).rows;
  let toWrite = 0;
  let ids = 0;
  const now = Date.now();
  for (const r of rows) {
    const s = sealsFor(r.payload, now);
    if (s) (toWrite += 1), (ids += s.added.length);
  }
  const total = (await db.execute("SELECT COUNT(*) AS n FROM user_data WHERE kind = 'badges'")).rows[0]?.n;
  console.log(`échantillon : ${rows.length} compte(s), lu pour ${part.rowsRead} ligne(s) (rows_read)`);
  console.log(`  → ${toWrite} compte(s) à sceller, ${ids} badge(s)`);
  console.log(`--snapshot lirait : ${full.rowsRead} ligne(s) (balayage de user_data), ${total} ligne(s) badges`);
  console.log(`  --apply ensuite : 1 lecture par clé primaire et par compte du snapshot ; écritures estimées : ~${Math.round((toWrite / Math.max(1, rows.length)) * Number(total || 0))} UPDATE par clé primaire`);
  console.log(`  coût total estimé : ~${Number(full.rowsRead) + 2 * Math.round((toWrite / Math.max(1, rows.length)) * Number(total || 0))} lignes lues`);
  console.log("  (2 requêtes de mesure + 2 lectures ci-dessus : ce passage a lui-même coûté ~2 balayages)");
  process.exit(0);
}

if (snapshot) {
  const rows = (await db.execute(SCAN)).rows;
  const accounts = {};
  let ids = 0;
  for (const r of rows) {
    const s = sealsFor(r.payload, 1);
    if (s) (accounts[r.user_id] = s.added), (ids += s.added.length);
  }
  writeFileSync(snapshot, JSON.stringify({ at: Date.now(), accounts }), { flag: "wx" });
  console.log(`${rows.length} ligne(s) badges lues ; ${Object.keys(accounts).length} compte(s), ${ids} badge(s) écrits dans ${snapshot}`);
  process.exit(0);
}

const accounts = Object.entries(JSON.parse(readFileSync(from, "utf8")).accounts);
const now = Date.now();
let done = 0;
let retry = 0;
let ids = 0;
for (const [userId, list] of accounts) {
  const row = (await db.execute({ sql: "SELECT payload FROM user_data WHERE user_id = ? AND kind = 'badges'", args: [userId] })).rows[0];
  const s = row && sealsFor(row.payload, now, new Set(list));
  if (!s) continue;
  const res = await db.execute({
    sql: `UPDATE user_data SET payload = ?, rev = rev + 1, updated_at = ? WHERE user_id = ? AND kind = 'badges' AND payload = ?`,
    args: [s.payload, now, userId, row.payload],
  });
  if (res.rowsAffected) (done += 1), (ids += s.added.length);
  else retry += 1;
}
console.log(`${accounts.length} compte(s) du snapshot ; ${done} scellés (${ids} badges) ; ${retry} à refaire (modifiées pendant le passage)`);
