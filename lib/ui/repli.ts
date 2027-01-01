/**
 * DEPLIER ET REPLIER UNE GRILLE DE TUILES (Luc, 01/01/2027 : « il n'y a pas d'animation »). La hauteur glisse, la suite de
 * la page suit ; les tuiles arrivent une a une, ou s'effacent. Joue meme en animations reduites : le PC de Luc les annonce.
 *
 * `boite` porte `data-pliee` ; pendant une fermeture, `data-replie` garde les tuiles affichees jusqu'au bout.
 * Rien n'est anime sous l'ecran : une section de 130 tuiles irait sinon trop vite pour etre vue.
 */
const DOUX = "cubic-bezier(0.22, 1, 0.36, 1)";
const enCours = new WeakMap<HTMLElement, () => void>();

export function glisse(boite: HTMLElement, grille: HTMLElement, ouvre: boolean, applique: () => void) {
  const avant = grille.getBoundingClientRect().height;
  enCours.get(grille)?.();
  const cachees = () => [...grille.children].filter((e) => !(e as HTMLElement).offsetWidth) as HTMLElement[];
  const plie = boite.hasAttribute("data-pliee");
  // Les tuiles qui vont et viennent, et la hauteur une fois repliee.
  boite.toggleAttribute("data-pliee", true);
  const bougent = cachees(), petite = grille.offsetHeight;
  boite.toggleAttribute("data-pliee", plie);
  applique();
  if (!ouvre) boite.setAttribute("data-replie", "");
  const haut = grille.getBoundingClientRect().top;
  const visible = Math.max(petite, window.innerHeight - haut + 40);
  const de = Math.min(avant, visible), a = ouvre ? Math.min(grille.offsetHeight, visible) : petite;
  grille.style.overflow = "clip";
  const anims = [grille.animate([{ height: `${de}px` }, { height: `${a}px` }], { duration: ouvre ? 480 : 380, easing: DOUX })];
  bougent
    .filter((e) => e.offsetTop - grille.offsetTop < visible)
    .forEach((e, i) =>
      anims.push(
        ouvre
          ? e.animate([{ opacity: 0, transform: "translateY(18px) scale(0.97)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: 40 + Math.min(i, 14) * 28, easing: DOUX, fill: "backwards" })
          : e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-out", fill: "forwards" }),
      ),
    );
  const fin = () => {
    enCours.delete(grille);
    boite.removeAttribute("data-replie");
    grille.style.overflow = "";
    anims.forEach((x) => x.cancel());
  };
  enCours.set(grille, fin);
  anims[0].onfinish = () => {
    // Ouverture : les dernieres tuiles finissent d'arriver, sans etre coupees.
    if (!ouvre) return fin();
    grille.style.overflow = "";
    Promise.allSettled(anims.map((x) => x.finished)).then(() => enCours.get(grille) === fin && fin());
  };
}
