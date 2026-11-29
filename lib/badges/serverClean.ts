/**
 * LES BADGES VENUS D'UN CLIENT QU'ON NE CONTRÔLE PAS (28/11/2026, campagne de
 * sécurisation du profil : B-1, B-2, B-4, B-7).
 *
 * La catégorie `badges` de la synchro (lib/list/cloudSync.ts) est écrite par le
 * navigateur du propriétaire, puis servie à TOUS les visiteurs de son profil.
 * Rien n'y était vérifié : n'importe quel badge, n'importe quelle date, un
 * `regraded: 999` qui gagnait la fusion, 40 000 faux ids dans __NEXT_DATA__.
 *
 * Règle de non-régression (Luc) : on ne JETTE rien de légitime. Une date hors
 * bornes est ramenée dans la borne, un id inconnu reste stocké (un badge retiré
 * du catalogue peut revenir) mais n'est jamais servi, et les badges réellement
 * gagnés ne disparaissent pas.
 */
import { BADGES, BY_ID } from "./catalog";
import { mergeFacts, parseFacts } from "./facts";
import { CORRECTION_VERSION, NO_DATE, mergeBadgeState, parseBadgeState, versionOf, type BadgeState } from "./store";
import type { Progress } from "./measure";

const BADGES_KEY = "aniscroll:badges";
const FACTS_KEY = "aniscroll:badgeFacts";
const PROGRESS_KEY = "aniscroll:badgeProgress";
/** LE SCEAU (28/11/2026, décision de Luc) : id → date à laquelle le SERVEUR a
 *  vu la liste du compte justifier le badge. Clé sans préfixe `aniscroll:` :
 *  jamais écrite dans le localStorage (writeKind ne prend que des chaînes) ni
 *  reprise dans `prefs`, retirée du GET de la synchro (sync.ts). Seul le
 *  serveur l'écrit : elle vient TOUJOURS de la copie en base. */
export const SEALED_KEY = "sealed";

/** V2-B-5 : propriété propre seulement (`constructor`, `toString`…). */
export const isBadgeId = (id: string): boolean => Object.prototype.hasOwnProperty.call(BY_ID, id);

/** Avant : aucune date de badge plausible. Le rattrapage AniList date sur les
 *  dates de la liste, qui peuvent précéder l'inscription — et un anime fini en
 *  1985 noté comme tel (V2-R-5, 28/11/2026 : 2000 en perdait). */
const MIN_DATE = Date.UTC(1960, 0, 1);
const DAY = 86_400_000;
/** B-7 : ~180 badges au catalogue ; au-delà c'est un remplissage. */
const MAX_IDS = 1000;
const ID_RE = /^[a-z0-9][a-z0-9:_-]{0,63}$/i;
/** B-7 : plafonds par sous-clé (tailles réelles : quelques Ko ; ~11 Ko de barres). */
const SUBKEY_MAX: Record<string, number> = {
  [BADGES_KEY]: 100_000,
  [FACTS_KEY]: 100_000,
  [PROGRESS_KEY]: 200_000,
};

/** Une date d'obtention : trop vieille → « date inconnue » (le badge reste), future → maintenant. */
function boundDate(at: number, now: number): number {
  if (at === NO_DATE) return NO_DATE;
  if (at < MIN_DATE) return NO_DATE;
  return Math.min(at, now + DAY);
}

function boundState(s: BadgeState, now: number): BadgeState {
  const got: Record<string, number> = {};
  /* Les ids du catalogue d'abord, pour que le plafond ne coupe jamais un vrai badge. */
  const ids = Object.keys(s.got).filter((id) => ID_RE.test(id)).sort((a, b) => Number(!isBadgeId(a)) - Number(!isBadgeId(b)));
  for (const id of ids.slice(0, MAX_IDS)) got[id] = boundDate(s.got[id], now);
  const revoked: Record<string, number> = {};
  for (const [id, at] of Object.entries(s.revoked ?? {}).slice(0, MAX_IDS)) {
    if (ID_RE.test(id)) revoked[id] = Math.min(at, now + DAY);
  }
  return {
    ...s,
    got,
    /* Un client ne peut pas annoncer une correction qui n'existe pas encore :
       `regraded: 999` faisait gagner ses dates à toutes les fusions. */
    ...(s.regraded ? { regraded: Math.min(Number(s.regraded) || 0, CORRECTION_VERSION) } : {}),
    ...(Object.keys(revoked).length ? { revoked } : {}),
  };
}

/**
 * B-1 : la collection reçue, fusionnée avec celle déjà en base, comme le fait
 * chaque appareil (store.ts : union des ids, date la plus ancienne, retraits
 * conservés). Un retrait stocké ne tombe que si le client RÉACCORDE le badge
 * (présent dans son `got`, absent de son `revoked`) — exactement ce que fait
 * `grant()` ; l'omettre ne le ressuscite plus.
 */
export function mergeStoredBadges(storedRaw: unknown, incomingRaw: unknown, now = Date.now()): string | null {
  if (typeof incomingRaw !== "string") return typeof storedRaw === "string" ? storedRaw : null;
  const inc = boundState(parseBadgeState(incomingRaw), now);
  if (typeof storedRaw !== "string") return JSON.stringify(inc);
  const old = boundState(parseBadgeState(storedRaw), now);
  /* V2-B-8 (28/11/2026) : seul un appareil AU MOINS aussi corrigé que la copie
     en base peut lever un retrait — un appareil périmé le ressuscitait. */
  const incNotOlder = versionOf(inc) >= versionOf(old);
  const oldRevoked = { ...old.revoked };
  if (incNotOlder) for (const id of Object.keys(inc.got)) if (!inc.revoked?.[id]) delete oldRevoked[id];
  const base: BadgeState = { ...old, revoked: Object.keys(oldRevoked).length ? oldRevoked : undefined };
  if (!base.revoked) delete base.revoked;
  const merged = mergeBadgeState(base, inc);
  /* V2-R-1 (28/11/2026) : regraded = min et redated = ET faisaient retomber à
     jamais un compte dont la copie en base datait d'avant le 24/11 — chaque
     appareil rejouait la correction, la révision montait sans fin. La copie la
     PLUS corrigée impose ses marques (l'envoi à égalité ; plafonnées par
     boundState à CORRECTION_VERSION) : mergeBadgeState a déjà retiré, du côté
     le moins corrigé, ce que la correction avait retiré. */
  const marks = incNotOlder ? inc : old;
  const v = versionOf(marks);
  if (v > 0) merged.regraded = v;
  else delete merged.regraded;
  if (marks.redated) merged.redated = true;
  else delete merged.redated;
  return JSON.stringify(merged);
}

/** Les faits : fusionnés comme le fait chaque appareil (facts.ts mergeFacts),
 *  et non plus remplacés — un appareil effaçait les gestes d'un autre (V2-R-4). */
function mergeStoredFacts(storedRaw: unknown, incomingRaw: unknown): string | null {
  if (typeof incomingRaw !== "string") return typeof storedRaw === "string" ? storedRaw : null;
  if (typeof storedRaw !== "string" || storedRaw === incomingRaw) return incomingRaw;
  return JSON.stringify(mergeFacts(parseFacts(storedRaw), parseFacts(incomingRaw)));
}

/** Les sceaux lisibles d'une copie : ids du catalogue, dates numériques. */
export function readSeals(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, at] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(at);
    if (isBadgeId(id) && Number.isFinite(n) && n > 0) out[id] = n;
  }
  return out;
}

/**
 * Le `badges` reçu par putData, nettoyé. Une sous-clé absente ou trop grosse
 * garde la copie en base au lieu de l'effacer (avant : l'envoi remplaçait tout).
 *
 * `sealed` vient de la copie en base ; jamais de l'envoi (le client ne le
 * connaît même pas). `trustIncomingSeals` : seulement quand « l'envoi » est
 * lui-même une ligne en base (absorption d'un compte, users.ts).
 */
export function cleanBadgesPayload(
  stored: unknown,
  incoming: unknown,
  now = Date.now(),
  trustIncomingSeals = false,
): unknown {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return incoming;
  const inc = incoming as Record<string, unknown>;
  const old = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const key of [BADGES_KEY, FACTS_KEY, PROGRESS_KEY]) {
    let v = inc[key];
    if (typeof v !== "string" || v.length > SUBKEY_MAX[key]) v = old[key];
    if (key === BADGES_KEY) v = mergeStoredBadges(old[key], v, now);
    else if (key === FACTS_KEY) v = mergeStoredFacts(old[key], v);
    if (typeof v === "string") out[key] = v;
  }
  const seals = { ...readSeals(old[SEALED_KEY]), ...(trustIncomingSeals ? readSeals(inc[SEALED_KEY]) : {}) };
  setSeals(out, seals);
  return out;
}

/** Range `seals` dans la charge, réduits aux badges qu'elle porte encore
 *  (un badge retiré par une correction perd son sceau). */
export function setSeals(payload: Record<string, unknown>, seals: Record<string, number>): void {
  const got = parseBadgeState(typeof payload[BADGES_KEY] === "string" ? (payload[BADGES_KEY] as string) : null).got;
  const kept: Record<string, number> = {};
  for (const id of Object.keys(seals).sort()) if (Object.prototype.hasOwnProperty.call(got, id)) kept[id] = seals[id];
  if (Object.keys(kept).length) payload[SEALED_KEY] = kept;
  else delete payload[SEALED_KEY];
}

/** Les badges obtenus et pas encore scellés que la liste peut juger. */
export function unsealedMeasurable(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const p = payload as Record<string, unknown>;
  const got = parseBadgeState(typeof p[BADGES_KEY] === "string" ? (p[BADGES_KEY] as string) : null).got;
  const seals = readSeals(p[SEALED_KEY]);
  return Object.keys(got).filter((id) => measurableFromList(id) && !seals[id]);
}

/** La charge renvoyée à l'appareil par le GET de la synchro : sans le sceau,
 *  que l'appareil n'a pas à connaître (et qui fausserait sa comparaison). */
export function withoutSeals(payload: unknown): unknown {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !(SEALED_KEY in payload)) return payload;
  const { [SEALED_KEY]: _s, ...rest } = payload as Record<string, unknown>;
  return rest;
}

/**
 * Ce que la page sert au visiteur (B-7, V2-B-4) : `{ v, got }` seulement — ids
 * du catalogue, dates bornées. Ni `revoked` (jusqu'à 148 Ko), ni `regraded`,
 * ni rien d'autre qu'une ligne ancienne aurait gardé. Chez son propriétaire,
 * les marques de correction restent : sa page fusionne cette copie avec celle
 * de l'appareil (mergeBadgeState), comme avant.
 */
export function servedBadges(s: BadgeState, now = Date.now(), owner = false): BadgeState {
  const got: Record<string, number> = {};
  for (const [id, at] of Object.entries(s.got)) if (isBadgeId(id)) got[id] = boundDate(at, now);
  return owner ? { ...s, got } : { v: 1, got };
}

/* ── B-4 : LES FAITS SERVIS AU VISITEUR ─────────────────────────────────────
   Seuls les noms que les mesures lisent, en liste blanche ; les saisons de
   bingo au format réel (`bingo:2026-FALL`, ExtraBlocks.tsx). Le stockage n'est
   pas touché : c'est la copie servie qui est filtrée. */
const FACT_NAMES = new Set<string>([
  ...BADGES.filter((b) => b.metric.k === "flag" || b.metric.k === "counter").map((b) => String(b.metric.name)),
  "listEpisodes", "listMinutes", "comeback", "dayOne", "customListAniList", "anilistLinked",
]);
const BINGO_RE = /^bingo:\d{4}-[A-Z]{4,6}$/;
/** Plus que tous les épisodes / minutes d'une vie : au-delà, c'est forgé. */
const COUNTER_MAX = 10_000_000;

export function servedFacts(raw: unknown, now = Date.now()): string | null {
  if (typeof raw !== "string" || raw.length > SUBKEY_MAX[FACTS_KEY]) return null;
  let p: any;
  try {
    p = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!p || typeof p !== "object") return null;
  const flags: Record<string, number> = {};
  for (const [k, at] of Object.entries(p.flags ?? {})) {
    const n = Number(at);
    if (FACT_NAMES.has(k) && Number.isFinite(n) && n > 0) flags[k] = Math.min(n, now + DAY);
  }
  const counters: Record<string, { n: number; at: number }> = {};
  for (const [k, v] of Object.entries<any>(p.counters ?? {})) {
    const n = Number(v?.n);
    if ((FACT_NAMES.has(k) || BINGO_RE.test(k)) && Number.isFinite(n) && n > 0) {
      counters[k] = { n: Math.min(Math.floor(n), COUNTER_MAX), at: Math.min(Number(v?.at) || 0, now + DAY) };
    }
  }
  const strs = (v: unknown, cap: number) =>
    Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.length <= 64).slice(-cap) : [];
  return JSON.stringify({
    v: 1,
    flags,
    counters,
    hosts: strs(p.hosts, 64),
    noPause: strs(p.noPause, 400),
    opSkipped: strs(p.opSkipped, 400),
    bothLangs: Array.isArray(p.bothLangs) ? p.bothLangs.map(Number).filter(Number.isFinite).slice(-400) : [],
    seen: strs(p.seen, 200),
  });
}

/* ── B-1 / B-2 : CE QUE LE VISITEUR PEUT RECALCULER LUI-MÊME ────────────────
   Les métriques qui se lisent dans la seule liste servie (statut, note,
   relectures, genres, formats, années, studios, titres) et la date du compte.
   Pas les épisodes ni les minutes (lecture locale, fil AniList), ni les tags,
   la popularité ou les sagas (cache d'œuvre de l'appareil, retiré de la
   sauvegarde par slimList), ni les gestes. */
const LIST_KINDS = new Set([
  "listSize", "genre", "format", "yearBefore", "decades", "years", "studio", "studioNamed",
  "alphabet", "works", "repeatSame", "accountAge",
]);
const LIST_COUNTS = new Set(["completed", "rated", "rewatched"]);

export function measurableFromList(id: string): boolean {
  const m = isBadgeId(id) ? BY_ID[id].metric : null;
  if (!m) return false;
  return LIST_KINDS.has(m.k) || (m.k === "count" && LIST_COUNTS.has(String(m.of)));
}

/**
 * B-2 : la barre publiée par le propriétaire, telle qu'un visiteur la montre.
 * Sur une métrique de liste, la mesure du visiteur fait foi (mêmes données).
 * Ailleurs (épisodes lus ici, fil, gestes), la barre publiée reste — c'est la
 * seule source — mais son objectif est celui que le visiteur mesure, ou celui
 * du catalogue quand il est fixe : `b` n'est plus libre.
 */
export function publishedBar(id: string, v: [number, number], mine: Progress): [number, number] {
  if (mine && measurableFromList(id)) return mine;
  const n = BY_ID[id]?.metric.n ?? 0;
  const goal = mine ? mine[1] : n > 0 ? n : v[1];
  return [v[0], goal];
}

/* Le filtre « moitié » (`contradicted`, vague 1) est remplacé par le SCEAU
   (28/11/2026, décision de Luc) : lib/badges/seal.ts. */
