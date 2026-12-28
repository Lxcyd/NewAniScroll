/**
 * LE ressort du mobile (docs/mobile/KIT.md).
 *
 * Un ressort amorti calcule UNE fois, puis donne au navigateur en images cles
 * (Web Animations) : l'animation tourne sur le compositeur, donc elle reste
 * fluide meme si React travaille. Aucune boucle requestAnimationFrame, aucune
 * dependance. `linear()` en CSS ferait pareil mais demande Safari 17.2, et ne
 * sait pas repartir avec la vitesse du doigt.
 *
 * N'anime que `transform` (et l'opacite cote appelant) : jamais une hauteur, une
 * marge ou un flou.
 */

export type SpringPreset = { stiffness: number; damping: number };

export const SPRINGS = {
  /** Un panneau qui arrive : un depassement a peine visible. */
  sheet: { stiffness: 330, damping: 31 },
  /** Une petite piece (pastille, carte) : plus vive, plus elastique. */
  snappy: { stiffness: 520, damping: 30 },
  /** Ce qui sort : aucun rebond. */
  exit: { stiffness: 420, damping: 42 },
} satisfies Record<string, SpringPreset>;

const STEP = 1 / 60;
const MAX_FRAMES = 90;

/** Positions image par image, de `from` a `to`. `velocity` en px/ms. */
export function springFrames(from: number, to: number, velocity: number, p: SpringPreset): number[] {
  const out = [from];
  let x = from - to;
  let v = velocity * 1000;
  for (let i = 0; i < MAX_FRAMES; i++) {
    // 4 sous-pas : stable quelle que soit la raideur.
    for (let k = 0; k < 4; k++) {
      v += (-p.stiffness * x - p.damping * v) * (STEP / 4);
      x += v * (STEP / 4);
    }
    if (Math.abs(x) < 0.4 && Math.abs(v) < 12) break;
    out.push(to + x);
  }
  out.push(to);
  return out;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Axis = "x" | "y";
const css = (axis: Axis, v: number) => (axis === "y" ? `translate3d(0,${v}px,0)` : `translate3d(${v}px,0,0)`);

/** Decalage affiche MAINTENANT, animation en cours comprise. */
export function currentOffset(el: HTMLElement, axis: Axis = "y"): number {
  const t = getComputedStyle(el).transform;
  if (!t || t === "none") return 0;
  const m = new DOMMatrixReadOnly(t);
  return axis === "y" ? m.m42 : m.m41;
}

const running = new WeakMap<HTMLElement, Animation>();

/** Pose `el` a `v` tout de suite et coupe le ressort en cours (doigt pose). */
export function setOffset(el: HTMLElement, v: number, axis: Axis = "y") {
  running.get(el)?.cancel();
  running.delete(el);
  el.style.transform = v === 0 ? "" : css(axis, v);
}

/**
 * Emmene `el` a `to`. Repart de la position affichee, donc un ressort peut
 * etre interrompu a tout moment. Rend une promesse : `true` arrive, `false`
 * interrompu par un autre geste.
 */
export function springTo(
  el: HTMLElement,
  to: number,
  opts: {
    velocity?: number;
    axis?: Axis;
    preset?: SpringPreset;
    from?: number;
    /** Sortie : fini des que cette position est depassee. La queue du ressort se
        jouerait hors de l'ecran, et retarderait le demontage pour rien. */
    until?: number;
  } = {},
): Promise<boolean> {
  const axis = opts.axis ?? "y";
  const from = opts.from ?? currentOffset(el, axis);
  setOffset(el, to, axis);
  if (typeof el.animate !== "function" || (Math.abs(from - to) < 0.5 && !opts.velocity)) return Promise.resolve(true);
  let frames = springFrames(from, to, opts.velocity ?? 0, opts.preset ?? SPRINGS.sheet);
  if (opts.until != null) {
    const gone = frames.findIndex((v) => (to > from ? v >= opts.until! : v <= opts.until!));
    if (gone > 0) frames = frames.slice(0, gone + 1);
  }
  const anim = el.animate(
    frames.map((v) => ({ transform: css(axis, v) })),
    { duration: (frames.length - 1) * STEP * 1000, easing: "linear" },
  );
  running.set(el, anim);
  return anim.finished.then(
    () => {
      if (running.get(el) === anim) running.delete(el);
      return true;
    },
    () => false,
  );
}

/** Resistance elastique au-dela d'une butee : suit le doigt de moins en moins. */
export function rubber(d: number, limit = 120): number {
  const a = Math.abs(d);
  return Math.sign(d) * (limit * a * 0.55) / (limit + a * 0.55);
}
