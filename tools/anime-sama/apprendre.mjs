#!/usr/bin/env node
/**
 * APPREND LES ADRESSES REELLES DES LIENS ANIME-SAMA, A UNE SEULE MACHINE (14/12/2026).
 *
 *   node tools/anime-sama/apprendre.mjs --max=3000 [--pause=1000] [--ecrire] [--md=F]
 *
 * Pourquoi. Depuis le 12/11/2026 un episode n'est plus qu'un repere (« lien:<n> »),
 * que /api/lien.php traduit. La copie nocturne avait droit a 150 demandes par
 * machine, mais vingt machines demandent en meme temps, toutes derriere l'adresse
 * de notre Worker : sur 11 tranches lues le 13/12, 10 finissaient avec 103 a 150
 * erreurs. Un mois apres, ~40 000 liens sur 61 552 n'avaient jamais ete controles,
 * Frieren compris. Une demande a la fois, calmement : 10 reponses sur 10 en ~170 ms.
 *
 * Les titres les plus populaires d'abord. Ce qu'on apprend va dans `as_panneau` (4e
 * element du lien : la copie suivante le controle en direct, sans Worker) et dans
 * `as_lien` (le site, lib/db/asLien.ts). L'etat du lien ne change pas ici.
 *
 * Cinq refus de suite = arret : anime-sama nous freine, insister coupe Ansembed aux
 * visiteurs. Cout Worker : --max, plus une page par panneau ; un passage sans reponse
 * ne coute que cinq demandes.
 */
import fs from "node:fs";
import { createClient } from "@libsql/client";
import { loadEnv } from "../turso/lib.mjs";
import { sortSiDejaFait } from "../veille-lecteurs/deja-fait.mjs";

await sortSiDejaFait("anime-sama-parite.yml");
loadEnv();
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, "").split("=");
  return [k, v ?? "1"];
}));
const MAX = Number(args.max || 3000);
const PAUSE = Number(args.pause || 1000);
const REFUS_MAX = 5;
/**
 * Cinq refus de suite : PAUSE, puis on reprend, au plus PAUSES_MAX fois
 * (18/12/2026). L'arret immediat coupait chaque nuit apres ~60 demandes : la
 * tache partait juste apres la copie a 20 machines, quand anime-sama freine
 * encore notre Worker (49 puis 64 adresses apprises au lieu de ~2 800). Elle
 * a maintenant son propre creneau (Worker aniscroll-veille, 12:40 UTC).
 */
const PAUSE_REFUS_MS = Number(args["pause-refus"] || 10 * 60_000);
const PAUSES_MAX = Number(args["pauses-max"] || 3);
let pausesFaites = 0;
const WORKER = process.env.PROXY_BASE || "https://proxy.aniscroll.com";
const AS = "https://anime-sama.tv"; // domaine tournant, cf. copie.mjs
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

let requetes = 0, refus = 0;
async function lis(url, referer) {
  requetes++;
  await dors(PAUSE);
  try {
    const r = await fetch(`${WORKER}/?url=${encodeURIComponent(url)}&referer=${encodeURIComponent(referer)}`, { signal: AbortSignal.timeout(20000) });
    const texte = await r.text();
    /* Un refus : 429 ou 5xx. Un 404 (panneau retire) est une reponse. */
    if (r.status === 429 || r.status >= 500) { await refuse(); return null; }
    refus = 0;
    return r.status === 200 ? texte : "";
  } catch { await refuse(); return null; }
}

/** Un refus de plus ; au cinquieme de suite, pause puis reprise (tant qu'il en reste). */
async function refuse() {
  refus++;
  if (refus < REFUS_MAX || pausesFaites >= PAUSES_MAX) return;
  pausesFaites++;
  console.log(`  anime-sama refuse (${refus} de suite) : pause ${PAUSE_REFUS_MS / 60_000} min (${pausesFaites}/${PAUSES_MAX})`);
  await dors(PAUSE_REFUS_MS);
  refus = 0;
}

/* Deux lectures de table par passage : as_panneau (~3 600 lignes) et la popularite
   (cle primaire). as_lien entier aussi : le site en apprend de son cote. */
const lignes = (await db.execute(`
  SELECT p.slug, p.dossier, p.langue, p.liens, a.popularity pop
    FROM as_panneau p LEFT JOIN anime a ON a.id = p.anilist_fiche`)).rows;
await db.execute("CREATE TABLE IF NOT EXISTS as_lien (n INTEGER PRIMARY KEY, u TEXT NOT NULL, vu_ms INTEGER NOT NULL)");
const site = new Map((await db.execute("SELECT n, u FROM as_lien")).rows.map((r) => [Number(r.n), String(r.u)]));
const numero = (l) => Number(/\/aslien\/(\d+)$/.exec(l?.[0] || "")?.[1]) || null;

const aFaire = [];
let reste = 0;
for (const r of lignes) {
  let liens; try { liens = JSON.parse(String(r.liens)); } catch { continue; }
  const inconnus = Object.values(liens).flat().filter((l) => numero(l) && !l[3] && l[1] !== "mort");
  if (!inconnus.length) continue;
  reste += inconnus.length;
  aFaire.push({ ...r, brut: String(r.liens), liens, inconnus, pop: Number(r.pop) || 0 });
}
aFaire.sort((a, b) => b.pop - a.pop);
console.log(`${reste} adresse(s) inconnue(s) dans ${aFaire.length} panneau(x)`);

let demandes = 0, apprises = 0, duSite = 0, ecrites = 0, vides = 0;
for (const p of aFaire) {
  if (demandes >= MAX || refus >= REFUS_MAX) break;
  const neuves = [];
  let jeton = null;
  for (const l of p.inconnus) {
    const n = numero(l);
    if (site.has(n)) { l[3] = site.get(n); duSite++; continue; }
    if (demandes >= MAX || refus >= REFUS_MAX) break;
    const ref = `${AS}/catalogue/${p.slug}/${p.dossier}/${p.langue}/`;
    if (jeton === null) jeton = (await lis(ref, ref))?.match(/var\s+epsJeton\s*=\s*"([^"]+)"/)?.[1] || "";
    if (!jeton) break; // panneau retire ou page refusee : au prochain passage
    demandes++;
    const texte = await lis(`${AS}/api/lien.php?j=${jeton}&l=${n}`, ref);
    let u = null; try { u = JSON.parse(texte)?.u; } catch { /* refus ou reponse vide */ }
    if (typeof u !== "string" || !/^https?:\/\//.test(u)) { if (texte !== null) vides++; continue; }
    l[3] = u; apprises++; neuves.push([n, u]);
  }
  if (!args.ecrire || !p.inconnus.some((l) => l[3])) continue;
  /* `AND liens = ?` : si une copie a reecrit la ligne entre-temps, la sienne reste. */
  const ops = [{
    sql: "UPDATE as_panneau SET liens = ? WHERE slug = ? AND dossier = ? AND langue = ? AND liens = ?",
    args: [JSON.stringify(p.liens), p.slug, p.dossier, p.langue, p.brut],
  }, ...neuves.map(([n, u]) => ({
    sql: "INSERT INTO as_lien (n, u, vu_ms) VALUES (?, ?, ?) ON CONFLICT(n) DO UPDATE SET u = excluded.u, vu_ms = excluded.vu_ms",
    args: [n, u, Date.now()],
  }))];
  const [maj] = await db.batch(ops, "write");
  ecrites += maj.rowsAffected;
}
const recap = `adresses : ${apprises} apprise(s) sur ${demandes} demande(s), ${duSite} reprise(s) du site, ${vides} reponse(s) vide(s) · ${ecrites} panneau(x) ecrit(s) · ${requetes} requetes Worker${pausesFaites ? ` · ${pausesFaites} pause(s)` : ""}${refus >= REFUS_MAX ? " · ARRET : anime-sama refuse" : ""} · reste ${reste - apprises - duSite}`;
console.log(recap);
if (args.md) fs.appendFileSync(args.md, `## Adresses anime-sama\n\n${recap}\n`);
