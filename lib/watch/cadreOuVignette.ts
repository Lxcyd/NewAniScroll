/**
 * LA VIGNETTE SI L'IMAGE EST TOUTE NOIRE, SANS LIRE UN PIXEL (29/12/2026).
 *
 * Chez AniZone (CDN sans CORS), le navigateur laisse DESSINER la video mais
 * interdit de relire le resultat : `lisImage` ne peut rien dire, et une ouverture
 * noire restait noire (Luc, Overgeared ep. 1). On ne lui demande donc plus la
 * reponse : tout le calcul se fait en operations de dessin, et la toile rendue
 * montre l'image, ou la vignette si l'image est noire. Le code ne sait pas
 * laquelle des deux.
 */

import { POINT_NOIR } from "./premiereImage";

const COTE = 64;

function toile(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  x.fillStyle = "#000";
  x.fillRect(0, 0, w, h);
  return { c, x };
}

export function cadreOuVignette(
  source: HTMLVideoElement | HTMLCanvasElement,
  vignette: HTMLImageElement,
): HTMLCanvasElement | null {
  const sw = "videoWidth" in source ? source.videoWidth : source.width;
  const sh = "videoHeight" in source ? source.videoHeight : source.height;
  if (!sw || !sh || !vignette.naturalWidth) return null;

  /* 1. Un seul point : blanc si UN point de l'image depasse le seuil, noir sinon. */
  const m = toile(COTE, COTE);
  const aplat = (mode: GlobalCompositeOperation, couleur: string) => {
    m.x.globalCompositeOperation = mode;
    m.x.fillStyle = couleur;
    m.x.fillRect(0, 0, COTE, COTE);
  };
  m.x.imageSmoothingQuality = "high";
  m.x.drawImage(source, 0, 0, COTE, COTE);
  aplat("color", "#808080"); // gris, a luminance egale
  // Moins le seuil, en s'arretant a zero : inverse, ajoute, inverse.
  aplat("difference", "#fff");
  aplat("lighter", `rgb(${POINT_NOIR},${POINT_NOIR},${POINT_NOIR})`);
  aplat("difference", "#fff");
  // Ce qui reste, si peu que ce soit, monte a 255 (x 256)…
  m.x.globalCompositeOperation = "lighter";
  for (let i = 0; i < 8; i++) m.x.drawImage(m.c, 0, 0);
  // …et se replie, moitie sur moitie, jusqu'au premier point.
  for (let n = COTE / 2; n >= 1; n /= 2) m.x.drawImage(m.c, n, 0, n, COTE, 0, 0, n, COTE);
  for (let n = COTE / 2; n >= 1; n /= 2) m.x.drawImage(m.c, 0, n, 1, n, 0, 0, 1, n);

  /* 2. image × point + vignette × (1 - point). */
  const k = Math.min(1, 1920 / sw);
  const w = Math.round(sw * k);
  const h = Math.round(sh * k);
  const garde = (x: CanvasRenderingContext2D) => {
    x.globalCompositeOperation = "multiply";
    x.imageSmoothingEnabled = false;
    x.drawImage(m.c, 0, 0, 1, 1, 0, 0, w, h);
  };
  const image = toile(w, h);
  image.x.drawImage(source, 0, 0, w, h);
  garde(image.x);
  aplat("difference", "#fff");
  const sortie = toile(w, h);
  // Comme `.as-poster` : elle remplit le cadre.
  const z = Math.max(w / vignette.naturalWidth, h / vignette.naturalHeight);
  const vw = vignette.naturalWidth * z;
  const vh = vignette.naturalHeight * z;
  sortie.x.imageSmoothingQuality = "high";
  sortie.x.drawImage(vignette, (w - vw) / 2, (h - vh) / 2, vw, vh);
  garde(sortie.x);
  sortie.x.globalCompositeOperation = "lighter";
  sortie.x.drawImage(image.c, 0, 0);
  sortie.c.dataset.cle = `composee ${vignette.src}`;
  return sortie.c;
}
