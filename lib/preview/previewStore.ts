/**
 * Client-side cache for the hover preview payloads (/api/v2/preview/[id]).
 *
 * A mouse sweeping a carousel re-enters the same cards over and over, so the
 * only thing standing between "nice hover effect" and "a request per pixel" is
 * this map. It lives at module scope, so it survives SPA navigation and is
 * shared by every card on the page; misses are deduped through `inFlight` so
 * two anchors for the same id can't race.
 *
 * `null` is cached too — an id AniList doesn't know about must not be retried
 * on every hover.
 */

export type PreviewTitle = {
  romaji?: string | null;
  english?: string | null;
  native?: string | null;
  userPreferred?: string | null;
};

export type PreviewDate = { year: number | null; month: number | null; day: number | null };

export type PreviewData = {
  id: number;
  title: PreviewTitle | null;
  coverImage: { large: string | null; extraLarge?: string | null; color: string | null } | null;
  bannerImage: string | null;
  /** v3 : le premier logo-titre de la fiche (`first` = l'URL que le Hero peint). */
  titleImage?: { url: string; kind: "clearart" | "logo"; first: string } | null;
  /** Le logo du titre, jamais un « clearart » (bannieres « En cours » ; absent d'une reponse gardee au bord avant lui). */
  logo?: string | null;
  description: string | null;
  format: string | null;
  status: string | null;
  episodes: number | null;
  duration: number | null;
  season: string | null;
  seasonYear: number | null;
  averageScore: number | null;
  /** The info page's meta row, mirrored onto the card. */
  favourites: number | null;
  genres: string[];
  studios: string[];
  ratingRank: number | null;
  /** `airingAt` et les trois champs qui suivent (01/01/2027) manquent a une reponse gardee au bord
      avant eux : vingt-quatre heures, pas de `v` a changer pour si peu. */
  nextAiringEpisode: { episode: number | null; timeUntilAiring: number | null; airingAt?: number | null } | null;
  startDate?: PreviewDate | null;
  endDate?: PreviewDate | null;
  idMal?: number | null;
  trailer: { id: string } | null;
};

const cache = new Map<number, PreviewData | null>();
/** Les affiches qui attendent un apercu pour leurs infos (components/shared/InfosAffiche). */
const ecoutes = new Map<number, Set<() => void>>();
function garde(id: number, d: PreviewData | null): void {
  cache.set(id, d);
  ecoutes.get(id)?.forEach((cb) => cb());
}
export function onPreview(id: number, cb: () => void): () => void {
  const l = ecoutes.get(id) ?? new Set();
  ecoutes.set(id, l.add(cb));
  return () => {
    l.delete(cb);
    if (!l.size && ecoutes.get(id) === l) ecoutes.delete(id);
  };
}
const inFlight = new Map<number, Promise<PreviewData | null>>();
/** URLs already handed to the browser — a second Image() would be wasted work. */
const warmed = new Set<string>();

/**
 * Pull the banner into the HTTP cache the moment its URL is known, which is
 * still before the card has finished opening.
 *
 * Without this the card renders, THEN starts downloading its banner, and for a
 * few hundred milliseconds it has nothing wide to show — the visible symptom
 * being a card that pops up bare and fills in late. The payload request is
 * already started 30 ms ahead of the card by the provider; this extends the same
 * head start to the image, which is by far the heavier of the two.
 *
 * `decode()` matters as much as the download: an image that is fetched but not
 * yet decoded still paints on a later frame.
 */
export function warmImage(url: string | null | undefined): void {
  if (!url || typeof window === "undefined" || warmed.has(url)) return;
  warmed.add(url);
  const img = new Image();
  img.src = url;
  // Older Safari has no decode(); the plain fetch above is still the win.
  void img.decode?.().catch(() => {});
}

/**
 * The first trailer id this page has heard of, announced once.
 *
 * TrailerStage needs a video id to be born with, and it does not care WHICH —
 * it only needs the player booted before somebody hovers, since that boot is
 * ~450 ms it would otherwise pay on the first card. Any real trailer will do,
 * so the cheapest one is whichever payload lands first.
 */
let firstTrailer: string | null = null;
const trailerWaiters = new Set<(id: string) => void>();

export function onFirstTrailer(cb: (id: string) => void): () => void {
  if (firstTrailer) {
    cb(firstTrailer);
    return () => {};
  }
  trailerWaiters.add(cb);
  return () => {
    trailerWaiters.delete(cb);
  };
}

function announceTrailer(id: string | undefined) {
  if (!id || firstTrailer) return;
  firstTrailer = id;
  for (const w of trailerWaiters) w(id);
  trailerWaiters.clear();
}

/** Synchronous read — what the card can paint on its very first render. */
export function peekPreview(id: number): PreviewData | null | undefined {
  return cache.get(id);
}

/**
 * `avecImage` : la banniere aussi. Faux pour une carte seulement a l'ecran
 * (lib/preview/viewportPrefetch) : 150 a 270 Ko piece, 1,45 Mo a l'ouverture de
 * l'accueil sans un seul survol. Elle part au survol, ou quand la souris
 * s'arrete pres de la carte (lib/fiche/viewport, meme image que la fiche).
 */
export function fetchPreview(id: number, avecImage = true): Promise<PreviewData | null> {
  const p = chargePreview(id);
  if (avecImage) void p.then((d) => d && warmImage(d.bannerImage ?? d.coverImage?.large));
  return p;
}

function chargePreview(id: number): Promise<PreviewData | null> {
  if (cache.has(id)) return Promise.resolve(cache.get(id) ?? null);
  const pending = inFlight.get(id);
  if (pending) return pending;

  const p = (async () => {
    try {
      // `v` is the PAYLOAD's shape, not a cache-buster to keep bumping. The
      // response is edge-cached for a day, so a payload that gains fields
      // serves the old shape to every warm id until that day is up — the card
      // renders a build's worth of missing numbers and looks broken. Bump when
      // fields are added; v2 = favourites, genres, studios, ratingRank ;
      // v3 = coverImage.extraLarge, titleImage (fiche en pop-up, 04/12/2026).
      const res = await fetch(`/api/v2/preview/${id}?v=3`);
      if (!res.ok) {
        // 404 is a real answer (cache it); a 5xx is not — leave the slot empty
        // so the next hover retries instead of showing an empty card forever.
        if (res.status === 404) garde(id, null);
        return null;
      }
      const json = (await res.json()) as PreviewData;
      garde(id, json);
      announceTrailer(json.trailer?.id);
      return json;
    } catch {
      return null;
    } finally {
      inFlight.delete(id);
    }
  })();

  inFlight.set(id, p);
  return p;
}
