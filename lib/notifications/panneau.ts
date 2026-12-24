import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

/**
 * LE PANNEAU DES NOTIFICATIONS SUR PC (24/12/2026, Luc) : il prend sa place a droite et le
 * site se remet en forme dans la largeur restante (`--as-dock` sur <html>, styles/globals.css).
 * Il vit hors des pages (_app) : on clique une carte, la page change a gauche, il reste.
 *
 * Trop peu de place (< 1280 px) : il passe par-dessus, sans rien resserrer. Plein ecran et
 * studio : il s'efface, et revient apres.
 */
export const LARGEUR = { min: 400, max: 720, office: 480 };
/** En dessous, la page de gauche ne tient plus sa mise en page de PC. */
const SITE_MIN = 800;
const CLE = "aniscroll:ici:panneau";

type Etat = { ouvert: boolean; largeur: number; /** Par-dessus la page. */ flotte: boolean; cache: boolean };
const FERME: Etat = { ouvert: false, largeur: LARGEUR.office, flotte: false, cache: false };
let etat = FERME;
const ecoutent = new Set<() => void>();

const borne = (l: number) => Math.round(Math.max(LARGEUR.min, Math.min(l, LARGEUR.max, Math.max(LARGEUR.min, window.innerWidth - SITE_MIN))));
const voulue = () => {
  try {
    return Number(localStorage.getItem(CLE)) || LARGEUR.office;
  } catch {
    return LARGEUR.office;
  }
};
/** Ce que le panneau prend au site, en px. */
export const dock = () => (etat.ouvert && !etat.flotte && !etat.cache ? etat.largeur : 0);
/** La largeur ou vit la page. */
export const largeurPage = () => window.innerWidth - dock();

function applique() {
  const r = document.documentElement;
  const d = dock();
  r.style.setProperty("--as-panneau", `${etat.largeur}px`);
  if (d) r.style.setProperty("--as-dock", `${d}px`);
  else r.style.removeProperty("--as-dock");
  r.toggleAttribute("data-dock", d > 0);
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

/** Le site se resserre pendant que le panneau entre : deux images animees par le compositeur,
    quel que soit le poids de la page. */
function anime(change: () => void) {
  const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (typeof doc.startViewTransition !== "function" || document.hidden) {
    change();
    return previent();
  }
  const r = document.documentElement;
  const avant = largeurPage();
  r.classList.add("as-vt-dock");
  const vt = doc.startViewTransition(() => {
    flushSync(change);
    const k = largeurPage() / avant;
    r.style.setProperty("--as-dock-k", String(k));
    r.style.setProperty("--as-dock-ki", String(1 / k));
    previent();
  });
  vt.ready.catch(() => {});
  vt.finished.catch(() => {}).finally(() => r.classList.remove("as-vt-dock"));
}

export function ouvrePanneau() {
  if (etat.ouvert) return;
  anime(() => pose({ ouvert: true, largeur: borne(voulue()), flotte: window.innerWidth < SITE_MIN + LARGEUR.office }));
}
export function fermePanneau() {
  if (etat.ouvert) anime(() => pose({ ouvert: false }));
}
export const basculePanneau = () => (etat.ouvert ? fermePanneau() : ouvrePanneau());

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
    if (interne || !etat.ouvert) return;
    const flotte = window.innerWidth < SITE_MIN + LARGEUR.office;
    const largeur = borne(voulue());
    if (flotte !== etat.flotte || largeur !== etat.largeur) pose({ flotte, largeur });
    else applique();
  };
  const mo = new MutationObserver(vois);
  mo.observe(r, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("fullscreenchange", vois);
  window.addEventListener("resize", taille);
  vois();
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
