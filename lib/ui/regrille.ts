/**
 * CHANGER LE NOMBRE D'IMAGES PAR RANGEE (Luc, 01/01/2027) : ce qu'on regardait reste a sa hauteur, comme dans le studio,
 * et chaque image glisse vers sa nouvelle place en changeant de taille. `transform` et `opacity` seulement. Lance par un
 * clic : joue aussi quand l'ordinateur annonce des animations reduites ; au doigt, ce reglage ne laisse que le resultat.
 */
const DOUX = "cubic-bezier(0.22, 1, 0.36, 1)";
let enCours: Animation[] = [];

/** `applique` doit changer la page tout de suite (`flushSync`). `haut` : ce que les barres collees couvrent. */
export function regrille(tuiles: () => HTMLElement[], applique: () => void, haut = 80) {
  const racine = document.documentElement;
  const vue = (r: DOMRect) => r.height > 0 && r.bottom > haut && r.top < innerHeight;
  const avant = new Map(tuiles().map((e) => [e, e.getBoundingClientRect()] as const).filter(([, r]) => vue(r)));
  enCours.forEach((a) => a.cancel());
  enCours = [];
  const [ancre] = avant.keys();
  // Le navigateur recalerait la page une seconde fois.
  racine.style.overflowAnchor = "none";
  applique();
  if (ancre && scrollY > 0) window.scrollBy({ top: ancre.getBoundingClientRect().top - avant.get(ancre)!.top, behavior: "instant" });
  requestAnimationFrame(() => requestAnimationFrame(() => (racine.style.overflowAnchor = "")));
  if (matchMedia("(prefers-reduced-motion: reduce) and (hover: none) and (pointer: coarse)").matches) return;
  // Tout mesurer, puis tout animer.
  const ici = tuiles().map((e) => ({ e, q: e.getBoundingClientRect(), p: avant.get(e) })).filter((x) => vue(x.q));
  let neuves = 0;
  for (const { e, q, p } of ici)
    enCours.push(
      p
        ? e.animate([{ transformOrigin: "0 0", transform: `translate(${p.left - q.left}px,${p.top - q.top}px) scale(${p.width / q.width})` }, { transformOrigin: "0 0", transform: "none" }], { duration: 460, easing: DOUX })
        : e.animate([{ opacity: 0, transform: "scale(0.9)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: 90 + Math.min(neuves++, 12) * 18, easing: DOUX, fill: "backwards" }),
    );
}
