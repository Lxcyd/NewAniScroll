import { isPlayerFullscreen } from "./playerFullscreen";

/**
 * LE ZOOM DU PLEIN ECRAN AU DOIGT : l'image grandit, les bandes de lumiere sortent de
 * l'ecran du meme pas. Pose sur la video, sa copie peinte et les bandes, eux seuls : une variable CSS sur
 * le conteneur faisait recalculer toutes les commandes a chaque mouvement (26/12/2026).
 *
 * Sur le conteneur : `data-fill`, l'image remplit l'ecran ; `data-zoome`, les doigts la
 * tiennent, donc aucune transition (styles/mobile.css).
 */
/** L'image entiere, un cheveu plus grande : son dernier pixel, plus sombre, faisait un
 *  lisere. Il passe sous les bandes de lumiere, et hors de l'ecran en haut et en bas. */
export const REPOS = 1.004;

export type Cadre = { plein: number; largeur: number };

const videoDe = (el: HTMLElement) => el.querySelector<HTMLVideoElement>("[data-media-provider] video");

/** L'echelle qui remplit l'ecran, et la largeur de l'image entiere. Lit la mise en
 *  page : une fois par geste, pas a chaque mouvement. */
export function cadreZoom(el: HTMLElement): Cadre {
  const v = videoDe(el);
  const image = v?.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
  const l = el.clientWidth;
  const h = el.clientHeight;
  const ecran = h ? l / h : image;
  // Le meme cheveu, plus le pixel de recouvrement des bandes : aucune ne depasse.
  return { plein: Math.max(ecran / image, image / ecran) + 0.008, largeur: Math.min(l, h * image) };
}

export function poseZoom(el: HTMLElement, z: number, cadre: Cadre): void {
  const v = videoDe(el);
  const peinte = el.querySelector<HTMLElement>(".as-ambiant-image");
  for (const e of [v, peinte]) if (e) e.style.transform = z === 1 ? "" : `scale(${z.toFixed(4)})`;
  const pas = Math.max(0, (cadre.largeur * (z - REPOS)) / 2);
  el.querySelectorAll<HTMLElement>(".as-ambiant-bande").forEach((c, droite) => {
    c.style.transform = z === 1 ? "" : `translate3d(${(droite ? pas : -pas).toFixed(2)}px,0,0)`;
  });
}

/** La taille a l'ecran, meme en pleine transition : reprise en vol, sans saut. */
export function zoomVu(el: HTMLElement): number {
  const v = videoDe(el);
  const m = v && getComputedStyle(v).transform;
  return m && m !== "none" ? new DOMMatrixReadOnly(m).a : 1;
}

/** L'etat de repos, repose apres une entree, une sortie, une rotation, un nouvel episode. */
export function recaleZoom(el: HTMLElement): void {
  const cadre = cadreZoom(el);
  const rempli = el.parentElement?.hasAttribute("data-fill");
  poseZoom(el, !isPlayerFullscreen() ? 1 : rempli ? cadre.plein : REPOS, cadre);
}
