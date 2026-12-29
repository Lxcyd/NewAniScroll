#!/usr/bin/env node
/**
 * Les resultats du lot OP/ED (branche `oped-data`, catalogue/<mal>.jsonl, en ajout
 * seul), reduits a ce que l'importeur doit lire : la DERNIERE ligne de chaque
 * (episode, langue), et seulement les lecteurs qui ont reussi.
 *
 *   node tools/oped/derniers-resultats.mjs --dossier=data/catalogue --out=x.jsonl
 *        [--depuis=2026-12-27T00:00:00]   lignes ecrites depuis cette date
 *        [--liste=data/catalogue.json]   vide les resultats d'un mauvais panneau (`exige`)
 *        [--top=20]   les N animes les plus populaires (avec --liste)
 *        [--mal=1,2,3]
 *
 * Deux filtres que l'importeur n'a pas (les lecteurs qui se contredisent : lib/contradictions.mjs) :
 *   - un lecteur en panne (`detect_error`) n'est pas « traite » : il n'est pas ecrit ;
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

/* Le panneau attendu de chaque saison (`exige`, export-oped-anime-list.mjs) : un resultat
   mesure ailleurs — sur la partie 1 d'une suite — part VIDE, pour effacer celui que la
   base sert. Quelle que soit sa date : une ligne deja vide n'est pas reecrite. */
const exige = new Map();
if (args.liste) for (const e of JSON.parse(fs.readFileSync(args.liste, "utf8"))) for (const s of e.seasons) {
  if (!s.exige) continue;
  for (const ep of s.episodes || Array.from({ length: s.ep_end - s.ep_start + 1 }, (_, i) => s.ep_start + i)) exige.set(`${e.mal_id}:${s.lang}:${ep}`, s.exige);
}

const n = { mauvaisPanneau: 0, fichiers: 0, lignes: 0, illisibles: 0, episodes: 0, lecteurs: 0, extraits: 0 };
const sortie = fs.openSync(OUT, "w");
for (const f of fs.readdirSync(DOSSIER).filter((x) => x.endsWith(".jsonl")).sort()) {
  if (voulus && !voulus.has(Number(path.basename(f, ".jsonl")))) continue;
  n.fichiers++;
  const derniers = new Map(), partiels = [];
  for (const l of fs.readFileSync(path.join(DOSSIER, f), "utf8").split("\n")) {
    if (!l) continue;
    n.lignes++;
    let d;
    try { d = JSON.parse(l); } catch { n.illisibles++; continue; }
    if (d.partiel) partiels.push(d);
    else if (d.episode != null) derniers.set(`${d.episode}:${d.lang}`, d);
  }
  /* Lignes `partiel` (AniZone mesure par le PC de Luc) : elles completent la derniere
     ligne entiere, ou qu'elles soient dans le fichier. Meme regle : lot.py, read_anime. */
  for (const p of partiels) {
    const k = `${p.episode}:${p.lang}`, d = derniers.get(k) || { ...p, per_host: {} };
    const ph = { ...d.per_host };
    for (const [h, e] of Object.entries(p.per_host || {})) if (!e.detect_error || !ph[h] || ph[h].detect_error) ph[h] = e;
    derniers.set(k, { ...d, per_host: ph, at: String(p.at || "") > String(d.at || "") ? p.at : d.at });
  }
  let texte = "";
  for (const d of derniers.values()) {
    const x = exige.get(`${d.mal_id}:${d.lang}:${d.episode}`);
    const recent = !DEPUIS || String(d.at || "") >= DEPUIS;
    const ph = {};
    for (const [h, e] of Object.entries(d.per_host || {})) {
      const faux = x?.[h] && e.panneau !== x[h];
      if (faux && !(e.detect_error && !recent)) { ph[h] = { duration: null, algo_version: e.algo_version }; n.mauvaisPanneau++; }
      else if (recent && !e.detect_error) ph[h] = e;
    }
    if (!Object.keys(ph).length) continue;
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
