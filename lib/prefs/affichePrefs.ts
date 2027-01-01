/**
 * LES INFOS POSEES SUR LES AFFICHES (Luc, 01/01/2027), au choix de chacun dans les parametres.
 *
 * Une seule cle, et seulement les ECARTS avec les reglages d'office : changer un reglage d'office
 * plus tard touche tous ceux qui n'y avaient pas pris garde. Dessin : components/shared/InfosAffiche.
 */
import { useSyncExternalStore } from "react";

const CLE = "aniscroll:affiche:infos";
export const AFFICHE_PREFS_EVENT = "aniscroll:affiche:infos:change";

/** L'ordre des parametres. `dates` : la sortie, puis le prochain episode ; `episodes` : leur nombre, une fois termine. */
export const INFOS = ["pastille", "note", "nouveau", "dates", "episodes", "vf"] as const;
export type Info = (typeof INFOS)[number];
export type InfosAllumees = Readonly<Record<Info, boolean>>;

export const INFOS_OFFICE: InfosAllumees = { pastille: true, note: true, nouveau: true, dates: false, episodes: false, vf: false };

/* Lu une fois, pas une fois par affiche : la page en montre cent. */
let lu: InfosAllumees | null = null;

export function getInfosAffiche(): InfosAllumees {
  if (typeof window === "undefined") return INFOS_OFFICE;
  if (lu) return lu;
  let ecarts: Record<string, unknown> = {};
  try {
    ecarts = JSON.parse(localStorage.getItem(CLE) || "{}") || {};
  } catch {
    /* illisible : les reglages d'office */
  }
  // Un seul interrupteur pour les deux, le 01/01/2027 pendant une heure.
  if (ecarts.moment === true) ecarts = { dates: true, episodes: true, ...ecarts };
  return (lu = Object.fromEntries(INFOS.map((k) => [k, typeof ecarts[k] === "boolean" ? ecarts[k] : INFOS_OFFICE[k]])) as InfosAllumees);
}

function ecrit(valeurs: InfosAllumees): void {
  try {
    // « {} » plutot qu'une cle retiree : le compte doit apprendre le retour aux reglages d'office.
    localStorage.setItem(CLE, JSON.stringify(Object.fromEntries(INFOS.filter((k) => valeurs[k] !== INFOS_OFFICE[k]).map((k) => [k, valeurs[k]]))));
  } catch {
    /* au mieux */
  }
  window.dispatchEvent(new CustomEvent(AFFICHE_PREFS_EVENT));
}
export const setInfoAffiche = (k: Info, on: boolean) => ecrit({ ...getInfosAffiche(), [k]: on });
export const remetInfosAffiche = () => ecrit(INFOS_OFFICE);

function abonne(cb: () => void): () => void {
  const relit = () => {
    lu = null;
    cb();
  };
  window.addEventListener(AFFICHE_PREFS_EVENT, relit);
  window.addEventListener("storage", relit);
  return () => {
    window.removeEventListener(AFFICHE_PREFS_EVENT, relit);
    window.removeEventListener("storage", relit);
  };
}

export const useInfosAffiche = (): InfosAllumees => useSyncExternalStore(abonne, getInfosAffiche, () => INFOS_OFFICE);
