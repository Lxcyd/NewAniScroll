import { wsrvUrl } from "@/lib/images/imgProxy";
import { familleDe, type Famille, type Genre } from "./types";

/** Une couleur par famille, la meme sur la carte du site et dans l'image envoyee. */
export const COULEURS: Record<Famille, string> = {
  episode: "#FF5D78",
  suite: "#7CB2FF",
  avoir: "#FFBE5C",
  ami: "#56D6A4",
  resume: "#BBA2FF",
  accueil: "#FF5D78",
};
export const couleurDe = (g: Genre) => COULEURS[familleDe(g)];

/** L'image a la taille affichee (x2 pour les ecrans denses) ; l'original si le service tombe. */
export function aTaille(url: string | null | undefined, w: number, h?: number): string | undefined {
  const u = wsrvUrl(url);
  return u ? `${u}&w=${w}${h ? `&h=${h}&fit=cover&a=top` : ""}` : url || undefined;
}

/** Le fond d'une carte : une banniere AniList fait 1900 x 400, on en garde toute la hauteur
    (nette jusqu'a 3 pixels par point), recadree au centre. */
export const fondDe = (url: string | null | undefined): string | undefined => {
  const u = wsrvUrl(url);
  return u ? `${u}&w=1200&h=400&fit=cover&a=center` : url || undefined;
};
/** AniList range la meme affiche en 230 et en 460 px de large. */
export const grandeAffiche = (url?: string | null) => url?.replace("/cover/medium/bx", "/cover/large/bx") || null;

/** L'affiche a la taille d'une carte (84 x 120). Chez AniList, la moyenne (40 Ko au lieu de
    136), la grande pour les ecrans a 3 pixels par point ; ailleurs, le service de tailles. */
export function afficheDe(url: string | null | undefined, l: number, h: number): { src?: string; srcSet?: string } {
  if (!url || !/\/cover\/(?:large|medium)\//.test(url)) return { src: aTaille(url, l * 3, h * 3) };
  const [moyenne, grande] = ["medium", "large"].map((t) => url.replace(/\/cover\/(?:large|medium)\//, `/cover/${t}/`));
  return { src: moyenne, srcSet: `${moyenne} 2.5x, ${grande} 3x` };
}
