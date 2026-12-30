/**
 * Une image par chapitre, prise dans la video, pour le menu Chapitres des lecteurs qui
 * n'ont pas de planche (tous sauf AniZone, cf. StoryboardLayout). Luc, 29 et 30/12/2026.
 *
 *   - LA LECTURE PASSE AVANT TOUT. Rien ne part tant que la video n'a pas RESERVE_S
 *     d'avance ; tout telechargement en cours est coupe si elle descend sous PLANCHER_S ou
 *     si elle attend ; un seul decodage a la fois, au repos du navigateur.
 *   - PEU D'OCTETS. La plus petite qualite nette que le lecteur connait, et seulement le
 *     debut du morceau, jusqu'a l'image voulue. Un morceau 1080p entier pese 4 a 10 Mo : pris
 *     en entier (premiere version), il disputait le debit a la lecture.
 *   - L'IMAGE EXACTE. On regarde les images autour du debut et on garde la premiere du
 *     nouveau plan (choisitImage), pas une image a un instant fixe.
 *   - TOUTES LES IMAGES OU AUCUNE. Une qui manque, et le menu reste en texte : jamais de
 *     case vide, jamais d'images qui arrivent une a une.
 *   - GARDEES SUR L'APPAREIL (Cache API) : rouvrir un episode ne redemande rien.
 */
import { coupeMp4, enteteMuet, heureMp4, heureTs } from "@/lib/watch/coupeMp4";
import { loadHlsLibrary } from "@/lib/watch/playerCode";

const RESERVE_S = 10;
const PLANCHER_S = 5;
const DECODE_MS = 3000;
const RESEAU_MS = 15_000;
/* Un hote repond parfois tres lentement a froid (Megaplay) : une image ratee est redemandee
   apres une pause, deux fois, avec plus de donnees, avant de laisser le menu en texte. */
const REPRISES = [
  { pause: 0, part: 1 },
  { pause: 3000, part: 3 },
  { pause: 8000, part: Infinity },
];
/* Au-dela, l'image exacte coute trop : on prend celle du morceau suivant. Un hote qui n'a que
   du 1080p a 8 Mbit/s demandait 17 a 25 Mo pour 5 images (Frembed, 30/12/2026). */
const POIDS_MAX = 1_500_000;
const PARALLELES = 3;
/* Machine a la peine (la lecture attend ou saute des images pendant qu'on travaille) : tout
   s'arrete PAUSE_MS, et a la deuxieme fois on renonce. Sur un PC sature, insister 19 s a
   coute 3 coupures a la lecture (dev, 30/12/2026). */
const PEINES_MAX = 2;
const PAUSE_MS = 5000;
const LIGNES_MIN = 360;
const LARGEUR = 320;

/** Ce qu'on regarde autour du debut d'un chapitre. */
const AVANT_S = 0.4;
const APRES_S = 1.8;
/** Tout est noir ou blanc (carton, long fondu) : on regarde plus loin, et on garde ce qu'il y a. */
const APRES_LOIN_S = 6;
const VITESSE = 4;

const dors = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ── Les images gardees ──────────────────────────────────────────────────── */

const MAGASIN = "as-chapitres-2";
const PERIME = "as-chapitres-1"; // images blanches et fondus (30/12/2026)
const GARDEES = 240; // 60 episodes
const MEMOIRE = new Map<string, string>();
const adresse = (cle: string, t: number) => `/__as/chapitres/${encodeURIComponent(cle)}/${Math.round(t * 10)}`;

function enMemoire(a: string, b: Blob): string {
  const u = URL.createObjectURL(b);
  MEMOIRE.set(a, u);
  while (MEMOIRE.size > 40) {
    const [vieille, url] = MEMOIRE.entries().next().value as [string, string];
    MEMOIRE.delete(vieille);
    URL.revokeObjectURL(url);
  }
  return u;
}

async function relis(adresses: string[]): Promise<void> {
  if (adresses.every((a) => MEMOIRE.has(a))) return;
  try {
    void caches.delete(PERIME);
    const c = await caches.open(MAGASIN);
    await Promise.all(adresses.map(async (a) => {
      const r = MEMOIRE.has(a) ? null : await c.match(a);
      if (r) enMemoire(a, await r.blob());
    }));
  } catch {
    /* stockage refuse : on les reprendra dans la video */
  }
}

async function garde(images: Map<string, Blob>): Promise<void> {
  try {
    const c = await caches.open(MAGASIN);
    for (const [a, b] of images) await c.put(a, new Response(b));
    const cles = await c.keys();
    for (const k of cles.slice(0, Math.max(0, cles.length - GARDEES))) await c.delete(k);
  } catch {
    /* plein ou refuse : la memoire de l'onglet suffit */
  }
}

/* ── Menager la lecture ──────────────────────────────────────────────────── */

/** Secondes deja chargees devant la lecture ; Infinity si la fin est chargee. */
function avance(v: HTMLVideoElement): number {
  const { buffered: b, currentTime: t, duration: d } = v;
  for (let i = 0; i < b.length; i++) {
    if (b.start(i) > t + 0.5 || b.end(i) < t) continue;
    return b.end(i) >= d - 1 ? Infinity : b.end(i) - t;
  }
  return 0;
}

const aLAise = (v: HTMLVideoElement | null, s: number) =>
  !!v && !v.seeking && avance(v) >= s && (v.paused || v.readyState >= 3);

async function attendReserve(lecture: () => HTMLVideoElement | null, signal: AbortSignal) {
  while (!signal.aborted && !aLAise(lecture(), RESERVE_S)) await dors(250);
}

/** Fait `f`, et le coupe des que la lecture n'est plus a l'aise. */
async function sousGarde<T>(
  lecture: () => HTMLVideoElement | null, signal: AbortSignal, f: (s: AbortSignal) => Promise<T | null>,
): Promise<{ r: T | null; coupe: boolean; peine: boolean }> {
  const arret = new AbortController();
  const stop = () => arret.abort();
  signal.addEventListener("abort", stop);
  let coupe = false, peine = false;
  const veille = setInterval(() => {
    const v = lecture();
    if (aLAise(v, PLANCHER_S)) return;
    coupe = true;
    // Elle attend alors que la suite est chargee : c'est la machine qui ne suit plus.
    if (v && !v.seeking && !v.paused && avance(v) >= PLANCHER_S) peine = true;
    stop();
  }, 200);
  // Un saut : la place est rendue tout de suite, sans attendre la prochaine verification.
  const video = lecture();
  const saut = () => ((coupe = true), stop());
  video?.addEventListener("seeking", saut);
  try {
    return { r: await f(arret.signal), coupe, peine };
  } finally {
    clearInterval(veille);
    video?.removeEventListener("seeking", saut);
    signal.removeEventListener("abort", stop);
  }
}

/**
 * La lecture saute-t-elle PLUS d'images que d'habitude ? Sans carte graphique elle en saute
 * deja la moitie toute seule (mesure sur dev, 30/12/2026) : on compare a l'etat d'avant.
 */
function suisPertes(lecture: () => HTMLVideoElement | null) {
  const lit = () => {
    const q = lecture()?.getVideoPlaybackQuality?.();
    return { p: q?.droppedVideoFrames ?? 0, n: q?.totalVideoFrames ?? 0 };
  };
  const debut = lit();
  const habituel = debut.n > 24 ? debut.p / debut.n : 0;
  let avant = debut;
  return () => {
    const q = lit(), n = q.n - avant.n, p = q.p - avant.p;
    if (n < 12) return false;
    avant = q;
    return p / n > habituel + 0.15;
  };
}

const repos = () =>
  new Promise<void>((r) => {
    const w = window as any;
    if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 2000 });
    else setTimeout(r, 30);
  });

/* Un seul decodage a la fois : deux, en plus de la lecture, l'ont fait sauter sur une machine
   sans carte graphique, avec 28 s d'avance chargees (30/12/2026). */
let decodage: Promise<unknown> = Promise.resolve();
function chacunSonTour<T>(f: () => Promise<T>): Promise<T> {
  const tour = decodage.then(f, f);
  decodage = tour.catch(() => {});
  return tour;
}

/* ── Ou est l'image ──────────────────────────────────────────────────────── */

export type Morceau = {
  url: string; start: number; duration: number; encrypted?: boolean;
  byteRangeStartOffset?: number; byteRangeEndOffset?: number;
  decryptdata?: { method: string; uri: string; iv: Uint8Array | null } | null;
  initSegment?: Morceau | null;
};
/** `leger` : petite qualite, on peut en preparer une pendant qu'une autre se decode. */
type Video = { liste: Morceau[]; debit: number; leger: boolean };
/** Lit la vraie heure d'un morceau dans ses premiers octets (secondes, depuis le debut de la video). */
type Horloge = (b: Uint8Array) => number | null;

/**
 * Les morceaux de l'episode dans la plus petite qualite nette. Celle de la lecture est deja
 * connue du lecteur (hls.js) ; une autre coute une petite liste, lue une fois.
 */
async function morceaux(Hls: any, hls: any, signal: AbortSignal): Promise<Video | null> {
  const niveaux: any[] = hls?.levels ?? [];
  const actuel = [hls?.currentLevel, hls?.loadLevel].find((i) => i >= 0 && niveaux[i]?.details);
  if (actuel == null) return null;
  const debitDe = (n: any) => {
    const lus = (n.details?.fragments ?? []).filter((f: any) => f.stats?.total > 0 && f.duration);
    const reel = lus.reduce((s: number, f: any) => s + f.stats.total, 0) / (lus.reduce((s: number, f: any) => s + f.duration, 0) || 1);
    return Math.max(reel, (n.bitrate || 0) / 8) || 1e6;
  };
  const ici = niveaux[actuel];
  const petit = niveaux
    .filter((n) => n.height >= LIGNES_MIN && n.height < ici.height && n.bitrate)
    .sort((a, b) => a.height - b.height || a.bitrate - b.bitrate)[0];
  const url = petit && (petit.uri || [petit.url].flat()[0]);
  if (petit?.details) return { liste: petit.details.fragments, debit: debitDe(petit), leger: true };
  if (url) {
    const lecteur = new Hls({ autoStartLoad: false, enableWorker: false });
    try {
      const details = await new Promise<any>((r) => {
        lecteur.on(Hls.Events.LEVEL_LOADED, (_: unknown, d: any) => r(d.details));
        lecteur.on(Hls.Events.ERROR, (_: unknown, d: any) => d?.fatal && r(null));
        signal.addEventListener("abort", () => r(null));
        setTimeout(() => r(null), 5000);
        lecteur.loadSource(url);
      });
      if (details?.fragments?.length) return { liste: details.fragments, debit: petit.bitrate / 8, leger: true };
    } finally {
      lecteur.destroy();
    }
  }
  return { liste: ici.details.fragments, debit: debitDe(ici), leger: ici.height > 0 && ici.height <= 576 };
}

/**
 * La liste remise a l'heure. La duree annoncee d'un morceau n'est qu'une promesse : Vidmoly dit
 * « 20 s » partout, et son morceau de 22:00 commence a 22:04,6 (30/12/2026). `reels` : ce qu'on
 * a lu dans les morceaux eux-memes.
 */
export function cale<M extends Morceau>(liste: M[], reels: Map<string, number>): M[] {
  if (!reels.size) return liste;
  const debuts = liste.map((f) => reels.get(f.url) ?? f.start);
  // `Object.create` : les champs d'un morceau hls.js sont des accesseurs, une copie les perdrait.
  return liste.map((f, i) => Object.create(f, {
    start: { value: debuts[i] },
    duration: { value: i + 1 < liste.length ? debuts[i + 1] - debuts[i] : f.start + f.duration - debuts[i] },
  }));
}

/** Le morceau ou regarder, et la fenetre a y regarder (en secondes depuis son debut). */
export type Vise = {
  m: Morceau; de: number; a: number; debut: number;
  /** Ne lire le morceau qu'a partir de cette part (0 a 1). */
  depuis?: number;
};
export function vise(liste: Morceau[], debut: number, fin: number, apres = APRES_S, leger = false): Vise | null {
  let i = liste.findIndex((f) => debut >= f.start && debut < f.start + f.duration);
  if (i < 0) return null;
  // Le morceau suivant commence tout de suite : son debut suffit, sans lire celui-ci en entier.
  // En petite qualite ce serait une economie de rien : on veut l'image exacte.
  const suivant = liste[i + 1];
  if (suivant && debut - liste[i].start > 1 && suivant.start - debut <= (leger ? 0.3 : 1.5) && suivant.start < fin - 1) i++;
  const m = liste[i];
  const la = debut - m.start;
  const de = Math.max(0, la - AVANT_S);
  const a = Math.min(m.duration - 0.05, Math.max(la, 0) + apres, fin - m.start - 0.1);
  return { m, de, a: Math.max(a, de + 0.1), debut: la };
}

/**
 * La meme chose a petit prix : la toute premiere image d'un morceau qui commence dans le
 * chapitre, a `rang` morceaux de son debut. Il n'y en a pas (dernier chapitre, court) : la fin
 * du morceau ou il commence. null : pas de place aussi loin.
 */
export function viseLeger(liste: Morceau[], debut: number, fin: number, rang = 0): Vise | null {
  const i = liste.findIndex((f) => f.start >= debut - 0.05);
  const m = i < 0 ? undefined : liste[i + rang];
  if (m && m.start < fin - 1) return { m, de: 0, a: Math.min(0.3, m.duration), debut: 0 };
  const la = rang ? undefined : liste.find((f) => debut >= f.start && debut < f.start + f.duration);
  if (!la) return null;
  const de = debut - la.start, reste = Math.min(la.duration, fin - la.start) - de;
  return { m: la, de: 0, a: 0.3, debut: 0, depuis: (de + 0.3 * reste) / la.duration };
}

const poids = (o: Vise, debit: number) => Math.max(250_000, 1.2 * debit * (o.a + 0.5));

/* ── Laquelle garder ─────────────────────────────────────────────────────── */

/** Une image vue : son instant, et sa miniature en gris. */
export type Vue = { t: number; gris: ArrayLike<number> };

const ecart = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
};
const GL = 32, GH = 18;
/** Ce qui se voit dans l'image : presque nul sur du noir, du blanc, un fondu. Sans les bandes
    noires du format cinema : elles faisaient passer un ecran blanc pour une image pleine. */
const relief = (g: ArrayLike<number>) => {
  const noire = (y: number) => {
    for (let x = 0; x < GL; x++) if (g[y * GL + x] > 24) return false;
    return true;
  };
  let haut = 0, bas = GH;
  while (haut < bas && noire(haut)) haut++;
  while (bas > haut && noire(bas - 1)) bas--;
  // La ligne qui touche une bande est un melange des deux.
  if (haut) haut++;
  if (bas < GH) bas--;
  const n = (bas - haut) * GL;
  if (n <= 0) return 0;
  let m = 0, v = 0;
  for (let i = haut * GL; i < bas * GL; i++) m += g[i];
  m /= n;
  for (let i = haut * GL; i < bas * GL; i++) v += (g[i] - m) ** 2;
  return Math.sqrt(v / n);
};
const COUPE = 16;
const VISIBLE = 6;

/**
 * La premiere image du chapitre : celle qui suit le changement de plan le plus proche de son
 * debut (a 0,4 s avant et 1 s apres), une fois un eventuel fondu termine. Rend l'indice, ou
 * -1 si tout est vide.
 */
export function choisitImage(vues: Vue[], debut: number): number {
  if (!vues.length) return -1;
  const sauts = vues.map((v, i) => (i ? ecart(v.gris, vues[i - 1].gris) : 0));
  // Un fondu rapide change beaucoup a chaque image : une vraie coupe tranche avec ses voisines.
  const coupes = sauts.flatMap((s, i) => (s >= COUPE && s >= 2 * Math.max(sauts[i - 1] ?? 0, sauts[i + 1] ?? 0) ? [i] : []));
  const pres = coupes
    .filter((i) => vues[i].t >= debut - AVANT_S && vues[i].t <= debut + 1)
    .sort((a, b) => Math.abs(vues[a].t - debut) - Math.abs(vues[b].t - debut))[0];
  const depart = pres ?? Math.max(0, vues.findIndex((v) => v.t >= debut));
  // Le plan ou l'on est, jusqu'au changement suivant ; vide (noir, blanc), on passe au suivant.
  for (let de = depart; de < vues.length; ) {
    const suivante = coupes.find((i) => i > de) ?? vues.length;
    const reliefs = vues.slice(de, suivante).map((v) => relief(v.gris));
    const plein = Math.max(...reliefs);
    if (plein >= VISIBLE) return de + reliefs.findIndex((r) => r >= plein * 0.8);
    de = suivante;
  }
  return -1;
}

/** A-t-on vu assez pour que la suite ne change plus le choix ? Le reste n'est pas decode. */
export function assezVu(vues: Vue[], debut: number): boolean {
  const t = vues[vues.length - 1]?.t ?? -1;
  if (t < debut + 0.45) return false;
  const i = choisitImage(vues, debut);
  if (i < 0 || t < vues[i].t + 0.4) return false;
  // Une coupe a plus de 0,45 s du debut ne compte que s'il n'y en a pas de plus proche.
  const nette = i > 0 && Math.abs(vues[i].t - debut) <= 0.45 && ecart(vues[i].gris, vues[i - 1].gris) >= COUPE;
  return nette || t >= debut + 1.05;
}

/* ── La prendre ──────────────────────────────────────────────────────────── */

/** De quoi trouver la premiere heure ecrite dans un morceau. */
const TETE = 16_384;
const ENTETES = new Map<string, Promise<Blob | null>>();

/** Les `octets` premiers octets d'un morceau (tout, si `octets` vaut Infinity). */
async function lis(m: Morceau, octets: number, signal: AbortSignal, depuis = 0,
  /** Voit les premiers octets, et dit combien en lire (0 : ce n'est pas le bon morceau). */
  tete?: (b: Uint8Array) => number): Promise<{ b: Blob; total: number } | null> {
  const coupe = new AbortController();
  const arrete = () => coupe.abort();
  signal.addEventListener("abort", arrete);
  const garde = setTimeout(arrete, RESEAU_MS);
  try {
    const de = m.byteRangeStartOffset, a = m.byteRangeEndOffset;
    const r = await fetch(m.url, {
      signal: coupe.signal,
      credentials: "omit",
      priority: "low",
      ...(a || depuis ? { headers: { Range: `bytes=${(de || 0) + depuis}-${a ? a - 1 : ""}` } } : null),
    } as RequestInit);
    if (!r.ok || !r.body || (depuis && r.status !== 206)) return null;
    const lecteur = r.body.getReader();
    const parts: BlobPart[] = [];
    let recu = 0;
    while (recu < octets) {
      const { done, value } = await lecteur.read();
      if (done) break;
      parts.push(value as BlobPart);
      recu += value.length;
      if (tete && (recu >= TETE || recu >= octets)) {
        octets = tete(new Uint8Array(await new Blob(parts).arrayBuffer()));
        tete = undefined;
      }
    }
    return recu ? { b: new Blob(parts), total: Number(r.headers.get("content-length")) || recu } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(garde);
    signal.removeEventListener("abort", arrete);
    arrete(); // le reste du morceau n'est pas telecharge
  }
}

/** Le debut d'un morceau MPEG-TS (sa table) suivi de ce qui vient apres `part` : le lecteur
    reprend a l'image cle suivante. */
async function lisLaFin(m: Morceau, part: number, octets: number, signal: AbortSignal): Promise<Blob | null> {
  const table = await lis(m, 188 * 20, signal);
  if (!table || new Uint8Array(await table.b.slice(0, 1).arrayBuffer())[0] !== 0x47) return null;
  const suite = await lis(m, octets, signal, Math.floor((table.total * part) / 188) * 188);
  return suite && new Blob([table.b.slice(0, 188 * 20), suite.b]);
}

/** L'en-tete commun aux morceaux (fMP4), lu une fois. */
function entete(m: Morceau, signal: AbortSignal): Promise<Blob | null> {
  const cle = `${m.url}|${m.byteRangeStartOffset ?? 0}`;
  let p = ENTETES.get(cle);
  if (!p) {
    p = lis(m, Infinity, signal).then((x) => (x || ENTETES.delete(cle), x?.b ?? null));
    if (ENTETES.size > 8) ENTETES.clear();
    ENTETES.set(cle, p);
  }
  return p;
}

/** "vide" : rien a voir dans ces images-la ; "court" : le debut du morceau ne se lit pas seul. */
type Prise = Blob | "vide" | "court" | "ailleurs" | null;

/** L'horloge de la video : l'heure ecrite dans un morceau, moins celle du tout premier. */
async function horloge(premier: Morceau, signal: AbortSignal): Promise<Horloge | null> {
  const [debut, tete] = await Promise.all([lis(premier, TETE, signal), premier.initSegment?.url ? entete(premier.initSegment, signal) : null]);
  if (!debut) return null;
  let brute: Horloge = heureTs;
  if (premier.initSegment?.url) {
    const init = tete && enteteMuet(new Uint8Array(await tete.arrayBuffer()));
    if (!init?.echelle) return null;
    brute = (b) => { const h = heureMp4(b, init.piste); return h == null ? null : h / init.echelle; };
  }
  const zero = brute(new Uint8Array(await debut.b.arrayBuffer()));
  return zero == null ? null : (b) => { const h = brute(b); return h == null ? null : h - zero; };
}

async function prend(Hls: any, w: Worker, o: Vise, video: Video, part: number, faute: boolean, signal: AbortSignal,
  /** Le vrai depart du morceau est lu : que regarder, maintenant ? */
  recale: (b: Uint8Array) => Vise | null): Promise<Prise> {
  const { m } = o;
  // Chiffre : un morceau coupe ne se dechiffre pas.
  const chiffre = !!m.encrypted && m.decryptdata?.method === "AES-128";
  if (m.encrypted && !chiffre) return null;
  const octets = chiffre ? Infinity : part * poids(o, video.debit);
  let ailleurs = false;
  const tete1 = (b: Uint8Array) => {
    const n = recale(b);
    if (!n || n.m.url !== m.url || n.depuis) return (ailleurs = !!n), n ? 0 : octets;
    o = n;
    return octets === Infinity ? octets : part * poids(o, video.debit);
  };
  const [lu, commun] = await Promise.all([
    o.depuis && octets < Infinity
      ? lisLaFin(m, o.depuis, octets, signal)
      : lis(m, octets, signal, 0, chiffre ? undefined : tete1).then((x) => x?.b ?? null),
    m.initSegment?.url ? entete(m.initSegment, signal) : null,
  ]);
  if (ailleurs) return "ailleurs";
  if (!lu && o.depuis && !signal.aborted) return "court"; // pas de lecture partielle ici
  if (!lu || (m.initSegment?.url && !commun)) return null;
  let corps = lu, tete = commun;
  if (tete && octets < Infinity) {
    const muet = enteteMuet(new Uint8Array(await tete.arrayBuffer()));
    const court = muet && coupeMp4(new Uint8Array(await corps.arrayBuffer()), muet.piste);
    if (court) [corps, tete] = [new Blob([court as BlobPart]), new Blob([muet.init as BlobPart])];
  }
  const f = async (tour: <T>(g: () => Promise<T>) => Promise<T>) => {
    await repos();
    return signal.aborted ? null : decode(Hls, w, o, corps, tete, chiffre, faute, signal, tour);
  };
  // Petite qualite : la video se prepare pendant que la precedente se decode.
  return video.leger ? f(chacunSonTour) : chacunSonTour(() => f((g) => g()));
}

async function decode(Hls: any, w: Worker, o: Vise, corps: Blob, tete: Blob | null, chiffre: boolean, faute: boolean, signal: AbortSignal,
  tour: <T>(g: () => Promise<T>) => Promise<T>): Promise<Prise> {
  const { m, de, a } = o;
  const urls: string[] = [];
  const url = (b: Blob) => (urls.push(URL.createObjectURL(b)), urls[urls.length - 1]);
  const iv = m.decryptdata?.iv && Array.from(m.decryptdata.iv, (x) => x.toString(16).padStart(2, "0")).join("");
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
  const depart = Math.max(0.1, de);
  const hls = new Hls({ startPosition: depart, renderTextTracksNatively: false });
  try {
    hls.loadSource(url(new Blob([liste], { type: "application/vnd.apple.mpegurl" })));
    hls.attachMedia(v);
    // L'atelier ne garde que les images d'un chapitre : choisir et compresser font partie du tour.
    return await tour(async () => {
      const vues = await regarde(v, w, depart, a, o.debut, signal);
      if (signal.aborted) return null;
      if (!vues.length) return "court";
      let i = choisitImage(vues, o.debut);
      if (i < 0 && !faute) return "vide";
      if (i < 0) i = vues.length - 1;
      return compresse(w, i);
    });
  } catch {
    return null; // video illisible
  } finally {
    v.pause();
    hls.destroy();
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/**
 * L'atelier : reduire une image 1080p, la lire et la compresser prenait 50 a 115 ms d'affilee
 * sur le fil de la page (30/12/2026). Tout se fait donc dans un fil a part ; la page ne fait
 * que lui passer les images de la video cachee, sans les copier.
 */
const ATELIER = `
let toiles = [];
const mini = new OffscreenCanvas(${GL}, ${GH});
const g = mini.getContext("2d", { willReadFrequently: true });
onmessage = async ({ data: m }) => {
  if (m.vide) { toiles = []; return; }
  if (m.garde != null) {
    const b = toiles[m.garde] ? await toiles[m.garde].convertToBlob({ type: "image/jpeg", quality: 0.86 }) : null;
    toiles = [];
    postMessage({ image: b });
    return;
  }
  try {
    const f = m.image, t = new OffscreenCanvas(m.l, m.h), c = t.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(f, 0, 0, m.l, m.h);
    f.close();
    g.drawImage(t, 0, 0, ${GL}, ${GH});
    const d = g.getImageData(0, 0, ${GL}, ${GH}).data, gris = new Uint8Array(${GL * GH});
    for (let i = 0; i < gris.length; i++) gris[i] = d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722;
    toiles.push(t);
    postMessage({ t: m.t, gris });
  } catch { postMessage({ t: m.t, gris: null }); }
};`;

type Atelier = { w: Worker; ferme: () => void };
function ouvreAtelier(): Atelier | null {
  // Sans ces deux outils (vieux navigateurs), pas d'images : jamais sur le fil de la page.
  if (typeof OffscreenCanvas === "undefined" || typeof (window as any).VideoFrame === "undefined") return null;
  try {
    const u = URL.createObjectURL(new Blob([ATELIER], { type: "text/javascript" }));
    const w = new Worker(u);
    return { w, ferme: () => (w.terminate(), URL.revokeObjectURL(u)) };
  } catch {
    return null;
  }
}

/** Joue la video cachee de `de` a `a`, en accelere, et rend les images vues. Un saut par
    image relirait chaque fois depuis l'image cle : bien plus cher. */
async function regarde(v: HTMLVideoElement, w: Worker, de: number, a: number, debut: number, signal: AbortSignal): Promise<Vue[]> {
  const vues: Vue[] = [];
  let enRoute = 0, illisible = false;
  w.postMessage({ vide: true });
  w.onmessage = ({ data }) => {
    enRoute--;
    if (data.gris) vues.push(data);
    else illisible = true; // pixels interdits de lecture
  };
  const limite = performance.now() + DECODE_MS;
  let lance = false, vuA = 0, dernier = -1;
  while (!signal.aborted && !v.error && !illisible && performance.now() < limite) {
    if (v.readyState >= 2 && !v.seeking && v.videoWidth && Math.abs(v.currentTime - de) < a - de + 1) {
      const t = v.currentTime;
      // Jamais plus de deux images en attente : l'atelier donne le rythme.
      if ((dernier < 0 || t - dernier >= 0.06) && enRoute < 2) {
        const image = new (window as any).VideoFrame(v, { timestamp: Math.round(t * 1e6) });
        enRoute++;
        w.postMessage({ image, t, l: LARGEUR, h: Math.round((LARGEUR * v.videoHeight) / v.videoWidth) }, [image]);
        dernier = t;
        vuA = performance.now();
      }
      if (t >= a || v.ended || assezVu(vues, debut)) break;
      if (!lance) {
        lance = true;
        v.playbackRate = VITESSE;
        void v.play().catch(() => {});
      }
    }
    // Le morceau est coupe : la video cachee s'arrete a la derniere image recue.
    if (lance && performance.now() - vuA > 400) break;
    await dors(12);
  }
  v.pause();
  while (enRoute > 0 && !signal.aborted && performance.now() < limite) await dors(8);
  return illisible ? [] : vues;
}

const compresse = (w: Worker, i: number) =>
  new Promise<Blob | null>((r) => {
    w.onmessage = ({ data }) => "image" in data && r(data.image);
    setTimeout(() => r(null), 2000);
    w.postMessage({ garde: i });
  });

/** Les images des chapitres qui commencent a `debuts`, dans l'ordre, ou null s'il en manque une. */
export async function imagesChapitres(o: {
  /** Anime, episode et lecteur : ce qui distingue une video d'une autre. */
  cle: string;
  debuts: number[];
  duree: number;
  /** La video regardee, et son moteur hls.js : c'est elle qu'on menage. */
  lecture: () => HTMLVideoElement | null;
  moteur: () => any;
  signal: AbortSignal;
}): Promise<string[] | null> {
  const { debuts, duree, lecture, signal } = o;
  const ou = debuts.map((t) => adresse(o.cle, t));
  await relis(ou);
  const manquent = debuts.filter((_, i) => !MEMOIRE.has(ou[i]));
  if (manquent.length) {
    await attendReserve(lecture, signal);
    const m: any = signal.aborted ? null : await loadHlsLibrary().catch(() => null);
    const Hls = m?.default || m;
    if (!Hls?.isSupported?.()) return null;
    const video = await morceaux(Hls, o.moteur(), signal);
    if (!video || signal.aborted) return null;
    const atelier = ouvreAtelier();
    if (!atelier) return null;
    const prises = new Map<string, Blob>();
    const souffre = suisPertes(lecture);
    const heure = await horloge(video.liste[0], signal);
    const reels = new Map<string, number>();
    // Si l'une manque pour de bon on s'arrete : il n'y aura pas d'images.
    let rate = false, peines = 0, repriseA = 0;
    const calme = async () => {
      while (!signal.aborted && !rate && performance.now() < repriseA) await dors(250);
      await attendReserve(lecture, signal);
    };
    const une = async (debut: number): Promise<boolean> => {
      const fin = debuts.find((t) => t > debut) ?? duree;
      let rang = 0, leger = false, faute = false, entier = false, elargi = false;
      const cible = () => {
        const l = cale(video.liste, reels);
        return leger ? viseLeger(l, debut, fin) : vise(l, debut, fin, elargi ? APRES_LOIN_S : APRES_S, video.leger);
      };
      let la = cible();
      if (!la) return false;
      // Deja lu par la lecture : il sort du cache, son poids ne compte pas.
      const v = lecture();
      const gratuit = !!v && la.m.start >= v.currentTime - 60 && la.m.start + la.m.duration <= v.currentTime + avance(v);
      if (!gratuit && poids(la, video.debit) > POIDS_MAX) {
        leger = true;
        la = cible() ?? la;
      }
      const recale = (b: Uint8Array): Vise | null => {
        const { url } = la!.m, h = heure?.(b), annonce = video.liste.find((f) => f.url === url)?.start ?? 0;
        // Trop loin pour etre un arrondi : l'heure ecrite ne veut rien dire ici.
        if (h == null || Math.abs(h - annonce) > 30) return la;
        reels.set(url, h);
        // Un debut de morceau convient tant qu'il est dans le chapitre.
        if ((leger || rang) && !la!.depuis && h >= debut - 0.05 && h < fin - 1) return la;
        return (la = cible() ?? la);
      };
      for (let essai = 0, coupes = 0; essai < REPRISES.length && !signal.aborted && !rate; ) {
        await dors(REPRISES[essai].pause);
        await calme();
        if (rate) return false;
        const { r, coupe, peine } = await sousGarde(lecture, signal, (s) => prend(Hls, atelier.w, la!, video, entier ? Infinity : REPRISES[essai].part, faute, s, recale));
        // Les trois images en cours voient la meme peine : elle ne compte qu'une fois.
        if ((souffre() || peine) && performance.now() >= repriseA) {
          repriseA = performance.now() + PAUSE_MS;
          if (++peines >= PEINES_MAX) rate = true;
        }
        if (r === "ailleurs") continue;
        if (r === "court" && !entier) {
          entier = true;
          if (la.depuis) { // le morceau entier : autant viser juste
            leger = false;
            la = cible() ?? la;
          }
          continue;
        }
        if (r === "vide") {
          // D'abord plus loin dans ce morceau, puis au debut des deux suivants.
          const ici = la, l = cale(video.liste, reels);
          const apres = viseLeger(l, ici.m.start + ici.m.duration, fin);
          const large = leger || elargi ? null : vise(l, debut, fin, APRES_LOIN_S, video.leger);
          const loin = large && (gratuit || poids(large, video.debit) <= 2 * POIDS_MAX) ? large : rang++ < 2 && !apres?.depuis ? apres : null;
          entier = false;
          elargi = true;
          la = loin ?? la;
          faute = !loin;
          continue;
        }
        if (r && r !== "court") {
          const a = adresse(o.cle, debut);
          prises.set(a, r);
          enMemoire(a, r);
          return true;
        }
        // Coupe pour laisser passer la lecture : ce n'est pas un essai rate.
        if (!coupe || ++coupes > 5) essai++;
      }
      return false;
    };
    const file = [...manquent];
    const suite = async () => {
      for (let t = file.shift(); t != null && !rate; t = file.shift()) if (!(await une(t))) rate = true;
    };
    await Promise.all(Array.from({ length: PARALLELES }, suite)).finally(atelier.ferme);
    // Meme en renoncant : la prochaine ouverture n'aura que les autres a prendre.
    void garde(prises);
    if (rate || signal.aborted) return null;
  }
  const urls = ou.map((a) => MEMOIRE.get(a));
  return !signal.aborted && urls.every(Boolean) ? (urls as string[]) : null;
}
