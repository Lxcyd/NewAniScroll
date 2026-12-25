/**
 * LE PLEIN ECRAN DU PANNEAU, ANIME (25/12/2026, Luc : « les elements se remettent au dernier moment
 * au lieu de suivre l'animation »). Le panneau et ce qu'il contient partent et arrivent ENSEMBLE, sur
 * la meme courbe : a la derniere image, tout est deja a sa place, donc rien ne saute et rien n'a
 * besoin d'un fondu. L'aller est le retour joue a l'envers.
 *
 *   notifications   la grande mise en page reste posee ; chaque carte visible glisse et retrecit vers
 *                   sa place du panneau (`transform` seul), pendant que la decoupe se referme.
 *   reglages        le texte change de ligne avec la largeur : la vraie largeur est animee, et ce qui
 *                   change de place (sommaire, titre) part de son ancienne place.
 */
const MS = 440;
const COURBE = "cubic-bezier(.32,.72,0,1)";
/** `zoom` des cartes en plein ecran (styles/globals.css, `[data-carte]`). */
const GROSSI = 1.5;
/** La marge de `.as-panneau-boite`, a gauche : panneau, plein ecran. */
const BORD = { petit: 16, grand: 8 };
const LARGE = 800; // `.as-reglages-panneau > *` en plein ecran

type R = { x: number; y: number; w: number; h: number };
const rect = (e: Element): R => {
  const r = e.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
const attribut = (plein: boolean) => document.documentElement.toggleAttribute("data-panneau-plein", plein);
const ENTETE = "[data-entete] h2, [data-plein-ecran], [data-ferme], [data-filtrer], [data-efface], [data-filtres][data-la] button";

/** `plein` = ou l'on va. `pose` change l'etat pour de bon. */
export async function bascule(panneau: HTMLElement, largeur: number, plein: boolean, pose: () => void): Promise<void> {
  const volet = panneau.querySelector<HTMLElement>(".as-volet[data-la]");
  const boite = panneau.querySelector<HTMLElement>(".as-panneau-boite");
  const defile = volet?.querySelector<HTMLElement>("[data-defile]");
  if (!volet || !boite || !defile) return pose();
  const anims: Animation[] = [];
  const options: KeyframeAnimationOptions = { duration: MS, easing: COURBE, fill: "both", direction: plein ? "reverse" : "normal" };
  /** Ecrit pour le retour : du plein ecran vers le panneau. */
  const va = (e: Element, k: Keyframe[]) => void anims.push(e.animate(k, options));
  const decale = (e: Element, dx: number, dy: number, sens: "depuis" | "vers") => {
    if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
    const la = { transform: `translate(${dx}px, ${dy}px)` };
    va(e, sens === "vers" ? [{ transform: "none" }, la] : [la, { transform: "none" }]);
  };
  const joue = async () => {
    /* A l'envers, la courbe l'est aussi : elle demarrerait lentement. */
    if (plein) for (const a of anims) a.effect!.updateTiming({ easing: "cubic-bezier(1,0,.68,.28)" });
    await Promise.all(anims.map((a) => a.finished)).catch(() => {});
  };
  const fin = () => anims.forEach((a) => a.cancel());

  try {
    if (volet.dataset.volet === "reglages") await reglages();
    else await cartes();
  } finally {
    fin();
  }

  async function cartes() {
    const H = window.innerHeight;
    const vise = [...volet!.querySelectorAll<HTMLElement>(`${ENTETE}, [data-place]`)];
    const vu = (r: R) => r.h > 0 && r.y < H && r.y + r.h > 0;
    const ici = vise.map(rect);
    const avant = defile!.scrollTop;
    /* La premiere carte a l'ecran le reste dans l'autre mise en page. */
    const haut = defile!.getBoundingClientRect().top;
    const i = avant > 4 ? vise.findIndex((e, k) => e.dataset.ligne && ici[k].y + ici[k].h / 2 > haut) : -1;
    attribut(plein);
    defile!.scrollTop = i < 0 ? 0 : defile!.scrollTop + rect(vise[i]).y - ici[i].y;
    const apres = defile!.scrollTop;
    const la = vise.map(rect);
    if (plein) pose();
    else {
      attribut(true);
      defile!.scrollTop = avant;
    }
    const [grand, petit] = plein ? [la, ici] : [ici, la];
    vise.forEach((e, k) => {
      const [g, p] = [grand[k], petit[k]];
      if (!vu(g) && !vu(p)) return;
      if (!e.dataset.ligne) return decale(e, p.x - g.x, p.y - g.y, "vers");
      const s = 1 / GROSSI;
      /* A l'echelle du panneau, la carte est un peu plus large : elle est coupee a droite. */
      const trop = [Math.max(0, g.w - p.w * GROSSI), Math.max(0, g.h - p.h * GROSSI)];
      e.style.transformOrigin = "0 0";
      va(e, [
        { transform: "none", clipPath: "inset(0 0 0 0 round 24px)" },
        { transform: `translate(${p.x - g.x}px, ${p.y - g.y}px) scale(${s})`, clipPath: `inset(0 ${trop[0]}px ${trop[1]}px 0 round 24px)` },
      ]);
      const quand = e.querySelector("[data-quand]");
      if (quand) decale(quand, p.w - g.w * s, 0, "vers");
      const bord = e.querySelector("[data-bord]");
      if (bord && trop[0] > 1) va(bord, [{ right: "0px" }, { right: `${trop[0] / GROSSI}px` }]);
    });
    const reste = window.innerWidth - largeur;
    va(panneau, [{ clipPath: "inset(0 0 0 0)" }, { clipPath: `inset(0 0 0 ${reste}px)` }]);
    va(boite!, [{ clipPath: "inset(0 0 0 0 round 18px)" }, { clipPath: `inset(0 0 0 ${reste + BORD.petit - BORD.grand}px round 18px)` }]);
    await joue();
    if (!plein) {
      pose();
      defile!.scrollTop = apres;
    }
    vise.forEach((e) => (e.style.transformOrigin = ""));
  }

  async function reglages() {
    const bouge = [...volet!.querySelectorAll<HTMLElement>(".as-plein-large > *, [data-sec]")];
    const contenu = defile!.firstElementChild as HTMLElement | null;
    const petitContenu = () => (contenu ? rect(contenu).w : 0);
    const mesure = () => ({ l: bouge.map(rect), c: contenu ? rect(contenu) : null, d: rect(defile!) });
    /* Le depart (plein ecran), l'arrivee (panneau), et la mise en page du panneau a la largeur de la
       fenetre : ce qui les separe est ce que chacun parcourt en plus. */
    const enPlein = plein ? null : mesure();
    attribut(false);
    const etroit = petitContenu();
    const s = panneau.style;
    let g = enPlein;
    if (!g) {
      attribut(true);
      g = mesure();
      attribut(false);
    }
    document.documentElement.setAttribute("data-panneau-bascule", "");
    s.width = `${window.innerWidth}px`;
    boite!.style.left = `${BORD.grand}px`;
    if (contenu) contenu.style.cssText += `;max-width:${LARGE}px;margin-inline:auto`;
    const p = mesure();
    s.width = "";
    boite!.style.left = "";
    if (contenu) contenu.style.maxWidth = contenu.style.marginInline = "";
    /* Le panneau attend, a la bonne mise en page, que les animations prennent la main. */
    va(panneau, [{ width: `${window.innerWidth}px`, maxWidth: "none" }, { width: `${largeur}px`, maxWidth: "none" }]);
    va(boite!, [{ left: `${BORD.grand}px` }, { left: `${BORD.petit}px` }]);
    bouge.forEach((e, k) => decale(e, g!.l[k].x - p.l[k].x, g!.l[k].y - p.l[k].y, "depuis"));
    if (contenu && g.c && p.c) {
      va(contenu, [{ maxWidth: `${LARGE}px`, marginInline: "auto" }, { maxWidth: `${etroit}px`, marginInline: "auto" }]);
      const dy = g.d.y - p.d.y;
      const la = { transform: `translate(${g.c.x - p.c.x}px, ${dy}px)`, marginBottom: `${dy}px` };
      va(defile!, [la, { transform: "none", marginBottom: "0px" }]);
    }
    await joue();
    document.documentElement.removeAttribute("data-panneau-bascule");
    pose();
  }
}
