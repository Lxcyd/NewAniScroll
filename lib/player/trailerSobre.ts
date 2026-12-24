/**
 * DE COMBIEN AGRANDIR LA BANDE-ANNONCE AU DOIGT (24/12/2026). L'iframe YouTube est montee en
 * grand puis reduite : plus c'est grand, plus son interface devient minuscule (×200 sur PC).
 * Le simulateur d'Apple ne peut pas jouer YouTube : seul un vrai telephone dit jusqu'ou il
 * tient. Donc :
 *  - ×9 d'office, avec le depart allege (`.as-trailer-fente`, globals.css). Safari dessine
 *    l'habillage a sa taille agrandie : memoire prise au lancement, simulateur, faux lecteur :
 *    ×5 ~320 Mo, ×9 ~800 (~310 allege), ×16 ~1500 ; ×32 garde 1,6 a 1,9 Go meme allege, ou fige ;
 *  - la page /en/lab/trailer essaie les autres tailles et retient celle qu'on choisit ;
 *  - le filet : un repere est pose au lancement et retire une fois la lecture lancee pour de
 *    bon, ou si la page se ferme d'elle-meme (`pagehide`, arriere-plan). Le retrouver a
 *    l'ouverture suivante, c'est une page tuee en plein lancement : on descend d'UN cran
 *    (`CRANS`), pour deux semaines, et encore d'un si elle retombe.
 */
const REPERE = "as-trailer-lancement4";
const SOBRE = "as-trailer-sobre4";
const RETENU = "as-trailer-fois3";
const DUREE_MS = 14 * 86_400_000;
const SUR_APRES_MS = 25_000;

export const FOIS_DEFAUT = 9;
export const FOIS_SOBRE = 5;
export const FOIS_MIN = 3;
export const FOIS_MAX = 200;
const CRANS = [FOIS_SOBRE, 9, 16, 32, 64, 100, 200];
/** Le cran juste sous `n`. */
export const cranSous = (n: number) => CRANS.filter((x) => x < n).pop() ?? FOIS_SOBRE;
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

function lisTaille(): { fois: number; tuee: boolean } {
  const n = Number(localStorage.getItem(RETENU));
  if (n >= FOIS_MIN && n <= FOIS_MAX) return { fois: n, tuee: false };
  const [bas, quand] = (localStorage.getItem(SOBRE) || "").split(":").map(Number);
  if (bas >= FOIS_MIN && Date.now() - quand < DUREE_MS) return { fois: bas, tuee: true };
  return { fois: FOIS_DEFAUT, tuee: false };
}

/** La taille en service, et si c'est le filet qui l'a baissee. */
export function etatTrailer(): { fois: number; tuee: boolean } {
  try {
    if (localStorage.getItem(REPERE)) {
      localStorage.removeItem(REPERE);
      const bas = cranSous(lisTaille().fois);
      localStorage.removeItem(RETENU);
      localStorage.setItem(SOBRE, `${bas}:${Date.now()}`);
    }
    return lisTaille();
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
