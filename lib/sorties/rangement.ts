/**
 * RANGER AUTREMENT LA PAGE DES SORTIES (docs/COMPOSANTS.md ; Luc, 01/01/2027 : « une animation plus jolie ») :
 * celles qui restent a l'ecran se soulevent et planent vers leur place en courbe, celles qui partent reculent
 * dans le noir, les nouvelles montent du bas, l'une apres l'autre. `transform` et `opacity` seulement. Lance par
 * un clic : joue aussi quand l'ordinateur annonce des animations reduites ; au doigt, ce reglage laisse un fondu.
 */
const POSE = "cubic-bezier(.22,1,.36,1)";

export type Avant = { places: Map<string, DOMRect>; copies: Map<string, HTMLElement> };

/** Les mouvements en cours. */
let enCours: Animation[] = [];

const cartes = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>("[data-sortie]")];
const visible = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight;

/** Ou est chaque carte avant le changement, et une copie de celles qu'on voit. */
export function retient(page: HTMLElement): Avant {
  const a: Avant = { places: new Map(), copies: new Map() };
  for (const e of cartes(page)) {
    const r = e.getBoundingClientRect();
    a.places.set(e.dataset.sortie!, r);
    if (visible(r)) a.copies.set(e.dataset.sortie!, e.cloneNode(true) as HTMLElement);
  }
  return a;
}

/** `sens` : d'un mois a l'autre (1 : le suivant), tout part d'un cote et arrive de l'autre. */
export function range(page: HTMLElement, avant: Avant, pastilles: boolean, sens = 0) {
  page.querySelector(".as-so-depart")?.remove();
  const calme = matchMedia("(prefers-reduced-motion: reduce) and (hover: none) and (pointer: coarse)").matches;
  const l = cartes(page);
  // Un clic au milieu du mouvement : chacune repart de l'endroit ou `retient` l'a vue.
  enCours.forEach((x) => x.cancel());
  enCours = [];
  // Tout mesurer, puis tout animer.
  const ici = l.map((e) => ({ e, p: avant.places.get(e.dataset.sortie!), q: e.getBoundingClientRect() })).filter((x) => visible(x.q));
  const joue = (e: Element, k: Keyframe[], duration: number, delay: number, easing = POSE) => void enCours.push(e.animate(k, { id: "rangement", duration, delay, easing, fill: "backwards" }));

  if (calme) {
    for (const { e } of ici) joue(e, [{ opacity: 0 }, { opacity: 1 }], 220, 0, "ease-out");
    return;
  }

  /* Celles qu'on ne voit plus : leur copie recule et s'eteint, derriere les autres. */
  const reste = new Set(ici.map((x) => x.e.dataset.sortie));
  const partent = [...avant.copies].filter(([id]) => !reste.has(id));
  if (partent.length) {
    const o = page.getBoundingClientRect();
    const fond = document.createElement("div");
    fond.className = "as-so-depart";
    fond.setAttribute("aria-hidden", "true");
    fond.inert = true;
    for (const [id, c] of partent) {
      const r = avant.places.get(id)!;
      c.removeAttribute("data-sortie");
      c.style.cssText = `left:${r.left - o.left}px;top:${r.top - o.top}px;width:${r.width}px;height:${r.height}px`;
      fond.append(c);
    }
    page.append(fond);
    const fins = partent.map(([, c], i) => c.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: sens ? `translateX(${-sens * 120}px) scale(.94)` : "translateY(26px) scale(.86)" }], { duration: sens ? 200 : 300, delay: Math.min(i, 12) * (sens ? 6 : 16), easing: "cubic-bezier(.4,0,.7,.2)", fill: "both" }).finished);
    void Promise.allSettled(fins).then(() => fond.remove());
  }

  ici.forEach(({ e, p, q }, i) => {
    const retard = Math.min(i, 14) * 34;
    if (p && visible(p)) {
      const x = p.left - q.left;
      const y = p.top - q.top;
      const loin = Math.hypot(x, y);
      if (loin > 2) {
        // Deux allures, une par axe : le trajet se courbe tout seul.
        joue(e, [{ translate: `${x}px 0` }, { translate: "0 0" }], 820, retard, "cubic-bezier(.3,.9,.3,1)");
        joue(e, [{ transform: `translateY(${y}px)` }, { transform: "none" }], 820, retard, "cubic-bezier(.6,0,.15,1)");
        joue(e, [{ scale: "1" }, { scale: loin > 200 ? "1.07" : "1.03", offset: 0.38 }, { scale: "1" }], 820, retard, "ease-in-out");
        // Au-dessus des autres le temps du trajet.
        joue(e, [{ zIndex: 2 }, { zIndex: 2 }], 820, retard, "linear");
      }
    } else joue(e, [{ opacity: 0, transform: sens ? `translateX(${sens * 200}px) scale(.94)` : "translateY(110px) scale(.86)" }, { opacity: 1, transform: "none" }], sens ? 620 : 760, sens ? 170 + retard * 0.7 : 190 + retard);
    // La date laisse la place a la note, et inversement.
    const pastille = pastilles && e.querySelector(".as-so-quoi, .as-note");
    if (pastille) joue(pastille, [{ opacity: 0, transform: "translateY(90%) scale(.6)" }, { opacity: 1, transform: "none" }], 520, 330 + retard, "cubic-bezier(.34,1.56,.64,1)");
  });
}
