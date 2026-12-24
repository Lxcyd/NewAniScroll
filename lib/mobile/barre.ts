/**
 * LA BARRE DE DEFILEMENT TENUE AU DOIGT (24/12/2026, Luc). Un pixel de doigt peut valoir
 * cent pixels de page : ce qui se monte en chemin doit suivre dans la MEME image.
 * PageScrollbar tient la barre ; une longue liste s'abonne pour poser ses lignes aussitot.
 */
let tenue = false;
const abonnes = new Set<() => void>();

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

/** Le releve de /en/lab/barre est allume (lib/mobile/releveBarre). */
export const CLE_RELEVE = "as-releve-barre";
