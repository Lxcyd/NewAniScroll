/**
 * UNE PETITE IMAGE QUI S'AGRANDIT JUSQU'A UNE GRANDE (Luc, 30/12/2026 ; les meilleurs de la saison).
 *
 * Deux cadres emboites, `transform` seul : le cadre grandit, son contenu se contre-etire et reste donc
 * recadre comme `object-fit: cover`, jamais ecrase. Tout joue par `element.animate`, donc aussi quand
 * l'appareil annonce des animations reduites, comme le PC de Luc.
 */
export type Boite = { x: number; y: number; w: number; h: number };

export function boite(e: Element, dans: Element): Boite {
  const r = e.getBoundingClientRect(), p = dans.getBoundingClientRect();
  return { x: r.x - p.x, y: r.y - p.y, w: r.width, h: r.height };
}

/** La courbe cubic-bezier(.32,.72,0,1), calculee : le contre-etirement n'est juste qu'etape par etape. */
function courbe(x: number): number {
  const c = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let g = 0, d = 1;
  for (let i = 0; i < 20; i++) {
    const t = (g + d) / 2;
    if (c(t, 0.32, 0) < x) g = t;
    else d = t;
  }
  return c((g + d) / 2, 0.72, 1);
}

/** `cadre` (origine en haut a gauche) couvre deja `vers` ; il part de `de`. */
export function morphe(cadre: HTMLElement, dedans: HTMLElement, de: Boite, vers: Boite, ms: number): Promise<unknown> {
  const N = 36, A: Keyframe[] = [], B: Keyframe[] = [];
  for (let i = 0; i <= N; i++) {
    const e = courbe(i / N);
    const sx = (de.w + (vers.w - de.w) * e) / vers.w, sy = (de.h + (vers.h - de.h) * e) / vers.h, k = Math.max(sx, sy);
    A.push({ transform: `translate(${(de.x - vers.x) * (1 - e)}px,${(de.y - vers.y) * (1 - e)}px) scale(${sx},${sy})` });
    B.push({ transform: `scale(${k / sx},${k / sy})` });
  }
  dedans.animate(B, ms);
  return cadre.animate(A, ms).finished.catch(() => {});
}

/** Un element arrive depuis `de`, en fondu. */
export const joue = (e: Element, de: Keyframe, ms: number, delai: number) =>
  e.animate([{ opacity: 0, ...de }, { opacity: 1, ...("transform" in de ? { transform: "none" } : { translate: "0 0" }) }], { duration: ms, delay: delai, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" });
