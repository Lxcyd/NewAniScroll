import { useSyncExternalStore } from "react";
import { getAccent } from "@/lib/prefs/accentColor";

/**
 * Les sous-titres SUR LA TELE. Ranges a part de ceux du lecteur : on regarde une tele de
 * trois metres, la bonne taille n'est pas la meme.
 */
export type ReglagesSousTitres = {
  /** % de la taille de base. */
  taille: number;
  couleur: string;
  fond: boolean;
  couleurFond: string;
  /** 0 a 1. */
  opaciteFond: number;
  police: string;
  /** Hauteur, en % depuis le haut de l'image. */
  position: number;
  /** Secondes : positif = plus tard. */
  decalage: number;
  /** Langue de la derniere piste choisie, "" = aucune. */
  langue: string | null;
};

export const DEFAUT: ReglagesSousTitres = {
  taille: 100,
  couleur: "#FFFFFF",
  fond: false,
  couleurFond: "#000000",
  opaciteFond: 0.8,
  police: "sans-serif",
  position: 92,
  decalage: 0,
  langue: null,
};

const CLE = "aniscroll.tele.soustitres";
let courant: ReglagesSousTitres | null = null;
const oreilles = new Set<() => void>();

export function lisReglages(): ReglagesSousTitres {
  if (courant) return courant;
  if (typeof window === "undefined") return DEFAUT;
  try {
    courant = { ...DEFAUT, ...JSON.parse(localStorage.getItem(CLE) || "{}") };
  } catch {
    courant = DEFAUT;
  }
  return courant!;
}

export function poseReglages(p: Partial<ReglagesSousTitres>): void {
  courant = { ...lisReglages(), ...p };
  try {
    localStorage.setItem(CLE, JSON.stringify(courant));
  } catch {
    /* stockage refuse : vaut pour cette visite */
  }
  oreilles.forEach((f) => f());
}

export function useReglages(): ReglagesSousTitres {
  return useSyncExternalStore(
    (f) => {
      oreilles.add(f);
      return () => {
        oreilles.delete(f);
      };
    },
    lisReglages,
    () => DEFAUT,
  );
}

/** Ce que notre page tele recoit : les sous-titres, et la couleur du site. */
export const pourLaTele = () => ({ ...lisReglages(), accent: getAccent() });

/** `#RRGGBB` + opacite → `#RRGGBBAA`, le format du Chromecast. */
export const rgba = (hex: string, a: number) =>
  `${hex.slice(0, 7)}${Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, "0")}`.toUpperCase();
