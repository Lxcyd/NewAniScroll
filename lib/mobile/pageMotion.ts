import Router from "next/router";
import { prefersReducedMotion } from "./spring";

/**
 * L'ARRIVEE D'UNE PAGE, comme dans une application (docs/mobile/KIT.md) :
 * fondu court d'un onglet a l'autre, leger glissement depuis la droite vers une
 * page secondaire, fondu seul au retour. Jamais au premier affichage : une page
 * animee n'est comptee peinte qu'a la fin.
 *
 * Aucune phase de sortie (elle restait coincee au retour du navigateur), et rien
 * ne reste pose apres : l'animation finie, l'element est comme avant.
 */
const ONGLET = /^\/en(\/discover|\/search\/.*|\/profile\/.*)?\/?$/;
const chemin = (u: string) => u.split(/[?#]/)[0].replace(/^\/fr(?=\/|$)/, "/en") || "/en";

/** Le contenu de la page affichee, sans ce qui est fixe. */
const contenus = (): HTMLElement[] => {
  let e = document.querySelector<HTMLElement>(".as-page:not([data-gardee])");
  // Descendre les boites a enfant unique : c'est leur contenu qui bouge.
  for (let n = 0; e && n < 4; n++) {
    const enfants = [...e.children].filter(
      (x): x is HTMLElement => x instanceof HTMLElement && x.offsetHeight > 0 && getComputedStyle(x).position !== "fixed",
    );
    if (enfants.length !== 1) return enfants;
    e = enfants[0];
  }
  return e ? [e] : [];
};

export function installPageMotion(): () => void {
  let avant = chemin(location.pathname);
  let retour = false;
  const pop = () => { retour = true; };
  const arrive = (url: string) => {
    const la = chemin(url);
    const change = la !== avant;
    const arriere = retour;
    avant = la;
    retour = false;
    // La fiche monte deja comme un panneau ; la lecture a son propre ecran noir.
    if (!change || prefersReducedMotion() || document.querySelector(".as-fiche-sheet:not([data-gardee])") || la.startsWith("/en/anime/watch") || document.querySelector(".as-envol")) return;
    document.documentElement.setAttribute("data-navigue", "");
    const glisse = !arriere && !ONGLET.test(la) && window.scrollY < 2;
    const images = glisse
      ? [{ opacity: 0.2, transform: "translate3d(28px,0,0)" }, { opacity: 1, transform: "none" }]
      : [{ opacity: 0.35 }, { opacity: 1 }];
    for (const e of contenus()) e.animate(images, { duration: glisse ? 260 : 170, easing: "cubic-bezier(0.22,1,0.36,1)" });
  };
  window.addEventListener("popstate", pop);
  Router.events.on("routeChangeComplete", arrive);
  return () => {
    window.removeEventListener("popstate", pop);
    Router.events.off("routeChangeComplete", arrive);
  };
}
