/**
 * L'ENTRÉE DU LOGO-TITRE, jouée UNE fois même quand deux composants se
 * relaient pour le peindre (04/12/2026, Luc, pop-up).
 *
 * Le Hero de la fiche fait monter le logo en fondu (`mmFadeUp`, 650 ms). Le
 * squelette de chargement (AnimeSkeleton) ou le haut de fiche de la pop-up le
 * peignent avant lui, à la même place : la fiche qui les remplace rejouait
 * l'entrée (le logo disparaissait et remontait), et sans entrée du tout le
 * logo apparaissait sec. Le premier qui peint le logo lance l'entrée et note
 * l'heure ; le suivant la REPREND au même instant (délai négatif), ou ne joue
 * rien si elle est finie.
 */
export const LOGO_ENTRANCE_MS = 650;
export const LOGO_ENTRANCE = `${LOGO_ENTRANCE_MS}ms cubic-bezier(0.22, 0.61, 0.36, 1)`;
/** Plus longtemps SANS logo à l'écran, c'est une nouvelle ouverture : l'entrée
 *  se rejoue. Compté depuis la dernière fois où le logo était peint, pas depuis
 *  le début de l'entrée (06/12/2026, Luc) : compté depuis le début, un
 *  squelette resté plus de 2,6 s (données lentes) faisait rejouer l'entrée à
 *  l'arrivée de la fiche. */
const HANDOFF_MS = 1500;
const started = new Map<string, { start: number; seen: number }>();

/**
 * Le délai d'animation (ms) pour ce logo : 0 = l'entrée commence, négatif = elle
 * reprend en cours, null = elle est déjà jouée. Plusieurs adresses possibles
 * (l'image d'origine et sa version par le proxy).
 */
export function logoEntranceDelay(urls: (string | null | undefined)[]): number | null {
  if (typeof performance === "undefined") return 0;
  const now = performance.now();
  for (const u of urls) {
    const s = u ? started.get(u) : undefined;
    if (!s) continue;
    const e = now - s.start;
    if (e < LOGO_ENTRANCE_MS) {
      s.seen = now;
      return -Math.round(e);
    }
    if (now - s.seen < HANDOFF_MS) {
      s.seen = now;
      return null;
    }
  }
  const entry = { start: now, seen: now };
  for (const u of urls) if (u) started.set(u, entry);
  return 0;
}

/** À appeler quand un composant qui peignait ce logo s'en va : le suivant qui
 *  le peint dans la foulée le reprend sans rejouer l'entrée. */
export function logoLeft(urls: (string | null | undefined)[]): void {
  if (typeof performance === "undefined") return;
  const now = performance.now();
  for (const u of urls) {
    const s = u ? started.get(u) : undefined;
    if (s) s.seen = now;
  }
}

export function logoEntranceStyle(delay: number | null): string | undefined {
  return delay == null ? undefined : `mmFadeUp ${LOGO_ENTRANCE} ${delay}ms both`;
}

export const MM_FADE_UP_CSS = `@keyframes mmFadeUp {
  from { opacity: 0; transform: translateY(28px); }
  to   { opacity: 1; transform: translateY(0); }
}`;
