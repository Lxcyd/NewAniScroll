/**
 * DEPLIER ET REPLIER UNE GRILLE DE TUILES (Luc, 01/01/2027 : « il n'y a pas d'animation », puis « ça doit vraiment tout
 * cacher »). La hauteur glisse jusqu'a zero, la suite de la page suit ; les tuiles arrivent une a une, ou s'effacent.
 * Joue meme en animations reduites : le PC de Luc les annonce.
 *
 * `boite` porte `data-pliee` ; pendant une fermeture, `data-replie` garde les tuiles affichees jusqu'au bout.
 * Rien n'est anime sous l'ecran : une section de 130 tuiles irait sinon trop vite pour etre vue.
 * Aucun saut a la fin : les tuiles sont posees sur des pixels entiers (playlists.css, « PIXELS ENTIERS »).
 */
const DOUX = "cubic-bezier(0.22, 1, 0.36, 1)";
const enCours = new WeakMap<HTMLElement, () => void>();

export function glisse(boite: HTMLElement, grille: HTMLElement, ouvre: boolean, applique: () => void) {
  const suite = boite.nextElementSibling as HTMLElement | null;
  const marge = () => (suite ? getComputedStyle(suite).marginTop : "");
  const [avant, margeAvant] = [grille.getBoundingClientRect().height, marge()];
  enCours.get(grille)?.();
  applique();
  if (!ouvre) boite.setAttribute("data-replie", "");
  // Ce qu'on peut voir de la grille : le reste n'a pas a bouger.
  const visible = Math.max(0, window.innerHeight - grille.getBoundingClientRect().top + 40);
  const pleine = Math.min(grille.offsetHeight, visible);
  const [de, a] = ouvre ? [Math.min(avant, pleine), pleine] : [Math.min(avant, visible), 0];
  const temps = { duration: ouvre ? 480 : 380, easing: DOUX };
  grille.style.overflow = "clip";
  const anims = [grille.animate([{ height: `${de}px` }, { height: `${a}px` }], temps)];
  if (suite) anims.push(suite.animate([{ marginTop: margeAvant }, { marginTop: marge() }], temps));
  const tuiles = ([...grille.children] as HTMLElement[]).filter((e) => e.offsetTop - grille.offsetTop < visible);
  tuiles.forEach((e, i) =>
    anims.push(
      ouvre
        ? e.animate([{ opacity: 0, transform: "translateY(18px) scale(0.97)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: 40 + Math.min(i, 14) * 28, easing: DOUX, fill: "backwards" })
        : e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-out", fill: "forwards" }),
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
