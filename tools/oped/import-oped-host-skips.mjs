/**
 * Import the detector's PER-HOST JSONL into the oped_host_skips Turso table
 * (served by /api/v2/skip?server=…). ZERO worker calls, ZERO Upstash — batched
 * writes to Turso.
 *
 *   node --env-file=.env.local tools/oped/import-oped-host-skips.mjs \
 *        --in=tools/opening-detector/results.jsonl [--dry]
 *
 * Input: one line per (anime, episode, lang) with a `per_host` map — the
 * multi-host output of tools/opening-detector/batch_detect.py:
 *
 *   { "mal_id": 16498, "episode": 1, "lang": "vostfr",
 *     "per_host": {
 *       "sibnet":   { "duration": 1542, "algo_version": 1,
 *                     "op": { "start","end","votes","source","confirmed_by_video" },
 *                     "ed": { "start","end","from_end_start","from_end_end","votes" } },
 *       "megaplay": { "duration": 1555, "algo_version": 2, "op": { … } },
 *       "vidmoly-va": { "duration": 1542, "algo_version": 1 }   // processed, no hit
 *     } }
 *
 * We expand `per_host` into ONE DB row per host. A host present with no op/ed
 * still upserts a row (op/ed null): it records the host WAS processed at this
 * algo_version, which the batch's version-based resume needs so it doesn't
 * re-run it forever. Only servable intervals are stored (a held/low-confidence
 * one is dropped to null — precision-first).
 *
 * Displayed-hosts-only guarantee (the whole point of this table):
 *   - Any line whose `host` is not in lib/hostRegistry.js DISPLAYED_HOSTS is
 *     REJECTED (never written).
 *   - After writing, every row whose host is no longer displayed is PURGED —
 *     so dropping a server from lib/servers.js cleans up its rows next import.
 */
import fs from "node:fs";
import readline from "node:readline";
import { createClient } from "@libsql/client";
import { migrate } from "../../lib/db/opedHostSkipsSchema.js";
import { implausibleReason } from "./lib/opedPlausibility.mjs";
import { queryCost } from "../turso/lib.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
const IN = args.in || "tools/opening-detector/results.jsonl";
const DRY = !!args.dry;
const REVERT = typeof args.revert === "string" && args.revert !== "1" ? args.revert : null;
const CONFIRMED = !!args.yes;
const BATCH_ID =
  (typeof args.batch === "string" && args.batch !== "1" && args.batch) ||
  new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

// Un retour arriere ne doit rien exiger d'autre que l'identifiant du lot : le
// JSONL d'origine peut avoir ete supprime, et c'est justement quand tout va mal
// qu'on en a besoin.
if (!REVERT && !fs.existsSync(IN)) {
  console.error(`[import-host] input not found: ${IN}`);
  process.exit(1);
}

/* Les lecteurs affiches (`site: true` du registre). Lu en fichier et non par
   lib/hostRegistry.js : celui-ci importe du JSON sans attribut, ce que Next
   accepte et que Node refuse. L'importeur plantait au demarrage depuis le
   07/10/2026, sans que personne le voie (trouve le 28/12/2026). */
const allowed = new Set(
  Object.entries(JSON.parse(fs.readFileSync(new URL("../../lib/lecteurs.json", import.meta.url), "utf8")).lecteurs)
    .filter(([, l]) => l.site)
    .map(([h]) => h),
);
const now = Math.floor(Date.now() / 1000);

/** Un intervalle servable POUR CE HOTE : la porte du detecteur, plus la
 *  plausibilite arithmetique contre la duree de cet encodage precis.
 *
 *  La duree compte ici plus qu'ailleurs : une ligne par-hote est ce que le
 *  lecteur recoit quand on connait son serveur, donc une borne au-dela du
 *  fichier de CE hote est directement une pastille fausse a l'ecran.
 *  `onBad` remonte la raison pour qu'un rejet ne soit jamais muet. */
/** Un hit audio dont l'image n'a JAMAIS tranche et que le detecteur signale
 *  peu sur — aucune preuve independante, ni pour ni contre.
 *
 *  Mesure du 26/08/2026, Cyberpunk ep1 VOSTFR : la chanson d'ouverture joue
 *  DANS l'episode (il n'y a pas de generique avant l'ep2). Les quatre lecteurs
 *  l'ont trouvee ; trois ont ete retenus parce que l'image avait explicitement
 *  REFUSE le calage, et megaplay est passe — ses keyframes HLS sont trop
 *  clairsemees pour que l'image se prononce, donc aucune regle ne s'est
 *  declenchee. La porte demandait « quelqu'un s'oppose-t-il ? » ; sur un hit
 *  sans temoin, la reponse doit etre non par defaut.
 *
 *  Ne touche PAS aux audio-seuls que l'image a confirmes ni a ceux qu'elle a
 *  rejetes (deja bloques ailleurs) : uniquement `absent` + `low_confidence`. */
const unwitnessed = (h) =>
  h.source === "audio" && h.align_status === "absent" && h.low_confidence === true;

const servableIv = (h, duration, ctx, onBad) => {
  if (!h || typeof h.start !== "number" || typeof h.end !== "number") return null;
  if (h.end <= h.start) return null;
  if (h.serve === false) return null; // tenu par le detecteur (precision-first)
  if (unwitnessed(h)) {
    onBad({ ...ctx, why: "audio seul, image absente, faible confiance" });
    return null;
  }
  /* Un generique qui ouvre le fichier sort parfois a -0,1 s (calage au
     centieme) : il commence a 0, il n'est pas impossible. 255 cas le 28/12. */
  if (h.start < 0 && h.start > -1) h = { ...h, start: 0 };
  const why = implausibleReason(h, duration);
  if (why) {
    onBad({ ...ctx, why });
    return null;
  }
  return h;
};

/** Expand one per-episode record into per-host rows. Returns { rows, rejected }. */
function rowsFromRecord(rec, impossible) {
  const malId = Number(rec.mal_id);
  const episode = Number(rec.episode);
  const lang = rec.lang || "vostfr";
  const perHost = rec.per_host;
  if (!malId || !episode || !perHost || typeof perHost !== "object") {
    return { rows: [], rejected: 0 };
  }
  /* Deux lecteurs dont les fichiers ont la MEME duree servent le meme montage :
     un ecart de bornes entre eux n'est pas une difference d'encodage, c'est une
     faute — et rien ne dit laquelle des deux. Precision-first : on retient les
     DEUX plutot que de parier.
     (L'ACCORD entre lecteurs, lui, ne prouve rien — meme reference, meme
     matcher, donc meme erreur reproduite. Le DESACCORD, si.)
     Cas mesure le 26/08/2026 : Cyberpunk ep10 VOSTFR, sibnet et vidmoly-va sur
     1696.6 s tous les deux, ED a 25:14.5 contre 25:36.0. La VF a tranche apres
     coup — vidmoly-va y donne 25:14.7 — mais l'import n'a pas ce recul. */
  const SAME_FILE_S = 1.0;
  const CONTRADICTION_S = 2.0;
  const contested = { op: new Set(), ed: new Set() };
  for (const kind of ["op", "ed"]) {
    const seen = Object.entries(perHost).filter(
      ([, d]) =>
        d && typeof d.duration === "number" &&
        d[kind] && typeof d[kind].start === "number" && d[kind].serve !== false,
    );
    for (let i = 0; i < seen.length; i++) {
      for (let j = i + 1; j < seen.length; j++) {
        const [h1, d1] = seen[i];
        const [h2, d2] = seen[j];
        if (Math.abs(d1.duration - d2.duration) > SAME_FILE_S) continue;
        if (Math.abs(d1[kind].start - d2[kind].start) <= CONTRADICTION_S) continue;
        contested[kind].add(h1);
        contested[kind].add(h2);
      }
    }
  }

  const out = [];
  let rejected = 0;
  for (const [host, hd] of Object.entries(perHost)) {
    if (!allowed.has(host)) {
      rejected++;
      continue;
    }
    const dur = hd.duration ?? null;
    const contest = (kind) => (contested[kind].has(host) ? null : hd[kind]);
    if (contested.op.has(host) || contested.ed.has(host)) {
      for (const kind of ["op", "ed"]) {
        if (contested[kind].has(host)) {
          impossible.push({ malId, episode, lang, host, kind,
            why: "contredit un lecteur servant le meme fichier" });
        }
      }
    }
    const op = servableIv(contest("op"), dur, { malId, episode, lang, host, kind: "op" }, (x) =>
      impossible.push(x),
    );
    const ed = servableIv(contest("ed"), dur, { malId, episode, lang, host, kind: "ed" }, (x) =>
      impossible.push(x),
    );
    const serve = !!(op || ed);
    /* v2 : les controles ci-dessus portent sur l'horloge du lecteur (comme la
       duree) ; on ecrit l'horloge du FICHIER, que le lecteur reconvertit avec
       le recalage reellement pose par hls.js. */
    const clock = typeof hd.clock_offset === "number" ? hd.clock_offset : null;
    const toPts = (t) => (t == null || clock == null ? t : Math.round((t + clock) * 1000) / 1000);
    const confirmed =
      (op && op.confirmed_by_video === true) ||
      (ed && ed.confirmed_by_video === true);
    out.push({
      malId,
      episode,
      lang,
      host,
      opStart: op ? toPts(op.start) : null,
      opEnd: op ? toPts(op.end) : null,
      opVotes: op ? op.votes ?? null : null,
      edStart: ed ? toPts(ed.start) : null,
      edEnd: ed ? toPts(ed.end) : null,
      edFromEndStart: ed ? ed.from_end_start ?? null : null,
      edFromEndEnd: ed ? ed.from_end_end ?? null : null,
      edVotes: ed ? ed.votes ?? null : null,
      duration: dur,
      source: (op || ed)?.source ?? "audio",
      confirmedByVideo: confirmed ? 1 : 0,
      algoVersion: Number(hd.algo_version ?? 1),
      serve: serve ? 1 : 0,
      updatedAt: now,
      clockOffset: clock,
    });
  }
  return { rows: out, rejected };
}

// ── Retour arriere ───────────────────────────────────────────────────────────
if (REVERT) {
  const db = createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  await migrate(db);
  const n = await db.execute({
    sql: "select count(*) c from oped_host_skips where batch_id = ?",
    args: [REVERT],
  });
  const count = Number(n.rows[0].c);
  const sample = await db.execute({
    sql: "select mal_id, episode, lang, host from oped_host_skips where batch_id = ? limit 8",
    args: [REVERT],
  });
  console.log(`[import-host] lot "${REVERT}" : ${count} ligne(s) en base`);
  for (const r of sample.rows) {
    console.log(`    mal${r.mal_id} ep${r.episode} ${r.lang} ${r.host}`);
  }
  if (!count) process.exit(0);
  if (!CONFIRMED) {
    console.log(
      `[import-host] apercu seulement. Ajouter --yes pour effacer ces ${count} ligne(s).`,
    );
    process.exit(0);
  }
  await db.execute({
    sql: "delete from oped_host_skips where batch_id = ?",
    args: [REVERT],
  });
  console.log(`[import-host] ${count} ligne(s) effacee(s) pour le lot "${REVERT}"`);
  process.exit(0);
}

const rows = [];
const impossible = [];
let lines = 0;
let bad = 0;
let rejected = 0;

const rl = readline.createInterface({
  input: fs.createReadStream(IN, "utf8"),
  crlfDelay: Infinity,
});
for await (const line of rl) {
  const s = line.trim();
  if (!s) continue;
  lines++;
  let rec;
  try {
    rec = JSON.parse(s);
  } catch {
    bad++;
    continue;
  }
  const r = rowsFromRecord(rec, impossible);
  rejected += r.rejected;
  if (r.rows.length === 0 && r.rejected === 0) bad++;
  rows.push(...r.rows);
}

const nServe = rows.filter((r) => r.serve === 1).length;
console.log(
  `[import-host] ${lines} lines, ${bad} unparseable, ${rejected} rejected ` +
    `(undisplayed host) → ${rows.length} rows (${nServe} servable, ` +
    `${rows.length - nServe} processed-empty). Allowlist: ${[...allowed].join(", ")}`,
);

if (impossible.length) {
  console.log(
    `[import-host] ${impossible.length} interval(s) REJECTED as impossible ` +
      `(see tools/lib/opedPlausibility.mjs):`,
  );
  for (const r of impossible.slice(0, 20)) {
    console.log(
      `    mal${r.malId} ep${r.episode} ${r.lang} ${r.host} ${r.kind} — ${r.why}`,
    );
  }
  const parRaison = {};
  for (const r of impossible) {
    const k = r.why.replace(/[\d.]+/g, "N");
    parRaison[k] = (parRaison[k] || 0) + 1;
  }
  console.log(`[import-host] raisons : ${JSON.stringify(parRaison)}`);
  if (impossible.length > 20) console.log(`    … and ${impossible.length - 20} more`);
}

if (DRY) {
  console.log("[import-host] --dry: not writing. Sample rows:");
  for (const r of rows.slice(0, 8)) console.log("  ", JSON.stringify(r));
  process.exit(0);
}

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

await migrate(db);
console.log(`[import-host] lot "${BATCH_ID}" — reversible via --revert=${BATCH_ID}`);

/* Une ligne IDENTIQUE n'est pas reecrite (`DO UPDATE … WHERE`) : Turso facture
   chaque ligne ecrite et ses deux index. L'import quotidien (3 derniers jours)
   ne paie donc que ce qui a change. `updated_at` et le lot ne comptent pas. */
const VALEURS = [
  "op_start", "op_end", "op_votes", "ed_start", "ed_end", "ed_from_end_start",
  "ed_from_end_end", "ed_votes", "duration", "source", "confirmed_by_video",
  "algo_version", "serve", "clock_offset",
];
const COLONNES = ["mal_id", "episode", "lang", "host", ...VALEURS, "updated_at", "batch_id"];
const UPSERT = `INSERT INTO oped_host_skips (${COLONNES.join(", ")})
  VALUES (${COLONNES.map(() => "?").join(", ")})
  ON CONFLICT(mal_id, episode, lang, host) DO UPDATE SET
    ${[...VALEURS, "updated_at", "batch_id"].map((c) => `${c} = excluded.${c}`).join(", ")}
  WHERE ${VALEURS.map((c) => `oped_host_skips.${c} IS NOT excluded.${c}`).join(" OR ")}`;
const valeurs = (r) => [
  r.malId, r.episode, r.lang, r.host, r.opStart, r.opEnd, r.opVotes, r.edStart, r.edEnd,
  r.edFromEndStart, r.edFromEndEnd, r.edVotes, r.duration, r.source, r.confirmedByVideo,
  r.algoVersion, r.serve, r.clockOffset, r.updatedAt, BATCH_ID,
].map((v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v));

/* GARDE DE COUT : les 200 premieres lignes passent par l'API HTTP, qui rend le
   nombre exact de lignes facturees ; au-dela du plafond extrapole, on s'arrete. */
const MAX_ECRITES = Number(args["max-ecrites"] || 2_000_000);
const MAX_LUES = Number(args["max-lues"] || 20_000_000);
let written = 0, changees = 0;
{
  const essai = rows.slice(0, 200);
  let ecrites = 0, lues = 0;
  for (const r of essai) {
    const c = await queryCost("cache", UPSERT, valeurs(r));
    ecrites += c.rowsWritten; lues += c.rowsRead; changees += c.affected;
  }
  written = essai.length;
  const k = rows.length / (essai.length || 1);
  console.log(`[import-host] cout mesure sur ${essai.length} lignes : ${ecrites} ecrites, ${lues} lues ; pour tout : ~${Math.round(ecrites * k)} ecrites, ~${Math.round(lues * k)} lues`);
  if (ecrites * k > MAX_ECRITES || lues * k > MAX_LUES) {
    console.error("[import-host] ARRET : au-dessus du plafond (--max-ecrites, --max-lues)");
    process.exit(1);
  }
}
for (let i = written; i < rows.length; i += 100) {
  const chunk = rows.slice(i, i + 100);
  const res = await db.batch(chunk.map((r) => ({ sql: UPSERT, args: valeurs(r) })), "write");
  for (const x of res) changees += Number(x.rowsAffected || 0);
  written += chunk.length;
  process.stdout.write(`\r[import-host] written ${written}/${rows.length}`);
}
console.log(`\n[import-host] done — ${written} rows sent, ${changees} inserted or changed`);

/* Relit TOUTE la table (`host` n'est pas en tete d'un index) : a la demande
   seulement (--menage, pose par l'import complet), pas a l'import quotidien. */
if (!args.menage) process.exit(0);

// Purge any host no longer displayed (server removed from lib/servers.js). The
// allowlist is small, so an explicit NOT IN (…) is fine.
const placeholders = [...allowed].map(() => "?").join(", ");
const del = await db.execute({
  sql: `DELETE FROM oped_host_skips WHERE host NOT IN (${placeholders})`,
  args: [...allowed],
});
console.log(
  `[import-host] purged ${Number(del.rowsAffected ?? 0)} row(s) for undisplayed hosts`,
);
