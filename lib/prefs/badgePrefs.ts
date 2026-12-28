/**
 * « Annoncer les badges » (26/12/2026, Luc). Eteint : le badge est obtenu et range dans le profil,
 * mais rien ne s'affiche a l'ecran.
 *
 * La cle date de l'ancien interrupteur « Animation », qui ne coupait que la fete : qui l'avait
 * eteint ne voulait deja pas etre derange, son choix est garde.
 *
 * `prefers-reduced-motion` n'est PAS lu : Windows le met d'office sur beaucoup de postes sans que
 * personne ne l'ait demande (cf. le bloc dedie de styles/globals.css).
 */

import { useSyncExternalStore } from "react";

const CLE = "aniscroll:badges:fx";
const EVT = "aniscroll:badges:prefs";

/** Absent = allume. Seul un « 0 » explicite eteint. */
export function badgesAnnonces(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(CLE) !== "0";
  } catch {
    return true;
  }
}

export function setBadgeAnnonce(on: boolean): void {
  try {
    window.localStorage.setItem(CLE, on ? "1" : "0");
  } catch {
    /* au mieux */
  }
  window.dispatchEvent(new CustomEvent(EVT));
}

const abonne = (f: () => void) => {
  window.addEventListener(EVT, f);
  window.addEventListener("storage", f);
  return () => {
    window.removeEventListener(EVT, f);
    window.removeEventListener("storage", f);
  };
};
/** Vrai au rendu serveur : `localStorage` n'y existe pas. */
export const useBadgeAnnonce = () => useSyncExternalStore(abonne, badgesAnnonces, () => true);
