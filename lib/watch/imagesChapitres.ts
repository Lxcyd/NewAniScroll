/**
 * Une image par chapitre, prise dans la video, pour le menu Chapitres des lecteurs qui
 * n'ont pas de planche (tous sauf AniZone, cf. StoryboardLayout). Luc, 29/12/2026.
 *
 *   - LA LECTURE PASSE AVANT. Rien ne part tant que la video n'a pas RESERVE_S d'avance,
 *     et on attend encore entre deux images si elle en perd.
 *   - LE DEBUT DU MORCEAU SEULEMENT. Un morceau de video pese 4 a 10 Mo pour 10 s ; pris en
 *     entier (premiere version), il disputait le debit a la lecture : 10 a 32 s d'attente,
 *     et rien du tout sur Frembed. On coupe le telechargement des que l'image y est. La
 *     liste des morceaux est celle que le lecteur a deja : aucune requete de plus.
 *   - TOUTES LES IMAGES OU AUCUNE. Une qui manque, et le menu reste en texte : jamais de
 *     case vide, jamais d'images qui arrivent une a une.
 */
import { loadHlsLibrary } from "@/lib/watch/playerCode";

const RESERVE_S = 10;
const RESERVE_ENTRE_S = 6;
const IMAGE_MS = 4000;
const RESEAU_MS = 15_000;
/* Un hote repond parfois tres lentement a froid (Megaplay) : une image ratee est redemandee
   apres une pause, deux fois, avant de laisser le menu en texte. */
const REPRISES_MS = [3000, 8000];
/* 2 s apres le debut : a 1 s, on voyait encore la derniere image du chapitre d'avant (Black
   Torch ep. 5). Un generique s'ouvre souvent sur du noir : on avance jusqu'a une image claire. */
const ESSAIS_S = [2, 3.5, 5.5];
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

type Morceau = {
  url: string; start: number; duration: number; sn: number | "initSegment"; encrypted?: boolean;
  byteRangeStartOffset?: number; byteRangeEndOffset?: number;
  decryptdata?: { method: string; uri: string; iv: Uint8Array | null } | null;
  initSegment?: Morceau | null;
};

/** Les morceaux de l'episode, tels que le lecteur (hls.js) les connait deja. */
function morceaux(hls: any): { liste: Morceau[]; debit: number } | null {
  const n = [hls?.currentLevel, hls?.loadLevel].find((i) => i >= 0 && hls.levels?.[i]?.details);
  const niveau = n == null ? null : hls.levels[n];
  const liste = niveau?.details?.fragments as Morceau[] | undefined;
  if (!liste?.length) return null;
  // Le debit reel des morceaux deja charges ; a defaut celui de la liste, a defaut 8 Mbit/s.
  const lus = (liste as any[]).filter((f) => f.stats?.total > 0 && f.duration);
  const reel = lus.reduce((s, f) => s + f.stats.total, 0) / (lus.reduce((s, f) => s + f.duration, 0) || 1);
  return { liste, debit: Math.max(reel, (niveau.bitrate || 0) / 8) || 1e6 };
}

/** Les `octets` premiers octets d'un morceau (tout, si `octets` vaut Infinity). */
async function lis(m: Morceau, octets: number, signal: AbortSignal): Promise<Blob | null> {
  const coupe = new AbortController();
  const arrete = () => coupe.abort();
  signal.addEventListener("abort", arrete);
  const garde = setTimeout(arrete, RESEAU_MS);
  try {
    const de = m.byteRangeStartOffset, a = m.byteRangeEndOffset;
    const r = await fetch(m.url, {
      signal: coupe.signal,
      credentials: "omit",
      ...(a ? { headers: { Range: `bytes=${de || 0}-${a - 1}` } } : null),
    });
    if (!r.ok || !r.body) return null;
    const lecteur = r.body.getReader();
    const parts: BlobPart[] = [];
    let recu = 0;
    while (recu < octets) {
      const { done, value } = await lecteur.read();
      if (done) break;
      parts.push(value as BlobPart);
      recu += value.length;
    }
    return recu ? new Blob(parts) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(garde);
    signal.removeEventListener("abort", arrete);
    arrete(); // le reste du morceau n'est pas telecharge
  }
}

/* Un seul decodage a la fois : deux, en plus de la lecture, l'ont fait sauter sur une machine
   sans carte graphique, avec 28 s d'avance chargees (30/12/2026). */
let decodage: Promise<unknown> = Promise.resolve();
function chacunSonTour<T>(f: () => Promise<T>): Promise<T> {
  const tour = decodage.then(f, f);
  decodage = tour.catch(() => {});
  return tour;
}

/** L'image a `t` secondes du debut du morceau `m`, lu par une video cachee. */
async function imageDe(Hls: any, m: Morceau, t: number, debit: number, signal: AbortSignal) {
  // Chiffre : un morceau coupe ne se dechiffre pas.
  const chiffre = !!m.encrypted && m.decryptdata?.method === "AES-128";
  if (m.encrypted && !chiffre) return null;
  const [corps, tete] = await Promise.all([
    lis(m, chiffre ? Infinity : Math.max(600_000, debit * (t + 0.7)), signal),
    m.initSegment?.url ? lis(m.initSegment, Infinity, signal) : null,
  ]);
  if (!corps || (m.initSegment?.url && !tete)) return null;
  return chacunSonTour(() => (signal.aborted ? Promise.resolve(null) : decode(Hls, m, t, corps, tete, chiffre, signal)));
}

async function decode(Hls: any, m: Morceau, t: number, corps: Blob, tete: Blob | null, chiffre: boolean, signal: AbortSignal) {
  const urls: string[] = [];
  const url = (b: Blob) => (urls.push(URL.createObjectURL(b)), urls[urls.length - 1]);
  const iv = m.decryptdata?.iv && Array.from(m.decryptdata.iv, (o) => o.toString(16).padStart(2, "0")).join("");
  const liste = [
    "#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-PLAYLIST-TYPE:VOD", `#EXT-X-TARGETDURATION:${Math.ceil(m.duration)}`,
    ...(chiffre ? [`#EXT-X-KEY:METHOD=AES-128,URI="${m.decryptdata!.uri}"${iv ? `,IV=0x${iv}` : ""}`] : []),
    ...(tete ? [`#EXT-X-MAP:URI="${url(tete)}"`] : []),
    `#EXTINF:${m.duration.toFixed(3)},`, url(corps), "#EXT-X-ENDLIST", "",
  ].join("\n");
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const hls = new Hls({ startPosition: t, renderTextTracksNatively: false, enableWorker: false });
  try {
    hls.loadSource(url(new Blob([liste], { type: "application/vnd.apple.mpegurl" })));
    hls.attachMedia(v);
    return (await place(v, t, signal)) ? dessine(v) : null;
  } finally {
    hls.destroy();
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/** Ou prendre l'image d'un chapitre : le morceau, et l'instant dans ce morceau. */
export function vise(liste: Morceau[], debut: number, plus: number, fin: number): { m: Morceau; t: number } | null {
  const t = Math.min(debut + plus, fin - 0.3);
  const i = liste.findIndex((f) => t >= f.start && t < f.start + f.duration);
  if (i < 0) return null;
  const dans = t - liste[i].start;
  // L'image est loin dans son morceau et le suivant commence tout de suite : son debut suffit.
  const suivant = liste[i + 1];
  if (dans > 3 && suivant && suivant.start <= debut + plus + 4 && suivant.start < fin - 1) return { m: suivant, t: 0.2 };
  return { m: liste[i], t: Math.max(0.2, dans) };
}

/** Les images des chapitres qui commencent a `debuts`, dans l'ordre, ou null s'il en manque une. */
export async function imagesChapitres(o: {
  src: string;
  debuts: number[];
  duree: number;
  /** La video regardee, et son moteur hls.js : c'est elle qu'on menage. */
  lecture: () => HTMLVideoElement | null;
  moteur: () => any;
  signal: AbortSignal;
}): Promise<string[] | null> {
  const { src, debuts, duree, signal } = o;
  const manquent = debuts.filter((t) => !IMAGES.has(cleImage(src, t)));
  if (manquent.length) {
    await attendReserve(o.lecture, RESERVE_S, signal);
    const m: any = signal.aborted ? null : await loadHlsLibrary().catch(() => null);
    const Hls = m?.default || m;
    if (!Hls?.isSupported?.()) return null;
    const prend = async (debut: number): Promise<boolean> => {
      const fin = debuts.find((t) => t > debut) ?? duree;
      let meilleure: { toile: HTMLCanvasElement; lumiere: number } | null = null;
      for (const [i, plus] of ESSAIS_S.entries()) {
        if (i && debut + plus > fin - 0.5) break;
        await attendReserve(o.lecture, RESERVE_ENTRE_S, signal);
        const video = signal.aborted ? null : morceaux(o.moteur());
        const ou = video && vise(video.liste, debut, plus, fin);
        if (!ou) break;
        const image = await imageDe(Hls, ou.m, ou.t, video.debit, signal);
        if (image && (!meilleure || image.lumiere > meilleure.lumiere)) meilleure = image;
        // Image claire, ou rien recu (repris plus tard, cf. REPRISES_MS).
        if (!image || image.lumiere > NOIR) break;
      }
      if (!meilleure || signal.aborted) return false;
      const blob = await new Promise<Blob | null>((r) => meilleure!.toile.toBlob(r, "image/jpeg", 0.85));
      if (!blob) return false;
      range(cleImage(src, debut), URL.createObjectURL(blob));
      return true;
    };
    const insiste = async (debut: number) => {
      if (await prend(debut)) return true;
      for (const pause of REPRISES_MS) {
        await dors(pause);
        if (signal.aborted) return false;
        if (await prend(debut)) return true;
      }
      return false;
    };
    // Deux a la fois ; si l'une manque pour de bon on s'arrete, il n'y aura pas d'images.
    let rate = false;
    const file = [...manquent];
    const suite = async () => {
      for (let t = file.shift(); t != null && !rate; t = file.shift()) if (!(await insiste(t))) rate = true;
    };
    await Promise.all([suite(), suite()]);
    if (rate) return null;
  }
  const urls = debuts.map((t) => IMAGES.get(cleImage(src, t)));
  return !signal.aborted && urls.every(Boolean) ? (urls as string[]) : null;
}
