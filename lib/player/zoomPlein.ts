import { isPlayerFullscreen } from "./playerFullscreen";

/**
 * LE ZOOM DU PLEIN ECRAN AU DOIGT : l'image grandit, les bandes de lumiere sortent de
 * l'ecran du meme pas. Pose sur ces trois elements et eux seuls : une variable CSS sur
 * le conteneur faisait recalculer toutes les commandes a chaque mouvement (26/12/2026).
 *
 * Sur le conteneur : `data-fill`, l'image remplit l'ecran ; `data-zoome`, les doigts la
 * tiennent, donc aucune transition (styles/mobile.css).
 */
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
  // Un cheveu de trop : ni lisere au bord, ni bande qui depasse.
  return { plein: Math.max(ecran / image, image / ecran) + 0.003, largeur: Math.min(l, h * image) };
}

export function poseZoom(el: HTMLElement, z: number, cadre: Cadre): void {
  const v = videoDe(el);
  if (v) v.style.transform = z === 1 ? "" : `scale(${z.toFixed(4)})`;
  const pas = (cadre.largeur * (z - 1)) / 2;
  el.querySelectorAll<HTMLElement>(".as-ambiant-bandes > canvas").forEach((c, droite) => {
    c.style.transform = z === 1 ? "" : `translate3d(${(droite ? pas : -pas).toFixed(2)}px,0,0)`;
  });
}

/** La taille a l'ecran, meme en pleine transition : reprise en vol, sans saut. */
export function zoomVu(el: HTMLElement): number {
  const v = videoDe(el);
  const m = v && getComputedStyle(v).transform;
  return m && m !== "none" ? new DOMMatrixReadOnly(m).a : 1;
}

/** L'etat de repos, repose apres une rotation, un nouvel episode ou une sortie. */
export function recaleZoom(el: HTMLElement): void {
  const cadre = cadreZoom(el);
  poseZoom(el, isPlayerFullscreen() && el.parentElement?.hasAttribute("data-fill") ? cadre.plein : 1, cadre);
}
