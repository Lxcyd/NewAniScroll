/**
 * Normalisers: every list source in, one ProfileEntry[] out.
 *
 * Isomorphic on purpose — no database, no fetch. The public profile calls these
 * from getServerSideProps (AniList, or an account's cloud backup) and
 * /en/profile/me calls the local one straight from localStorage, so the three
 * routes cannot drift into showing different things.
 */

import type { LocalEntry, LocalListMap } from "@/lib/list/localList";
import type { ProfileEntry, ProfileStats } from "./types";
import { safeImage } from "./imageHosts";

/** AniList's MediaListCollection.lists → flat, de-duplicated entries. */
export function entriesFromAniList(
  lists: any[] | null | undefined,
  favouriteIds: Set<number>,
): ProfileEntry[] {
  const byId = new Map<number, ProfileEntry>();
  const out: ProfileEntry[] = [];
  for (const list of lists || []) {
    /* Une liste personnalisée est une `lists[]` de plus, portant les mêmes
       entrées que leur liste de statut. C'est le SEUL endroit où l'appartenance
       est lisible : après la déduplication ci-dessous elle a disparu avec le
       doublon, ce qui est exactement ce qui la rendait invisible jusqu'ici. */
    const custom: string | null = list?.isCustomList && list?.name ? String(list.name) : null;
    for (const e of list?.entries || []) {
      const mediaId = e.mediaId ?? e.media?.id;
      if (!mediaId) continue;
      // A status can be split across custom lists, so the same entry shows up
      // more than once: the first occurrence wins — mais on lui accroche au
      // passage le nom de chaque liste personnalisée qui la reprend.
      const already = byId.get(mediaId);
      if (already) {
        if (custom && !already.customLists?.includes(custom)) {
          already.customLists = (already.customLists ?? []).concat(custom);
        }
        continue;
      }
      const entry: ProfileEntry = {
        mediaId,
        status: e.status || list.status || "PLANNING",
        progress: e.progress || 0,
        score: e.score || null,
        total: e.media?.episodes ?? null,
        // Le dernier épisode SORTI = le prochain à sortir moins un.
        aired:
          e.media?.nextAiringEpisode?.episode > 1
            ? Number(e.media.nextAiringEpisode.episode) - 1
            : null,
        // Le prochain épisode et sa sortie (AniList : secondes → ms).
        nextEpisode: e.media?.nextAiringEpisode?.episode ?? null,
        airingAt: e.media?.nextAiringEpisode?.airingAt
          ? Number(e.media.nextAiringEpisode.airingAt) * 1000
          : null,
        title: e.media?.title ?? null,
        cover: e.media?.coverImage?.large ?? null,
        favourite: favouriteIds.has(mediaId),
        repeat: e.repeat || 0,
        // AniList compte en SECONDES ; tout le reste du site, en millisecondes.
        updatedAt: e.updatedAt ? Number(e.updatedAt) * 1000 : null,
        completedAt:
          e.completedAt?.year && e.completedAt?.month && e.completedAt?.day
            ? `${e.completedAt.year}-${String(e.completedAt.month).padStart(2, "0")}-${String(e.completedAt.day).padStart(2, "0")}`
            : null,
        format: e.media?.format ?? null,
        year: e.media?.startDate?.year ?? null,
        duration: e.media?.duration ?? null,
        // TOUS les genres. On n'en gardait que trois « pour la charge » : le radar
        // perdait ainsi les genres listés en 4e ou plus (Surnaturel 8 au lieu de
        // 62, Thriller absent, 09/10/2026). AniList en donne au plus ~7 courts
        // par titre, le gain était négligeable.
        genres: Array.isArray(e.media?.genres) ? e.media.genres : [],
        /* Le principal (isMain) pour l'affichage, les badges et les stats ; la
           liste complète pour le filtre. `nodes` reste lu pour une réponse à
           l'ancienne forme (cache). */
        studio:
          e.media?.studios?.edges?.find((x: any) => x?.isMain)?.node?.name ??
          e.media?.studios?.nodes?.[0]?.name ??
          null,
        studios: Array.isArray(e.media?.studios?.edges)
          ? [...new Set<string>(e.media.studios.edges.map((x: any) => x?.node?.name).filter(Boolean))]
          : [],
        // Le panneau « Sort & Filter » de l'onglet Liste.
        airStatus: e.media?.status ?? null,
        season: e.media?.season ?? null,
        source: e.media?.source ?? null,
        country: e.media?.countryOfOrigin ?? null,
        isAdult: !!e.media?.isAdult,
        rating: e.media?.meanScore ?? null,
        /* Les tags pertinents seulement (rang ≥ 60, sans spoiler), et huit au
           plus : AniList en publie souvent vingt par titre, la plupart à 20 %,
           et ils voyagent dans les props de la page pour toute la liste. */
        tags: Array.isArray(e.media?.tags)
          ? e.media.tags
              .filter((x: any) => x?.name && !x.isMediaSpoiler && (x.rank ?? 0) >= 60)
              .slice(0, 8)
              .map((x: any) => String(x.name))
          : [],
        allTags: Array.isArray(e.media?.tags)
          ? e.media.tags.filter((x: any) => x?.name).map((x: any) => String(x.name))
          : [],
        /* La bande-annonce, et seulement si elle est sur YouTube : AniList
           publie aussi des identifiants Dailymotion, que le fond du profil ne
           sait pas jouer. Un id d'un autre hôte gardé ici aurait produit une
           iframe YouTube vers une vidéo qui n'existe pas. */
        trailer:
          e.media?.trailer?.site === "youtube" && e.media?.trailer?.id
            ? String(e.media.trailer.id)
            : null,
        customLists: custom ? [custom] : [],
      };
      byId.set(mediaId, entry);
      out.push(entry);
    }
  }
  return out;
}

/** The localStorage list (own device, or an account's cloud backup of it). */
export function entriesFromLocalList(map: LocalListMap): ProfileEntry[] {
  return entriesFromLocalEntries(Object.values(map || {}));
}

/* V2-B-6 (28/11/2026) : la sauvegarde de la liste est écrite par un navigateur
   puis relue pour les visiteurs. Un `status` non-chaîne faisait lever toLocal
   (onglet Badges cassé), un `progress: "9999999"` se concaténait aux sommes.
   Types ramenés, valeurs bornées ; une entrée honnête passe à l'identique. */
const STATUSES = new Set(["CURRENT", "PLANNING", "COMPLETED", "DROPPED", "PAUSED", "REPEATING"]);
const bounded = (v: unknown, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : null;
};
const TITLE_KEYS = ["english", "romaji", "native", "userPreferred"] as const;
function cleanTitle(t: unknown): ProfileEntry["title"] {
  if (!t || typeof t !== "object" || Array.isArray(t)) return null;
  const out: Record<string, string> = {};
  for (const k of TITLE_KEYS) {
    const v = (t as Record<string, unknown>)[k];
    if (typeof v === "string" && v) out[k] = v.slice(0, 500);
  }
  return Object.keys(out).length ? (out as ProfileEntry["title"]) : null;
}

/** Same, for callers that already hold the array (`useLocalList`). */
export function entriesFromLocalEntries(list: LocalEntry[]): ProfileEntry[] {
  return (Array.isArray(list) ? list : [])
    .filter(
      (e): e is LocalEntry =>
        !!e && typeof e === "object" && Number.isInteger(e.mediaId) && e.mediaId > 0 && e.mediaId < 10_000_000,
    )
    .map((e) => ({
      mediaId: e.mediaId,
      status: typeof e.status === "string" && STATUSES.has(e.status.toUpperCase()) ? e.status : "PLANNING",
      progress: Math.floor(bounded(e.progress, 100_000) ?? 0),
      score: bounded(e.score, 100),
      total: bounded(e.total, 100_000),
      title: cleanTitle(e.title),
      /* S-2 résidu (28/11/2026) : la liste locale est écrite par le navigateur
         du propriétaire puis montrée aux visiteurs (mur, onglet Liste) — les
         hôtes d'images du site seulement, sinon l'affiche par défaut. */
      cover: safeImage(e.coverImage),
      // No local favourites store exists yet (see lib/list/cloudSync.ts): the
      // criterion simply never fires, it does not misfire.
      favourite: false,
      repeat: Math.floor(bounded(e.repeat, 1000) ?? 0),
      /* L'activité de VISIONNAGE d'abord : `updatedAt` est réécrit à
         l'import ou à la synchro, `activityAt` seulement par un épisode vu. */
      updatedAt: bounded(e.activityAt, Date.now() + 86_400_000) || bounded(e.updatedAt, Date.now() + 86_400_000) || null,
    }));
}

/**
 * The cloud backup stores raw localStorage strings keyed by their storage key,
 * so the list category has to be unwrapped and re-parsed.
 */
export function localListFromCloudPayload(payload: unknown): LocalListMap {
  const raw = (payload as any)?.["aniscroll:localList"];
  if (typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as LocalListMap) : {};
  } catch {
    return {};
  }
}

/** Numbers a profile can always compute from its own entries. */
export function statsFromEntries(entries: ProfileEntry[]): ProfileStats {
  const rated = entries.filter((e) => e.score != null);
  return {
    count: entries.length,
    /* Les relectures comptent, comme chez AniList (`progress + repeat ×
       épisodes`) : c'est ce total-là que l'en-tête affiche sur un compte
       AniList, et que les badges suivent maintenant. Sans ce terme, un compte
       AniScroll seul verrait l'en-tête ET son badge se contredire — le défaut
       qu'on vient de corriger, à l'envers. Sans `total` connu, une relecture
       vaut ce qui a été vu. */
    episodes: entries.reduce(
      (n, e) =>
        n +
        (e.progress || 0) +
        Math.max(0, Math.floor(e.repeat || 0)) * Math.max(0, Math.floor(e.total ?? e.progress ?? 0)),
      0,
    ),
    minutes: null,
    meanScore: rated.length
      ? Math.round((rated.reduce((n, e) => n + (e.score || 0), 0) / rated.length) * 10) /
        10
      : null,
  };
}

/** Minutes → "3.4" days, or hours below a day. Same shape the page had. */
export function watchTime(minutes: number): { days?: string; hours?: string } {
  const hours = minutes / 60;
  const days = hours / 24;
  // Arrondi d'abord : 88,04 donne « 88 », pas « 88.0 ».
  const fmt = (n: number) => String(+n.toFixed(1));
  return days >= 1 ? { days: fmt(days) } : { hours: fmt(hours) };
}
