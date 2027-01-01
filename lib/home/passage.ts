/**
 * PASSER D'UN ONGLET A L'AUTRE, sur l'accueil (Bloc.tsx ; regles : docs/COMPOSANTS.md). Tout va dans le sens
 * de l'onglet touche (`sens` : 1 a droite, -1 a gauche). `transform` et `opacity` seulement.
 * Lance par un clic : joue aussi quand l'ordinateur annonce des animations reduites (celui de Luc) ; au doigt, ce reglage laisse un simple fondu.
 */
const POSE = "cubic-bezier(.22,1,.36,1)";
const PART = "cubic-bezier(.4,0,.7,.2)";

const entre = (el: Element | null | undefined, de: Keyframe, duration: number, delay = 0, easing = POSE) => {
  el?.animate([de, { opacity: 1, transform: "none" }], { duration, delay, easing, fill: "backwards" });
};
/** Sans point de depart : elle reprend la ou l'element se trouve, meme au milieu de son arrivee. */
const sort = (el: Element, vers: Keyframe, duration: number, delay = 0, easing = PART) =>
  el.animate([vers], { duration, delay, easing, fill: "both" }).finished.catch(() => {});

const calme = () => matchMedia("(prefers-reduced-motion: reduce) and (hover: none) and (pointer: coarse)").matches;

/** Les cartes qu'on voit, dans l'ordre ou elles bougent : celle de devant ouvre la marche. */
function visibles(panneau: Element, sens: number) {
  const l = [...panneau.querySelectorAll(".as-rg-defile > *")].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.right > 0 && r.left < innerWidth;
  });
  return sens > 0 ? l : l.reverse();
}

/**
 * La case rose s'etire vers la case touchee, puis se resserre dessus, aussi d'une ligne a l'autre. `avant` : ou elle
 * etait. Le bord de devant va plus vite que celui de derriere. En `transform`, calcule d'avance : elle glisse meme
 * pendant que la page dessine 282 bannieres (en `left`/`right`, elle sautait).
 */
export function glisseCase(c: HTMLElement | null | undefined, avant: DOMRect | null) {
  if (!c || !avant) return;
  c.getAnimations().forEach((a) => a.cancel());
  const r = c.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const DUREE = 520;
  const allure = (ms: number, duree: number) => 1 - (1 - Math.min(1, ms / duree)) ** 5;
  /** Les deux bords d'un axe a l'instant `ms`, par rapport a l'arrivee. */
  const bords = (ms: number, a0: number, b0: number, a: number, b: number) => {
    const va = (x: number, y: number, devant: boolean) => (x - y) * (1 - allure(ms, devant ? 300 : DUREE));
    return [va(a0, a, a0 > a), b - a + va(b0, b, b0 < b)];
  };
  const rond = parseFloat(getComputedStyle(c).borderTopLeftRadius) || 0;
  const coins: Keyframe[] = [];
  const k = Array.from({ length: 27 }, (_, i) => {
    const [g, d] = bords((i * DUREE) / 26, avant.left, avant.right, r.left, r.right);
    const [h, b] = bords((i * DUREE) / 26, avant.top, avant.bottom, r.top, r.bottom);
    const x = (d - g) / r.width;
    const y = (b - h) / r.height;
    coins.push({ borderRadius: `${rond / x}px / ${rond / y}px` });
    return { transform: `translate(${g}px, ${h}px) scale(${x}, ${y})`, transformOrigin: "0 0" };
  });
  c.animate(k, { duration: DUREE });
  // A part : les coins ne s'etirent pas avec elle, sans retirer le glissement a la carte graphique.
  c.animate(coins, { duration: DUREE });
}

/** L'ancien panneau s'en va, le nouveau arrive. Rend la promesse du depart : l'ancien peut alors etre demonte. */
export function passe(scene: HTMLElement, vieux: HTMLElement | null, neuf: HTMLElement, sens: number, hauteur: number): Promise<unknown> {
  // Rappele alors qu'il partait : il repart de zero.
  neuf.getAnimations({ subtree: true }).forEach((a) => a instanceof CSSAnimation || a.cancel());
  const h = neuf.offsetHeight;
  if (Math.abs(h - hauteur) > 2) scene.animate([{ height: `${hauteur}px` }, { height: `${h}px` }], { duration: 420, easing: POSE });

  if (calme()) {
    entre(neuf, { opacity: 0 }, 200);
    return vieux ? sort(vieux, { opacity: 0 }, 200) : Promise.resolve();
  }

  const departs: Promise<unknown>[] = [];
  // Mesurer tout, puis animer tout : une carte deja lancee est hors de l'ecran, on ne la trouverait plus.
  const grande = neuf.querySelector(".as-rg-une");
  const partent = vieux ? visibles(vieux, sens) : [];
  const arrivent = visibles(neuf, sens);
  const carte = arrivent.find((e) => {
    const r = e.getBoundingClientRect();
    return r.left < innerWidth / 2 && r.right > innerWidth / 2;
  });

  if (grande) {
    // La grande carte recouvre l'ancienne, qui recule dans le noir ; image, affiche et texte suivent en decale.
    const ancienne = vieux?.querySelector(".as-rg-une");
    if (ancienne) departs.push(sort(ancienne, { opacity: 0, transform: `translateX(${-sens * 22}%) scale(.93)` }, 520, 0, POSE));
    entre(grande, { transform: `translateX(${sens * 100}%)` }, 680);
    // `scale` cache exactement le decalage : jamais de bord d'image visible.
    carte?.querySelector(".as-reco-fond")?.animate([{ transform: `translateX(${-sens * 9}%) scale(1.19)` }, { transform: "none" }], { duration: 1100, easing: POSE });
    entre(carte?.querySelector(".as-reco-affiche"), { opacity: 0, transform: `translateX(${sens * 120}px) rotate(${sens * 7}deg) scale(.88)` }, 780, 140);
    [...(carte?.querySelector(".as-reco-texte")?.children ?? [])].forEach((e, i) =>
      entre(e, { opacity: 0, transform: `translate(${sens * 46}px, 14px)` }, 620, 230 + i * 65),
    );
  } else {
    // Une rangee : les cartes partent l'une apres l'autre, les nouvelles arrivent en file de l'autre cote.
    partent.forEach((e, i) => departs.push(sort(e, { opacity: 0, transform: `translateX(${-sens * 70}px) scale(.9)` }, 210, Math.min(i, 8) * 18)));
    arrivent.forEach((e, i) => entre(e, { opacity: 0, transform: `translateX(${sens * 150}px) scale(.84)` }, 620, 90 + Math.min(i, 8) * 48));
  }
  return Promise.all(departs);
}

/** La phrase sous les onglets, et le lien a droite. */
export const passeTexte = (e: Element | null | undefined, sens: number) => entre(e, { opacity: 0, transform: `translateX(${calme() ? 0 : sens * 24}px)` }, 420, 60);
