/**
 * LES PROPS DE LA FICHE ANIME, hors de la page (04/12/2026).
 *
 * Tout ce qui se calcule une fois `info` connu (copie Redis, Turso ou AniList) :
 * logo, bannière, saisons, films, personnages, MAL, carte de partage. Extrait de
 * `getServerSideProps` de pages/en/anime/[...id].tsx pour que le paquet de
 * fiches (/api/v2/fiche/<id>) rende EXACTEMENT les mêmes props que la page :
 * la fiche préchargée et la fiche servie ne peuvent pas diverger.
 *
 * Sous `runOffline` (lib/anilist/offline.ts), un `OfflineMiss` traverse les
 * replis au lieu d'être avalé : le titre est alors « manquant », jamais rendu
 * avec des saisons vides inventées.
 */
import { ogCardUrl } from "@/lib/og/sign";
import { totalAnimeCharacters } from "@/lib/db/animeCharacters";
import { loadFanarts } from "@/lib/db/fanarts";
import { getMalMeta, type MalMeta } from "@/lib/jikan/animeMeta";
import { resolveSeasonChain, resolveSeasonList, resolveBonusFilms, type SeasonEntry } from "@/lib/anilist/seasonChain";
import type { FilmVariant } from "@/lib/anilist/resolveSeason";
import { OfflineMiss } from "@/lib/anilist/offline";
import { pickTitleImage, collectArtworks, type FanartsMeta } from "@/components/anime/v2/helpers";
import { getTmdbAnimeImages } from "@/lib/tmdb/animeImages";
import { resolveHeroBanner } from "@/lib/images/heroBanner";

/**
 * La ligne Turso a-t-elle ete ecrite par CETTE page (mediaInfoQuery) ?
 *
 * `anime.data` est ecrit par trois requetes differentes et fusionne en surface
 * (lib/db/anime.ts, upsertAnime) : une ecriture de la page de lecture remplace
 * `tags`, `recommendations` et `studios` par sa version, qui n'a pas les
 * sous-champs que la page affiche. On verifie donc ces sous-champs-la, pas un
 * indicateur de premier niveau qui survivrait a la fusion.
 */
export function hasInfoShape(d: any): boolean {
  if (!d || typeof d !== "object") return false;
  for (const k of ["siteUrl", "tags", "studios", "relations", "recommendations", "rankings", "externalLinks"]) {
    if (!(k in d)) return false;
  }
  if (!d.coverImage || !(d.title?.userPreferred || d.title?.romaji || d.title?.english)) return false;
  if (Array.isArray(d.tags) && d.tags.length && !("isGeneralSpoiler" in (d.tags[0] ?? {}))) return false;
  const rec = d.recommendations?.nodes?.find((n: any) => n?.mediaRecommendation)?.mediaRecommendation;
  if (rec && !("averageScore" in rec && "seasonYear" in rec)) return false;
  const studio = d.studios?.edges?.[0]?.node;
  if (studio && !("siteUrl" in studio)) return false;
  return true;
}

/* Collapse the fanart payload to the two counts the tab bar needs. The rows go
   over the wire only when a tab that reads them is opened — see FanartsMeta and
   lib/hooks/useFanarts. */
export function toFanartsMeta(fanarts: any): FanartsMeta | null {
  if (!fanarts) return null;
  return {
    total: fanarts.total ?? 0,
    artworkCount: collectArtworks(fanarts).length,
  };
}

/* Drop the cast from the `info` that goes into __NEXT_DATA__.

   It is ~12 KB on a big title and only the Characters tab reads it — a tab body
   that <Tabs> does not even mount until its tab is clicked, at which point
   CharactersTab pulls the rows from /api/v2/characters/[id]. The count is kept
   inline so the tab badge is correct on first paint.

   Applied at the props boundary only: the Redis blob under `anime:v6:<id>` and
   the media cache primed by primeMediaCache both keep the full object, so
   nothing downstream (the watch page, /api/v2/media) loses a field. */
export function stripCharacters(info: any, total: number | null = null): any {
  if (!info?.characters) return total != null ? { ...info, charactersCount: total } : info;
  const { characters, ...rest } = info;
  /* TOUS les personnages (anime_characters, 24/10/2026) quand ils sont
     relevés ; sinon les 25 de la fiche, le plafond d'une page AniList. */
  return { ...rest, charactersCount: total ?? characters?.edges?.length ?? 0 };
}

/* CE QUE LA FICHE AFFICHE, ET RIEN D'AUTRE (07/12/2026, docs/FICHE-POIDS-PLAN.md §C).
   Même règle que stripCharacters : à la sortie seulement (la ligne Turso, la
   copie Redis `anime:v6` et le cache des médias gardent tout).
    - relations : le navigateur ne fait que les COMPTER (InfoPageMobile) — le
      graphe télécharge son propre arbre, la page de lecture les jette, et la
      chaîne des saisons se calcule ici, au serveur. 38,7 → ~4 Ko sur One Piece ;
    - tags : la description (infobulle) part dans un dictionnaire statique lu
      au premier survol (lib/anime/tagDescriptions) ;
    - recommandations et films : la seule taille de couverture affichée
      (`large`, coverUrl « card »). */
export function slimInfo(info: any): any {
  if (!info) return info;
  const out = { ...info };
  if (Array.isArray(info.relations?.edges)) {
    out.relations = {
      edges: info.relations.edges.map((e: any) => ({
        relationType: e?.relationType ?? null,
        node: { id: e?.node?.id ?? null, type: e?.node?.type ?? null, format: e?.node?.format ?? null },
      })),
    };
  }
  if (Array.isArray(info.tags)) {
    out.tags = info.tags.map(({ description: _d, ...t }: any) => t);
  }
  if (Array.isArray(info.recommendations?.nodes)) {
    out.recommendations = {
      ...info.recommendations,
      nodes: info.recommendations.nodes.map((n: any) =>
        n?.mediaRecommendation ? { ...n, mediaRecommendation: cardCover(n.mediaRecommendation) } : n,
      ),
    };
  }
  return out;
}

/** Une seule taille de couverture : `large` (l'autre se déduit, lib/images/cover). */
function cardCover<T extends { coverImage?: any }>(m: T): T {
  const c = m?.coverImage;
  if (!c?.large || !c.extraLarge) return m;
  const { extraLarge: _x, ...rest } = c;
  return { ...m, coverImage: rest };
}

/* MAL-only facts (French title, age rating) ride on `info` at the props
   boundary, like the hero banner — never in the shared Redis blob. MAL's
   synopsis only travels when AniList has none: it is the fallback, not a
   second text. */
export function withMalMeta(info: any, meta: MalMeta | null): any {
  if (!meta) return info;
  const synopsis = info?.description ? null : meta.synopsis;
  if (!meta.titleFr && !meta.rating && !synopsis) return info;
  return { ...info, malMeta: { titleFr: meta.titleFr, rating: meta.rating, synopsis } };
}

function getBrightness(hexColor: { match: (arg0: RegExp) => any[] } | null) {
  if (!hexColor) return 200;
  const rgb = hexColor
    .match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i)
    .slice(1)
    .map((x: string) => parseInt(x, 16));
  return (299 * rgb[0] + 587 * rgb[1] + 114 * rgb[2]) / 1000;
}

export function setTxtColor(hexColor: { match: (arg0: RegExp) => any[] } | null) {
  const brightness = getBrightness(hexColor);
  return brightness < 150 ? "#fff" : "#000";
}


/** `color` des props, tiré de la couleur de la couverture. */
export function colorFor(info: any): { backgroundColor: string; color: string } {
  return {
    backgroundColor: `${info?.coverImage?.color || "#ffff"}`,
    color: setTxtColor(info?.coverImage?.color),
  };
}

/** Un repli qui laisse passer le refus du mode hors ligne. */
function soft<T>(p: Promise<T>, fallback: T): Promise<T> {
  return p.catch((e) => {
    if (e instanceof OfflineMiss) throw e;
    return fallback;
  });
}

export type FichePropsOpts = {
  id: number;
  info: any;
  color: any;
  baseUrl: string;
  api: string | null;
  initialUA: string | null;
  chapterNotFound?: string | null;
  /** Ce qui doit finir avant la réponse (l'écriture Redis d'un manque). */
  pending?: Promise<unknown>;
  /** Une image connue à l'avance (en-tête `Link: preload` de la page). */
  onPreload?: (url: string) => void;
  /** Les étapes, pour l'en-tête Server-Timing de la page. */
  mark?: (label: string) => void;
  /** Une donnée facultative est arrivée trop tard (MAL) : la page est servie
      sans elle, et l'appelant raccourcit son cache. */
  onPartial?: () => void;
};

/**
 * The season walkers (slowest, id-only — the payload is already primed into
 * the media cache on a miss) start immediately; fanarts + TMDB run alongside
 * and resolve first so the title image is picked while the walkers finish.
 * `resolveHeroBanner` rides in the last wave rather than ahead of it: it only
 * needs `tmdb.backdrop`, and getServerSideProps does not flush headers early
 * anyway, so a separate await would only add a serial round-trip to every
 * edge-cache MISS of the busiest page.
 */
/** Jikan, au plus (07/12/2026) : au-delà la fiche part sans ses lignes MAL. */
const MAL_WAIT_MS = 400;

export async function buildFicheProps(o: FichePropsOpts) {
  const { id, info, color, onPreload, mark } = o;
  // The cover URL is already in `info`: a Link: preload header lets the
  // browser start on it long before the HTML arrives.
  const coverUrl = info?.coverImage?.extraLarge || info?.coverImage?.large;
  /* Pas sur la variante mobile (25/11/2026, passe vitesse) : l'image
     principale y est la BANNIERE, et une couverture prechargee au meme rang
     (134 Ko, priorite haute) la retardait — mesure en 4G lente, banniere
     demandee a 0,3 s, arrivee a 9 s. La couverture se charge par son <img>. */
  if (coverUrl && !o.initialUA) onPreload?.(coverUrl);

  const seasonInfoP = soft(resolveSeasonChain(id), { number: null, total: null } as any);
  const seasonListP = soft(resolveSeasonList(id), [] as SeasonEntry[]);
  const bonusFilmsP = soft(resolveBonusFilms(id), [] as FilmVariant[]);
  const malMetaP = getMalMeta(info?.idMal, { waitMs: MAL_WAIT_MS, onLate: o.onPartial }).catch(() => null);
  /* Une ligne Turso : le vrai nombre de personnages, pour le badge. */
  const charTotalP = totalAnimeCharacters(id);
  // Un refus hors ligne qui arrive avant le Promise.all ne doit pas rester
  // « non géré » : il est relu par l'await plus bas.
  for (const p of [seasonInfoP, seasonListP, bonusFilmsP]) p.catch(() => {});

  // Single-row Turso reads, typically <50 ms. When TMDB_API_KEY is unset
  // getTmdbAnimeImages returns without touching anything.
  const [fanarts, tmdb] = await Promise.all([
    loadFanarts(id).catch(() => null),
    getTmdbAnimeImages(id).catch(() => ({ backdrop: null, logo: null })),
  ]);
  mark?.("fanarts");
  const initialTitleImage = pickTitleImage(fanarts, tmdb.logo, id);
  const fanartsMeta = toFanartsMeta(fanarts);
  // No clearart preload header: the <img> may swap to assets.fanart.tv on
  // proxy error, leaving a proxy-URL preload unconsumed ("preloaded but not
  // used"). preconnect handles the latency.

  /* Chaque tâche signe son arrivée (07/12/2026) : une fiche froide met ~1 s
     ici sur dev, et l'en-tête ne disait pas laquelle. */
  const t = <T,>(nom: string, p: Promise<T>) =>
    p.then(
      (v) => (mark?.(nom), v),
      (e) => {
        mark?.(nom + "!");
        throw e;
      },
    );
  const [heroBanner, seasonInfo, seasonList, bonusFilms, malMeta, charTotal] = await Promise.all([
    t("banner", resolveHeroBanner(info?.bannerImage, tmdb.backdrop)).catch(() => null),
    t("saison", seasonInfoP),
    t("saisons", seasonListP),
    t("films", bonusFilmsP),
    t("mal", malMetaP),
    t("persos", charTotalP),
    t("pending", o.pending ?? Promise.resolve()),
  ]);
  if (heroBanner) onPreload?.(heroBanner);

  /* Shallow copy, never a mutation: `info` is the shared AniList blob
     (straight out of Redis, or what was just written there). Writing the
     TMDB URL onto it would leak a TMDB backdrop into that payload for 30
     days. */
  const servedInfo = withMalMeta(
    slimInfo(stripCharacters(heroBanner ? { ...info, bannerImage: heroBanner } : info, charTotal)),
    malMeta,
  );
  /* V2-A-8 (28/11/2026) : la carte de partage, signée ici (un HMAC, pas de
     requête). Mêmes paramètres que l'ancien calcul du composant. */
  const ogImageUrl = await ogCardUrl(o.baseUrl, servedInfo).catch(() => null);

  return {
    info: servedInfo,
    ogImageUrl,
    color,
    api: o.api,
    chapterNotFound: o.chapterNotFound || null,
    fanartsMeta,
    initialTitleImage,
    seasonInfo,
    seasonList,
    bonusFilms: Array.isArray(bonusFilms) ? bonusFilms.map(cardCover) : bonusFilms,
    // Per-user fields hydrate client-side (see the component) so this SSR
    // payload stays identical for everyone → edge-cacheable.
    initialFav: false,
    initialStatusLabel: null,
    initialProgress: 0,
    initialUA: o.initialUA,
    baseUrl: o.baseUrl,
  };
}
