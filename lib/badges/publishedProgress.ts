/**
 * LES BARRES DES BADGES, PUBLIÉES POUR LES VISITEURS (27/11/2026, Luc : « si
 * je visite un compte je ne peux rien voir »).
 *
 * L'avancement d'un badge ne se mesure que chez son propriétaire : il vient
 * des stores de son appareil (lib/badges/evaluate.ts). Un visiteur ne peut pas
 * le recalculer — il mesurerait SES épisodes. Le propriétaire publie donc ce
 * qu'il a mesuré, `id -> [fait, objectif]`, dans une clé qui voyage avec la
 * collection (catégorie `badges` de lib/list/cloudSync.ts), et la page du
 * profil la sert au visiteur. Ce sont ses chiffres, à la date de sa dernière
 * mesure : rien n'est inventé.
 */
import { BADGES, BY_ID } from "./catalog";
import type { Derived } from "./derive";
import { WORKS } from "./works";

export const PROGRESS_KEY = "aniscroll:badgeProgress";

/**
 * LE DÉTAIL QUE SEUL L'APPAREIL DU PROPRIÉTAIRE CONNAÎT (28/11/2026, Luc :
 * « les détails ne sont pas complets quand on visite le profil de qq »).
 * « D'un coup » obtenu, et son détail « 0 anime » chez le visiteur : ces
 * ensembles viennent du fil AniList, des épisodes lus ici, des dates de
 * diffusion — rien de ce que la page du profil transporte. Le propriétaire les
 * publie avec ses barres : des mediaId (et un chiffre quand le détail en
 * affiche un), que le visiteur reporte sur la liste qu'il a déjà.
 */
export type PublishedSets = {
  /** sameDayAt : [id, jour ms] */
  sd?: [number, number][];
  /** onlyLastIds */
  ol?: number[];
  /** neverSkippedIds */
  ns?: number[];
  /** finalOnAir : [id, ms] */
  fo?: [number, number][];
  /** onAirByAnime : [id, épisodes] */
  oa?: [number, number][];
  /** episodesByAnime, réduit aux œuvres-fleuves (WORKS) : [id, épisodes] */
  ep?: [number, number][];
  /** animeOnDate des badges de calendrier : « mois-jour » -> ids */
  od?: Record<string, number[]>;
  /** lastSeenAt des anime ci-dessus, pour l'année affichée : [id, ms] */
  ls?: [number, number][];
  /** Les favoris AniList, TOUS : la page du profil n'en reçoit que 25 (une
   *  page AniList), « Dix coups de cœur » en listait 25 sur 54. */
  fv?: number[];
  /* Les champs d'œuvre que la page du profil ne transporte pas (28/11/2026,
     « Pépite méconnue » obtenue, détail à 0 anime) : la popularité et les
     sagas (relations), pour les anime TERMINÉS. Les tags, eux, la page les a
     déjà tous (`allTags`, lib/badges/visitorProgress.ts) : les publier pesait
     98 Ko sur 109 pour Kuraryn. */
  /** [id, popularité] des terminés sous le plus haut seuil de popularité. */
  pp?: [number, number][];
  /** les sagas, en ids. */
  fr?: number[][];
};

export type PublishedProgress = { at: number; p: Record<string, [number, number]>; x?: PublishedSets };

const num = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.round(x * 100) / 100 : null;

const ids = (v: unknown): number[] | undefined =>
  Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n > 0) : undefined;
const pairs = (v: unknown): [number, number][] | undefined =>
  Array.isArray(v)
    ? v.filter((p): p is [number, number] =>
        Array.isArray(p) && Number.isInteger(p[0]) && p[0] > 0 && typeof p[1] === "number" && Number.isFinite(p[1]))
    : undefined;

function parseSets(raw: unknown): PublishedSets | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const od: Record<string, number[]> = {};
  if (o.od && typeof o.od === "object") {
    for (const [k, v] of Object.entries(o.od as Record<string, unknown>)) {
      const l = ids(v);
      if (/^\d{1,2}-\d{1,2}$/.test(k) && l) od[k] = l;
    }
  }
  const fr = Array.isArray(o.fr) ? o.fr.map(ids).filter((g): g is number[] => !!g && g.length > 1) : undefined;
  return {
    sd: pairs(o.sd), ol: ids(o.ol), ns: ids(o.ns), fo: pairs(o.fo),
    oa: pairs(o.oa), ep: pairs(o.ep), od, ls: pairs(o.ls), fv: ids(o.fv),
    pp: pairs(o.pp), fr,
  };
}

/** Lu depuis une source qu'on ne contrôle pas (le serveur, un autre appareil). */
export function parsePublishedProgress(raw: unknown): PublishedProgress | null {
  if (typeof raw !== "string" || raw.length > 200_000) return null;
  try {
    const o = JSON.parse(raw) as { at?: unknown; p?: unknown; x?: unknown };
    const at = num(o?.at);
    if (at == null || !o.p || typeof o.p !== "object") return null;
    const p: Record<string, [number, number]> = {};
    for (const [id, v] of Object.entries(o.p as Record<string, unknown>)) {
      if (!BY_ID[id] || !Array.isArray(v)) continue;
      const a = num(v[0]);
      const b = num(v[1]);
      if (a != null && b != null) p[id] = [a, b];
    }
    const x = parseSets(o.x);
    return x ? { at, p, x } : { at, p };
  } catch {
    return null;
  }
}

const ON_DATE = BADGES.filter((b) => b.metric.k === "onDate").map((b) => [Number(b.metric.month), Number(b.metric.day)] as const);
const WORK_IDS = new Set(Object.values(WORKS).flatMap((w) => w.ids));
const POP_MAX = Math.max(0, ...BADGES.filter((b) => b.metric.k === "popularityUnder").map((b) => Number(b.metric.max)));

/** Ce que l'appareil du propriétaire sait et que le visiteur ne peut pas recalculer. */
export function setsOf(d: Derived): PublishedSets {
  const od: Record<string, number[]> = {};
  for (const [m, day] of ON_DATE) {
    const l = d.animeOnDate(m, day);
    if (l.length) od[`${m}-${day}`] = l;
  }
  const ep = [...d.episodesByAnime].filter(([id, n]) => n > 0 && WORK_IDS.has(id));
  const shown = new Set<number>([...d.sameDayAt.keys(), ...d.neverSkippedIds, ...d.finalOnAir.keys()]);
  return {
    sd: [...d.sameDayAt],
    ol: [...d.onlyLastIds],
    ns: [...d.neverSkippedIds],
    fo: [...d.finalOnAir],
    oa: [...d.onAirByAnime],
    ep,
    od,
    ls: [...d.lastSeenAt].filter(([id]) => shown.has(id)),
    ...(d.favouriteIds ? { fv: [...d.favouriteIds] } : {}),
    pp: d.completed
      .filter((e) => e.popularity != null && e.popularity < POP_MAX)
      .map((e) => [e.mediaId, e.popularity!] as [number, number]),
    ...(d.franchises ? { fr: d.franchises.map((g) => g.map((e) => e.mediaId)) } : {}),
  };
}



/** Chez le visiteur : reporte les ensembles publiés sur ce qu'il a recalculé. */
export function applySets(d: Derived, x: PublishedSets | undefined): Derived {
  if (!x) return d;
  /* B-3 (28/11/2026) : seuls les anime de la liste servie comptent ; un id
     publié hors de la liste ne gonfle plus un détail. */
  const listed = new Set(d.entries.map((e) => e.mediaId));
  const inList = <T extends [number, number]>(l?: T[]) => (l ?? []).filter((p) => listed.has(p[0]));
  const idsIn = (l?: number[]) => (l ?? []).filter((id) => listed.has(id));
  const od: Record<string, number[]> = {};
  for (const [k, l] of Object.entries(x.od ?? {})) od[k] = idsIn(l);
  /* Les entrées sont celles que le visiteur vient de construire
     (visitorProgress) : on les complète sur place, pour que toutes les vues
     (entries, completed, seen) voient la même œuvre. */
  if (x.pp) {
    const pop = new Map(x.pp);
    for (const e of d.entries) e.popularity = pop.get(e.mediaId) ?? null;
  }
  /* B-3 : les favoris publiés COMPLÈTENT ceux que la page connaît (elle n'en
     reçoit qu'une page AniList), sans les remplacer. V2-R-3 (28/11/2026) : PAS
     filtrés par la liste — un favori AniList n'a pas à y être (le détail en
     perdait), et c'est la déclaration du propriétaire, comme sa liste. */
  const favs = d.favouriteIds;
  const fv = !x.fv ? favs : [...new Set([...(favs ?? []), ...x.fv])];
  const byMedia = new Map(d.entries.map((e) => [e.mediaId, e]));
  const franchises = x.fr
    ? x.fr.map((g) => g.map((id) => byMedia.get(id)).filter((e): e is NonNullable<typeof e> => !!e)).filter((g) => g.length > 1)
    : d.franchises;
  return {
    ...d,
    sameDayAt: new Map(inList(x.sd)),
    onlyLastIds: new Set(idsIn(x.ol)),
    neverSkippedIds: new Set(idsIn(x.ns)),
    finalOnAir: new Map(inList(x.fo)),
    onAirByAnime: new Map(inList(x.oa)),
    /* V2-B-11 (28/11/2026) : ceux-là aussi, seulement dans la liste servie. */
    episodesByAnime: new Map([...d.episodesByAnime, ...inList(x.ep)]),
    lastSeenAt: new Map([...d.lastSeenAt, ...inList(x.ls)]),
    animeOnDate: (m, day) => od[`${m}-${day}`] ?? [],
    favouriteIds: fv,
    franchises,
  };
}

/** Chez soi, après une mesure : n'écrit (et ne pousse) que si un chiffre a bougé. */
export function publishProgress(map: Map<string, [number, number] | null>, d?: Derived): void {
  if (typeof window === "undefined") return;
  const p: Record<string, [number, number]> = {};
  for (const [id, v] of map) {
    if (!v || !BY_ID[id]) continue;
    const a = num(v[0]);
    const b = num(v[1]);
    if (a != null && b != null) p[id] = [a, b];
  }
  const x = d ? setsOf(d) : undefined;
  try {
    const prev = parsePublishedProgress(localStorage.getItem(PROGRESS_KEY));
    if (prev && JSON.stringify(prev.p) === JSON.stringify(p) && JSON.stringify(prev.x) === JSON.stringify(x ? parseSets(x) : undefined)) return;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(x ? { at: Date.now(), p, x } : { at: Date.now(), p }));
    /* L'événement que la synchro écoute déjà pour la catégorie `badges`. */
    window.dispatchEvent(new Event("aniscroll:badges:change"));
  } catch {}
}

/** Reçu d'un autre appareil : la mesure la plus récente gagne. */
export function mergeProgressIntoLocal(raw: string): boolean {
  const cloud = parsePublishedProgress(raw);
  if (!cloud) return false;
  try {
    const mine = parsePublishedProgress(localStorage.getItem(PROGRESS_KEY));
    if (mine && mine.at >= cloud.at) return mine.at !== cloud.at;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(cloud));
    return true;
  } catch {
    return false;
  }
}
