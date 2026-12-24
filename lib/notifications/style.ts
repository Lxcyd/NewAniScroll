import { wsrvUrl } from "@/lib/images/imgProxy";
import { familleDe, type Famille, type Genre } from "./types";

/** Une couleur par famille, la meme sur la carte du site et dans l'image envoyee. */
export const COULEURS: Record<Famille, string> = {
  episode: "#FF5D78",
  suite: "#7CB2FF",
  avoir: "#FFBE5C",
  ami: "#56D6A4",
  resume: "#BBA2FF",
};
export const couleurDe = (g: Genre) => COULEURS[familleDe(g)];

/** L'image a la taille affichee (x2 pour les ecrans denses) ; l'original si le service tombe. */
export function aTaille(url: string | null | undefined, w: number, h?: number): string | undefined {
  const u = wsrvUrl(url);
  return u ? `${u}&w=${w}${h ? `&h=${h}&fit=cover&a=top` : ""}` : url || undefined;
}
