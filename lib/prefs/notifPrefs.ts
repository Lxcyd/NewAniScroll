/**
 * Quelles notifications on veut (docs/NOTIFICATIONS.md). Range avec les reglages du compte
 * (lib/list/cloudSync, categorie `prefs`) : le meme choix sur tous les appareils. ALLUMER les
 * alertes du systeme, au contraire, se fait appareil par appareil (lib/notifications/push).
 */
import { useEffect, useState } from "react";
import type { LangueAlerte } from "@/lib/notifications/regles";
import type { Genre } from "@/lib/notifications/types";

export type NotifPrefs = {
  /** Nouvel episode d'une serie regardee recemment. */
  newEpisode: boolean;
  /** Suite SORTIE d'un anime termine. */
  nextSeason: boolean;
  /** Un anime de la liste « A voir » commence. */
  planned: boolean;
  /** Saison terminee, il reste des episodes. */
  complete: boolean;
  friends: boolean;
  /** Suite annoncee, pas encore sortie. */
  announced: boolean;
  /** Vieille suite jamais vue. */
  oldSequel: boolean;
  resume: boolean;
  /** « AniScroll joue sur la tele », envoyee par l'appareil qui lance (lib/tele/compte.ts). */
  tele: boolean;
  /** « Regardee recemment », en jours ; 0 = toujours. */
  recentDays: number;
  /** « Langue qui me previent » : la sortie VOSTFR (a la diffusion), la VF (chez un lecteur), les deux. */
  langue: LangueAlerte;
};

/** Les deux interrupteurs « Un episode sort » et « … en VF » (26/12/2026, Luc), ranges comme avant dans
    `newEpisode` et `langue` : la tache d'envoi et les choix deja faits n'ont pas a changer. */
export const sortiesDe = (p: Pick<NotifPrefs, "newEpisode" | "langue">) => ({ sortie: p.newEpisode && p.langue !== "vf", vf: p.newEpisode && p.langue !== "vostfr" });
export const sortiesVoulues = (sortie: boolean, vf: boolean): Pick<NotifPrefs, "newEpisode" | "langue"> => ({ newEpisode: sortie || vf, langue: vf ? (sortie ? "deux" : "vf") : "vostfr" });

export const DEFAULT_NOTIF_PREFS: NotifPrefs = {
  newEpisode: true,
  nextSeason: true,
  planned: true,
  complete: true,
  friends: true,
  announced: false,
  oldSequel: false,
  resume: false,
  tele: true,
  recentDays: 30,
  langue: "vostfr",
};
/** Le curseur va de 1 a 90 jours, puis « toujours » ; la case accepte jusqu'a un an. */
export const RECENT_CURSEUR = 90;
export const RECENT_MAX = 365;

const PREF_DE: Partial<Record<Genre, keyof Omit<NotifPrefs, "recentDays" | "langue" | "tele">>> = {
  episode: "newEpisode",
  "episode-vf": "newEpisode",
  "vf-arrive": "newEpisode",
  finale: "newEpisode",
  report: "newEpisode",
  "suite-debut": "nextSeason",
  "suite-annoncee": "announced",
  "suite-date": "announced",
  derive: "announced",
  "suite-existe": "oldSequel",
  "avoir-debut": "planned",
  "saison-complete": "complete",
  "ami-demande": "friends",
  "ami-accepte": "friends",
  "ami-invite": "friends",
  reprendre: "resume",
};
export function genreVoulu(g: Genre, p: Omit<NotifPrefs, "langue" | "tele">): boolean {
  const k = PREF_DE[g];
  return !k || p[k];
}

const KEY = "aniscroll:notifPrefs";
export const NOTIF_PREFS_EVENT = "aniscroll:notifPrefs:change";
/** Version 2 (24/12/2026, Luc) : « A reprendre » repasse sur Non, meme allume avant. */
const V = 2;

export function getNotifPrefs(): NotifPrefs {
  if (typeof window === "undefined") return DEFAULT_NOTIF_PREFS;
  try {
    const { v, ...lu } = JSON.parse(window.localStorage.getItem(KEY) || "{}");
    return { ...DEFAULT_NOTIF_PREFS, ...lu, ...(v === V ? {} : { resume: false }) };
  } catch {
    return DEFAULT_NOTIF_PREFS;
  }
}

export function setNotifPrefs(patch: Partial<NotifPrefs>): NotifPrefs {
  const next = { ...getNotifPrefs(), ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ ...next, v: V }));
    } catch {
      /* best-effort */
    }
    window.dispatchEvent(new CustomEvent(NOTIF_PREFS_EVENT));
  }
  return next;
}

export function useNotifPrefs(): NotifPrefs {
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_NOTIF_PREFS);
  useEffect(() => {
    const read = () => setPrefs(getNotifPrefs());
    read();
    window.addEventListener(NOTIF_PREFS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(NOTIF_PREFS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return prefs;
}
