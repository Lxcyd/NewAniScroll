/**
 * LE PRÉCHARGEMENT, PAGE PAR PAGE (05/12/2026, docs/PRECHARGEMENT-PLAN.md §4).
 *
 * Une page OUVERTE précharge les fiches des cartes qu'on voit (vue 300 ms,
 * puis à moins d'un écran) : ~6 Ko par titre, servis par le bord à tout le
 * monde, 120 au plus par page vue (lib/fiche/store.ts). Ailleurs, rien à la
 * vue : seulement l'intention (survol 80 ms, appui), partout
 * (lib/navigation/warmAnimeData → lib/fiche `intent`).
 *
 * Ouvertes : l'accueil, les catalogues (populaires, récents, tendances), la
 * recherche, le planning, ma liste, les profils. Pas la découverte (cartes
 * tirées au hasard en masse), ni la lecture, ni la fiche (ses liens sont
 * l'étape 6 : après la fiche, au repos).
 *
 * La feuille (components/fiche/FicheSheet) est hors de `#__next` : ses cartes
 * ne comptent pas ici.
 */
import { dropWaiting } from "@/lib/fiche/scheduler";
import { newPage } from "@/lib/fiche/store";
import { animeIdOf, watchCards } from "@/lib/fiche/viewport";

const OPEN_PAGES: RegExp[] = [
  /^\/(?:en|fr)?\/?$/, // accueil
  /^\/(?:en|fr)\/anime\/(?:popular|recent|trending|recently-watched)\/?$/,
  /^\/(?:en|fr)\/search(?:\/|$)/,
  /^\/(?:en|fr)\/schedule(?:\/|$)/,
  /^\/(?:en|fr)\/my-list\/?$/,
  /^\/(?:en|fr)\/profile(?:\/|$)/,
];

export function pagePrefetches(pathname: string): boolean {
  return OPEN_PAGES.some((re) => re.test(pathname));
}

const CARD_SELECTOR = 'a[href^="/en/anime/"], a[href^="/fr/anime/"], [data-anime-preview]';

/**
 * À appeler à chaque page affichée (montage et `routeChangeComplete`). Rend le
 * nettoyage de la page précédente.
 */
export function startPagePrefetch(pathname: string): () => void {
  newPage();
  // Les cartes de la page quittée ne sont plus à l'écran : ce qui attend part.
  dropWaiting("fiche:", 1);
  if (!pagePrefetches(pathname)) return () => {};
  const root = document.getElementById("__next");
  if (!root) return () => {};
  return watchCards(root, {
    selector: CARD_SELECTOR,
    idOf: animeIdOf,
    intents: false,
    // Figée sous la fiche en pop-up (components/fiche/FicheSheet `freeze`).
    paused: () => root.getAttribute("aria-hidden") === "true",
  });
}
