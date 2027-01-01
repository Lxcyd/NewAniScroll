/**
 * Cloud backup of the local stores, for a signed-in account.
 *
 * Deliberately a LISTENER, not a rewrite: every store already announces its
 * changes with a CustomEvent (aniscroll:localList:change, …), so this module
 * subscribes and pushes. No existing store is modified, and a store that is
 * never touched is never pushed.
 *
 * Independent from lib/list/syncEngine.ts, which pushes to AniList. The two
 * can run at the same time on the same list without knowing about each other:
 * AniList owns the anime list, this owns the backup of the device.
 *
 * Conflict rule is last-writer-wins PER CATEGORY, arbitrated by the server's
 * `rev` — except the collections (list, progress, history, badges), merged row
 * by row (see MERGERS). The one case the user is asked about is a category that moved on
 * both sides since the last pull (see CloudMergeModal).
 */

import { leaveIfExpired } from "@/lib/auth/sessionExpired";
import { LOCAL_LIST_EVENT } from "./localList";
import { QUEUE_EVENT } from "./queue";
import { HISTORY_EVENT } from "../profile/history";
import { depuisQuand, recoit, type Recu } from "../notifications/boite";
import { DATA_KINDS, type DataKind } from "../auth/userData";
import { mergeIntoLocal } from "../badges/store";
import { mergeFactsIntoLocal } from "../badges/facts";
import { mergeProgressIntoLocal } from "../badges/publishedProgress";

const ENDPOINT = "/api/v2/account/sync";
/** Coalesce bursts: finishing an episode touches three stores at once. */
const DEBOUNCE_MS = 5000;
/** Entre deux envois, sauf en quittant ou en cachant la page (31/12/2026). */
const ECART_MS = 30_000;
/** Revisions we last saw from the server, per category. */
const REV_KEY = "aniscroll:cloudRev";
/** Les lignes (liste, historique) au dernier etat COMMUN avec le compte, et sa date. */
const BASE_KEY = "aniscroll:cloudBase";
/** Ce qui a change ici et n'est pas encore parti : { categorie: date }. */
const DIRTY_KEY = "aniscroll:cloudDirty";
/** Retour au premier plan ou du reseau : au plus une relecture par 5 min. */
const REFRESH_MS = 5 * 60_000;
/** Une liste ne part pas sans avoir ete relue depuis moins de 20 s. */
const FRESH_MS = 20_000;

/**
 * Which localStorage keys make up each category.
 *
 * `favourites` has no entry: favourites live on AniList
 * (lib/anilist/favouritesCache.ts, a sessionStorage cache), so they are
 * already persisted server-side and clearing the cache doesn't lose them.
 * The kind stays declared for the day a local favourites store exists.
 */
const KEYS: Partial<Record<DataKind, string[]>> = {
  list: ["aniscroll:localList"],
  progress: ["aniscroll:progress"],
  queue: ["aniscroll:queue"],
  recent: ["artplayer_settings"],
  player: [
    "aniscroll:playerPrefs",
    "aniscroll:lecteurs",
    "aniscroll:keybindings:v5",
    "aniscroll:volume",
    "aniscroll:muted",
    "aniscroll:playbackRate",
    "autoplay",
    "autoNext",
    "ambient_lights",
  ],
  /* `badgeProgress` : les barres publiées pour les visiteurs du profil
     (lib/badges/publishedProgress.ts). */
  badges: ["aniscroll:badges", "aniscroll:badgeFacts", "aniscroll:badgeProgress"],
};

/**
 * Les catégories qui se FUSIONNENT au lieu de s'écraser.
 *
 * Le dernier-écrivain-gagne convient à un réglage : deux appareils qui n'ont
 * pas la même couleur d'accent, l'un des deux a raison et c'est le plus récent.
 * Il ne convient pas à une COLLECTION. Le téléphone débloque « Minuit pile »,
 * l'ordinateur débloque « Vingt en un jour », et le premier des deux à
 * atteindre le serveur perdrait le sien.
 *
 * `badges` déclare donc son propre recollement (union des badges, date la plus
 * ancienne — cf. lib/badges/store.ts), appliqué À LA PLACE de l'écrasement à la
 * réception. Le reste du fichier ne change pas.
 */
const MERGERS: Partial<Record<DataKind, (payload: unknown) => boolean>> = {
  badges: (payload) => {
    if (!payload || typeof payload !== "object") return false;
    const p = payload as Record<string, unknown>;
    let touched = false;
    if (typeof p["aniscroll:badges"] === "string") {
      touched = mergeIntoLocal(p["aniscroll:badges"] as string) || touched;
    }
    /* Les FAITS se fusionnent aussi : écrasés, les lecteurs utilisés sur un
       appareil disparaissaient au passage du suivant (cf. mergeFacts). */
    if (typeof p["aniscroll:badgeFacts"] === "string") {
      touched = mergeFactsIntoLocal(p["aniscroll:badgeFacts"] as string) || touched;
    }
    /* Les barres publiées : la mesure la plus récente gagne. */
    if (typeof p["aniscroll:badgeProgress"] === "string") {
      touched = mergeProgressIntoLocal(p["aniscroll:badgeProgress"] as string) || touched;
    }
    return touched;
  },
  /* LA PROGRESSION SE FUSIONNE AUSSI (06/11/2026, Luc : le 6 novembre comptait
     2 épisodes au lieu de 8). C'est une collection : une entrée par épisode.
     Écrasée en bloc, la table de l'appareil qui écrivait en dernier effaçait
     les épisodes vus sur l'autre — localhost et aniscroll.com sont deux
     appareils pour le navigateur. Ici, épisode par épisode, la date la plus
     récente gagne. Vrai dès que local et serveur diffèrent : l'union doit
     repartir vers le serveur (cf. le commentaire de pullAll). Un « tout
     effacer » sur un appareil ne se propage plus : l'autre rapporte ses
     épisodes. */
  progress: (payload) => {
    const raw = (payload as Record<string, unknown> | null)?.["aniscroll:progress"];
    if (typeof raw !== "string") return false;
    try {
      type E = { updatedAt?: number };
      const cloud = JSON.parse(raw) as Record<string, E>;
      const local = JSON.parse(localStorage.getItem("aniscroll:progress") || "{}") as Record<string, E>;
      let differs = false;
      let changed = false;
      for (const [k, e] of Object.entries(cloud)) {
        const mine = local[k];
        if (!mine || Number(e?.updatedAt) > Number(mine.updatedAt)) {
          local[k] = e;
          changed = true;
        } else if (Number(e?.updatedAt) !== Number(mine.updatedAt)) differs = true;
      }
      for (const k of Object.keys(local)) if (!(k in cloud)) differs = true;
      if (changed) localStorage.setItem("aniscroll:progress", JSON.stringify(local));
      return changed || differs;
    } catch {
      return false;
    }
  },
  /* LA LISTE, ANIME PAR ANIME (22/12/2026). Elle etait remplacee en bloc : un
     telephone reste ouvert perdait ce qu'il n'avait pas encore envoye, et sa
     vieille liste, renvoyee ensuite, effacait du compte l'anime ajoute sur le PC
     (pour le serveur, une ligne absente est une suppression). Fusion A TROIS :
     ici, le compte, et le dernier etat commun (BASE_KEY), seul a dire si une
     ligne manquante a ete retiree ou jamais recue. */
  list: (payload) => {
    const raw = (payload as Record<string, unknown> | null)?.[LIST_KEY];
    if (typeof raw !== "string") return false;
    try {
      const before = localStorage.getItem(LIST_KEY) || "{}";
      const merged = JSON.stringify(mergeRows(JSON.parse(before), JSON.parse(raw), readBase("list"), "updatedAt"));
      if (merged === before) return false;
      localStorage.setItem(LIST_KEY, merged);
      return true;
    } catch {
      return false;
    }
  },
  /* L'HISTORIQUE AUSSI (25/11/2026, Luc : son profil vu en navigation privée
     montrait Firefly Wedding dans « Vu récemment » et « Regarde en ce moment »,
     son propre navigateur non). Une ligne par anime : écrasé en bloc, le store
     de dev.aniscroll.com ignorait ce que localhost avait poussé, et l'aurait
     effacé du compte à son prochain envoi. Ici, anime par anime, la ligne la
     plus récente (`createdAt`) gagne. Une ligne retirée reste retirée
     (22/12/2026) : l'état commun dit qu'elle y était. */
  recent: (payload) => {
    const raw = (payload as Record<string, unknown> | null)?.[ROWS.recent];
    if (typeof raw !== "string") return false;
    try {
      const before = localStorage.getItem(ROWS.recent) || "{}";
      const merged = JSON.stringify(mergeRows(JSON.parse(before), JSON.parse(raw), readBase("recent"), "createdAt", true));
      if (merged === before) return false;
      localStorage.setItem(ROWS.recent, merged);
      return true;
    } catch {
      return false;
    }
  },
};

type Row = Record<string, unknown>;
type Base = { at: number; ids: string[] };
/** Les collections ou une ligne absente veut dire « retiree ». */
const ROWS = { list: "aniscroll:localList", recent: "artplayer_settings" } as const;
type RowKind = keyof typeof ROWS;

/** Le compte gagne a date egale : deux appareils a egalite se renverraient sinon
 *  leur version sans fin. Les champs que lui n'a pas (cache d'oeuvre) restent. */
export function mergeRows(
  local: Record<string, Row>,
  cloud: Record<string, Row>,
  base: Base | null,
  field: "updatedAt" | "createdAt",
  /** Sans etat commun : garder tout ce qui n'est qu'ici (l'historique). */
  keepAll = false,
): Record<string, Row> {
  const at = (e: Row | undefined) => {
    const v = e?.[field];
    const n = typeof v === "number" ? v : Date.parse(String(v ?? ""));
    return Number.isFinite(n) ? n : 0;
  };
  const known = new Set(base?.ids ?? []);
  /* Premiere fois sans etat commun : seule une ligne plus recente que tout ce
     que le compte contient est tenue pour un ajout d'ici. */
  let newest = 0;
  if (!base) for (const e of Object.values(cloud)) newest = Math.max(newest, at(e));
  const out: Record<string, Row> = {};
  for (const [id, c] of Object.entries(cloud)) {
    const l = local[id];
    if (!l) {
      /* Retiree ici depuis l'etat commun, et pas retouchee ailleurs apres. */
      if (base && known.has(id) && at(c) <= base.at) continue;
      out[id] = c;
    } else if (at(l) > at(c)) out[id] = l;
    else {
      out[id] = { ...c };
      for (const [f, v] of Object.entries(l)) if (out[id][f] === undefined && v !== undefined) out[id][f] = v;
    }
  }
  for (const [id, l] of Object.entries(local)) {
    if (id in cloud) continue;
    if (base ? !known.has(id) || at(l) > base.at : keepAll || at(l) > newest) out[id] = l;
  }
  return out;
}

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
type Bases = Partial<Record<RowKind, Base>>;
function readBase(kind: RowKind): Base | null {
  const b = readJson<Bases>(BASE_KEY)?.[kind];
  return b && Array.isArray(b.ids) ? b : null;
}
function writeBase(kind: RowKind, payload: unknown, at: number): void {
  const raw = (payload as Record<string, unknown> | null)?.[ROWS[kind]];
  if (typeof raw !== "string") return;
  try {
    const next: Bases = { ...readJson<Bases>(BASE_KEY), [kind]: { at, ids: Object.keys(JSON.parse(raw)) } };
    localStorage.setItem(BASE_KEY, JSON.stringify(next));
  } catch {
    /* best-effort */
  }
}
const isRowKind = (k: DataKind): k is RowKind => k in ROWS;
const readDirty = () => readJson<Partial<Record<DataKind, number>>>(DIRTY_KEY) ?? {};
function writeDirty(next: Partial<Record<DataKind, number>>): void {
  try {
    if (Object.keys(next).length) localStorage.setItem(DIRTY_KEY, JSON.stringify(next));
    else localStorage.removeItem(DIRTY_KEY);
  } catch {
    /* best-effort */
  }
}

/**
 * `prefs` is everything else under the aniscroll: prefix, discovered at read
 * time so a preference added later is backed up without touching this file.
 * The exclusions are the keys owned by another category, the device-local
 * identity, and the caches that would be wrong on another machine.
 */
const PREFS_EXCLUDED = new Set<string>([
  ...Object.values(KEYS).flat(),
  "aniscroll:guest",
  "aniscroll:cloudRev",
  "aniscroll:cloudBase",
  "aniscroll:cloudDirty",
  "aniscroll:runtimes",
  "aniscroll:serverPerf",
  "aniscroll:serverPerf:shared",
  /* Le vocabulaire du catalogue (tous les genres, tous les tags) et le drapeau
     du rattrapage : des caches, pas des données de l'utilisateur. Le premier
     pèse plusieurs dizaines de kilo-octets et se retrouve gratuitement ;
     sauvegarder les deux gonflerait la catégorie `prefs` à chaque appareil
     sans rien préserver. */
  "aniscroll:badgeVocab",
  "aniscroll:badgeMetaDone",
  /* Copies du fil AniList, déjà rangé sur le compte à part. */
  "aniscroll:anilistFeedHours",
  "aniscroll:anilistFeedEvents",
  "aniscroll:anilistFeedCompletions",
  "aniscroll:badgeAiring",
  /* La file d'envoi vers AniList est propre à l'appareil : recopiée sur un
     autre, elle y serait rejouée une seconde fois, potentiellement après que
     celui-ci l'a déjà vidée (lib/list/anilistOutbox.ts). */
  "aniscroll:anilistOutbox",
  /* B-6 : l'empreinte de la dernière collection sauvegardée, propre à l'appareil. */
  "aniscroll:badgesSynced",
  /* L'abonnement push d'UN appareil et « fenetre deja montree » : recopies par le
     compte, l'iPhone allume faisait taire la proposition sur le PC (24/12/2026). */
  "aniscroll:push",
  "aniscroll:pushProposee",
  "aniscroll:notifReadIds",
  "aniscroll:resumeReminder",
  "aniscroll:sequelMention",
]);
/** Tout ce qui commence ainsi est propre a l'appareil, par convention. */
const ICI = "aniscroll:ici:";

/** L'ordre des langues (lib/prefs/langPref) : sans le prefixe, il ne quittait jamais l'appareil, et le
    telephone ouvrait en VOSTFR un compte regle sur VF (26/12/2026). */
const LANGUES_KEY = "lang_pref_order";

function isPrefsKey(key: string): boolean {
  if (key === LANGUES_KEY) return true;
  if (!key.startsWith("aniscroll:")) return false;
  if (PREFS_EXCLUDED.has(key) || key.startsWith(ICI)) return false;
  // Per-anime score caches: volume of rows, no value off this device.
  if (key.startsWith("aniscroll:scores:")) return false;
  return true;
}

/**
 * « REGLAGES COMMUNS AUX APPAREILS » ETEINT (26/12/2026, Luc). Les reglages d'affichage et de lecteur
 * de cet appareil ne partent plus et ne recoivent plus rien. Tout le reste de `prefs` (profil,
 * notifications, synchro AniList…) reste commun, et un envoi remplace la categorie ENTIERE : ceux du
 * compte sont donc gardes a part (COMPTE_KEY) et renvoyes tels quels, sinon l'appareil les effacerait
 * chez les autres.
 */
const A_PART_KEY = "aniscroll:ici:reglages";
const COMPTE_KEY = "aniscroll:ici:reglagesCompte";
const D_APPAREIL = new Set<string>([
  "aniscroll:accent",
  "aniscroll:titlePref",
  "aniscroll:lang",
  LANGUES_KEY,
  "aniscroll:clickTarget",
  "aniscroll:hideSpoilers",
  "aniscroll:hideSpoilers:portee",
  "aniscroll:showAdult",
  "aniscroll:sansCourts",
  "aniscroll:dataSaver",
  "aniscroll:preview:enabled",
  "aniscroll:preview:delay:v3",
  "aniscroll:preview:volume",
  "aniscroll:preview:muted",
  "aniscroll:badges:fx",
  "aniscroll:affiche:infos",
]);
export function reglagesAPart(): boolean {
  try {
    return localStorage.getItem(A_PART_KEY) === "1";
  } catch {
    return false;
  }
}
/** Dans une copie du compte, ce qui est propre a un appareil. */
function duCompte(payload: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries((payload ?? {}) as Record<string, string>).filter(([k, v]) => D_APPAREIL.has(k) && typeof v === "string"));
}
function gardeCompte(payload: unknown): void {
  try {
    localStorage.setItem(COMPTE_KEY, JSON.stringify(duCompte(payload)));
  } catch {
    /* best-effort */
  }
}

function prefsKeys(): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && isPrefsKey(key)) out.push(key);
  }
  return out;
}

function keysFor(kind: DataKind): string[] {
  return kind === "prefs" ? prefsKeys() : KEYS[kind] ?? [];
}

/**
 * LA LISTE PART SANS SON CACHE D'ŒUVRE (23/10/2026).
 *
 * Le rattrapage des badges (lib/badges/metaBackfill.ts) range dans chaque entrée
 * les tags, les relations et la popularité de l'anime : ~600 octets sur ~1,1 Ko
 * par entrée. Pour une liste AniList de 686 titres, la catégorie frôlait le
 * plafond d'1 Mo (MAX_PAYLOAD_BYTES) — refusée, la sauvegarde du compte restait
 * figée sur une vieille liste de 11 titres, celle que le profil sert quand
 * AniList tombe. Ce sont des données d'œuvre, que l'appareil retrouve tout seul :
 * on ne les envoie pas, et on garde celles de l'appareil à la réception.
 */
const LIST_KEY = "aniscroll:localList";
const LIST_CACHE_FIELDS = ["tags", "relIds", "popularity"] as const;

function slimList(raw: string): string {
  try {
    const map = JSON.parse(raw) as Record<string, Record<string, unknown>>;
    const out: Record<string, Record<string, unknown>> = {};
    for (const [id, e] of Object.entries(map)) {
      const copy = { ...e };
      for (const f of LIST_CACHE_FIELDS) delete copy[f];
      out[id] = copy;
    }
    return JSON.stringify(out);
  } catch {
    return raw;
  }
}

/** La liste reçue, avec le cache d'œuvre que CET appareil avait déjà. */
function withLocalCache(incoming: string): string {
  try {
    const local = JSON.parse(localStorage.getItem(LIST_KEY) || "{}") as Record<
      string,
      Record<string, unknown>
    >;
    const map = JSON.parse(incoming) as Record<string, Record<string, unknown>>;
    for (const [id, e] of Object.entries(map)) {
      const before = local[id];
      if (!before) continue;
      for (const f of LIST_CACHE_FIELDS) if (e[f] === undefined && before[f] !== undefined) e[f] = before[f];
    }
    return JSON.stringify(map);
  } catch {
    return incoming;
  }
}

/** A category's payload is the raw strings, keyed by storage key. */
function readKind(kind: DataKind): Record<string, string> | null {
  const aPart = reglagesAPart();
  if (aPart && kind === "player") return null;
  const keys = keysFor(kind);
  const payload: Record<string, string> = aPart && kind === "prefs" ? readJson<Record<string, string>>(COMPTE_KEY) ?? {} : {};
  for (const key of keys) {
    if (aPart && D_APPAREIL.has(key)) continue;
    const value = localStorage.getItem(key);
    if (value != null) payload[key] = key === LIST_KEY ? slimList(value) : value;
  }
  return Object.keys(payload).length ? payload : null;
}

/** L'ordre des langues du compte, sur un appareil qui n'en a aucun : rien a arbitrer, meme quand le
    reste des reglages attend un choix. La page de lecture l'attend (`aniscroll:languesRecues`). */
function recoitLangues(payload: unknown): void {
  const v = (payload as Record<string, unknown> | null)?.[LANGUES_KEY];
  if (typeof v !== "string" || localStorage.getItem(LANGUES_KEY)) return;
  try {
    localStorage.setItem(LANGUES_KEY, v);
  } catch {
    return;
  }
  window.dispatchEvent(new CustomEvent("aniscroll:languesRecues"));
}

function writeKind(payload: unknown): void {
  if (!payload || typeof payload !== "object") return;
  const aPart = reglagesAPart();
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (typeof value !== "string") continue;
    // Une vieille sauvegarde du compte porte encore ces cles d'appareil.
    if (key.startsWith(ICI) || key.startsWith("aniscroll:push")) continue;
    if (aPart && D_APPAREIL.has(key)) continue;
    try {
      localStorage.setItem(key, key === LIST_KEY ? withLocalCache(value) : value);
    } catch {
      /* quota — best effort */
    }
  }
}

/** Les deux copies d'une catégorie portent-elles exactement les mêmes clés et
 *  valeurs (dans n'importe quel ordre) ? */
function sameData(local: Record<string, string>, remote: unknown): boolean {
  if (!remote || typeof remote !== "object") return false;
  const r = remote as Record<string, unknown>;
  const keys = Object.keys(local);
  return keys.length === Object.keys(r).length && keys.every((k) => r[k] === local[k]);
}

function readRevs(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(REV_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function writeRevs(patch: Record<string, number>): void {
  try {
    localStorage.setItem(REV_KEY, JSON.stringify({ ...readRevs(), ...patch }));
  } catch {
    /* best-effort */
  }
}

/**
 * CE QUE LE COMPTE A DEJA (31/12/2026) : { categorie: [revision, empreinte] }. Une minute de visite
 * renvoyait neuf fois des copies identiques : chaque page quittee envoyait, et celle d'apres
 * recommencait quand la reponse n'avait pas pu etre lue. Jamais pour `badges`, que le serveur
 * doit remesurer. Seuls les envois automatiques passent par ici : un choix explicite part toujours.
 */
const ENVOYE_KEY = "aniscroll:ici:cloudEnvoye";
type Envoye = Partial<Record<DataKind, [number, string]>>;
function empreinte(payload: unknown): string {
  const s = JSON.stringify(payload);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${s.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
function noteEnvoye(copies: [DataKind, number, unknown][]): void {
  if (!copies.length) return;
  const next = readJson<Envoye>(ENVOYE_KEY) ?? {};
  for (const [kind, rev, payload] of copies) if (kind !== "badges") next[kind] = [rev, empreinte(payload)];
  try {
    localStorage.setItem(ENVOYE_KEY, JSON.stringify(next));
  } catch {
    /* best-effort : au pire, un envoi de trop */
  }
}
function dejaSurLeCompte(kind: DataKind): boolean {
  const e = readJson<Envoye>(ENVOYE_KEY)?.[kind];
  if (kind === "badges" || !e || e[0] !== readRevs()[kind]) return false;
  const payload = readKind(kind);
  return !!payload && empreinte(payload) === e[1];
}

const SIGNUP_KEY = "aniscroll:justSignedUp";
/** L'inscription vient de réussir depuis ce navigateur : le premier pull ne
 *  posera pas la question « quelle copie garder ? » (cf. pullAll). */
export function markJustSignedUp(): void {
  try {
    sessionStorage.setItem(SIGNUP_KEY, "1");
  } catch {
    /* rien */
  }
}

/** Everything, as one object — used by signup to carry a guest's data over. */
export function snapshotAll(): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  const out: Record<string, unknown> = {};
  for (const kind of DATA_KINDS) {
    const payload = readKind(kind);
    if (payload) out[kind] = payload;
  }
  return out;
}

export type PullResult = {
  /** Categories the server had that we applied locally. */
  applied: DataKind[];
  /** Categories that changed on BOTH sides — the user has to arbitrate. */
  conflicts: DataKind[];
};

/**
 * Fetch the server state and apply what is unambiguous.
 *
 * A category is applied when the device has nothing for it, or when its
 * revision moved while the local copy did not. Anything else is reported as a
 * conflict and left untouched — this function never silently overwrites a
 * device's data.
 *
 * `force` is the answer to that conflict once the visitor has confirmed it:
 * the account's copy replaces this device's, every category, no questions.
 */
/** Les catégories fusionnées au dernier pull : `start` les renvoie aussitôt. */
const mergedSincePull = new Set<DataKind>();
/** Les catégories en conflit au dernier pull : `start` ne les pousse pas. */
const heldForConflict = new Set<DataKind>();
/** Un pull a abouti : l'appareil connaît l'état du compte. */
let pulledOk = false;
let lastPullAt = 0;
let pulling: Promise<PullResult> | null = null;

/** Une seule lecture a la fois : deux fusions croisees se marcheraient dessus. */
export async function pullAll(options?: { force?: boolean }): Promise<PullResult> {
  while (pulling) {
    const same = await pulling.catch(() => null);
    if (same && !options?.force) return same;
  }
  pulling = doPull(options);
  try {
    return await pulling;
  } finally {
    pulling = null;
  }
}

/** Les categories a reprendre du compte, sans question (`rejoinsReglages`). */
const reprises = new Set<DataKind>();
/** Avant de recevoir ceux du compte : un reglage qu'il n'a pas revient a sa valeur d'office. */
function oublieReglages(kind: DataKind): void {
  const cles = kind === "player" ? KEYS.player ?? [] : kind === "prefs" ? Array.from(D_APPAREIL) : [];
  for (const k of cles) localStorage.removeItem(k);
}

/** Cet appareil garde ses reglages. Ce qui attendait part d'abord : c'etait encore commun.
    Faux si le compte ne repond pas. */
export async function separeReglages(): Promise<boolean> {
  if (reglagesAPart()) return true;
  const dus = (["prefs", "player"] as DataKind[]).filter((k) => readDirty()[k]);
  if (dus.length) {
    await pushKinds(dus);
    if (dus.some((k) => readDirty()[k])) return false;
  }
  const avant = readKind("prefs");
  try {
    localStorage.setItem(COMPTE_KEY, JSON.stringify(duCompte(avant)));
    localStorage.setItem(A_PART_KEY, "1");
  } catch {
    return false;
  }
  return true;
}

/** Cet appareil reprend les reglages du compte, a la place des siens. Faux si le compte ne repond pas. */
export async function rejoinsReglages(): Promise<boolean> {
  if (!reglagesAPart()) return true;
  /* Une notification reglee ici n'est peut-etre pas partie : elle part d'abord. */
  if (readDirty().prefs) {
    await send(["prefs"], false);
    if (readDirty().prefs) return false;
  }
  while (pulling) await pulling.catch(() => null);
  localStorage.removeItem(A_PART_KEY);
  reprises.add("prefs").add("player");
  const avant = lastPullAt;
  lastPullAt = 0;
  await pullAll().catch(() => null);
  reprises.clear();
  if (!lastPullAt) {
    lastPullAt = avant;
    localStorage.setItem(A_PART_KEY, "1");
    return false;
  }
  localStorage.removeItem(COMPTE_KEY);
  const reste = readDirty();
  delete reste.player;
  writeDirty(reste);
  pending.delete("player");
  return true;
}

/**
 * Les revisions que cet appareil a deja, pour que le compte ne renvoie pas leur contenu.
 * Seulement la ou `doPull` ne le lirait pas : au moindre doute, la categorie n'est pas annoncee et
 * revient en entier. `prefs` toujours en entier : les langues et les reglages gardes a part.
 */
function dejaIci(force?: boolean): Partial<Record<DataKind, number>> {
  const out: Partial<Record<DataKind, number>> = {};
  if (force || reglagesAPart()) return out;
  const revs = readRevs();
  const dirty = readDirty();
  for (const kind of DATA_KINDS) {
    const rev = revs[kind];
    if (kind === "prefs" || !Number.isInteger(rev) || dirty[kind] || reprises.has(kind)) continue;
    if (isRowKind(kind) && !readBase(kind)) continue;
    if (keysFor(kind).some((k) => localStorage.getItem(k) != null)) out[kind] = rev;
  }
  return out;
}

async function doPull(options?: { force?: boolean }): Promise<PullResult> {
  const result: PullResult = { applied: [], conflicts: [] };
  if (typeof window === "undefined") return result;

  const askedAt = Date.now();
  const annonce = Object.entries(dejaIci(options?.force)).map(([k, r]) => `${k}:${r}`).join(",");
  const res = await fetch(`${ENDPOINT}?boite=${depuisQuand()}${annonce ? `&revs=${annonce}` : ""}`);
  if (!res.ok) {
    void leaveIfExpired(res); // 29/11/2026
    return result;
  }
  const { data, boite } = (await res.json()) as {
    data: { kind: DataKind; payload: unknown; rev: number; updatedAt?: number; same?: boolean }[];
    /** Absente : pas de reponse cette fois. `null` : pas de notifications ici. */
    boite?: Recu | null;
  };
  if (boite !== undefined) recoit(boite);
  const dirty = readDirty();

  const revs = readRevs();
  const nextRevs: Record<string, number> = {};
  let justSignedUp = false;
  try {
    justSignedUp = sessionStorage.getItem(SIGNUP_KEY) === "1";
    sessionStorage.removeItem(SIGNUP_KEY);
  } catch {
    /* stockage refusé : la comparaison des copies prend le relais */
  }

  const aPart = reglagesAPart();
  for (const entry of data ?? []) {
    if (aPart && entry.kind === "player") continue;
    // Avant toute comparaison : ce que les autres appareils ont regle depuis.
    if (aPart && entry.kind === "prefs") gardeCompte(entry.payload);
    if (!aPart && entry.kind === "prefs") recoitLangues(entry.payload);
    const local = readKind(entry.kind);
    const known = revs[entry.kind];

    const merge = MERGERS[entry.kind];

    /* Revenue sans contenu : rien a appliquer. Si l'appareil a change pendant la demande (envoi
       parti, donnees effacees), on ne conclut rien : la prochaine lecture la redemandera. */
    if (entry.same) {
      if (known === entry.rev && local) nextRevs[entry.kind] = entry.rev;
      continue;
    }

    if (options?.force || !local || reprises.has(entry.kind)) {
      if (reprises.has(entry.kind)) oublieReglages(entry.kind);
      // Nothing here (or the visitor asked for the cloud to win outright) —
      // the cloud copy replaces whatever this device had.
      writeKind(entry.payload);
      nextRevs[entry.kind] = entry.rev;
      result.applied.push(entry.kind);
    } else if (known === entry.rev) {
      // We are already on this revision; local edits since then are ours to push.
      nextRevs[entry.kind] = entry.rev;
      /* Appareil d'avant la fusion a trois : il prend l'etat commun au passage. */
      if (isRowKind(entry.kind) && !readBase(entry.kind)) writeBase(entry.kind, entry.payload, askedAt);
    } else if (merge && !(entry.kind === "list" && known == null)) {
      /* (La liste d'un appareil jamais synchronise passe plus bas : la, la
         question se pose vraiment.) */
      /* UNE CATÉGORIE FUSIONNABLE N'A PAS DE CONFLIT À ARBITRER.
         Les deux côtés ont bougé ? Tant mieux : on prend les deux. C'est tout
         l'intérêt d'une union — il n'y a pas de question à poser à
         l'utilisateur, et il ne faut surtout pas la lui poser, sans quoi
         débloquer un badge sur son téléphone ouvrirait une fenêtre de conflit
         sur son ordinateur.

         La révision n'est PAS enregistrée : le local vient de changer (il porte
         maintenant l'union), donc il doit repartir vers le serveur au prochain
         passage, et c'est `pushKinds` qui posera la révision de la version
         fusionnée. */
      const changed = merge(entry.payload);
      if (changed) result.applied.push(entry.kind);
      /* LE SERVEUR N'A PAS TOUT (24/11/2026) : un badge accordé ici avant ce
         pull — « Là depuis la bêta », dans les secondes qui suivent la
         connexion — ne change pas la copie locale à la fusion (elle l'a déjà).
         Sans ce test, la révision était prise et le badge ne partait jamais :
         le profil public, qui lit le serveur, ne l'a montré à personne. */
      const now = readKind(entry.kind);
      if (changed || (now && !sameData(now, entry.payload))) mergedSincePull.add(entry.kind);
      else nextRevs[entry.kind] = entry.rev;
    } else if (known == null && sameData(local, entry.payload)) {
      /* LE COMPTE QUI VIENT D'ÊTRE CRÉÉ (24/11/2026) : l'inscription emporte les
         données du navigateur (`snapshotAll`), et le premier pull les retrouvait
         des deux côtés sans révision connue — un « conflit » entre deux copies
         identiques, et une fenêtre « remplacer ? » incompréhensible au premier
         contact. Identiques : rien à arbitrer, on prend la révision. */
      nextRevs[entry.kind] = entry.rev;
    } else if (known == null && justSignedUp) {
      /* LE COMPTE VIENT D'ÊTRE CRÉÉ DEPUIS CE NAVIGATEUR (24/11/2026, Luc) : ce
         qu'il contient, c'est ce navigateur qui vient de le lui donner. Rien à
         arbitrer — même si une valeur a bougé ici depuis l'envoi — ce
         navigateur fait foi et repart vers le compte. La question ne se pose
         qu'à une CONNEXION à un compte qui existait déjà. */
      mergedSincePull.add(entry.kind);
    } else if (known == null) {
      // Both sides have data and this device never synced: only the user knows.
      result.conflicts.push(entry.kind);
    } else if ((dirty[entry.kind] ?? 0) > (entry.updatedAt ?? Infinity)) {
      /* Change ici APRES la derniere ecriture du compte, et pas encore parti
         (reseau coupe, onglet ferme) : le plus recent gagne, il repart. */
      mergedSincePull.add(entry.kind);
    } else {
      // Server moved on without us: another device wrote after our last pull.
      writeKind(entry.payload);
      nextRevs[entry.kind] = entry.rev;
      result.applied.push(entry.kind);
    }
  }

  /* Le compte d'avant le 26/12/2026 ne connait pas l'ordre des langues : cet appareil le lui donne. */
  const prefs = (data ?? []).find((e) => e.kind === "prefs");
  if (prefs && !aPart && nextRevs.prefs != null && localStorage.getItem(LANGUES_KEY) && !(prefs.payload as Record<string, unknown> | null)?.[LANGUES_KEY])
    mergedSincePull.add("prefs");

  writeRevs(nextRevs);
  const pareilles: [DataKind, number, unknown][] = [];
  for (const e of data ?? []) {
    const ici = !e.same && nextRevs[e.kind] === e.rev ? readKind(e.kind) : null;
    if (ici && sameData(ici, e.payload)) pareilles.push([e.kind, e.rev, ici]);
  }
  noteEnvoye(pareilles);
  /* Alignees sur le compte : c'est le nouvel etat commun. */
  for (const e of data ?? [])
    if (isRowKind(e.kind) && nextRevs[e.kind] != null && revs[e.kind] !== e.rev) writeBase(e.kind, e.payload, askedAt);
  lastPullAt = Date.now();
  heldForConflict.clear();
  result.conflicts.forEach((k) => heldForConflict.add(k));
  pulledOk = true;
  if (result.applied.length) {
    // Every store listens to `storage` as well as its own event, so a single
    // notification is enough to refresh the whole UI.
    window.dispatchEvent(new StorageEvent("storage"));
    /* Signal SÉPARÉ pour l'évaluateur de badges : il doit réévaluer (ces
       données peuvent mériter des badges) mais sans rien annoncer. Ce qui
       arrive d'un autre appareil n'a pas été fait à l'instant, et l'annoncer
       ferait défiler en rafale la semaine passée devant l'autre écran.
       Cf. lib/badges/evaluate.ts. */
    window.dispatchEvent(new CustomEvent("aniscroll:cloudPull"));
  }
  /* Même sans changement : les données du compte sont maintenant à jour ici.
     Sauf conflit, où l'utilisateur n'a pas encore choisi quelle copie garder. */
  if (!result.conflicts.length) {
    (window as Window & { __aniscrollCloudPulled?: boolean }).__aniscrollCloudPulled = true;
    window.dispatchEvent(new CustomEvent("aniscroll:cloudPullDone"));
  }
  return result;
}

/** Push the given categories now, ignoring the debounce. */
export async function pushKinds(kinds: DataKind[]): Promise<void> {
  if (typeof window === "undefined" || !kinds.length) return;

  const readAt = Date.now();
  const entries: Record<string, unknown> = {};
  for (const kind of kinds) {
    const payload = readKind(kind);
    if (payload) entries[kind] = payload;
  }
  if (!Object.keys(entries).length) return;

  /* Réseau coupé : `fetch` REJETTE, et `flush` appelle sans attendre (`void`) —
     l'erreur remontait non rattrapée. Le prochain changement renverra tout. */
  const body = JSON.stringify({ entries });
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      /* Survit a la fermeture de l'onglet ; le navigateur le borne a 64 Ko. */
      keepalive: body.length < 20_000,
    });
  } catch {
    return;
  }
  if (!res.ok) {
    void leaveIfExpired(res); // 29/11/2026
    console.warn(`[cloudSync] sauvegarde refusée (HTTP ${res.status}) : ${kinds.join(", ")}`);
    /* D-5 (28/11/2026) : limité par le serveur, rien n'est perdu — les
       catégories repartent une fois la fenêtre passée. */
    if (res.status === 429) {
      const wait = Math.min(Number(res.headers.get("Retry-After")) * 1000 || 60_000, 10 * 60_000);
      setTimeout(() => {
        if (stop) kinds.forEach(mark);
      }, wait);
    }
    return;
  }
  const { revs, rejected } = (await res.json()) as {
    revs: Record<string, number>;
    rejected?: string[];
  };
  /* Une catégorie trop lourde était refusée EN SILENCE : l'utilisateur la
     croyait sauvegardée. Au moins une trace. */
  if (rejected?.length) console.warn(`[cloudSync] catégories refusées (trop lourdes ?) : ${rejected.join(", ")}`);
  /* UN AUTRE APPAREIL A ECRIT ENTRE-TEMPS (02/01/2027) : le serveur a fusionne sa progression avec la notre, mais nous
     ne l'avons pas. Noter cette revision ferait repondre « rien de neuf » a la prochaine lecture : un episode vu, ou
     retire de l'historique, la-bas ne serait jamais arrive ici. */
  const connue = readRevs().progress;
  if (revs?.progress != null && connue != null && revs.progress > connue + 1) delete revs.progress;
  writeRevs(revs ?? {});
  noteEnvoye((Object.keys(entries) as DataKind[]).filter((k) => revs?.[k] != null && !rejected?.includes(k)).map((k) => [k, revs[k], entries[k]]));
  for (const k of Object.keys(ROWS) as RowKind[]) if (entries[k] && revs?.[k] != null) writeBase(k, entries[k], readAt);
  /* Parti : plus rien en attente, sauf ce qui a rebouge pendant l'envoi. Un
     refus (trop lourd) ne se retente pas a chaque chargement. */
  const dirty = readDirty();
  for (const k of Object.keys(entries) as DataKind[]) if ((dirty[k] ?? 0) <= readAt) delete dirty[k];
  writeDirty(dirty);
  /* B-6 (28/11/2026) : ce qui vient d'être ACCEPTÉ par le serveur. La copie du
     compte en est un sur-ensemble (fusion serveur) : `forget` peut purger
     l'appareil sans rien perdre, tant que rien n'a bougé depuis. */
  if (entries.badges && revs?.badges != null && !rejected?.includes("badges")) {
    try {
      localStorage.setItem(BADGES_SYNCED_KEY, JSON.stringify(entries.badges));
    } catch {
      /* best-effort : sans empreinte, rien n'est purgé */
    }
  }
}

const BADGES_SYNCED_KEY = "aniscroll:badgesSynced";

/** Force the whole local state up — "keep this device" in the merge modal. */
export function pushAll(): Promise<void> {
  return pushKinds([...DATA_KINDS]);
}

/* ------------------------------------------------------------------ */
/* Live subscription                                                    */
/* ------------------------------------------------------------------ */

let pending = new Set<DataKind>();
let timer: ReturnType<typeof setTimeout> | null = null;
let stop: (() => void) | null = null;
let dernierEnvoi = 0;

function flush(leaving = false): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!pending.size) return;
  const kinds = [...pending];
  pending = new Set();
  void send(kinds, leaving);
}

/** Relit le compte avant d'y ecrire si notre copie a pu vieillir : pour lui, une
 *  ligne absente de l'envoi est une suppression. En partant, on se contente de
 *  la derniere lecture si elle a moins de 5 min : la page n'a que le temps d'un
 *  envoi. */
async function send(kinds: DataKind[], leaving: boolean): Promise<void> {
  const deja = kinds.filter(dejaSurLeCompte);
  if (deja.length) {
    const dirty = readDirty();
    deja.forEach((k) => delete dirty[k]);
    writeDirty(dirty);
    kinds = kinds.filter((k) => !deja.includes(k));
    if (!kinds.length) return;
  }
  dernierEnvoi = Date.now();
  const age = Date.now() - lastPullAt;
  const stale =
    (kinds.includes("list") && age > (leaving ? REFRESH_MS : FRESH_MS)) ||
    (kinds.includes("recent") && age > REFRESH_MS) ||
    // Il renvoie aussi les reglages du compte : qu'ils soient ceux d'aujourd'hui.
    (kinds.includes("prefs") && reglagesAPart() && age > (leaving ? REFRESH_MS : FRESH_MS));
  if (stale) {
    const before = lastPullAt;
    await pullAll().catch(() => null);
    /* Compte illisible (reseau coupe, erreur) : les collections attendent, le
       reste part. DIRTY_KEY s'en souvient, le retour les enverra. */
    if (lastPullAt === before) kinds = kinds.filter((k) => !isRowKind(k) && !(k === "prefs" && reglagesAPart()));
    mergedSincePull.forEach((k) => kinds.includes(k) || kinds.push(k));
    mergedSincePull.clear();
  }
  await pushKinds(kinds);
}

function mark(kind: DataKind): void {
  if (kind === "player" && reglagesAPart()) return;
  pending.add(kind);
  const dirty = readDirty();
  const now = Date.now();
  /* Un episode en cours marque toutes les secondes : la date a 5 s pres suffit. */
  if (now - (dirty[kind] ?? 0) > DEBOUNCE_MS) writeDirty({ ...dirty, [kind]: now });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => flush(), Math.max(DEBOUNCE_MS, dernierEnvoi + ECART_MS - now));
}

/**
 * RELIRE LE COMPTE AU RETOUR (22/12/2026) : il n'etait lu qu'au chargement. Un
 * onglet garde ouvert des jours, l'usage normal d'un telephone, restait sur
 * l'etat du premier jour. Au plus une lecture par 5 min.
 */
async function refresh(): Promise<void> {
  if (document.visibilityState !== "visible" || navigator.onLine === false) return;
  /* Studio ouvert (choisir une photo fait passer par la) : on n'ecrase pas un
     profil en cours de modification. */
  if (document.documentElement.classList.contains("as-scene-nav-hidden")) return;
  if (Date.now() - lastPullAt < REFRESH_MS) return;
  try {
    await pullAll();
  } catch {
    return;
  }
  if (!stop) return;
  mergedSincePull.forEach((k) => mark(k));
  mergedSincePull.clear();
  resend();
}

/** Ce qui n'etait jamais parti (reseau coupe, onglet ferme avant l'envoi). */
function resend(): void {
  for (const k of Object.keys(readDirty()) as DataKind[]) if (!heldForConflict.has(k)) mark(k);
}

/**
 * Start listening. Returns a stop function; calling start twice is a no-op so
 * a re-render of the bootstrap component can't double-subscribe.
 */
export function start(): () => void {
  if (typeof window === "undefined") return () => {};
  if (stop) return stop;

  /* LE RATTRAPAGE DES HISTORIQUES DÉJÀ FIGÉS.
     `recent` n'ayant jamais eu d'événement, un appareil a pu lire des mois
     d'épisodes sans que le compte n'en sache rien : l'écouteur ajouté ci-dessous
     répare l'avenir, pas le passé, et sans ceci le profil public de tous les
     comptes existants resterait vide jusqu'à leur prochain épisode.

     La condition est exactement « cet appareil n'a jamais vu de révision pour
     cette catégorie », donc elle s'éteint dès la première poussée réussie
     (`writeRevs`) et ne coûte plus rien ensuite — pas de POST par session. Et
     si l'historique local est vide, `pushKinds` n'envoie rien du tout. */
  /* GÉNÉRALISÉ LE 24/11/2026 à toute catégorie : ce que l'appareil a écrit
     AVANT que cette écoute commence (le badge bêta, accordé dès la connexion)
     n'avait aucun événement pour partir, et un compte neuf n'a de révision pour
     rien. Sauf les catégories en conflit : l'utilisateur n'a pas encore choisi
     quelle copie garder, les pousser trancherait à sa place. Et seulement
     après un pull réussi : sans lui, l'appareil ignore ce que le compte a, et
     pousser écraserait peut-être une liste qu'il n'a jamais vue. */
  const known = readRevs();
  if (pulledOk) {
    for (const kind of DATA_KINDS) {
      if (known[kind] === undefined && !heldForConflict.has(kind) && readKind(kind)) mark(kind);
    }
  } else if (known.recent === undefined) mark("recent");
  /* L'union faite au pull part tout de suite, sans attendre le prochain épisode. */
  mergedSincePull.forEach((k) => mark(k));
  mergedSincePull.clear();
  if (pulledOk) resend();

  const onList = () => mark("list");
  const onQueue = () => mark("queue");
  const onProgress = () => mark("progress");
  /* Sans lui, `recent` n'etait jamais marque sale : la seule categorie dans ce
     cas, donc la seule que le compte ne recevait qu'a un pushAll complet. */
  const onHistory = () => mark("recent");
  const onPlayer = () => mark("player");
  const onPrefs = () => mark("prefs");
  /* Les deux événements des badges. Celui des faits compte autant que celui de
     la collection : un geste enregistré ici (un lecteur utilisé, un opening
     sauté) est ce qui débloquera le badge sur un AUTRE appareil. */
  const onBadges = () => mark("badges");
  // A flush on the way out is what makes the last change of a session
  // survive: the debounce would otherwise die with the page.
  const onLeave = () => flush(true);
  const onVisible = () => (document.visibilityState === "hidden" ? flush(true) : void refresh());
  const onBack = () => void refresh();

  window.addEventListener(LOCAL_LIST_EVENT, onList);
  window.addEventListener(QUEUE_EVENT, onQueue);
  window.addEventListener("aniscroll:progress-tick", onProgress);
  window.addEventListener(HISTORY_EVENT, onHistory);
  window.addEventListener("aniscroll:playerPrefs:change", onPlayer);
  window.addEventListener("aniscroll:lecteurs:change", onPlayer);
  window.addEventListener("aniscroll:keybindings:change", onPlayer);
  window.addEventListener("aniscroll:badges:change", onBadges);
  window.addEventListener("aniscroll:badgeFacts:change", onBadges);
  window.addEventListener("aniscroll:syncPrefs:change", onPrefs);
  window.addEventListener("aniscroll:titlePref:change", onPrefs);
  window.addEventListener("aniscroll:accent:change", onPrefs);
  window.addEventListener("aniscroll:notifPrefs:change", onPrefs);
  window.addEventListener("aniscroll:episodeAlerts:change", onPrefs);
  window.addEventListener("aniscroll:hideSpoilers:change", onPrefs);
  window.addEventListener("aniscroll:dataSaver:change", onPrefs);
  window.addEventListener("aniscroll:sansCourts:change", onPrefs);
  window.addEventListener("aniscroll:clickTarget:change", onPrefs);
  window.addEventListener("aniscroll:preview:prefs:change", onPrefs);
  window.addEventListener("aniscroll:langPref:change", onPrefs);
  window.addEventListener("aniscroll:affiche:infos:change", onPrefs);
  // La disposition des widgets du profil : une clé aniscroll:* de plus, donc
  // déjà comprise dans la catégorie `prefs` par isPrefsKey — seul l'événement
  // manquait pour que le changement soit poussé.
  window.addEventListener("aniscroll:profileLayout:change", onPrefs);
  window.addEventListener("pagehide", onLeave);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onBack);
  window.addEventListener("pageshow", onBack);

  stop = () => {
    flush(true);
    window.removeEventListener(LOCAL_LIST_EVENT, onList);
    window.removeEventListener(QUEUE_EVENT, onQueue);
    window.removeEventListener("aniscroll:progress-tick", onProgress);
    window.removeEventListener(HISTORY_EVENT, onHistory);
    window.removeEventListener("aniscroll:playerPrefs:change", onPlayer);
    window.removeEventListener("aniscroll:lecteurs:change", onPlayer);
    window.removeEventListener("aniscroll:keybindings:change", onPlayer);
    window.removeEventListener("aniscroll:badges:change", onBadges);
    window.removeEventListener("aniscroll:badgeFacts:change", onBadges);
    window.removeEventListener("aniscroll:syncPrefs:change", onPrefs);
    window.removeEventListener("aniscroll:titlePref:change", onPrefs);
    window.removeEventListener("aniscroll:accent:change", onPrefs);
    window.removeEventListener("aniscroll:notifPrefs:change", onPrefs);
    window.removeEventListener("aniscroll:episodeAlerts:change", onPrefs);
    window.removeEventListener("aniscroll:hideSpoilers:change", onPrefs);
    window.removeEventListener("aniscroll:dataSaver:change", onPrefs);
    window.removeEventListener("aniscroll:sansCourts:change", onPrefs);
    window.removeEventListener("aniscroll:clickTarget:change", onPrefs);
    window.removeEventListener("aniscroll:preview:prefs:change", onPrefs);
    window.removeEventListener("aniscroll:langPref:change", onPrefs);
    window.removeEventListener("aniscroll:affiche:infos:change", onPrefs);
    window.removeEventListener("aniscroll:profileLayout:change", onPrefs);
    window.removeEventListener("pagehide", onLeave);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onBack);
    window.removeEventListener("pageshow", onBack);
    stop = null;
  };
  return stop;
}

/** Drop the revision bookkeeping — called on sign-out. */
export function forget(): void {
  try {
    localStorage.removeItem(REV_KEY);
    localStorage.removeItem(BASE_KEY);
    localStorage.removeItem(DIRTY_KEY);
    localStorage.removeItem(ENVOYE_KEY);
    // Les reglages gardes a part sont ceux de CE compte.
    localStorage.removeItem(A_PART_KEY);
    localStorage.removeItem(COMPTE_KEY);
  } catch {
    /* best-effort */
  }
  /* B-6 (28/11/2026) : la collection du compte ne reste pas sur l'appareil après
     la déconnexion — elle se fusionnait dans le compte suivant (ou une
     inscription sur le même poste). Seulement si elle est IDENTIQUE à la
     dernière copie acceptée par le serveur : sinon un changement pas encore
     parti serait perdu, et on la garde. Le mode invité n'appelle jamais ceci
     (pas de REV_KEY sans connexion). */
  try {
    const synced = localStorage.getItem(BADGES_SYNCED_KEY);
    if (synced == null) return;
    localStorage.removeItem(BADGES_SYNCED_KEY);
    if (synced !== JSON.stringify(readKind("badges"))) return;
    for (const key of KEYS.badges ?? []) localStorage.removeItem(key);
    window.dispatchEvent(new CustomEvent("aniscroll:badges:change"));
  } catch {
    /* best-effort */
  }
}
