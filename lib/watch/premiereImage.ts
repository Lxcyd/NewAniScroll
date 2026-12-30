/**
 * LA PREMIERE IMAGE, DECODEE D'AVANCE (12/12/2026).
 *
 * Demande de Luc : la premiere image a l'ecran A CHAQUE FOIS, sans chargement,
 * et une lumiere d'ambiance qui ne change pas d'un coup au lancement. La fiche
 * gardait les FICHIERS de la video ; entre le clic et l'image il restait le
 * montage du lecteur et le decodage (~0,8 s de roue et de noir).
 *
 * La fiche decode donc l'image de depart (0:00 ou la reprise) dans un <video>
 * detache, la copie dans un <canvas>, et jette le <video>. La page de lecture
 * montre ce canvas des son premier rendu ; le vrai lecteur prend le relais sur
 * la meme image.
 *
 * AUCUN octet de plus : les segments sont COPIES depuis la memoire
 * (`FragCopie`), le lecteur garde les originaux.
 */

import { FragCopie } from "./segmentPreload";
import { permis } from "@/lib/player/essaiLecteur";
import { getLoaderMemoire, loadHlsLibrary } from "./playerCode";

export type PremiereImage = {
  canvas: HTMLCanvasElement;
  /** Position dans l'episode, en secondes. */
  pos: number;
  /** `false` : image toute noire. `null` : pixels
      illisibles (CDN sans CORS, anizone) — affichable, pas mesurable. */
  lit: boolean | null;
};

const PEREMPTION_MS = 10 * 60_000;
/** Un canvas 1080p pese ~8 Mo : l'episode courant, ses voisins, la fiche. */
const MAX = 5;
const ATTENTE_MS = 12_000;

const magasin = new Map<string, PremiereImage & { quand: number }>();
let enCours: { cle: string; fin: () => void } | null = null;

const memePosition = (a: number, b: number) => Math.abs(a - b) < 0.5;

/** L'image preparee pour cette cle (`sourceKey`) ET cette position, ou `null`. */
export function premiereImage(cle: string, pos: number): PremiereImage | null {
  const e = magasin.get(cle);
  if (!e || Date.now() - e.quand > PEREMPTION_MS || !memePosition(e.pos, pos)) return null;
  return e;
}

/** Le vrai lecteur arrive : il ne partage pas le decodeur. */
export function abandonneImage(): void {
  enCours?.fin();
}

/* ── L'image est-elle toute noire ? ───────────────────────────────────────
   Un seul juge pour la fiche, le lecteur et la sonde (29/12/2026, Luc : la
   vignette « si et seulement si c'est que du noir »). Avant, une MOYENNE sous 12
   suffisait : un titre blanc sur fond noir passait pour du noir, et une image
   blanche aussi comptait comme vide. */

/** Luminance (0-255) sous laquelle un point est tenu pour noir : de quoi
 *  couvrir le noir imparfait d'un encodage. TOUS les points doivent y etre. */
export const POINT_NOIR = 24;
const LARGEUR = 64;
const HAUTEUR = 36;

/** `rien` : l'element n'a encore RIEN peint. Le dessin est alors transparent,
 *  donc a zero partout ; pris pour du noir, il posait la vignette avant la
 *  premiere image (trace du 29/12/2026, anizone). Il faut relire plus tard.
 *  `illisible` : flux sans en-tete CORS, la relecture est interdite. */
export type Lecture = "noire" | "image" | "illisible" | "rien";

/** Le verdict sur des pixels RGBA. */
export function jugePixels(data: ArrayLike<number>): "noire" | "image" | "rien" {
  let image = false;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 255) return "rien";
    if (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722 > POINT_NOIR) image = true;
  }
  return image ? "image" : "noire";
}

export function lisImage(source: HTMLVideoElement | HTMLCanvasElement): Lecture {
  if (!permis("pixels")) return "illisible";
  try {
    const canvas = document.createElement("canvas");
    canvas.width = LARGEUR;
    canvas.height = HAUTEUR;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "illisible";
    ctx.drawImage(source, 0, 0, LARGEUR, HAUTEUR);
    return jugePixels(ctx.getImageData(0, 0, LARGEUR, HAUTEUR).data);
  } catch {
    return "illisible";
  }
}

/** Une lecture noire en demande une seconde, plus tard, qui dise la meme chose. */
export const CONFIRME_NOIR_MS = 300;
const noireDepuis = new WeakMap<HTMLVideoElement, number>();

/** Copie l'image courante d'un <video> deja place a `pos`. `false` : rien de
    peint, ou un noir a confirmer — rappeler un peu plus tard. `sur` : la video
    a deja ete vue a l'ecran, un noir n'a pas a etre confirme. */
export function retiensImage(cle: string, pos: number, v: HTMLVideoElement, sur = false): boolean {
  if (!permis("pixels")) return false;
  const w = v.videoWidth;
  const h = v.videoHeight;
  if (!w || !h) return false;
  const lu = lisImage(v);
  if (lu === "rien") return false;
  if (lu === "noire" && !sur) {
    const depuis = noireDepuis.get(v);
    if (!depuis) noireDepuis.set(v, Date.now());
    if (!depuis || Date.now() - depuis < CONFIRME_NOIR_MS) return false;
  }
  const k = Math.min(1, 1920 / w);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  try {
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
  } catch {
    return false;
  }
  return range(cle, pos, canvas);
}

function range(cle: string, pos: number, canvas: HTMLCanvasElement): boolean {
  const lu = lisImage(canvas);
  if (lu === "rien") return false;
  magasin.delete(cle);
  magasin.set(cle, { canvas, pos, lit: lu === "illisible" ? null : lu === "image", quand: Date.now() });
  for (const k2 of magasin.keys()) {
    if (magasin.size <= MAX) break;
    magasin.delete(k2);
  }
  window.dispatchEvent(new Event(IMAGE_EVENT));
  return true;
}

/** Une image vient d'etre rangee : la page de lecture relit la sienne. */
export const IMAGE_EVENT = "aniscroll:premiere-image";

/* ── Quitter un episode, recharger la page (12/12/2026) ───────────────────
   La reprise repart de l'image qu'on avait sous les yeux : on la garde. Au
   rechargement la memoire est perdue ; l'image passe par `sessionStorage`
   (synchrone, le seul qui tienne dans `pagehide`) et le script du <head>
   (lib/watch/earlySource) la repose avant tout JavaScript de la page. Pixels
   illisibles (anizone) : rien a garder, ce script redecode l'image lui-meme. */
export const IMAGE_SESSION = "aniscroll:image";

export function gardeImageQuittee(cle: string, pos: number, v: HTMLVideoElement, recharge: boolean): void {
  if (v.readyState < 2 || v.seeking || !v.videoWidth || !memePosition(v.currentTime, pos)) return;
  retiensImage(cle, pos, v, true);
  if (!recharge) return;
  try {
    const e = premiereImage(cle, pos);
    if (e) sessionStorage.setItem(IMAGE_SESSION, JSON.stringify({ cle, pos, url: e.canvas.toDataURL("image/jpeg", 0.92) }));
  } catch {
    /* pixels illisibles, ou plus de place */
  }
}

/** Reprend l'image posee par le script du <head>, s'il en a une. */
export function adopteImageDepart(): void {
  const d = (window as any).__asImage as { cle: string; pos: number; canvas: HTMLCanvasElement } | undefined;
  if (!d) return;
  (window as any).__asImage = undefined;
  if (!premiereImage(d.cle, d.pos)) range(d.cle, d.pos, d.canvas);
}

/**
 * Decode l'image de `pos` depuis la playlist de la variante deja chauffee.
 * La VARIANTE et non le master : hls.js n'a alors ni niveau a choisir ni piste
 * son a part a attendre (frembed). A appeler quand le segment est en memoire.
 */
export async function prepareImage(cle: string, playlist: string, pos: number): Promise<void> {
  if (typeof window === "undefined" || !permis("pixels") || premiereImage(cle, pos)) return;
  const id = `${cle}@${pos}`;
  if (enCours?.cle === id) return;
  abandonneImage();
  let fini = false;
  let hls: any = null;
  let horloge = 0;
  const v = document.createElement("video");
  const moi = {
    cle: id,
    fin: () => {
      if (fini) return;
      fini = true;
      if (enCours === moi) enCours = null;
      window.clearInterval(horloge);
      hls?.destroy();
      v.removeAttribute("src");
      v.load();
    },
  };
  enCours = moi;
  // Au repos du navigateur : la fiche s'affiche d'abord.
  await new Promise<void>((r) => {
    const w = window as any;
    if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 500 });
    else window.setTimeout(r, 50);
  });
  if (fini) return;
  const Hls: any = await loadHlsLibrary().then((m: any) => m.default || m, () => null);
  if (fini) return;
  if (!Hls?.isSupported?.()) return moi.fin();
  v.muted = true;
  v.preload = "auto";
  const pLoader = getLoaderMemoire();
  hls = new Hls({
    fLoader: FragCopie,
    ...(pLoader ? { pLoader } : null),
    startPosition: pos,
    maxBufferLength: 1,
    maxMaxBufferLength: 1,
    startFragPrefetch: false,
    renderTextTracksNatively: false,
  });
  hls.on(Hls.Events.ERROR, (_: any, d: any) => {
    if (d?.fatal) moi.fin();
  });
  hls.loadSource(playlist);
  hls.attachMedia(v);
  const depart = Date.now();
  let vu = 0;
  horloge = window.setInterval(() => {
    if (Date.now() - depart > ATTENTE_MS) return moi.fin();
    if (v.readyState < 2 || v.seeking || !v.videoWidth || Math.abs(v.currentTime - pos) > 1) return;
    // `readyState` dit « decodable », pas « peinte » : un tour de plus.
    if (!vu++) return;
    if (retiensImage(cle, pos, v)) moi.fin();
  }, 80);
}
