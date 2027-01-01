import { cardSrcSet, coverUrl, type CoverImage } from "./cover";

/** Gardees en main : sans cela, le navigateur peut jeter une image que rien n'affiche encore. */
const gardees = new Map<string, HTMLImageElement>();

/** Charge des affiches avant qu'on les voie, dans la taille que `Affiche` prendra (meme `srcSet`) : jamais deux fois la meme. */
export function prechargeAffiches(l: { cover?: CoverImage | string | null }[]) {
  for (const { cover } of l) {
    const src = coverUrl(cover ?? undefined, "card");
    if (!src || gardees.has(src)) continue;
    const i = new Image();
    i.decoding = "async";
    i.srcset = cardSrcSet(cover ?? undefined) ?? "";
    i.src = src;
    gardees.set(src, i);
    if (gardees.size > 120) gardees.delete(gardees.keys().next().value!);
  }
}
