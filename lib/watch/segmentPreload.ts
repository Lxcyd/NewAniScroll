/**
 * LE PREMIER SEGMENT VIDEO, TELECHARGE D'AVANCE ET SERVI DEPUIS LA MEMOIRE
 * (10/12/2026).
 *
 * Demande de Luc : au clic sur « Regarder », la video est prete, en qualite
 * maximale, sans ecran de chargement. Le dernier aller-retour qui restait entre
 * la page et la premiere image, c'etait le segment lui-meme : ~2 a 10 Mo en
 * 1080p (vmpx, 1,6 s mesurees le 27/11). La fiche le telecharge maintenant en
 * entier — LE segment que le lecteur demandera : meilleure variante, position
 * de reprise — et le lecteur le prend ici au lieu du reseau.
 *
 * Quand (decision de Luc, 10/12) : ordinateur des la fiche, mobile et economie
 * de donnees a l'intention seulement (doigt sur « Regarder »). Un seul episode,
 * un seul lecteur. Depuis le 12/12/2026 : ~10 s de video ET la piste son quand
 * elle est a part (frembed), et un segment par le Worker pour megaplay (cf.
 * `warmStream`, sourcePrefetch).
 *
 * Usage unique : le tampon est rendu a hls.js qui peut le transferer a son
 * worker (il devient alors inutilisable) ; il quitte la memoire a la prise.
 */

import { PROXY_BASE } from "./streamUrl";

const PEREMPTION_MS = 10 * 60_000;
/* La memoire d'un onglet n'est pas extensible : 60 Mo, les plus anciens sortent
   d'abord (la fiche courante, et un reste de la precedente). */
const MAX_OCTETS = 60e6;

type Entree = { buf: ArrayBuffer; at: number };
const magasin = new Map<string, Entree>();

/* Un telechargement en cours, lisible AU FIL DE L'EAU (11/12/2026) : sur
   mobile le segment part au toucher de « Regarder », et le lecteur attendait
   la fin des ~9 Mo avant la moindre image — 6,5 s mesurees en 4G (9 Mbit/s).
   Il recoit maintenant les octets deja arrives, puis les suivants. */
type Vol = {
  morceaux: Uint8Array[];
  recu: number;
  total: number;
  etat: "cours" | "ok" | "echec";
  /** Un lecteur a pris le flux : le segment n'ira pas en memoire. */
  pris: boolean;
  abonnes: Set<() => void>;
  p: Promise<boolean>;
  /** Vrai des les PREMIERS octets : le CDN sert ce segment. */
  debut: Promise<boolean>;
  /** Le debut seul est arrive ; la suite attend `reprendsSegments` (le clic). */
  enPause?: boolean;
  /** `sourceKey` de l'episode prepare : un clic ne relance que les siens. */
  groupe: string;
  ac: AbortController;
};
const enVol = new Map<string, Vol>();

/* LE DEBUT SEUL (15/12/2026, demande de Luc : « réduit un max la taille du
   segment récupéré en amont »). Un segment vmpx fait 2 a 10 Mo pour ~10 s ;
   l'image et les premieres secondes n'en demandent qu'une fraction. Avec
   `partiel`, la fiche ne prend que ces octets-la, et la SUITE du meme segment
   part au clic (`reprendsSegments`), lue au fil de l'eau derriere : le lecteur
   joue le debut pendant qu'elle arrive. Une fiche quittee sans clic n'a coute
   que le debut. */
const pauses = new Map<string, (go: boolean) => void>();
/** Octets par seconde de la variante prechauffee (annonce du master), pour
    tailler le debut des segments que la video cachee demande elle-meme. */
let octetsParS = 0;
export function noteDebit(bitsParS: number): void {
  if (bitsParS > 0) octetsParS = bitsParS / 8;
}
/** Secondes prises d'avance (Luc : « si 2 s suffisent »), une de marge. */
export const DEBUT_PARTIEL_S = 3;
/** Repris AVANT que le debut ait fini d'arriver : pas de pause, la suite enchaine. */
const dejaRepris = new Set<string>();

/** Demandes en ce moment au reseau par le LECTEUR lui-meme. Sur un clic rapide,
    il passait quelques ms avant la chaine, qui redemandait le meme segment a cote
    de lui : deux telechargements se partageaient le debit, la 1re image attendait
    jusqu'a 10 s (19/12/2026, reprise a 300 s). */
const chezLecteur = new Set<string>();

const relance = (k: string) => {
  const go = pauses.get(k);
  if (go) go(true);
  else if (enVol.has(k)) dejaRepris.add(k);
};
/** La suite d'un segment laisse au debut : un lecteur va le lire. */
export function reprendsSegments(url: string): void {
  relance(cle(url));
}
/** La suite de ceux de CET episode (`sourceKey`) : on va lire. Pas des autres :
    cliquer l'episode 9 faisait finir aussi le segment de l'episode 1 prepare par
    la fiche, 5 a 8 Mo pris a la video attendue (mesure du 19/12/2026). */
export function reprendsGroupe(groupe: string): void {
  for (const [k, v] of Array.from(enVol)) if (!v.groupe || v.groupe === groupe) relance(k);
}
/** L'intention est retombee (souris partie sans clic) : on arrete les siens. */
export function abandonneSegments(prefixe: string): void {
  for (const [k, v] of Array.from(enVol)) {
    if (!v.groupe.startsWith(prefixe)) continue;
    pauses.get(k)?.(false);
    v.ac.abort();
  }
}

/** La cle : l'adresse sans sa query. Un jeton tournant y vit souvent ; le
    fichier, lui, est le meme — une reextraction ne retelecharge pas 10 Mo. */
function cle(url: string): string {
  /* Par le Worker, l'adresse du fichier EST dans la query : on prend celle-la. */
  if (url.startsWith(PROXY_BASE)) {
    try {
      const cible = new URL(url).searchParams.get("url");
      if (cible) return `w:${cible.split("?")[0]}`;
    } catch {
      return url;
    }
  }
  const i = url.indexOf("?");
  return i < 0 ? url : url.slice(0, i);
}

function purge() {
  const now = Date.now();
  for (const [k, e] of magasin) if (now - e.at > PEREMPTION_MS) magasin.delete(k);
  let total = 0;
  for (const e of magasin.values()) total += e.buf.byteLength;
  for (const [k, e] of magasin) {
    if (total <= MAX_OCTETS || magasin.size <= 1) break;
    magasin.delete(k);
    total -= e.buf.byteLength;
  }
}

export function segmentEnMemoire(url: string): boolean {
  const e = magasin.get(cle(url));
  return !!e && Date.now() - e.at <= PEREMPTION_MS;
}

function colle(morceaux: Uint8Array[], n: number): ArrayBuffer {
  const out = new Uint8Array(n);
  let o = 0;
  for (const m of morceaux) {
    out.set(m, o);
    o += m.byteLength;
  }
  return out.buffer;
}

/**
 * Telecharge un segment ENTIER et le garde. `true` si le segment est (deja) la.
 * Le jugement est le meme que la sonde qu'il remplace : une reponse 200/206
 * dit que le CDN sert ses segments.
 */
export function prechargeSegment(
  url: string,
  init: RequestInit & { priority?: string } = {},
  /** Octets a prendre d'avance (0 = tout) ; la suite attend `reprendsSegments`. */
  partiel = 0,
  /** `sourceKey` de l'episode (cf. `reprendsGroupe`). */
  groupe = "",
): Promise<boolean> {
  if (typeof window === "undefined" || !url) return Promise.resolve(false);
  const k = cle(url);
  if (segmentEnMemoire(url) || chezLecteur.has(k)) return Promise.resolve(true);
  const deja = enVol.get(k);
  if (deja) {
    if (groupe) deja.groupe = groupe;
    return deja.p;
  }
  /* Sans le signal de la fiche : il l'annulait a chaque relance de son effet
     (8 Mo jetes puis retires, mesure le 10/12) et au clic, c'est-a-dire au
     moment precis ou le lecteur en a besoin. Un seul segment, CDN direct, rien
     au quota : on le laisse finir. */
  const { signal: _ignore, ...reste } = init as any;
  const ac = new AbortController();
  const sansSignal = { ...reste, signal: ac.signal };
  const vol: Vol = { groupe, ac, morceaux: [], recu: 0, total: 0, etat: "cours", pris: false, abonnes: new Set(), p: null as any, debut: null as any };
  let dit: (ok: boolean) => void = () => {};
  vol.debut = new Promise((r) => (dit = r));
  const signale = () => vol.abonnes.forEach((f) => f());
  /** Ajoute le corps d'une reponse, `saute` premiers octets exclus (un 200
      rendu a une demande de suite : le fichier entier, debut compris). */
  const lit = async (r: Response, saute = 0) => {
    const lecteur = r.body!.getReader();
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      let m = value;
      if (m && saute > 0) {
        const n = Math.min(saute, m.byteLength);
        saute -= n;
        m = m.subarray(n);
      }
      if (m?.byteLength) {
        vol.morceaux.push(m);
        vol.recu += m.byteLength;
        dit(true);
        signale();
      }
    }
  };
  const avecPlage = (plage: string) => ({ ...sansSignal, headers: { ...(sansSignal.headers || {}), Range: plage } });
  vol.p = fetch(url, partiel > 0 ? avecPlage(`bytes=0-${partiel - 1}`) : sansSignal)
    .then(async (r) => {
      if (!r.ok || !r.body) return false;
      /* Un 200 (plage ignoree) : le segment entier, comme avant. Un 206 : la
         taille totale serait dans Content-Range, mais le CDN ne l'expose pas en
         CORS (lu null : le debut passait pour le segment ENTIER, la lecture
         restait bloquee, 15/12/2026). Tout le debut demande recu = il en reste
         probablement ; sinon le segment etait plus court, il est complet. */
      const plage = r.status === 206 && partiel > 0;
      vol.total = plage ? 0 : Number(r.headers.get("content-length")) || 0;
      await lit(r);
      if (plage && vol.recu >= partiel) {
        /* Le debut est la : on attend le clic. Ce qui reste en lot chez un
           lecteur qui suit (la video cachee) lui est livre maintenant. */
        if (!dejaRepris.delete(k)) {
          vol.enPause = true;
          signale();
          const go = await new Promise<boolean>((res) => {
            pauses.set(k, res);
            setTimeout(() => res(false), PEREMPTION_MS);
          });
          pauses.delete(k);
          vol.enPause = false;
          if (!go) return false;
        }
        const r2 = await fetch(url, avecPlage(`bytes=${vol.recu}-`));
        // 416 : le segment faisait exactement la taille du debut, il est complet.
        if (r2.status !== 416) {
          if (!r2.ok || !r2.body) return false;
          await lit(r2, r2.status === 206 ? 0 : vol.recu);
        }
      }
      if (!vol.recu) return false;
      if (!vol.pris) {
        magasin.set(k, { buf: colle(vol.morceaux, vol.recu), at: Date.now() });
        purge();
      }
      return true;
    })
    .catch(() => false)
    .then((ok) => {
      dit(ok);
      vol.etat = ok ? "ok" : "echec";
      enVol.delete(k);
      dejaRepris.delete(k);
      signale();
      return ok;
    });
  enVol.set(k, vol);
  return vol.p;
}

/** Lance le meme telechargement et repond des les premiers octets. Attendre la
    fin (2,3 s pour 8,7 Mo) faisait douter d'un lecteur sain : la fiche en
    chauffait un second, 9 Mo pour rien (mesure du 12/12/2026, frembed). */
export function prechargeSegmentDebut(
  url: string,
  init: RequestInit & { priority?: string } = {},
  partiel = 0,
  groupe = "",
): Promise<boolean> {
  const p = prechargeSegment(url, init, partiel, groupe);
  return enVol.get(cle(url))?.debut ?? p;
}

/** Une COPIE du segment, sans le prendre : l'original reste au lecteur
    (decodage de la premiere image, lib/watch/premiereImage). */
async function copieSegment(url: string): Promise<ArrayBuffer | null> {
  await enVol.get(cle(url))?.p;
  return magasin.get(cle(url))?.buf.slice(0) ?? null;
}

/** Prend le segment (usage unique), ou `null`. */
export function prendSegment(url: string): ArrayBuffer | null {
  const k = cle(url);
  const e = magasin.get(k);
  if (!e) return null;
  magasin.delete(k);
  return Date.now() - e.at <= PEREMPTION_MS ? e.buf : null;
}

/**
 * Le chargeur de FRAGMENTS (`fLoader`) a donner a hls.js.
 *
 * Par COMPOSITION, pas par heritage : il enveloppe le chargeur que hls.js
 * aurait pris lui-meme (`config.loader`, que le mode progressif remplace par
 * son FetchLoader). Tout segment absent de la memoire passe donc par
 * exactement le meme chemin qu'avant, decodage progressif compris — la raison
 * pour laquelle on n'avait jamais pose de chargeur de segments maison
 * (cf. HLS_PROGRESSIVE dans UniversalPlayer).
 *
 * Pour un segment en memoire, il repond comme le FetchLoader le ferait :
 * en progressif, les octets par `onProgress` puis un `onSuccess` vide ; sinon
 * les octets dans `onSuccess`.
 */
export class FragAvecMemoire {
  inner: any;
  fini = false;
  /** Le segment que ce chargeur demande lui-meme au reseau. */
  auReseau = "";
  hlsConfig: any;
  constructor(config: any) {
    this.hlsConfig = config;
    this.inner = new config.loader(config);
  }
  get stats() {
    return this.inner.stats;
  }
  set stats(v: any) {
    this.inner.stats = v;
  }
  get context() {
    return this.inner.context;
  }
  load(contexte: any, config: any, rappels: any) {
    /* Un vrai lecteur (tampon normal, pas les ~10 s de la video cachee,
       hlsGarde) : la suite d'un segment laisse au debut part maintenant. */
    if (contexte?.url && Number(this.hlsConfig?.maxBufferLength) > 10) reprendsSegments(contexte.url);
    const entier = contexte?.url && !contexte.rangeEnd;
    const buf = entier ? prendSegment(contexte.url) : null;
    if (buf) return this.sert(buf, contexte, config, rappels);
    /* La video CACHEE (tampon de quelques secondes, hlsGarde) qui demande un
       segment au reseau, en lecture progressive : le debut seul, comme le 1er
       (un 1er segment court la faisait telecharger le 2e en entier, 7,7 Mo,
       avant tout clic ; 15/12/2026). */
    const progressifIci = !!rappels.onProgress && Number.isFinite(config?.highWaterMark);
    if (
      entier &&
      progressifIci &&
      octetsParS > 0 &&
      !String(contexte.url).startsWith(PROXY_BASE) && // megaplay : un segment Worker, entier
      Number(this.hlsConfig?.maxBufferLength) <= DEBUT_PARTIEL_S &&
      !enVol.has(cle(contexte.url))
    )
      void prechargeSegment(contexte.url, { referrerPolicy: "no-referrer" }, Math.max(512 * 1024, Math.round(octetsParS * DEBUT_PARTIEL_S)), this.hlsConfig?.asGroupe);
    /* Clic pendant que la fiche (ou le toucher, sur mobile) le telecharge
       encore : on suit CE telechargement plutot que d'en lancer un second. */
    const vol = entier ? enVol.get(cle(contexte.url)) : undefined;
    if (!vol) {
      if (!entier || !(Number(this.hlsConfig?.maxBufferLength) > 10)) return this.inner.load(contexte, config, rappels);
      chezLecteur.add((this.auReseau = cle(contexte.url)));
      const rend = (f: any) => f && ((...a: any[]) => (this.rends(), f(...a)));
      return this.inner.load(contexte, config, {
        ...rappels,
        onSuccess: rend(rappels.onSuccess),
        onError: rend(rappels.onError),
        onTimeout: rend(rappels.onTimeout),
        onAbort: rend(rappels.onAbort),
      });
    }
    this.inner.context = contexte;
    const progressif = !!rappels.onProgress && Number.isFinite(config?.highWaterMark);
    if (progressif) return this.suit(vol, contexte, config, rappels);
    /* Sans progressif hls.js veut le segment entier de toute facon. Plafond :
       un telechargement bloque ne doit pas geler le lecteur. Un debut seul :
       sa suite tout de suite. */
    reprendsSegments(contexte.url);
    /* Le plafond ne compte que l'ARRET : tant que des octets arrivent, on
       attend ce telechargement. Couper a 6 s fixes relancait le meme segment
       de zero a cote de lui (frembed au CDN lent, 16/12/2026 : 8,5 Mo tires
       deux fois, la 1re image a 28 s au lieu de ~20). */
    const tantQuilAvance = new Promise<void>((r) => {
      let vu = vol.recu;
      const t = window.setInterval(() => {
        if (vol.etat !== "cours" || vol.recu === vu) return void (window.clearInterval(t), r());
        vu = vol.recu;
      }, 6000);
      void vol.p.finally(() => (window.clearInterval(t), r()));
    });
    tantQuilAvance.then(() => {
      if (this.fini || this.inner.stats.aborted) return;
      const b = prendSegment(contexte.url);
      if (b) this.sert(b, contexte, config, rappels);
      else this.inner.load(contexte, config, rappels);
    });
  }
  private rends() {
    if (this.auReseau) chezLecteur.delete(this.auReseau);
    this.auReseau = "";
  }
  /** Livre les octets du telechargement en cours au fur et a mesure, par
      paquets d'au moins `highWaterMark` (comme le FetchLoader). */
  private suit(vol: Vol, contexte: any, config: any, rappels: any) {
    vol.pris = true;
    const stats = this.inner.stats;
    const debut = performance.now();
    stats.loading.start = debut;
    const seuil = Math.max(64 * 1024, Number(config.highWaterMark) || 0);
    let i = 0;
    let envoye = 0;
    let lot: Uint8Array[] = [];
    let lotN = 0;
    const pousse = () => {
      if (!lotN) return;
      if (!envoye) stats.loading.first = performance.now();
      const data = colle(lot, lotN);
      envoye += lotN;
      stats.loaded = envoye;
      stats.total = Math.max(vol.total, envoye);
      lot = [];
      lotN = 0;
      rappels.onProgress(stats, contexte, data, null);
    };
    const avance = () => {
      if (this.fini || stats.aborted) return void vol.abonnes.delete(avance);
      while (i < vol.morceaux.length) {
        const m = vol.morceaux[i++];
        lot.push(m);
        lotN += m.byteLength;
        if (lotN >= seuil) pousse();
      }
      // Debut seul arrive (`partiel`) : tout ce qu'on a, pour l'image.
      if (vol.enPause) pousse();
      if (vol.etat === "cours") return;
      vol.abonnes.delete(avance);
      // Un autre lecteur suit encore le meme vol : il lui faut la fin.
      if (!vol.abonnes.size) vol.morceaux = [];
      if (vol.etat === "echec") {
        /* Rien de livre : le chemin normal, comme si de rien n'etait. Sinon
           une erreur de chargement : hls.js retente le fragment. */
        if (!envoye && !lotN) {
          /* hls.js refuse un chargeur deja demarre (« Loader can only be used
             once ») : sans cette remise a zero, aucune image (19/12/2026). */
          stats.loading.start = 0;
          return void this.inner.load(contexte, config, rappels);
        }
        return void rappels.onError?.({ code: 0, text: "segment interrompu" }, contexte, null, stats);
      }
      pousse();
      stats.loading.end = performance.now();
      rappels.onSuccess({ url: contexte.url, data: new ArrayBuffer(0), code: 200 }, stats, contexte, null);
    };
    vol.abonnes.add(avance);
    Promise.resolve().then(avance);
  }
  protected sert(buf: ArrayBuffer, contexte: any, config: any, rappels: any) {
    this.inner.context = contexte;
    const stats = this.inner.stats;
    const debut = performance.now();
    stats.loading.start = debut;
    stats.loading.first = debut;
    /* Une duree non nulle : l'ABR divise par elle. 50 ms pour la taille du
       segment, c'est un debit tres haut — il garde la meilleure qualite. */
    stats.loading.end = debut + 50;
    stats.loaded = stats.total = buf.byteLength;
    Promise.resolve().then(() => {
      if (stats.aborted) return;
      const progressif = !!rappels.onProgress && Number.isFinite(config?.highWaterMark);
      if (progressif) {
        /* Par MORCEAUX, comme le reseau les aurait livres : d'un bloc, hls.js
           demultiplexait les ~9 Mo avant de montrer une image (1re image a
           ~1,1 s apres le clic, mesure du 10/12). Le premier morceau part seul
           et petit : c'est lui qui fait la premiere image. */
        let o = 0;
        while (o < buf.byteLength && !stats.aborted) {
          const n = o === 0 ? 512 * 1024 : 1024 * 1024;
          rappels.onProgress(stats, contexte, buf.slice(o, o + n), null);
          o += n;
        }
        if (stats.aborted) return;
        rappels.onSuccess({ url: contexte.url, data: new ArrayBuffer(0), code: 200 }, stats, contexte, null);
      } else {
        if (rappels.onProgress && !Number.isFinite(config?.highWaterMark))
          rappels.onProgress(stats, contexte, buf, null);
        rappels.onSuccess({ url: contexte.url, data: buf, code: 200 }, stats, contexte, null);
      }
    });
  }
  abort() {
    this.rends();
    this.fini = true;
    this.inner.stats.aborted = true;
    this.inner.abort?.();
  }
  destroy() {
    this.rends();
    this.fini = true;
    this.inner.destroy?.();
  }
  getCacheAge() {
    return this.inner.getCacheAge?.() ?? null;
  }
  getResponseHeader(nom: string) {
    return this.inner.getResponseHeader?.(nom) ?? null;
  }
}

/** Le chargeur du decodeur de la premiere image : une copie de la memoire, et
    JAMAIS le reseau. Un segment absent reste sans reponse ; c'est l'appelant
    qui a un delai. */
export class FragCopie extends FragAvecMemoire {
  load(contexte: any, config: any, rappels: any) {
    void copieSegment(contexte?.url || "").then((buf) => {
      if (buf && !this.fini) this.sert(buf, contexte, config, rappels);
    });
  }
}
