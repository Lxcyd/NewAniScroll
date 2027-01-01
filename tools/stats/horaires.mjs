/**
 * Les creneaux attendus de chaque tache, lus dans l'horloger lui-meme (worker-veille, `dues`) :
 * une seule table, rien a recopier. Fonctions pures ; controle : tools/checks/check-horaires.mjs.
 */
import { dues } from "../../worker-veille/src/index.js";

const PAS = 600_000;
/** Delai laisse a une tache pour partir. */
export const GRACE_MS = 3 * 3600_000;

/** Map fichier -> { creneaux (ms, croissants), rythme (s, ecart median), siLibre } sur 15 jours. */
export function horaires(maintenant, jours = 15) {
  const out = new Map();
  for (let t = Math.ceil((maintenant - jours * 864e5) / PAS) * PAS; t <= maintenant; t += PAS) {
    for (const x of dues(new Date(t))) {
      const p = out.get(x.fichier) || { creneaux: [], rythme: null, siLibre: false };
      if (p.creneaux.at(-1) !== t) p.creneaux.push(t);
      p.siLibre ||= !!x.siLibre;
      out.set(x.fichier, p);
    }
  }
  for (const p of out.values()) {
    const e = p.creneaux.slice(1).map((t, i) => (t - p.creneaux[i]) / 1000).sort((a, b) => a - b);
    p.rythme = e.length ? e[Math.floor(e.length / 2)] : null;
  }
  return out;
}

/** Le dernier creneau passe depuis plus de GRACE_MS est-il reste sans passage ?
    `runs` : les passages GitHub, du plus recent au plus ancien. */
export function manque(prevu, runs, maintenant) {
  const du = prevu.creneaux.filter((t) => t <= maintenant - GRACE_MS).at(-1);
  if (du == null) return false;
  return !runs.some((r) => {
    /* `siLibre` (le lot OP/ED) : l'horloger saute le creneau si un passage tourne encore. */
    if (prevu.siLibre && r.status !== "completed") return true;
    return Date.parse(prevu.siLibre ? r.updated_at : r.created_at) >= du - 60_000;
  });
}
