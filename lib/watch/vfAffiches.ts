/**
 * « VF » sur les affiches : demande groupee (16 animes, languesCourtes), seulement si l'info est
 * allumee et seulement pour ce qui a ete a l'ecran (son apercu est la). Garde 6 h cote serveur.
 */
import { useEffect, useSyncExternalStore } from "react";
import { languesDe } from "./languesCourtes";

const connues = new Map<number, boolean>();
const demandees = new Set<number>();
const ecoutes = new Set<() => void>();
let file: { id: number; mal: number }[] = [];
let minuteur = 0;

function demande(id: number, mal: number): void {
  if (demandees.has(id)) return;
  demandees.add(id);
  file.push({ id, mal });
  window.clearTimeout(minuteur);
  // Les apercus d'une rangee arrivent en une seconde : une demande pour tous.
  minuteur = window.setTimeout(async () => {
    const lot = file;
    file = [];
    const r = await languesDe(lot);
    r.forEach((x, k) => connues.set(k, x.vf));
    ecoutes.forEach((cb) => cb());
  }, 500);
}

const abonne = (cb: () => void) => {
  ecoutes.add(cb);
  return () => void ecoutes.delete(cb);
};

/** true : une VF existe. Sans numero MAL, on ne demande pas : la reponse ne serait pas gardee. */
export function useVf(id: number, mal: number | null | undefined, actif: boolean): boolean {
  useEffect(() => {
    if (actif && mal) demande(id, mal);
  }, [id, mal, actif]);
  return useSyncExternalStore(abonne, () => actif && connues.get(id) === true, () => false);
}
