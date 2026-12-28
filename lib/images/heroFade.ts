/**
 * Le fondu de la banniere vers la page, partage par le Hero, le calque sous la
 * barre (CalqueBarre) et le squelette : les trois doivent peindre la meme chose.
 *
 * 19/12/2026 (Luc : « encore plus smooth ») : la rampe finissait a pleine pente
 * (0,82 -> 1 sur les 58 derniers px), et l'oeil voyait ou l'image s'arretait.
 * Courbe en S : elle part et arrive a pente nulle. L'image descend aussi plus
 * bas (360 -> 460) ; pas davantage, une banniere AniList fait 1900 x 400 et
 * serait agrandie (donc floue) pour rien.
 */
export const HERO_BANNER_H = 460;

/** Place que la banniere prend dans la page : le contenu n'a pas bouge. */
export const HERO_FLOW_H = 360;

export function heroFade(color: string): string {
  const n = 20;
  const stops = Array.from({ length: n + 1 }, (_, i) => {
    const x = Math.pow(i / n, 1.1);
    const a = x * x * (3 - 2 * x);
    return `color-mix(in srgb, ${color} ${(a * 100).toFixed(1)}%, transparent) ${(i / n) * 100}%`;
  });
  return `linear-gradient(180deg, ${stops.join(", ")})`;
}
