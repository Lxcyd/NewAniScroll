import type { Media } from "./etat";
import type { Cible } from "./source";
import type { Segment } from "@/lib/watch/chapitres";

/** Les capsules deja decoupees, pour la barre de notre page tele. */
export type MessageSegments = { type: "segments"; episode: number; server: string; segments: Segment[] };

/** Ce que chaque facon de joindre une tele doit savoir faire (chromecast.ts, code.ts). */
export type Transport = {
  /** Quelle page demande la video : decide des lecteurs possibles. */
  cible: Cible;
  /** Envoie un episode ; rejette si la tele le refuse. */
  charge: (m: Media, temps: number, piste: number) => Promise<void>;
  bascule: () => void;
  va: (t: number) => void;
  volume: (v: number) => void;
  muet: () => void;
  vitesse: (v: number) => Promise<unknown>;
  sousTitres: (piste: number) => Promise<void>;
  /** Notre page tele seulement : elle dessine la meme barre que le site. */
  segments?: (m: MessageSegments) => void;
  arrete: () => void;
};

/** Ce que la tele fait d'elle-meme ; rempli par seance.ts. */
export const suites = {
  echec: (_m: Media) => {},
  fini: (_m: Media) => {},
  coupe: (_m: Media | null, _temps: number) => {},
};
