/**
 * Les logos-titres déjà PEINTS par un squelette de chargement (AnimeSkeleton).
 *
 * Le Hero de la fiche joue une entrée (le logo monte en fondu, `mmFadeUp`).
 * Quand le squelette affichait déjà ce logo à la même place, la fiche qui le
 * remplace le faisait disparaître puis remonter : un « second chargement »
 * (04/12/2026, Luc, pop-up). Le Hero saute donc l'entrée pour un logo déjà vu.
 */
const shown = new Set<string>();

export function markLogoShown(url: string | null | undefined): void {
  if (url) shown.add(url);
}

export function wasLogoShown(url: string | null | undefined): boolean {
  return !!url && shown.has(url);
}
