import { barreTenue, suitBarre } from "@/lib/mobile/barre";

/**
 * MA LISTE, AU DOIGT : LA PETITE AFFICHE PARTOUT, LA NETTE A L'ARRET (24/12/2026, Luc).
 * La petite d'AniList (100 px, ~10 Ko) se garde pour toute la liste : tirer la barre ne
 * montre donc plus de cases vides. La nette ne vient que pour ce qui est a l'ecran, page
 * immobile, et une fois decodee : 800 grandes images en memoire, Safari fermerait la page.
 */
const POSE_MS = 140;
const GARDEES = 90;

export const petiteAffiche = (url: string) => url.replace(/\/cover\/(?:large|medium)\//, "/cover/small/");

export function affichesNettes(hote: () => HTMLElement | null) {
  let t = 0;
  let vivant = true;
  const nettes = new Set<HTMLImageElement>();
  const passe = () => {
    const el = hote();
    if (!el?.offsetParent || barreTenue()) return;
    const vh = window.innerHeight;
    for (const img of el.querySelectorAll<HTMLImageElement>("img[data-nette]")) {
      const { top, bottom } = img.getBoundingClientRect();
      if (bottom < -vh * 0.4 || top > vh * 1.4 || nettes.has(img)) continue;
      const url = img.dataset.nette!;
      nettes.add(img);
      const charge = new Image();
      charge.src = url;
      charge.decode().then(
        () => {
          if (vivant && img.isConnected && img.dataset.nette === url) img.src = url;
        },
        () => nettes.delete(img),
      );
    }
    for (const img of nettes) {
      if (nettes.size <= GARDEES) break;
      const { top } = img.getBoundingClientRect();
      if (img.isConnected && Math.abs(top) < vh * 3) continue;
      nettes.delete(img);
      if (img.dataset.petite) img.src = img.dataset.petite;
    }
  };
  const plusTard = () => {
    window.clearTimeout(t);
    t = window.setTimeout(passe, POSE_MS);
  };
  const lache = suitBarre(plusTard);
  window.addEventListener("scroll", plusTard, { passive: true });
  plusTard();
  return {
    /** Des lignes viennent d'arriver. */
    revois: plusTard,
    arrete: () => {
      vivant = false;
      window.clearTimeout(t);
      lache();
      window.removeEventListener("scroll", plusTard);
    },
  };
}
