import type { Media } from "./etat";
import type { Cible } from "./source";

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
  arrete: () => void;
};

/** Ce que la tele fait d'elle-meme ; rempli par seance.ts. */
export const suites = {
  echec: (_m: Media) => {},
  fini: (_m: Media) => {},
  coupe: (_m: Media | null, _temps: number) => {},
};
