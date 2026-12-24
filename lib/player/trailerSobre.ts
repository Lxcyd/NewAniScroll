/**
 * DE COMBIEN AGRANDIR LA BANDE-ANNONCE AU DOIGT (24/12/2026). L'iframe YouTube est montee en
 * grand puis reduite : plus c'est grand, plus son interface devient minuscule (×200 sur PC).
 * Mais Safari ferme sans prevenir une page trop lourde, et rien ne dit d'avance jusqu'ou un
 * telephone tient : le simulateur ne peut pas jouer YouTube. Donc :
 *  - ×5 d'office, l'habillage restant couvert (TrailerTile, `DECOUVRE_MS` et la tache) ;
 *  - la page /en/lab/trailer essaie plus grand SUR le telephone et retient ce qui tient ;
 *  - le filet : un repere est pose au lancement et retire une fois la lecture lancee pour de
 *    bon. Le retrouver a l'ouverture suivante, c'est une page fermee en plein lancement : la
 *    taille retenue est oubliee, et ×3 pendant deux semaines.
 */
const REPERE = "as-trailer-lancement2";
const SOBRE = "as-trailer-sobre2";
const RETENU = "as-trailer-fois";
const DUREE_MS = 14 * 86_400_000;
const SUR_APRES_MS = 25_000;

export const FOIS_DEFAUT = 5;
const FOIS_SOBRE = 3;
/** A partir de la, l'habillage de YouTube fait moins d'un pixel ou presque. */
export const FOIS_INVISIBLE = 64;

let minuterie = 0;

export function finTrailer() {
  window.clearTimeout(minuterie);
  document.removeEventListener("visibilitychange", finTrailer);
  window.removeEventListener("pagehide", finTrailer);
  try {
    localStorage.removeItem(REPERE);
  } catch {
    /* stockage refuse : pas de filet */
  }
}

export function debutTrailer() {
  try {
    localStorage.setItem(REPERE, String(Date.now()));
  } catch {
    return;
  }
  window.clearTimeout(minuterie);
  minuterie = window.setTimeout(finTrailer, SUR_APRES_MS);
  document.addEventListener("visibilitychange", finTrailer);
  window.addEventListener("pagehide", finTrailer);
}

export function foisTrailer(): number {
  try {
    if (localStorage.getItem(REPERE)) {
      localStorage.removeItem(REPERE);
      localStorage.removeItem(RETENU);
      localStorage.setItem(SOBRE, String(Date.now()));
    }
    const n = Number(localStorage.getItem(RETENU));
    if (n >= FOIS_DEFAUT && n <= 200) return n;
    return Date.now() - Number(localStorage.getItem(SOBRE) || 0) < DUREE_MS ? FOIS_SOBRE : FOIS_DEFAUT;
  } catch {
    return FOIS_DEFAUT;
  }
}

/** Ce que ce telephone a tenu (/en/lab/trailer) ; `null` : retour au reglage d'office. */
export function retiensFois(n: number | null) {
  try {
    localStorage.removeItem(SOBRE);
    if (n && n > FOIS_DEFAUT) localStorage.setItem(RETENU, String(n));
    else localStorage.removeItem(RETENU);
  } catch {
    /* stockage refuse : le reglage d'office */
  }
}
