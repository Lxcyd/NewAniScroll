/**
 * Une image par chapitre, prise dans la video, pour le menu Chapitres des lecteurs qui
 * n'ont pas de planche (tous sauf AniZone, cf. StoryboardLayout). Luc, 29/12/2026.
 *
 * Deux regles :
 *   - LA LECTURE PASSE AVANT. Rien ne part tant que la video n'a pas RESERVE_S d'avance,
 *     et on attend encore entre deux images si elle en perd. Un seul decodeur, un morceau
 *     de video par chapitre, dans la plus petite qualite nette ; tout est ferme ensuite.
 *   - TOUTES LES IMAGES OU AUCUNE. Une qui manque, et le menu reste en texte : jamais de
 *     case vide, jamais d'images qui arrivent une a une.
 */
import { loadHlsLibrary } from "@/lib/watch/playerCode";

const RESERVE_S = 20;
const RESERVE_ENTRE_S = 10;
const IMAGE_MS = 10_000;
/* Un generique s'ouvre souvent sur un fondu au noir : on avance jusqu'a une image claire. */
const ESSAIS_S = [1, 2.5, 4.5];
const NOIR = 14;
const LARGEUR = 320;
const GARDEES = 40;

/** Images deja prises, par video et par instant : changer de lecteur et revenir ne coute rien. */
const IMAGES = new Map<string, string>();
const cleImage = (src: string, t: number) => `${src}|${Math.round(t)}`;

function range(cle: string, url: string) {
  IMAGES.set(cle, url);
  while (IMAGES.size > GARDEES) {
    const [vieille, u] = IMAGES.entries().next().value as [string, string];
    IMAGES.delete(vieille);
    URL.revokeObjectURL(u);
  }
}

const dors = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Secondes deja chargees devant la lecture ; Infinity si la fin est chargee. */
function avance(v: HTMLVideoElement): number {
  const { buffered: b, currentTime: t, duration: d } = v;
  for (let i = 0; i < b.length; i++) {
    if (b.start(i) > t + 0.5 || b.end(i) < t) continue;
    return b.end(i) >= d - 1 ? Infinity : b.end(i) - t;
  }
  return 0;
}

async function attendReserve(lecture: () => HTMLVideoElement | null, s: number, signal: AbortSignal) {
  while (!signal.aborted) {
    const v = lecture();
    if (v && !v.seeking && avance(v) >= s) return;
    await dors(400);
  }
}

/** Place la video cachee sur `t` et attend que l'image soit la. */
async function place(v: HTMLVideoElement, t: number, signal: AbortSignal): Promise<boolean> {
  v.currentTime = t;
  const fin = Date.now() + IMAGE_MS;
  let vu = 0;
  while (!signal.aborted && !v.error && Date.now() < fin) {
    await dors(60);
    // `readyState` dit « decodable », pas « peinte » : un tour de plus.
    if (v.readyState >= 2 && !v.seeking && v.videoWidth && Math.abs(v.currentTime - t) < 1 && vu++) return true;
  }
  return false;
}

function dessine(v: HTMLVideoElement): { toile: HTMLCanvasElement; lumiere: number } | null {
  try {
    const toile = document.createElement("canvas");
    toile.width = LARGEUR;
    toile.height = Math.round((LARGEUR * v.videoHeight) / v.videoWidth);
    const c = toile.getContext("2d", { willReadFrequently: true })!;
    c.imageSmoothingQuality = "high";
    c.drawImage(v, 0, 0, toile.width, toile.height);
    const d = c.getImageData(0, 0, toile.width, toile.height).data;
    let somme = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 37, n++) somme += d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722;
    return { toile, lumiere: somme / n };
  } catch {
    return null; // pixels interdits de lecture
  }
}

async function ouvre(v: HTMLVideoElement, src: string, isM3U8: boolean, depart: number, echec: () => void) {
  v.muted = true;
  v.playsInline = true;
  v.crossOrigin = "anonymous";
  v.preload = "auto";
  if (!isM3U8) {
    v.src = src;
    return () => {
      v.removeAttribute("src");
      v.load();
    };
  }
  const m: any = await loadHlsLibrary();
  const Hls = m.default || m;
  if (!Hls?.isSupported?.()) return null;
  const hls = new Hls({
    startPosition: depart,
    startLevel: 0,
    testBandwidth: false,
    maxBufferLength: 1,
    maxMaxBufferLength: 1,
    backBufferLength: 0,
    startFragPrefetch: false,
    renderTextTracksNatively: false,
    fragLoadingMaxRetry: 1,
    fragLoadingRetryDelay: 1500,
  });
  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    // La plus petite qualite d'au moins 240 lignes : l'image fait 168 px de large.
    let choix = -1;
    hls.levels.forEach((l: any, i: number) => {
      if (l.height >= 240 && (choix < 0 || l.height < hls.levels[choix].height)) choix = i;
    });
    if (choix >= 0) hls.currentLevel = choix;
  });
  hls.on(Hls.Events.ERROR, (_: unknown, d: any) => {
    // Un refus de l'hote (429, coupure) : on n'insiste pas, la lecture en paierait le prix.
    if (d?.fatal || d?.response?.code === 429 || d?.response?.code === 403) echec();
  });
  hls.loadSource(src);
  hls.attachMedia(v);
  return () => hls.destroy();
}

/** Les images des chapitres qui commencent a `debuts`, dans l'ordre, ou null s'il en manque une. */
export async function imagesChapitres(o: {
  src: string;
  isM3U8: boolean;
  debuts: number[];
  duree: number;
  /** La video regardee : c'est elle qu'on menage. */
  lecture: () => HTMLVideoElement | null;
  signal: AbortSignal;
}): Promise<string[] | null> {
  const { src, debuts, duree } = o;
  const prises = () => debuts.map((t) => IMAGES.get(cleImage(src, t)));
  const manquent = debuts.filter((t) => !IMAGES.has(cleImage(src, t)));
  if (manquent.length) {
    await attendReserve(o.lecture, RESERVE_S, o.signal);
    if (o.signal.aborted) return null;
    const arret = new AbortController();
    const coupe = () => arret.abort();
    o.signal.addEventListener("abort", coupe);
    const v = document.createElement("video");
    let ferme: (() => void) | null = null;
    try {
      ferme = await ouvre(v, src, o.isM3U8, manquent[0] + ESSAIS_S[0], coupe);
      if (!ferme) return null;
      for (const debut of manquent) {
        const fin = debuts.find((t) => t > debut) ?? duree;
        let meilleure: { toile: HTMLCanvasElement; lumiere: number } | null = null;
        for (const [i, plus] of ESSAIS_S.entries()) {
          if (i && debut + plus > fin - 0.5) break;
          await attendReserve(o.lecture, RESERVE_ENTRE_S, arret.signal);
          if (!(await place(v, Math.min(debut + plus, duree - 0.5), arret.signal))) break;
          const image = dessine(v);
          if (image && (!meilleure || image.lumiere > meilleure.lumiere)) meilleure = image;
          if (!image || image.lumiere > NOIR) break;
        }
        if (!meilleure || arret.signal.aborted) return null;
        const blob = await new Promise<Blob | null>((r) => meilleure!.toile.toBlob(r, "image/jpeg", 0.85));
        if (!blob) return null;
        range(cleImage(src, debut), URL.createObjectURL(blob));
      }
    } catch {
      return null;
    } finally {
      o.signal.removeEventListener("abort", coupe);
      ferme?.();
    }
  }
  const urls = prises();
  return !o.signal.aborted && urls.every(Boolean) ? (urls as string[]) : null;
}
