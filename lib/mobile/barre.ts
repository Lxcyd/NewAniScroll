/**
 * LA BARRE DE DEFILEMENT TENUE AU DOIGT (24/12/2026, Luc). Un pixel de doigt peut valoir
 * cent pixels de page : tout ce qui se monte en chemin doit suivre dans la MEME image, et
 * dire ou l'on est. PageScrollbar tient la barre ; une longue liste s'abonne pour poser
 * ses lignes aussitot, et prete son repere a la bulle.
 */
export type Repere = { titre: string; detail?: string } | null;

let tenue = false;
const abonnes = new Set<() => void>();
let repere: (() => Repere) | null = null;

export const barreTenue = () => tenue;

/** Appelee apres chaque mouvement de la page fait par la barre, et au lacher. */
export function suitBarre(f: () => void) {
  abonnes.add(f);
  return () => void abonnes.delete(f);
}

export function barreBouge(enMain: boolean) {
  tenue = enMain;
  abonnes.forEach((f) => f());
}

/** Ce que dit la bulle : ce qui passe au milieu de l'ecran. */
export function poseRepere(f: () => Repere) {
  repere = f;
  return () => {
    if (repere === f) repere = null;
  };
}

export const lisRepere = (): Repere => repere?.() ?? null;
