/**
 * LES BARRES DES BADGES CHEZ LE VISITEUR, CALCULÉES SUR LES DONNÉES DU
 * PROPRIÉTAIRE (27/11/2026, Luc : « je ne vois rien, il manque la barre de
 * progression »).
 *
 * `derive()` est une fonction pure de son instantané : on lui donne celui du
 * PROPRIÉTAIRE au lieu de celui de l'appareil — sa liste (déjà dans la page),
 * ses compteurs de faits (sauvegardés avec sa collection), ses favoris, la date
 * de son compte. Ce qui ne vit que sur son appareil (épisodes lus ici, fil
 * AniList, dates de diffusion) manque : `derive` rend alors ces mesures
 * `null`, et le badge s'affiche « Pas encore mesurable » — jamais un chiffre
 * inventé. Quand le propriétaire a publié ses propres barres
 * (lib/badges/publishedProgress.ts), elles passent devant : elles sont exactes.
 */
import { DISPLAYED_HOSTS } from "../hostRegistry";
import type { LocalEntry, LocalListMap } from "../list/localList";
import type { ProfileEntry } from "../profile/types";
import { BADGES } from "./catalog";
import { derive, type Derived } from "./derive";
import { parseFacts } from "./facts";
import { measure } from "./measure";
import { readVocab } from "./metaBackfill";
import type { BadgeState } from "./store";

const fuzzy = (s: string | null | undefined) => {
  const m = s ? /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s) : null;
  return m ? { year: +m[1], month: +m[2], day: +m[3] } : null;
};

/* V2-B-6 (28/11/2026) : robuste aux types — une entrée servie mal formée ne
   fait plus lever tout le calcul (toUpperCase sur un nombre). */
const num = (v: unknown, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : null;
};

/** Exporté pour le sceau serveur (lib/badges/seal.ts) : même lecture des entrées. */
export function toLocal(e: ProfileEntry): LocalEntry {
  return {
    ...(e as unknown as LocalEntry),
    mediaId: e.mediaId,
    status: (typeof e.status === "string" && e.status ? e.status.toUpperCase() : null) as LocalEntry["status"],
    score: num(e.score, 100),
    progress: num(e.progress, 100_000) ?? 0,
    total: num(e.total, 100_000),
    coverImage: e.cover,
    startedAt: null,
    completedAt: fuzzy(typeof e.completedAt === "string" ? e.completedAt : null),
    notes: null,
    repeat: num(e.repeat, 1000) ?? 0,
    updatedAt: num(e.updatedAt, Date.now() + 86_400_000) ?? 0,
    mediaStatus: e.airStatus ?? null,
    /* TOUS les tags, comme le compte les lit : `tags` n'en garde que huit
       (rang ≥ 60) pour l'affichage. Les tags adultes qu'`allTags` peut porter
       ne sont ni dans le vocabulaire ni visés par un badge. */
    tags: e.allTags?.length ? e.allTags : e.tags,
  };
}

export function visitorProgress(opts: {
  entries: ProfileEntry[];
  factsRaw: string | null;
  /** Ses favoris AniList sont connus seulement avec une liste AniList. */
  hasFavourites: boolean;
  accountCreatedAt: number | null;
  /** V2-R-3 (28/11/2026) : la liste servie est la liste à jour du compte (pas
   *  une copie de panne). Lu par ProfileBadges, pas ici. */
  listeFiable?: boolean;
  state: BadgeState;
}): { d: Derived; progress: Map<string, [number, number] | null> } {
  const list: LocalListMap = {};
  for (const e of opts.entries) if (e && Number.isInteger(e.mediaId)) list[e.mediaId] = toLocal(e);
  const d = derive({
    progress: {},
    list,
    facts: parseFacts(opts.factsRaw),
    favourites: opts.hasFavourites ? opts.entries.filter((e) => e.favourite).map((e) => e.mediaId) : null,
    /* La liste de référence des genres et des tags est la même pour tous :
       celle que le visiteur a en cache sert de cible au détail. */
    vocab: readVocab(),
    accountCreatedAt: opts.accountCreatedAt,
    displayedHosts: [...DISPLAYED_HOSTS],
    now: Date.now(),
  });
  const progress = new Map<string, [number, number] | null>();
  for (const def of BADGES) progress.set(def.id, measure(def, d, opts.state));
  return { d, progress };
}
