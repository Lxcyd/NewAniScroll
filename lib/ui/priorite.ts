/**
 * LE PANNEAU QU'ON OUVRE PASSE AVANT LA PAGE (25/12/2026, Luc : « ce dernier prend la priorite »).
 * Des l'appui et jusqu'a ce que ses premieres cartes soient peintes, images comprises, le travail de
 * fond du site attend : `apresChargement`, la file de prechargement, les apercus des cartes.
 * Un travail de fond nouveau qui pese appelle `quandLibre()` avant de commencer.
 */
/** Jamais plus : une image introuvable ne doit pas geler le reste. */
const AU_PLUS_MS = 4000;
let prise = false;
let minuteur: ReturnType<typeof setTimeout> | undefined;
let attendent: (() => void)[] = [];

export const enPriorite = () => prise;
export function prendsPriorite() {
  prise = true;
  clearTimeout(minuteur);
  minuteur = setTimeout(rendsPriorite, AU_PLUS_MS);
}
export function rendsPriorite() {
  if (!prise) return;
  prise = false;
  clearTimeout(minuteur);
  const l = attendent;
  attendent = [];
  l.forEach((f) => f());
}
export const quandLibre = (): Promise<void> => (prise ? new Promise<void>((ok) => attendent.push(ok)).then(quandLibre) : Promise.resolve());

/** Les images d'abord, puis le reste. Rend de quoi arreter. */
export function rendsApres(racine: HTMLElement, combien = 4): () => void {
  let id = 0;
  const va = () => {
    const imgs = [...racine.querySelectorAll<HTMLImageElement>("[data-ligne]")].slice(0, combien).flatMap((e) => [...e.querySelectorAll<HTMLImageElement>("img.as-photo")]);
    if (!prise || imgs.every((i) => i.complete)) return rendsPriorite();
    id = window.setTimeout(va, 80);
  };
  id = window.setTimeout(va, 60);
  return () => window.clearTimeout(id);
}
