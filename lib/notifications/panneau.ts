import { useSyncExternalStore } from "react";

/**
 * LE PANNEAU DE DROITE SUR PC. Deux contenus, un seul a la fois : les notifications, et depuis le
 * 25/12/2026 (essai demande par Luc) les reglages ; ouvrir l'un remplace l'autre.
 *
 * LE PANNEAU DES NOTIFICATIONS SUR PC (24/12/2026, Luc) : il prend sa place a droite et le
 * site se remet en forme dans la largeur restante (`--as-dock`, styles/globals.css).
 * Il vit hors des pages (_app) : on clique une carte, la page change a gauche, il reste.
 *
 * Trop peu de place (< 1280 px) : il passe par-dessus, sans rien resserrer. Plein ecran et
 * studio : il s'efface, et revient apres.
 *
 * IL EST DEJA DESSINE, HORS DE L'ECRAN, AVANT LE CLIC (25/12/2026) : le clic ne fait que le
 * glisser (`data-panneau-la`), et la page se remet en forme deux images plus tard, pendant qu'il
 * arrive. Avant, une transition de page attendait cette remise en forme pour commencer.
 */
export const LARGEUR = { min: 400, max: 730, office: 490 };
/** En dessous, la page de gauche ne tient plus sa mise en page de PC. */
const SITE_MIN = 790;
const CLE = "aniscroll:ici:panneau";

export type Quoi = "notifs" | "reglages";
type Etat = { ouvert: boolean; quoi: Quoi; largeur: number; /** Par-dessus la page. */ flotte: boolean; cache: boolean; /** Toute la fenetre. */ plein: boolean };
const FERME: Etat = { ouvert: false, quoi: "notifs", largeur: LARGEUR.office, flotte: false, cache: false, plein: false };
let etat = FERME;
const ecoutent = new Set<() => void>();

/** Jamais plus de la moitie de l'ecran. */
const borne = (l: number) => Math.round(Math.max(LARGEUR.min, Math.min(l, LARGEUR.max, window.innerWidth - SITE_MIN, window.innerWidth / 2)));
const voulue = () => {
  try {
    const l = Number(localStorage.getItem(CLE));
    return l && l !== 480 ? l : LARGEUR.office; // 480 : l'ancienne largeur d'office
  } catch {
    return LARGEUR.office;
  }
};
/** Ce que le panneau prend au site, en px. */
export const dock = () => (etat.ouvert && !etat.flotte && !etat.cache ? etat.largeur : 0);
/** La largeur ou vit la page. */
export const largeurPage = () => window.innerWidth - dock();

/**
 * LA LARGEUR N'EST POSEE QUE SUR CE QUI LA LIT, jamais sur <html> (25/12/2026). Heritee, elle
 * faisait recalculer toute la page a chaque changement : 720 ms sur One Piece (15 000 elements),
 * a l'ouverture et a chaque image de la poignee. Ici, une vingtaine. `@property` (globals.css)
 * coupe l'heritage ; un element qui la lit dans son `style` est pris tout seul, un autre, par
 * une classe, s'ajoute a cette liste.
 */
const LISENT =
  "body,.w-screen,.as-panneau,.as-dock-bord::before,.as-settings-rail,.fixed.inset-0,.as-navbar,.as-fixed-head,.as-settings-bar,.as-calque-barre,.as-page-plate,.as-totop,.list-editor-overlay,.as-sfp-overlay,.as-lm-ask-veil,.aniscroll-ep-transition,.as-music-corner,.as-fiche-chrome,.as-page-rail,[style*=\"--as-dock\"]";
let regle: CSSStyleDeclaration | undefined;
function largeurs(): CSSStyleDeclaration {
  if (regle) return regle;
  const s = document.head.appendChild(document.createElement("style"));
  s.textContent = `${LISENT}{}`;
  return (regle = (s.sheet!.cssRules[0] as CSSStyleRule).style);
}

function applique() {
  const r = document.documentElement;
  const d = dock();
  const l = largeurs();
  l.setProperty("--as-panneau", `${etat.largeur}px`);
  if (d) l.setProperty("--as-dock", `${d}px`);
  else l.removeProperty("--as-dock");
  r.toggleAttribute("data-dock", d > 0);
  r.toggleAttribute("data-panneau-plein", etat.plein);
  // Les seuils `lg` et `xl` regardent la fenetre, pas ce qu'il en reste.
  r.toggleAttribute("data-dock-serre", d > 0 && window.innerWidth - d < 1180);
  r.toggleAttribute("data-dock-moyen", d > 0 && window.innerWidth - d < 1280);
}
function pose(x: Partial<Etat>) {
  etat = { ...etat, ...x };
  applique();
  ecoutent.forEach((f) => f());
}

let interne = false;
/** Ce qui se cale sur la fenetre se recale sur la page. */
const previent = () => {
  interne = true;
  window.dispatchEvent(new Event("resize"));
  interne = false;
};

/** Ouvert ou en train de l'etre : `etat` ne suit que deux images plus tard. */
let voulu = false;

/** Ce qui se recale avec la page mais se verrait sauter : il y va en glissant. */
const GLISSENT = ".as-nav-search, .as-nav-droite, .as-fiche-chrome";
const milieu = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return r.left + r.width / 2;
};

/** Le panneau part tout de suite ; le reste du travail attend qu'il soit en route. */
function bascule(la: boolean, change: () => void) {
  if (voulu === la) return;
  voulu = la;
  document.documentElement.toggleAttribute("data-panneau-la", la);
  let fait = false;
  const suite = () => {
    if (fait || voulu !== la) return;
    fait = true;
    const avant = dock();
    const suivent = [...document.querySelectorAll<HTMLElement>(GLISSENT)].map((el) => ({ el, x: milieu(el) }));
    change();
    previent();
    for (const { el, x } of suivent) {
      const d = x - milieu(el);
      if (Math.abs(d) > 1) el.animate([{ translate: `${d}px 0` }, { translate: "0 0" }], { duration: 420, easing: "cubic-bezier(.32,.72,0,1)" });
    }
    // La page prend sa nouvelle largeur d'un coup : un fondu court, sans rien deplacer.
    if (avant !== dock()) document.getElementById("__next")?.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
  };
  requestAnimationFrame(() => requestAnimationFrame(suite));
  window.setTimeout(suite, 120); // onglet cache : pas d'image
}

const mesure = () => ({ largeur: borne(voulue()), flotte: window.innerWidth < SITE_MIN + LARGEUR.office });
export function ouvrePanneau(quoi: Quoi = "notifs") {
  if (etat.quoi !== quoi) pose({ quoi }); // tout de suite : le contenu se dessine pendant qu'il glisse
  ouvre();
}
const ouvre = () => bascule(true, () => pose({ ouvert: true, ...mesure() }));
export function fermePanneau() {
  bascule(false, () => pose({ ouvert: false }));
  // Il s'en va tel qu'il est ; la prochaine fois, a sa largeur.
  if (etat.plein) window.setTimeout(() => !voulu && pose({ plein: false }), 420);
}

/**
 * PLEIN ECRAN (essai demande par Luc, 25/12/2026) : le panneau s'etend depuis la droite et
 * revient par le meme chemin. La page, dessous, ne se remet pas en forme : seule la decoupe du
 * panneau bouge, sur une mise en page deja posee.
 */
const PLEIN_MS = 420;
let enRoute = false;
export async function basculePlein(): Promise<void> {
  const el = document.querySelector<HTMLElement>(".as-panneau");
  if (enRoute || !el || !etat.ouvert) return;
  enRoute = true;
  const petit = { clipPath: `inset(0 0 0 calc(100% - ${etat.largeur}px))` };
  const grand = { clipPath: "inset(0 0 0 0)" };
  const o: KeyframeAnimationOptions = { duration: PLEIN_MS, easing: "cubic-bezier(.32,.72,0,1)", fill: "forwards" };
  const boite = el.querySelector(".as-panneau-boite");
  const fondu = () => boite?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
  try {
    if (!etat.plein) {
      pose({ plein: true });
      fondu();
      const a = el.animate([petit, grand], o);
      await a.finished;
      a.cancel();
    } else {
      const a = el.animate([grand, petit], o);
      await a.finished;
      pose({ plein: false });
      a.cancel();
      fondu();
    }
  } catch {
    /* animation annulee : le panneau est parti */
  } finally {
    enRoute = false;
  }
}
export const quittePlein = () => void (etat.plein && voulu && basculePlein());
export const basculePanneau = (quoi: Quoi = "notifs") => (voulu && etat.quoi === quoi ? fermePanneau() : ouvrePanneau(quoi));

/** `fin` : la poignee est lachee, on retient. */
export function regleLargeur(l: number, fin = false) {
  const largeur = borne(l);
  if (largeur !== etat.largeur) pose({ largeur });
  if (!fin) return;
  try {
    localStorage.setItem(CLE, String(largeur));
  } catch {}
  previent();
}

/** Plein ecran, studio, fenetre redimensionnee. Rend de quoi arreter. */
export function surveille(): () => void {
  const r = document.documentElement;
  const vois = () => {
    const cache = !!document.fullscreenElement || /\bas-scene-(nav-hidden|shrunk|docked)\b/.test(r.className);
    if (cache !== etat.cache) {
      pose({ cache });
      if (etat.ouvert) previent();
    }
  };
  const taille = () => {
    if (interne) return;
    const { flotte, largeur } = mesure();
    if (flotte !== etat.flotte || largeur !== etat.largeur) pose({ flotte, largeur });
    else if (etat.ouvert) applique();
  };
  const mo = new MutationObserver(vois);
  mo.observe(r, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("fullscreenchange", vois);
  window.addEventListener("resize", taille);
  vois();
  taille(); // sa largeur, des avant la premiere ouverture
  return () => {
    mo.disconnect();
    document.removeEventListener("fullscreenchange", vois);
    window.removeEventListener("resize", taille);
  };
}

export const usePanneau = () =>
  useSyncExternalStore(
    (f) => {
      ecoutent.add(f);
      return () => void ecoutent.delete(f);
    },
    () => etat,
    () => FERME,
  );

/** « Activer » demande un compte : la fenetre de connexion est a la barre du haut. */
let connexion: (() => void) | undefined;
export const poseConnexion = (f?: () => void) => void (connexion = f);
export const connecte = () => connexion?.();
