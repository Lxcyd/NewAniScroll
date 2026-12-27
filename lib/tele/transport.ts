import type { Media } from "./etat";
import type { Cible } from "./source";
import type { Segment } from "@/lib/watch/chapitres";

/** Pour notre page tele : les capsules deja decoupees de sa barre, et l'affiche de l'anime. */
export type MessageTele =
  | { type: "segments"; episode: number; server: string; segments: Segment[] }
  | { type: "infos"; aniId: number; cover: string }
  /** Pendant un saut : l'image de l'apercu, le temps que la tele ait la sienne. */
  | { type: "image"; temps: number; image: string };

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
  /** Notre page tele seulement. */
  message?: (m: MessageTele) => void;
  arrete: () => void;
};

/** Ce que la tele fait d'elle-meme ; rempli par seance.ts. */
export const suites = {
  echec: (_m: Media) => {},
  fini: (_m: Media) => {},
  /** Le navigateur de la tele attend un clic pour lancer la video. */
  bloque: () => {},
  coupe: (_m: Media | null, _temps: number) => {},
};
