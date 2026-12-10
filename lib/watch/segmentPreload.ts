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
 * de donnees a l'intention seulement (doigt sur « Regarder »). Un seul segment,
 * un seul episode, un seul lecteur. Jamais par le Worker (flux directs
 * seulement : son quota n'est pas touche).
 *
 * Usage unique : le tampon est rendu a hls.js qui peut le transferer a son
 * worker (il devient alors inutilisable) ; il quitte la memoire a la prise.
 */

const PEREMPTION_MS = 10 * 60_000;
/* La memoire d'un onglet n'est pas extensible : deux segments au plus (celui
   de la fiche courante, et celui d'une fiche ouverte juste avant). */
const MAX_ENTREES = 2;

type Entree = { buf: ArrayBuffer; at: number };
const magasin = new Map<string, Entree>();
const enVol = new Map<string, Promise<boolean>>();

/** La cle : l'adresse sans sa query. Un jeton tournant y vit souvent ; le
    fichier, lui, est le meme — une reextraction ne retelecharge pas 10 Mo. */
function cle(url: string): string {
  const i = url.indexOf("?");
  return i < 0 ? url : url.slice(0, i);
}

function purge() {
  const now = Date.now();
  for (const [k, e] of magasin) if (now - e.at > PEREMPTION_MS) magasin.delete(k);
  while (magasin.size > MAX_ENTREES) magasin.delete(magasin.keys().next().value as string);
}

export function segmentEnMemoire(url: string): boolean {
  const e = magasin.get(cle(url));
  return !!e && Date.now() - e.at <= PEREMPTION_MS;
}

/**
 * Telecharge un segment ENTIER et le garde. `true` si le segment est (deja) la.
 * Le jugement est le meme que la sonde qu'il remplace : une reponse 200/206
 * dit que le CDN sert ses segments.
 */
export function prechargeSegment(
  url: string,
  init: RequestInit & { priority?: string } = {},
): Promise<boolean> {
  if (typeof window === "undefined" || !url) return Promise.resolve(false);
  const k = cle(url);
  if (segmentEnMemoire(url)) return Promise.resolve(true);
  const deja = enVol.get(k);
  if (deja) return deja;
  /* Sans le signal de la fiche : il l'annulait a chaque relance de son effet
     (8 Mo jetes puis retires, mesure le 10/12) et au clic, c'est-a-dire au
     moment precis ou le lecteur en a besoin. Un seul segment, CDN direct, rien
     au quota : on le laisse finir. */
  const { signal: _ignore, ...sansSignal } = init as any;
  const p = fetch(url, sansSignal)
    .then(async (r) => {
      if (!r.ok) return false;
      const buf = await r.arrayBuffer();
      if (!buf.byteLength) return false;
      magasin.set(k, { buf, at: Date.now() });
      purge();
      return true;
    })
    .catch(() => false)
    .finally(() => enVol.delete(k));
  enVol.set(k, p);
  return p;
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
  constructor(config: any) {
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
    const entier = contexte?.url && !contexte.rangeEnd;
    const buf = entier ? prendSegment(contexte.url) : null;
    if (buf) return this.sert(buf, contexte, config, rappels);
    /* Clic pendant que la fiche le telecharge encore : on attend CE
       telechargement plutot que d'en lancer un second, identique. */
    const vol = entier ? enVol.get(cle(contexte.url)) : undefined;
    if (!vol) return this.inner.load(contexte, config, rappels);
    this.inner.context = contexte;
    /* Plafond : un telechargement bloque ne doit pas geler le lecteur. */
    Promise.race([vol, new Promise((r) => setTimeout(r, 6000))]).then(() => {
      if (this.fini || this.inner.stats.aborted) return;
      const b = prendSegment(contexte.url);
      if (b) this.sert(b, contexte, config, rappels);
      else this.inner.load(contexte, config, rappels);
    });
  }
  private sert(buf: ArrayBuffer, contexte: any, config: any, rappels: any) {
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
    this.fini = true;
    this.inner.stats.aborted = true;
    this.inner.abort?.();
  }
  destroy() {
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
