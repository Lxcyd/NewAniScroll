/**
 * Le filet de la bande-annonce au doigt (23/12/2026) : Safari ferme une page trop
 * lourde sans prevenir. Un repere est pose au lancement et retire des que la lecture
 * est lancee pour de bon, ou que la page passe derriere. Le retrouver a l'ouverture
 * suivante, c'est donc une page fermee en plein lancement : la bande-annonce se passe
 * alors des lumieres en direct et du cadre agrandi, pendant deux semaines.
 */
const REPERE = "as-trailer-lancement";
const SOBRE = "as-trailer-sobre";
const DUREE_MS = 14 * 86_400_000;
const SUR_APRES_MS = 25_000;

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

export function trailerSobre(): boolean {
  try {
    if (localStorage.getItem(REPERE)) {
      localStorage.removeItem(REPERE);
      localStorage.setItem(SOBRE, String(Date.now()));
    }
    return Date.now() - Number(localStorage.getItem(SOBRE) || 0) < DUREE_MS;
  } catch {
    return false;
  }
}
