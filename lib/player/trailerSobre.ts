/**
 * DE COMBIEN AGRANDIR LA BANDE-ANNONCE AU DOIGT (24/12/2026). L'iframe YouTube est montee en
 * grand puis reduite : plus c'est grand, plus son interface devient minuscule (×200 sur PC).
 * Le simulateur d'Apple ne peut pas jouer YouTube : seul un vrai telephone dit jusqu'ou il
 * tient. Donc :
 *  - ×100 d'office, demande par Luc ;
 *  - la page /en/lab/trailer essaie les autres tailles et retient celle qu'on choisit ;
 *  - le filet : un repere est pose au lancement et retire une fois la lecture lancee pour de
 *    bon, ou si la page se ferme d'elle-meme (`pagehide`, arriere-plan). Le retrouver a
 *    l'ouverture suivante, c'est une page tuee en plein lancement : ×5 pendant deux semaines.
 */
const REPERE = "as-trailer-lancement3";
const SOBRE = "as-trailer-sobre3";
const RETENU = "as-trailer-fois2";
const DUREE_MS = 14 * 86_400_000;
const SUR_APRES_MS = 25_000;

export const FOIS_DEFAUT = 100;
export const FOIS_SOBRE = 5;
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

/** La taille en service, et si c'est le filet qui l'a baissee. */
export function etatTrailer(): { fois: number; tuee: boolean } {
  try {
    if (localStorage.getItem(REPERE)) {
      localStorage.removeItem(REPERE);
      localStorage.removeItem(RETENU);
      localStorage.setItem(SOBRE, String(Date.now()));
    }
    const n = Number(localStorage.getItem(RETENU));
    if (n >= 3 && n <= 200) return { fois: n, tuee: false };
    const tuee = Date.now() - Number(localStorage.getItem(SOBRE) || 0) < DUREE_MS;
    return { fois: tuee ? FOIS_SOBRE : FOIS_DEFAUT, tuee };
  } catch {
    return { fois: FOIS_DEFAUT, tuee: false };
  }
}
export const foisTrailer = () => etatTrailer().fois;

/** Choisie sur /en/lab/trailer ; `null` : retour au reglage d'office. */
export function retiensFois(n: number | null) {
  try {
    localStorage.removeItem(SOBRE);
    if (n) localStorage.setItem(RETENU, String(n));
    else localStorage.removeItem(RETENU);
  } catch {
    /* stockage refuse : le reglage d'office */
  }
}
