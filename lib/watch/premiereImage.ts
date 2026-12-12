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
import { getLoaderMemoire, loadHlsLibrary } from "./playerCode";

export type PremiereImage = {
  canvas: HTMLCanvasElement;
  /** Position dans l'episode, en secondes. */
  pos: number;
  /** `false` : image vide (fondu au noir ou au blanc). `null` : pixels
      illisibles (CDN sans CORS, anizone) — affichable, pas mesurable. */
  lit: boolean | null;
};

const PEREMPTION_MS = 10 * 60_000;
/** Un canvas 1080p pese ~8 Mo : la fiche courante et la precedente. */
const MAX = 2;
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

/* ── L'image montre-t-elle quelque chose ? ────────────────────────────────
   Deplace depuis UniversalPlayer, qui mesure la meme chose sur son <video>. */

/** Luminance moyenne (0-255) sous laquelle une frame est tenue pour noire.
 *  Assez haut pour couvrir un noir "sale" d'encodage, assez bas pour qu'un
 *  plan de nuit reste une image. */
const BLACK_FRAME = 12;
/** Et le meme seuil par le haut : certains encodages ouvrent sur un fondu au
 *  BLANC, qui ne cache pas moins qu'un fondu au noir.
 *  Le blanc demande une precaution que le noir n'exige pas. Un plan tres
 *  lumineux — neige, ciel d'ete, page blanche — monte facilement a 200 de
 *  moyenne, alors qu'un vrai plan de nuit descend rarement sous 12 : le seuil
 *  seul suffit d'un cote et pas de l'autre. On exige donc en plus que l'image
 *  soit PLATE — un fondu au blanc n'a aucun relief, un ciel en a toujours un
 *  peu. */
const WHITE_FRAME = 243;
/** Ecart max-min de luminance au-dela duquel une frame claire a du relief, donc
 *  du contenu. Mesure sur les 144 echantillons du 16x9. */
const FLAT_FRAME = 10;

/** Luminance moyenne et amplitude de l'image courante, reduite a 16x9, Rec.709.
 *  `null` = canvas teinte : le flux ne repond pas d'en-tete CORS et ses pixels
 *  sont illisibles. Le DESSIN passe, c'est la RELECTURE qui est interdite, et
 *  il n'y a aucun contournement cote element. */
const frameStats = (
  source: HTMLVideoElement | HTMLCanvasElement,
): { moyenne: number; amplitude: number } | null => {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 9;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, 16, 9);
    const { data } = ctx.getImageData(0, 0, 16, 9);
    let sum = 0;
    let min = 255;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      const l = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
      sum += l;
      if (l < min) min = l;
      if (l > max) max = l;
    }
    return { moyenne: sum / (data.length / 4), amplitude: max - min };
  } catch {
    return null;
  }
};

/** La premiere image montre-t-elle quelque chose ? `null` = illisible, on ne
 *  tranche pas. Un fondu au noir comme un fondu au blanc repondent `false` :
 *  dans les deux cas il n'y a rien a voir, et c'est la vignette de l'episode
 *  qui prend la place. */
export const frameLooksReal = (source: HTMLVideoElement | HTMLCanvasElement): boolean | null => {
  const s = frameStats(source);
  if (!s) return null;
  if (s.moyenne <= BLACK_FRAME) return false;
  if (s.moyenne >= WHITE_FRAME && s.amplitude <= FLAT_FRAME) return false;
  return true;
};

/** Copie l'image courante d'un <video> deja place a `pos`. */
export function retiensImage(cle: string, pos: number, v: HTMLVideoElement): void {
  const w = v.videoWidth;
  const h = v.videoHeight;
  if (!w || !h) return;
  const k = Math.min(1, 1920 / w);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  try {
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
  } catch {
    return;
  }
  magasin.delete(cle);
  magasin.set(cle, { canvas, pos, lit: frameLooksReal(canvas), quand: Date.now() });
  for (const k2 of magasin.keys()) {
    if (magasin.size <= MAX) break;
    magasin.delete(k2);
  }
}

/**
 * Decode l'image de `pos` depuis la playlist de la variante deja chauffee.
 * La VARIANTE et non le master : hls.js n'a alors ni niveau a choisir ni piste
 * son a part a attendre (frembed). A appeler quand le segment est en memoire.
 */
export async function prepareImage(cle: string, playlist: string, pos: number): Promise<void> {
  if (typeof window === "undefined" || premiereImage(cle, pos)) return;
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
    retiensImage(cle, pos, v);
    moi.fin();
  }, 80);
}
