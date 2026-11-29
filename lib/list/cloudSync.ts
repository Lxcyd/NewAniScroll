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
 * `rev`. The one case the user is asked about is a category that moved on
 * both sides since the last pull (see CloudMergeModal).
 */

import { leaveIfExpired } from "@/lib/auth/sessionExpired";
import { LOCAL_LIST_EVENT } from "./localList";
import { QUEUE_EVENT } from "./queue";
import { HISTORY_EVENT } from "../profile/history";
import { DATA_KINDS, type DataKind } from "../auth/userData";
import { mergeIntoLocal } from "../badges/store";
import { mergeFactsIntoLocal } from "../badges/facts";
import { mergeProgressIntoLocal } from "../badges/publishedProgress";

const ENDPOINT = "/api/v2/account/sync";
/** Coalesce bursts: finishing an episode touches three stores at once. */
const DEBOUNCE_MS = 5000;
/** Revisions we last saw from the server, per category. */
const REV_KEY = "aniscroll:cloudRev";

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
  /* L'HISTORIQUE AUSSI (25/11/2026, Luc : son profil vu en navigation privée
     montrait Firefly Wedding dans « Vu récemment » et « Regarde en ce moment »,
     son propre navigateur non). Une ligne par anime : écrasé en bloc, le store
     de dev.aniscroll.com ignorait ce que localhost avait poussé, et l'aurait
     effacé du compte à son prochain envoi. Ici, anime par anime, la ligne la
     plus récente (`createdAt`) gagne. Revers, le même que pour la progression :
     une ligne retirée sur un appareil revient si un autre l'a encore. */
  recent: (payload) => {
    const raw = (payload as Record<string, unknown> | null)?.["artplayer_settings"];
    if (typeof raw !== "string") return false;
    try {
      type R = { createdAt?: string | number };
      const at = (r: R | undefined) => {
        const v = r?.createdAt;
        const t = typeof v === "number" ? v : Date.parse(String(v ?? ""));
        return Number.isFinite(t) ? t : 0;
      };
      const cloud = JSON.parse(raw) as Record<string, R>;
      const local = JSON.parse(localStorage.getItem("artplayer_settings") || "{}") as Record<string, R>;
      let differs = false;
      let changed = false;
      for (const [k, r] of Object.entries(cloud)) {
        const mine = local[k];
        if (!mine || at(r) > at(mine)) {
          local[k] = r;
          changed = true;
        } else if (at(r) !== at(mine)) differs = true;
      }
      for (const k of Object.keys(local)) if (!(k in cloud)) differs = true;
      if (changed) localStorage.setItem("artplayer_settings", JSON.stringify(local));
      return changed || differs;
    } catch {
      return false;
    }
  },
};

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
]);

function isPrefsKey(key: string): boolean {
  if (!key.startsWith("aniscroll:")) return false;
  if (PREFS_EXCLUDED.has(key)) return false;
  // Per-anime score caches: volume of rows, no value off this device.
  if (key.startsWith("aniscroll:scores:")) return false;
  return true;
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
  const keys = keysFor(kind);
  const payload: Record<string, string> = {};
  for (const key of keys) {
    const value = localStorage.getItem(key);
    if (value != null) payload[key] = key === LIST_KEY ? slimList(value) : value;
  }
  return Object.keys(payload).length ? payload : null;
}

function writeKind(payload: unknown): void {
  if (!payload || typeof payload !== "object") return;
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (typeof value !== "string") continue;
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

export async function pullAll(options?: { force?: boolean }): Promise<PullResult> {
  const result: PullResult = { applied: [], conflicts: [] };
  if (typeof window === "undefined") return result;

  const res = await fetch(ENDPOINT);
  if (!res.ok) {
    void leaveIfExpired(res); // 29/11/2026
    return result;
  }
  const { data } = (await res.json()) as {
    data: { kind: DataKind; payload: unknown; rev: number }[];
  };

  const revs = readRevs();
  const nextRevs: Record<string, number> = {};
  let justSignedUp = false;
  try {
    justSignedUp = sessionStorage.getItem(SIGNUP_KEY) === "1";
    sessionStorage.removeItem(SIGNUP_KEY);
  } catch {
    /* stockage refusé : la comparaison des copies prend le relais */
  }

  for (const entry of data ?? []) {
    const local = readKind(entry.kind);
    const known = revs[entry.kind];

    const merge = MERGERS[entry.kind];

    if (options?.force || !local) {
      // Nothing here (or the visitor asked for the cloud to win outright) —
      // the cloud copy replaces whatever this device had.
      writeKind(entry.payload);
      nextRevs[entry.kind] = entry.rev;
      result.applied.push(entry.kind);
    } else if (known === entry.rev) {
      // We are already on this revision; local edits since then are ours to push.
      nextRevs[entry.kind] = entry.rev;
    } else if (merge) {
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
    } else {
      // Server moved on without us: another device wrote after our last pull.
      writeKind(entry.payload);
      nextRevs[entry.kind] = entry.rev;
      result.applied.push(entry.kind);
    }
  }

  writeRevs(nextRevs);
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

  const entries: Record<string, unknown> = {};
  for (const kind of kinds) {
    const payload = readKind(kind);
    if (payload) entries[kind] = payload;
  }
  if (!Object.keys(entries).length) return;

  /* Réseau coupé : `fetch` REJETTE, et `flush` appelle sans attendre (`void`) —
     l'erreur remontait non rattrapée. Le prochain changement renverra tout. */
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries }),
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
  writeRevs(revs ?? {});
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

function flush(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!pending.size) return;
  const kinds = [...pending];
  pending = new Set();
  void pushKinds(kinds);
}

function mark(kind: DataKind): void {
  pending.add(kind);
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, DEBOUNCE_MS);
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
  const onLeave = () => flush();

  window.addEventListener(LOCAL_LIST_EVENT, onList);
  window.addEventListener(QUEUE_EVENT, onQueue);
  window.addEventListener("aniscroll:progress-tick", onProgress);
  window.addEventListener(HISTORY_EVENT, onHistory);
  window.addEventListener("aniscroll:playerPrefs:change", onPlayer);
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
  window.addEventListener("aniscroll:clickTarget:change", onPrefs);
  window.addEventListener("aniscroll:preview:prefs:change", onPrefs);
  window.addEventListener("aniscroll:langPref:change", onPrefs);
  // La disposition des widgets du profil : une clé aniscroll:* de plus, donc
  // déjà comprise dans la catégorie `prefs` par isPrefsKey — seul l'événement
  // manquait pour que le changement soit poussé.
  window.addEventListener("aniscroll:profileLayout:change", onPrefs);
  window.addEventListener("pagehide", onLeave);
  document.addEventListener("visibilitychange", onLeave);

  stop = () => {
    flush();
    window.removeEventListener(LOCAL_LIST_EVENT, onList);
    window.removeEventListener(QUEUE_EVENT, onQueue);
    window.removeEventListener("aniscroll:progress-tick", onProgress);
    window.removeEventListener(HISTORY_EVENT, onHistory);
    window.removeEventListener("aniscroll:playerPrefs:change", onPlayer);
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
    window.removeEventListener("aniscroll:clickTarget:change", onPrefs);
    window.removeEventListener("aniscroll:preview:prefs:change", onPrefs);
    window.removeEventListener("aniscroll:langPref:change", onPrefs);
    window.removeEventListener("aniscroll:profileLayout:change", onPrefs);
    window.removeEventListener("pagehide", onLeave);
    document.removeEventListener("visibilitychange", onLeave);
    stop = null;
  };
  return stop;
}

/** Drop the revision bookkeeping — called on sign-out. */
export function forget(): void {
  try {
    localStorage.removeItem(REV_KEY);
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
