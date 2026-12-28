import { useSyncExternalStore } from "react";
import type { Segment } from "@/lib/watch/chapitres";

/**
 * L'ETAT DE LA DIFFUSION SUR UNE TELE. Hors de React : la diffusion survit aux changements
 * de page. Les transports (chromecast.ts) ecrivent ici, la telecommande lit.
 */
export type Piste = { src: string; label: string; language: string; /** Fichier .ass : le Worker le convertit. */ ass?: boolean; /** Seulement les panneaux ecrits a l'image (« Forced ») : pas les dialogues. */ panneaux?: boolean };

/** Ce que la tele joue. Voyage aussi dans `customData`, pour retrouver la seance apres un
    rechargement de la page. */
export type Media = {
  aniId: number;
  malId: number | null;
  episode: number;
  /** Lecteur du site (lib/servers.js). */
  server: string;
  /** Lecteur voulu, quand la tele joue un remplacant : l'episode suivant y revient. */
  voulu?: string;
  url: string;
  hls: boolean;
  /** Affiche de l'anime, montree sur la tele. */
  cover?: string | null;
  /** Morceaux fMP4 (frembed) et non TS : le Chromecast veut le savoir d'avance. */
  fmp4?: boolean;
  /** Seul le lecteur HLS du navigateur sait lire ce flux (anizone). */
  natif?: boolean;
  audioLang: string | null;
  titre: string;
  sousTitre: string;
  image: string | null;
  pistes: Piste[];
  /** Langues du son, s'il y en a plusieurs. */
  audios?: { lang: string; nom: string }[];
  /** Langue choisie a la main (anizone). */
  audio?: string;
  /** Incrustes dans l'image : rien a regler. */
  incrustes: boolean;
};

export type Capacites = { vitesse: boolean; volume: boolean; apparence: boolean; position: boolean; decalage: boolean };

export type Etat = {
  /** Le navigateur sait diffuser. */
  dispo: boolean;
  /** « compte » : lancee par un autre appareil du meme compte (compte.ts). */
  via: "chromecast" | "code" | "compte" | "airplay" | null;
  appareil: string;
  /** La tele a dit elle-meme qu'elle lit : rien de la telecommande ne se montre avant. */
  prete: boolean;
  /** Le Chromecast choisi demarre notre page (avant : Chrome attend un choix). */
  liaison: boolean;
  /** Un episode est en route vers la tele. */
  charge: boolean;
  media: Media | null;
  lecture: boolean;
  temps: number;
  duree: number;
  /** Notre page Chromecast seulement : l'heure exacte de l'image, recue a `a`, et si elle bouge. */
  reel: { t: number; a: number; avance: boolean } | null;
  volume: number;
  muet: boolean;
  vitesse: number;
  /** Cet appareil enchaine les episodes et note la position : un seul a la fois, sinon tout se fait deux fois. */
  pilote: boolean;
  /** Rang dans `media.pistes`, -1 = aucun. */
  piste: number;
  segments: Segment[];
  capacites: Capacites;
  /** La tele a son propre lecteur HLS. */
  natif: boolean;
  /** Chromecast nourri par cet ordinateur (lib/tele/ordinateur.ts). */
  parOrdi: boolean;
  /** Par l'ordinateur : images perdues (%), et si Chrome envoie le fichier d'origine. */
  mesure: { perte: number; origine: boolean } | null;
  /** Secondes de chaque phase du dernier envoi (affiche hors de la prod). */
  chrono: { liaison: number | null; source: number; tele: number; essais: number } | null;
  /** Ce que notre recepteur Chromecast dit de la tele (affiche hors de la prod). */
  modele: string;
  agrandie: boolean;
  /** Ou en est la ligne du compte (compte.ts) ; `null` = pas encore su. Dit dans la fenetre « Diffuser ». */
  ligneCompte: "sans" | "attente" | "refus" | "panne" | null;
  /** Derniere image de l'apercu, montree le temps qu'il revienne. */
  vue: { cle: string; image: string } | null;
  /** « Diffuser » vient d'etre appuye : on demande sur quelle tele. */
  choix: { demande: Demande; temps: number; /** Aucun lecteur direct n'a marche : par l'ordinateur. */ ordi?: boolean } | null;
};

export type Demande = Omit<Media, "url" | "cover" | "hls" | "fmp4" | "natif" | "voulu" | "audioLang" | "audios" | "pistes" | "incrustes">;

export const SANS_CAPACITES: Capacites = { vitesse: false, volume: false, apparence: false, position: false, decalage: false };
export const VIDE: Etat = {
  dispo: false,
  via: null,
  appareil: "",
  prete: false,
  liaison: false,
  charge: false,
  media: null,
  lecture: false,
  temps: 0,
  duree: 0,
  reel: null,
  volume: 1,
  muet: false,
  vitesse: 1,
  pilote: true,
  piste: -1,
  segments: [],
  capacites: SANS_CAPACITES,
  natif: false,
  parOrdi: false,
  mesure: null,
  chrono: null,
  modele: "",
  agrandie: false,
  ligneCompte: null,
  vue: null,
  choix: null,
};

let etat: Etat = VIDE;
const oreilles = new Set<() => void>();

export const lisEtat = () => etat;

export function pose(p: Partial<Etat>): void {
  let change = false;
  for (const k of Object.keys(p) as (keyof Etat)[]) if (!Object.is(etat[k], p[k])) change = true;
  if (!change) return;
  etat = { ...etat, ...p };
  oreilles.forEach((f) => f());
}

export function ecoute(f: () => void): () => void {
  oreilles.add(f);
  return () => {
    oreilles.delete(f);
  };
}

/** Les reperes de l'episode, tels que la tele les a : un autre appareil les a deja demandes. */
export function poseMorceaux(m: { episode: number; server: string; segments?: Segment[] }): void {
  const la = etat.media;
  if (!la || la.episode !== m.episode || la.server !== m.server) return;
  pose({ segments: (m.segments ?? []).filter((x) => x.type !== "episode") });
}

/** Relie, un episode en main, et la tele n'a encore rien prouve (ou elle a disparu). */
export const enConnexion = (e: Etat) => e.via != null && !e.prete && (e.charge || !!e.media);

/** `choix` rend une valeur simple ou une reference de l'etat, jamais un objet neuf. */
export function useTele<T>(choix: (e: Etat) => T): T {
  return useSyncExternalStore(ecoute, () => choix(etat), () => choix(VIDE));
}

const ACTIVE = "aniscroll.tele.active";
const SEANCE_MAX_MS = 12 * 3600_000;
/** Une diffusion lancee depuis ce navigateur tourne peut-etre encore. */
export function diffusionAttendue(): boolean {
  try {
    return !!localStorage.getItem("aniscroll.tele.code") || Date.now() - Number(localStorage.getItem(ACTIVE) || 0) < SEANCE_MAX_MS;
  } catch {
    return false;
  }
}
export const marque = (oui: boolean) => {
  try {
    if (oui) localStorage.setItem(ACTIVE, String(Date.now()));
    else localStorage.removeItem(ACTIVE);
  } catch {
    /* stockage refuse : pas de reprise apres un rechargement */
  }
};

/** Ou en est l'image de la tele, maintenant. L'heure n'arrive qu'une fois par seconde : on la
    prolonge, trois secondes au plus. */
let vue = { temps: -1, a: 0 };
export function heureTele(): { t: number; avance: boolean } {
  const e = etat;
  const ici = performance.now();
  if (e.reel) return { t: e.reel.t + (e.reel.avance ? Math.min(3, (ici - e.reel.a) / 1000) * e.vitesse : 0), avance: e.reel.avance && e.lecture };
  if (e.temps !== vue.temps) vue = { temps: e.temps, a: ici };
  return { t: e.temps + (e.lecture ? Math.min(2, (ici - vue.a) / 1000) * e.vitesse : 0), avance: e.lecture };
}
