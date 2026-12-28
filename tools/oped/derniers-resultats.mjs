#!/usr/bin/env node
/**
 * Les resultats du lot OP/ED (branche `oped-data`, catalogue/<mal>.jsonl, en ajout
 * seul), reduits a ce que l'importeur doit lire : la DERNIERE ligne de chaque
 * (episode, langue), et seulement les lecteurs qui ont reussi.
 *
 *   node tools/oped/derniers-resultats.mjs --dossier=data/catalogue --out=x.jsonl
 *        [--depuis=2026-12-27T00:00:00]   lignes ecrites depuis cette date
 *        [--top=20 --liste=data/catalogue.json]   les N animes les plus populaires
 *        [--mal=1,2,3]
 *
 * Deux filtres que l'importeur n'a pas :
 *   - un lecteur en panne (`detect_error`) n'est pas « traite » : il n'est pas ecrit ;
 *   - deux lecteurs de meme duree (a 1 s) qui nomment des generiques DIFFERENTS
 *     (OP2 contre OP3) : l'un des deux se trompe, on ne sert ni l'un ni l'autre ;
 *   - un bout de moins de 20 s d'un theme quatre fois plus long (5 s sur 167) est
 *     un extrait entendu dans l'episode, pas le generique.
 */
import fs from "node:fs";
import path from "node:path";

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, ...v] = a.replace(/^--/, "").split("=");
  return [k, v.join("=") || "1"];
}));
const DOSSIER = args.dossier, OUT = args.out, DEPUIS = args.depuis || "";
if (!DOSSIER || !OUT) { console.error("--dossier et --out sont obligatoires"); process.exit(1); }

let voulus = args.mal ? new Set(args.mal.split(",").map(Number)) : null;
if (args.top) {
  const liste = JSON.parse(fs.readFileSync(args.liste, "utf8"));
  voulus = new Set(liste.sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, Number(args.top)).map((e) => e.mal_id));
}

const MEME_FICHIER_S = 1;
/** Les lecteurs de meme duree dont le generique porte un autre nom. */
export function themesContredits(perHost, kind) {
  const vus = Object.entries(perHost).filter(([, d]) => d[kind]?.ref && d[kind].serve !== false && typeof d.duration === "number");
  const out = new Set();
  for (let i = 0; i < vus.length; i++) for (let j = i + 1; j < vus.length; j++) {
    const [h1, a] = vus[i], [h2, b] = vus[j];
    if (Math.abs(a.duration - b.duration) <= MEME_FICHIER_S && a[kind].ref !== b[kind].ref) { out.add(h1); out.add(h2); }
  }
  return out;
}

const n = { fichiers: 0, lignes: 0, illisibles: 0, episodes: 0, lecteurs: 0, contredits: 0, extraits: 0 };
const sortie = fs.openSync(OUT, "w");
for (const f of fs.readdirSync(DOSSIER).filter((x) => x.endsWith(".jsonl")).sort()) {
  if (voulus && !voulus.has(Number(path.basename(f, ".jsonl")))) continue;
  n.fichiers++;
  const derniers = new Map();
  for (const l of fs.readFileSync(path.join(DOSSIER, f), "utf8").split("\n")) {
    if (!l) continue;
    n.lignes++;
    let d;
    try { d = JSON.parse(l); } catch { n.illisibles++; continue; }
    if (d.episode != null) derniers.set(`${d.episode}:${d.lang}`, d);
  }
  let texte = "";
  for (const d of derniers.values()) {
    if (DEPUIS && String(d.at || "") < DEPUIS) continue;
    const ph = Object.fromEntries(Object.entries(d.per_host || {}).filter(([, e]) => !e.detect_error));
    if (!Object.keys(ph).length) continue;
    for (const kind of ["op", "ed"]) for (const h of themesContredits(ph, kind)) {
      ph[h] = { ...ph[h], [kind]: { ...ph[h][kind], serve: false } };
      n.contredits++;
    }
    for (const [h, e] of Object.entries(ph)) for (const kind of ["op", "ed"]) {
      const t = e[kind], long = t && t.end - t.start;
      if (!t || t.serve === false || long >= 20 || !(t.ref_dur > 4 * long)) continue;
      ph[h] = { ...ph[h], [kind]: { ...t, serve: false } };
      n.extraits++;
    }
    n.episodes++;
    n.lecteurs += Object.keys(ph).length;
    texte += JSON.stringify({ mal_id: d.mal_id, episode: d.episode, lang: d.lang, per_host: ph }) + "\n";
  }
  if (texte) fs.writeSync(sortie, texte);
}
fs.closeSync(sortie);
console.log(`[derniers] ${JSON.stringify(n)} -> ${OUT}`);
