/**
 * LE GESTE RETOUR FERME LA COUCHE DU DESSUS (docs/mobile/GESTES.md).
 *
 * Sur iPhone, le balayage depuis le bord gauche appartient a Safari : un site ne
 * peut ni l'empecher ni le remplacer. On s'en sert : chaque panneau ouvert
 * ajoute une entree d'historique (meme URL), et revenir en arriere le ferme. Le
 * bouton Retour d'Android passe par le meme chemin.
 *
 * TROIS PIEGES, traites ici et nulle part ailleurs :
 *
 *  1. Next ecoute `popstate` et REJOUERAIT la page (donnees, defilement remis en
 *     haut, fiche remontree). Il faut passer AVANT lui et arreter l'evenement
 *     quand il est a nous. `capture` n'y suffit pas : pour un evenement emis sur
 *     `window`, les ecouteurs partent dans l'ordre d'INSCRIPTION. On s'inscrit
 *     donc au chargement du module, importe par _app (MobileRuntime), avant que
 *     Next ne cree son routeur.
 *  2. Un panneau ferme par un bouton doit retirer son entree, mais `back()` est
 *     asynchrone : si l'appui ouvre aussi une page ou une fiche, le retour
 *     fermerait CELLE-LA. On attend donc un instant, et on y renonce si une
 *     navigation est partie ; l'entree reste, morte.
 *  3. Une entree morte se saute toute seule quand on revient dessus.
 */
import Router from "next/router";
import "./pile"; // numerote l'historique : lui aussi avant le routeur de Next

type Layer = { id: number; close: () => void };

const KEY = "__asLayer";
const REMOVE_AFTER_MS = 260;

let seq = 0;
const stack: Layer[] = [];
let installed = false;
let navigating = false;
/** Entree d'un panneau ferme par un bouton, pas encore retiree. */
let leaving: { id: number; timer: number } | null = null;
/** Le prochain `popstate` est la consequence de notre propre `back()`. */
let ours = false;
/** Couches ouvertes pendant que ce `back()` est en vol : leur entree attend
    qu'il soit arrive, sinon c'est elle qu'il retirerait. */
let waiting: Layer[] = [];

/** Vrai pendant que l'on ferme a cause d'un geste que le navigateur a deja
    anime (Safari 18+, Chrome) : la couche s'enleve alors sans animation. */
export let closedByVisualGesture = false;

/** Le navigateur anime deja ce retour (glisser du bord sur iPhone) : rien a rejouer par-dessus. */
let geste = 0;
export const gesteVisuel = () => performance.now() - geste < 500;

function layerOf(state: any): number | null {
  return typeof state?.[KEY] === "number" ? state[KEY] : null;
}

function onPop(e: PopStateEvent) {
  if ((e as any).hasUAVisualTransition) geste = performance.now();
  const here = layerOf(e.state);
  if (ours) {
    ours = false;
    e.stopImmediatePropagation();
    const late = waiting;
    waiting = [];
    late.forEach((l) => stack.includes(l) && push(l.id));
    return;
  }
  if (leaving) {
    // Retour fait a la main avant que l'on retire l'entree : c'est fait.
    window.clearTimeout(leaving.timer);
    leaving = null;
    e.stopImmediatePropagation();
    return;
  }
  const top = stack[stack.length - 1];
  if (top && here !== top.id) {
    e.stopImmediatePropagation();
    closedByVisualGesture = (e as any).hasUAVisualTransition === true;
    try {
      top.close();
    } finally {
      closedByVisualGesture = false;
    }
    // Fermeture refusee (envoi en cours) : la couche est toujours la, on lui
    // rend son entree pour que le retour suivant la vise encore.
    window.setTimeout(() => {
      if (stack.includes(top) && layerOf(window.history.state) !== top.id) push(top.id);
    }, 400);
    return;
  }
  if (!top && here != null) {
    // Entree morte : on continue vers la vraie page.
    e.stopImmediatePropagation();
    window.history.back();
  }
}

/** Un grand retour va partir (croix d'une fiche) : l'entree d'un panneau tout
    juste ferme n'a plus a etre retiree, elle est comprise dedans. */
export function oublieDepart() {
  if (!leaving) return;
  window.clearTimeout(leaving.timer);
  leaving = null;
}

function push(id: number) {
  window.history.pushState({ ...(window.history.state || {}), [KEY]: id }, "");
}

// Au chargement du module, pas a la premiere couche : cf. piege 1.
if (typeof window !== "undefined") window.addEventListener("popstate", onPop, true);

function install() {
  if (installed) return;
  installed = true;
  Router.events.on("routeChangeStart", () => (navigating = true));
  const end = () => (navigating = false);
  Router.events.on("routeChangeComplete", end);
  Router.events.on("routeChangeError", end);
}

/** Une couche s'ouvre. Rend la fonction a appeler quand elle est fermee, par
    quelque chemin que ce soit. */
export function pushLayer(close: () => void): () => void {
  install();
  const layer: Layer = { id: ++seq + Date.now(), close };
  if (ours) waiting.push(layer);
  else if (leaving) {
    /* Un panneau en remplace un autre (menu -> connexion) : il reprend son
       entree au lieu d'en empiler une qu'il faudrait retirer ensuite. */
    window.clearTimeout(leaving.timer);
    if (layerOf(window.history.state) === leaving.id) {
      window.history.replaceState({ ...window.history.state, [KEY]: layer.id }, "");
    } else push(layer.id);
    leaving = null;
  } else push(layer.id);
  stack.push(layer);

  return () => {
    const i = stack.indexOf(layer);
    if (i < 0) return;
    stack.splice(i, 1);
    if (layerOf(window.history.state) !== layer.id) return;
    const timer = window.setTimeout(() => {
      leaving = null;
      if (navigating || layerOf(window.history.state) !== layer.id) return;
      ours = true;
      window.history.back();
    }, REMOVE_AFTER_MS);
    leaving = { id: layer.id, timer };
  };
}
