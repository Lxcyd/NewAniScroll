/**
 * LES LECTEURS QUE LA PERSONNE PREFERE OU REFUSE (26/12/2026, Luc). Remplace `preferred_server`.
 *
 * Par LECTEUR (Frembed), pas par chip (Frembed VF, Frembed VOSTFR) : la langue se choisit ailleurs
 * (langPref) et passe TOUJOURS avant. `auto` : l'ordre du site ; `interdits` compte dans les deux cas.
 * Un interdit ne s'ouvre qu'en dernier recours, quand plus aucun autre ne peut lire l'episode.
 *
 * L'ordre entre dans le classement (serverPerf), les interdits dans les choix (langPref,
 * serverVisibility, la page de lecture). Le script du <head> (earlySource) relit la meme cle :
 * changer sa forme, c'est changer aussi le script. `tools/checks/check-choix-lecteur.ts`.
 */
import { useEffect, useState } from "react";
import SERVERS from "@/lib/servers";

type Chip = { id: string; source: string; lang: string };
const CHIPS = SERVERS as Chip[];

export const LECTEURS_KEY = "aniscroll:lecteurs";
export const LECTEURS_EVENT = "aniscroll:lecteurs:change";
const ANCIENNE = "preferred_server";

const NOMS: Record<string, string> = { frembed: "Frembed", animesama: "Ansembed", voiranime: "Vidmoly", megaplay: "Megaplay", anizone: "Anizone" };
/** Chaque lecteur du site une seule fois, avec les langues qu'il propose. */
export const LECTEURS = Array.from(new Set(CHIPS.map((s) => s.source))).map((id) => ({
  id,
  nom: NOMS[id] ?? id,
  langues: ["vf", "vo", "multi"].filter((l) => CHIPS.some((s) => s.source === id && s.lang === l)),
}));
/** Le lecteur de chaque chip, pour le script du <head>. */
export const SOURCES: Record<string, string> = Object.fromEntries(CHIPS.map((s) => [s.id, s.source]));

export type LecteursPref = { auto: boolean; ordre: string[]; interdits: string[] };
export const LECTEURS_DEFAUT: LecteursPref = { auto: true, ordre: [], interdits: [] };

const connus = (x: unknown): string[] =>
  Array.isArray(x) ? Array.from(new Set(x)).filter((id): id is string => LECTEURS.some((l) => l.id === id)) : [];

function propre(x: any): LecteursPref {
  const interdits = connus(x?.interdits);
  // Tout interdire ne veut rien dire : rien ne l'est.
  return { auto: x?.auto !== false, ordre: connus(x?.ordre), interdits: interdits.length < LECTEURS.length ? interdits : [] };
}

let memo: { brut: string | null; pref: LecteursPref } | null = null;
export function getLecteurs(): LecteursPref {
  if (typeof window === "undefined") return LECTEURS_DEFAUT;
  try {
    let brut = window.localStorage.getItem(LECTEURS_KEY);
    if (brut === null) {
      const ancien = window.localStorage.getItem(ANCIENNE);
      if (ancien) {
        // Le « serveur par defaut » d'avant devient la premiere priorite, une seule fois.
        const source = SOURCES[ancien];
        if (source) window.localStorage.setItem(LECTEURS_KEY, (brut = JSON.stringify({ auto: false, ordre: [source], interdits: [] })));
        window.localStorage.removeItem(ANCIENNE);
      }
    }
    if (!memo || memo.brut !== brut) memo = { brut, pref: brut ? propre(JSON.parse(brut)) : LECTEURS_DEFAUT };
    return memo.pref;
  } catch {
    return LECTEURS_DEFAUT;
  }
}

export function setLecteurs(patch: Partial<LecteursPref>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LECTEURS_KEY, JSON.stringify(propre({ ...getLecteurs(), ...patch })));
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(LECTEURS_EVENT));
}

export function useLecteurs(): LecteursPref {
  const [pref, setPref] = useState(LECTEURS_DEFAUT);
  useEffect(() => {
    const lis = () => setPref(getLecteurs());
    lis();
    window.addEventListener(LECTEURS_EVENT, lis);
    window.addEventListener("storage", lis);
    return () => {
      window.removeEventListener(LECTEURS_EVENT, lis);
      window.removeEventListener("storage", lis);
    };
  }, []);
  return pref;
}

/** L'ordre choisi, vide en Auto. */
export const ordreChoisi = (): string[] => {
  const p = getLecteurs();
  return p.auto ? [] : p.ordre;
};
export const estInterdit = (chip: string): boolean => getLecteurs().interdits.includes(SOURCES[chip]);

/** A ajouter au rang (plus bas = meilleur) : les lecteurs classes passent devant tous les autres. */
export function rangChoisi(chip: string): number {
  const ordre = ordreChoisi();
  const i = ordre.indexOf(SOURCES[chip]);
  return i < 0 ? 0 : (i - ordre.length) * 1000;
}
