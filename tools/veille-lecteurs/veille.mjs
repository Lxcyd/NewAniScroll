#!/usr/bin/env node
/**
 * VEILLE DES LECTEURS PAR EPISODE (10/12/2026) — remplit et rafraichit
 * `ep_hosts` (lib/db/epHosts.ts) avec un budget BORNE.
 *
 *   node --env-file=.env tools/veille-lecteurs/veille.mjs \
 *        [--site=https://dev.aniscroll.com] [--max=2000] [--conc=3] [--dry]
 *        [--ep=21:1:sub,21:2:dub]   (episodes explicites a la place de A/B)
 *
 * Decision de Luc (10/12) : « passif + veille bornee ». Les visiteurs remplissent
 * la table gratuitement (POST /api/v2/availability) ; ce script ne fait que :
 *   A. les NOUVEAUX episodes des titres en cours deja vus (AniList dit qu'un
 *      episode est sorti, la table ne le connait pas encore) — 3 au plus par
 *      titre et par langue ;
 *   B. les episodes dont le verdict est le plus VIEUX (> 3 jours), pour
 *      decouvrir un lecteur ajoute ou retire.
 *
 * Chaque sonde = 1 appel `/api/v2/source` sur le site vise (compte Vercel de
 * dev par defaut : son propre pot de CPU) et, si le site ne l'a pas en cache,
 * 1 a 3 appels Worker. `--max` borne le NOMBRE DE SONDES, pas de titres.
 *
 * Pas de faux « mort » : une reponse ambigue (5xx, erreur, delai) n'ecrit
 * RIEN ; seul un `absent` dit par le resolveur ou un flux trouve s'ecrit.
 *
 * Cout Turso : A lit les lignes des titres suivis (GROUP BY), B un balayage de
 * la table ; mesurer avec `--dry` et tools/turso/lib.mjs (queryCost) quand la
 * table grossit — au-dela de ~200 000 lignes, indexer `checked_at`.
 */
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
const SITE = (args.site || "https://dev.aniscroll.com").replace(/\/$/, "");
const MAX = Number(args.max || 2000);
const CONC = Number(args.conc || 3);
const DRY = !!args.dry;
const STALE_S = 3 * 24 * 3600;
const NEW_PER_TITLE = 3;
/* Cloudflare refuse un script sans navigateur (403 WAF). */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36";

/* La version du resolveur : celle que la route availability pose. Une
   ecriture d'une autre version ne masquerait rien (carteLecteurs l'ignore). */
const VER = readFileSync(join(ROOT, "lib/watch/dispo.ts"), "utf8").match(
  /export const DISPO_VERSION = "([^"]+)"/,
)?.[1];
if (!VER) throw new Error("DISPO_VERSION introuvable dans lib/watch/dispo.ts");

/* Les serveurs : lib/servers.js, tels que la page les sonde (api/hls). Le
   fichier est un module ES sans "type": on le charge depuis une copie .mjs. */
const tmp = join(mkdtempSync(join(tmpdir(), "veille-lect-")), "servers.mjs");
writeFileSync(tmp, readFileSync(join(ROOT, "lib/servers.js"), "utf8"));
const SERVERS = (await import(pathToFileURL(tmp).href)).default
  .filter((s) => s.type === "api" || s.type === "hls")
  .map((s) => s.id);

const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const now = Math.floor(Date.now() / 1000);

async function anilistStatus(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const r = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        query: `query($ids:[Int]){Page(perPage:50){media(id_in:$ids){id status episodes nextAiringEpisode{episode}}}}`,
        variables: { ids: ids.slice(i, i + 50) },
      }),
    });
    if (r.status === 429) {
      await new Promise((res) => setTimeout(res, 60_000));
      i -= 50;
      continue;
    }
    const d = await r.json();
    for (const m of d?.data?.Page?.media || []) out.set(m.id, m);
    await new Promise((res) => setTimeout(res, 2_500)); // 30 points/min
  }
  return out;
}

/** A : episodes sortis que la table ne connait pas encore. */
async function nouveaux() {
  const r = await db.execute(
    `SELECT ani_id, sub, MAX(ep) dernier FROM ep_hosts GROUP BY ani_id, sub`,
  );
  const parTitre = r.rows.map((x) => ({ ani: Number(x.ani_id), sub: String(x.sub), dernier: Number(x.dernier) }));
  const ids = [...new Set(parTitre.map((x) => x.ani))];
  const st = await anilistStatus(ids);
  const out = [];
  for (const x of parTitre) {
    const m = st.get(x.ani);
    if (!m || m.status !== "RELEASING") continue;
    const sorti = m.nextAiringEpisode?.episode ? m.nextAiringEpisode.episode - 1 : m.episodes || 0;
    for (let ep = x.dernier + 1; ep <= Math.min(sorti, x.dernier + NEW_PER_TITLE); ep++)
      out.push({ ani: x.ani, sub: x.sub, ep, why: "nouveau" });
  }
  return out;
}

/** B : les verdicts les plus vieux. */
async function vieux(limit) {
  const r = await db.execute({
    sql: `SELECT ani_id, sub, ep, MIN(checked_at) c FROM ep_hosts
          GROUP BY ani_id, sub, ep HAVING c < ? ORDER BY c LIMIT ?`,
    args: [now - STALE_S, limit],
  });
  return r.rows.map((x) => ({ ani: Number(x.ani_id), sub: String(x.sub), ep: Number(x.ep), why: "vieux" }));
}

/** Une sonde : "ok" | "absent" | null (ambigu : on n'ecrit rien). */
async function sonde(server, { ani, ep, sub }) {
  const q = new URLSearchParams({ server, aniId: String(ani), episode: String(ep), sub });
  try {
    const r = await fetch(`${SITE}/api/v2/source?${q}`, {
      headers: { "user-agent": UA, "x-warmer": "1" },
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 204 || r.status === 404) return "absent";
    if (!r.ok) return null;
    const b = await r.json().catch(() => null);
    if (!b) return null;
    if (b.provisoire) return null; // pas encore copie : rien a retenir
    if (b.absent) return "absent";
    if (b.error) return null;
    // Meme regle que la page (lib/watch/sourceRequest.ts) : ni absent ni erreur = ok.
    return "ok";
  } catch {
    return null;
  }
}

let sondes = 0;
const budget = Math.floor(MAX / SERVERS.length);
/* --ep=21:1:sub,21:2:dub : episodes explicites (essai, signalement). */
const explicites = String(args.ep || "")
  .split(",")
  .filter(Boolean)
  .map((x) => {
    const [ani, ep, sub = "sub"] = x.split(":");
    return { ani: Number(ani), ep: Number(ep), sub: sub === "dub" ? "dub" : "sub", why: "demande" };
  });
const a = explicites.length ? explicites : await nouveaux();
const b = !explicites.length && a.length < budget ? await vieux(budget - a.length) : [];
const file = [...a, ...b].slice(0, budget);
console.log(
  `veille-lecteurs : ${a.length} nouveau(x), ${b.length} vieux → ${file.length} episode(s) × ${SERVERS.length} serveurs, site ${SITE}, ver ${VER}${DRY ? " (--dry)" : ""}`,
);

const bilan = { ok: 0, absent: 0, ambigu: 0, ecrits: 0 };
let i = 0;
async function ouvrier() {
  while (i < file.length) {
    const e = file[i++];
    const verdict = { ok: [], absent: [] };
    for (const s of SERVERS) {
      if (sondes >= MAX) return;
      sondes++;
      const v = await sonde(s, e);
      if (v === "ok") verdict.ok.push(s);
      else if (v === "absent") verdict.absent.push(s);
      else bilan.ambigu++;
    }
    bilan.ok += verdict.ok.length;
    bilan.absent += verdict.absent.length;
    if (DRY || (!verdict.ok.length && !verdict.absent.length)) continue;
    await db.batch(
      [...verdict.ok.map((s) => [s, 1]), ...verdict.absent.map((s) => [s, 0])].map(([server, ok]) => ({
        sql: `INSERT INTO ep_hosts (ani_id, sub, ep, server, ok, ver, source, checked_at)
              VALUES (?, ?, ?, ?, ?, ?, 'veille', ?)
              ON CONFLICT(ani_id, sub, ep, server) DO UPDATE SET
                ok = excluded.ok, ver = excluded.ver, source = excluded.source, checked_at = excluded.checked_at`,
        args: [e.ani, e.sub, e.ep, server, ok, VER, now],
      })),
      "write",
    );
    bilan.ecrits++;
    console.log(`  ${e.why} ${e.ani}/${e.ep} ${e.sub} : ok [${verdict.ok.join(", ")}]`);
  }
}
await Promise.all(Array.from({ length: CONC }, ouvrier));
console.log(
  `fini : ${sondes} sonde(s), ${bilan.ok} ok, ${bilan.absent} absent(s), ${bilan.ambigu} ambigue(s), ${bilan.ecrits} episode(s) ecrit(s)`,
);
