/**
 * Server-side store for the categories of user data we back up.
 *
 * One row per (user, kind), JSON payload plus a revision. Conflict rule is
 * last-writer-wins PER CATEGORY, not per site: a device that only changed the
 * player settings can push them without touching the list it hasn't seen.
 * That is why `prefs` and `player` are separate kinds.
 */

import { usersDb as db } from "../db/turso-users";
import { cleanBadgesPayload, readSeals, SEALED_KEY, setSeals, unsealedMeasurable } from "../badges/serverClean";
import { digestEntries, listFromEntries, listFromLocal, sealable } from "../badges/seal";
import { parseBadgeState } from "../badges/store";
import type { LocalListMap } from "../list/localList";
import { MAX_COMPLETIONS } from "../anilist/feedFins";

export const DATA_KINDS = [
  "list", // aniscroll:localList
  "progress", // aniscroll:progress
  "queue", // aniscroll:queue
  "prefs", // every aniscroll:* settings key
  "favourites",
  "recent", // recently watched
  "player", // playerPrefs, keybindings, autoplay, ambient lights, volume…
  /* Les badges obtenus et les faits qui les nourrissent. Une catégorie à part
     et non un fourre-tout dans `prefs`, pour la même raison que `player` :
     débloquer un badge ne doit pas pousser tous les réglages du site, et
     surtout c'est la SEULE catégorie qui se FUSIONNE au lieu de s'écraser —
     deux appareils qui débloquent chacun un badge doivent garder les deux
     (cf. lib/badges/store.ts et le crochet de fusion de lib/list/cloudSync.ts). */
  "badges",
] as const;

export type DataKind = (typeof DATA_KINDS)[number];

export function isDataKind(v: unknown): v is DataKind {
  return typeof v === "string" && (DATA_KINDS as readonly string[]).includes(v);
}

/** Refusal threshold per category. A list this big is a bug, not a library. */
export const MAX_PAYLOAD_BYTES = 1024 * 1024;

export type StoredKind = {
  kind: DataKind;
  payload: unknown;
  rev: number;
  updatedAt: number;
  /** L'appareil a deja cette revision : `payload` n'a pas ete lu. */
  same?: true;
};

function toStored(rows: { kind: unknown; payload: unknown; rev: unknown; updated_at: unknown }[]) {
  return rows.flatMap((row) => {
    const kind = String(row.kind);
    if (!isDataKind(kind)) return [];
    try {
      return [
        {
          kind,
          payload: JSON.parse(String(row.payload)),
          rev: Number(row.rev),
          updatedAt: Number(row.updated_at),
        },
      ];
    } catch {
      // A payload we can't parse is worse than none: skip it rather than
      // hand the client something that will throw on the other side.
      return [];
    }
  });
}

/**
 * Toutes les categories sauvegardees. Le `IN` ecarte le fil AniList, l'instantane et le resume du
 * profil, ranges dans la meme table : jusqu'a 3 Mo transferes pour etre jetes.
 *
 * `connues` : les revisions que l'appareil a deja. Leur contenu reste dans la base, et la ligne
 * revient marquee `same`.
 */
export async function getAllData(
  userId: string,
  connues: Partial<Record<DataKind, number>> = {},
): Promise<StoredKind[]> {
  const client = await db();
  if (!client) return [];
  const deja = DATA_KINDS.filter((k) => connues[k] != null);
  const same = deja.length ? `(${deja.map(() => "(kind = ? AND rev = ?)").join(" OR ")})` : "0";
  const res = await client.execute({
    sql: `SELECT kind, CASE WHEN ${same} THEN NULL ELSE payload END AS payload, rev, updated_at
            FROM user_data
           WHERE user_id = ? AND kind IN (${DATA_KINDS.map(() => "?").join(",")})`,
    args: [...deja.flatMap((k) => [k, connues[k]!]), userId, ...DATA_KINDS],
  });
  return toStored(res.rows as any).map((d) => (connues[d.kind] === d.rev ? { ...d, payload: null, same: true as const } : d));
}

/** `?revs=list:12,recent:4` → { list: 12, recent: 4 } ; tout ce qui est mal forme est ignore. */
export function lisRevisions(v: unknown): Partial<Record<DataKind, number>> {
  const out: Partial<Record<DataKind, number>> = {};
  if (typeof v !== "string") return out;
  for (const bout of v.slice(0, 400).split(",")) {
    const m = /^([a-z]+):(\d{1,15})$/.exec(bout);
    if (m && isDataKind(m[1])) out[m[1]] = Number(m[2]);
  }
  return out;
}

/**
 * Les seules catégories demandées.
 *
 * `getAllData` ramène aussi `list`, qui monte à MAX_PAYLOAD_BYTES — un mégaoctet
 * traversé jusqu'au rendu pour rien. Les pages qui n'ont besoin que d'une ou
 * deux catégories passent par ici : la page de profil est rendue à chaque
 * visite, sans cache, et le volume qu'elle déplace est payé à chaque fois.
 */
export async function getData(
  userId: string,
  kinds: DataKind[],
): Promise<StoredKind[]> {
  if (!kinds.length) return [];
  const client = await db();
  if (!client) return [];
  const res = await client.execute({
    sql: `SELECT kind, payload, rev, updated_at
            FROM user_data
           WHERE user_id = ? AND kind IN (${kinds.map(() => "?").join(",")})`,
    args: [userId, ...kinds],
  });
  return toStored(res.rows as any);
}

/**
 * DEUX APPAREILS NE S'EFFACENT PLUS (08/11/2026, Luc : « Vu récemment » sans
 * les épisodes 10-11 d'Aristocrat). Chaque envoi remplaçait la catégorie
 * entière : aniscroll.com y avait mis les épisodes 10 et 11, puis le serveur
 * local, connecté au même compte avec un stockage qui s'arrêtait au 9, a
 * renvoyé sa copie à 12:43 et les a effacés.
 *
 * `progress` : réunion des deux tables, et pour un même épisode la date la plus
 * récente l'emporte. Sans perte possible : aucune entrée ne s'efface seule, le
 * seul effacement est « tout effacer », qui envoie une table vide — elle
 * remplace alors tout, comme avant.
 *
 * `recent` et `list` : une ligne par anime. Pour un anime présent des deux
 * côtés, la plus récente l'emporte ; une ligne ABSENTE de l'envoi reste une
 * suppression (on retire un anime de son historique, de sa liste), donc elle
 * n'est pas recopiée. La liste aussi : une copie périmée renvoyée par le
 * serveur local remettait Aristocrat à 7 dans la liste du compte, que la prod
 * relisait puis renvoyait à AniList.
 */
type Timed = { updatedAt?: unknown; createdAt?: unknown };
const stamp = (v: Timed | undefined, field: "updatedAt" | "createdAt") => {
  const x = v?.[field];
  const n = typeof x === "number" ? x : typeof x === "string" ? Date.parse(x) : NaN;
  return Number.isFinite(n) ? n : 0;
};
export function mergeTimed(kind: "progress" | "recent" | "list", stored: unknown, incoming: unknown): unknown {
  const key = kind === "progress" ? "aniscroll:progress" : kind === "list" ? "aniscroll:localList" : "artplayer_settings";
  const field = kind === "recent" ? "createdAt" : "updatedAt";
  const s = (stored as Record<string, unknown>)?.[key];
  const i = (incoming as Record<string, unknown>)?.[key];
  if (typeof s !== "string" || typeof i !== "string") return incoming;
  const old = JSON.parse(s) as Record<string, Timed>;
  const next = JSON.parse(i) as Record<string, Timed>;
  if (!old || typeof old !== "object" || !next || typeof next !== "object") return incoming;
  if (kind === "progress" && !Object.keys(next).length) return incoming;
  const out: Record<string, Timed> = kind === "progress" ? { ...old, ...next } : { ...next };
  for (const [k, v] of Object.entries(old)) {
    if (k in next && stamp(v, field) > stamp(next[k], field)) out[k] = v;
  }
  return { ...(incoming as object), [key]: JSON.stringify(out) };
}

/**
 * D-1 (28/11/2026) : la table de progression et l'historique viennent d'un
 * navigateur et sont relus pour les visiteurs (flamme, heatmap, binge). Une
 * date future gagnait aussi `mergeTimed` pour toujours. Bornes larges, valeurs
 * RAMENÉES dans la borne, aucune entrée supprimée : date ≤ maintenant + 1 j,
 * position / durée / temps vu ≤ 6 h.
 */
const SIX_HOURS_S = 6 * 3600;
/* V2-B-10 (28/11/2026) : une date ramenée dans [0, maintenant + 1 j] quelle que
   soit sa forme (chaîne, tableau, négatif) ; une date illisible vaut 0, ce que
   `stamp` lisait déjà. La liste aussi (`updatedAt` futur gagnait mergeTimed à
   vie). Les valeurs honnêtes (nombres dans la borne) ne bougent pas. */
function boundStamp(row: Record<string, any>, field: string, now: number, maxAt: number): boolean {
  if (!(field in row)) return false;
  const v = row[field];
  if (v == null || (typeof v === "number" && v >= 0 && v <= maxAt)) return false;
  const n = typeof v === "number" ? v : typeof v === "string" ? (/^\d+$/.test(v) ? Number(v) : Date.parse(v)) : NaN;
  row[field] = !Number.isFinite(n) || n < 0 ? 0 : n > maxAt ? now : n;
  return row[field] !== v;
}
export function boundTimed(kind: "progress" | "recent" | "list", payload: unknown, now = Date.now()): unknown {
  const key = kind === "progress" ? "aniscroll:progress" : kind === "list" ? "aniscroll:localList" : "artplayer_settings";
  const raw = (payload as Record<string, unknown>)?.[key];
  if (typeof raw !== "string") return payload;
  let map: Record<string, any>;
  try {
    map = JSON.parse(raw);
  } catch {
    return payload;
  }
  if (!map || typeof map !== "object" || Array.isArray(map)) return payload;
  const maxAt = now + 86_400_000;
  let changed = false;
  for (const e of Object.values(map)) {
    if (!e || typeof e !== "object") continue;
    if (kind === "progress") {
      if (boundStamp(e, "updatedAt", now, maxAt)) changed = true;
      for (const f of ["time", "duration", "watched"]) {
        if (typeof e[f] === "number" && e[f] > SIX_HOURS_S) (e[f] = SIX_HOURS_S), (changed = true);
      }
    } else if (kind === "list") {
      if (boundStamp(e, "updatedAt", now, maxAt)) changed = true;
      if (boundStamp(e, "activityAt", now, maxAt)) changed = true;
    } else {
      /* `createdAt` est une chaîne ISO chez les appareils honnêtes : seules les
         dates futures sont ramenées, comme avant. */
      for (const row of [e, e.before]) {
        if (!row || typeof row !== "object") continue;
        const at = typeof row.createdAt === "number" ? row.createdAt : typeof row.createdAt === "string" ? Date.parse(row.createdAt) : NaN;
        if (at > maxAt) (row.createdAt = now), (changed = true);
      }
    }
  }
  return changed ? { ...(payload as object), [key]: JSON.stringify(map) } : payload;
}

const MERGED_KINDS = new Set<DataKind>(["progress", "recent", "list", "badges"]);
type UsersClient = NonNullable<Awaited<ReturnType<typeof db>>>;

/** Les deux listes que le sceau des badges peut lire : la sauvegarde `list` et
 *  la liste AniList dérivée par le serveur (`profile_digest`). Une requête,
 *  deux lignes par clé primaire — seulement quand un badge attend son sceau. */
async function listsForSeal(client: UsersClient, userId: string, anilistName?: string | null): Promise<LocalListMap[]> {
  const res = await client.execute({
    sql: `SELECT kind, payload FROM user_data WHERE user_id = ? AND kind IN ('list', 'profile_digest')`,
    args: [userId],
  });
  const out: LocalListMap[] = [];
  for (const row of res.rows) {
    try {
      if (String(row.kind) === "list") {
        const p = JSON.parse(String(row.payload));
        const raw = p?.["aniscroll:localList"];
        if (typeof raw === "string") out.push(listFromLocal(JSON.parse(raw)));
      } else {
        const entries = digestEntries(String(row.payload), anilistName);
        if (entries?.length) out.push(listFromEntries(entries));
      }
    } catch {
      /* ligne illisible : elle ne scelle rien */
    }
  }
  return out;
}

const UPSERT = `INSERT INTO user_data (user_id, kind, payload, rev, updated_at)
          VALUES (?, ?, ?, 1, ?)
          ON CONFLICT(user_id, kind) DO UPDATE
            SET payload = excluded.payload,
                rev = user_data.rev + 1,
                updated_at = excluded.updated_at`;

/**
 * Write one category. `rev` is stamped server-side (previous + 1) so two
 * devices can't argue about numbering. Returns the new revision, or null when
 * the payload is refused.
 *
 * V2-B-9 (28/11/2026) : les catégories FUSIONNÉES s'écrivent sous condition
 * (`WHERE rev = <rev lu>`) : deux appareils qui envoyaient en même temps
 * fusionnaient chacun avec la même copie, et le second effaçait les badges du
 * premier. Perdu : on relit, on refusionne (deux reprises, puis l'écriture
 * d'avant). `RETURNING rev` remplace la relecture de la révision.
 *
 * Requêtes Turso par appel, cas courant : catégorie fusionnée identique à la
 * base 1 (avant 3), modifiée 2 (avant 3) ; autre catégorie modifiée 1, identique
 * 2 (avant 2). Un badge qui attend son sceau : +1 (deux lignes).
 */
export async function putData(
  userId: string,
  kind: DataKind,
  payload: unknown,
  /* `onSame` : appelé, avec la taille en octets, si l'envoi est IDENTIQUE à la
     base. V4-1 (29/11/2026) : « rien écrit » ne suffit pas — une fusion qui
     absorbe tout n'écrit rien mais a coûté son poids. */
  opts: { accountCreatedAt?: number | null; anilistName?: string | null; onSame?: (bytes: number) => void } = {},
): Promise<number | null> {
  const client = await db();
  if (!client) return null;

  if (!MERGED_KINDS.has(kind)) {
    const json = JSON.stringify(payload ?? null);
    if (Buffer.byteLength(json, "utf8") > MAX_PAYLOAD_BYTES) return null;
    /* `WHERE … IS NOT` : un contenu identique ne réécrit rien et ne monte pas la
       révision. Les favoris étaient recopiés à chaque vue du profil par son
       propriétaire — 834 révisions pour 16 favoris (23/10/2026). */
    const w = await client.execute({
      sql: `${UPSERT} WHERE user_data.payload IS NOT excluded.payload RETURNING rev`,
      args: [userId, kind, json, Date.now()],
    });
    if (w.rows[0]) return Number(w.rows[0].rev);
    opts.onSame?.(Buffer.byteLength(json, "utf8"));
    const res = await client.execute({
      sql: `SELECT rev FROM user_data WHERE user_id = ? AND kind = ?`,
      args: [userId, kind],
    });
    return Number(res.rows[0]?.rev ?? 1);
  }

  /* V2-B-1 : l'envoi identique à la base ne se refusionne pas (la copie en base
     est déjà bornée et fusionnée). Pas pour `badges` : la base y porte le sceau. */
  const incomingJson = kind === "badges" ? null : JSON.stringify(payload ?? null);
  let lists: LocalListMap[] | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const prev = await client.execute({
      sql: `SELECT payload, rev FROM user_data WHERE user_id = ? AND kind = ?`,
      args: [userId, kind],
    });
    const row = prev.rows[0];
    const raw = row?.payload != null ? String(row.payload) : null;
    const rev = row ? Number(row.rev) : -1;
    if (raw != null && incomingJson === raw) {
      opts.onSame?.(Buffer.byteLength(raw, "utf8"));
      return rev;
    }

    let next: unknown = payload;
    if (kind === "badges") {
      /* B-1 (28/11/2026) : fusion avec la copie en base, dates bornées,
         `regraded` plafonné, sceau repris de la base (lib/badges/serverClean.ts). */
      let stored: unknown = null;
      try {
        stored = raw != null ? JSON.parse(raw) : null;
      } catch {
        /* copie illisible : l'envoi seul, nettoyé */
      }
      next = cleanBadgesPayload(stored, payload);
      /* LE SCEAU (lib/badges/seal.ts) : chaque badge mesurable non scellé est
         mesuré contre la liste en base, à chaque envoi tant qu'il ne l'est pas. */
      const todo = unsealedMeasurable(next);
      if (todo.length && next && typeof next === "object") {
        try {
          lists ??= await listsForSeal(client, userId, opts.anilistName);
          const p = next as Record<string, unknown>;
          const state = parseBadgeState(typeof p["aniscroll:badges"] === "string" ? (p["aniscroll:badges"] as string) : null);
          const ok = sealable(todo, state, lists, opts.accountCreatedAt ?? null);
          if (ok.length) {
            const seals = readSeals(p[SEALED_KEY]);
            const at = Date.now();
            for (const id of ok) seals[id] = at;
            setSeals(p, seals);
          }
        } catch {
          /* sceau impossible cette fois : l'envoi passe, on retentera */
        }
      }
    } else {
      /* D-1 (28/11/2026) : dates futures, durées et épisodes absurdes ramenés
         dans des bornes larges avant toute fusion. */
      const k = kind as "progress" | "recent" | "list";
      next = boundTimed(k, next);
      if (raw != null) {
        try {
          next = mergeTimed(k, JSON.parse(raw), next);
        } catch {
          /* copie illisible : l'envoi la remplace, comme avant */
        }
      }
    }

    const json = JSON.stringify(next ?? null);
    if (Buffer.byteLength(json, "utf8") > MAX_PAYLOAD_BYTES) return null;
    if (raw != null && json === raw) return rev;

    const last = attempt === 2;
    const w = await client.execute({
      sql: `${UPSERT} WHERE ${last ? "user_data.payload IS NOT excluded.payload" : "user_data.rev = ?"} RETURNING rev`,
      args: last ? [userId, kind, json, Date.now()] : [userId, kind, json, Date.now(), rev],
    });
    if (w.rows[0]) return Number(w.rows[0].rev);
    if (last) {
      const res = await client.execute({
        sql: `SELECT rev FROM user_data WHERE user_id = ? AND kind = ?`,
        args: [userId, kind],
      });
      return Number(res.rows[0]?.rev ?? 1);
    }
    /* Un autre appareil a écrit entre la lecture et l'écriture : on refusionne. */
  }
  return null;
}

/* ── LA COPIE ANILIST DU COMPTE (23/10/2026) ─────────────────────────────────
 *
 * La liste AniList complète (MediaListCollection du profil : entrées, stats,
 * favoris, personnages), telle qu'AniList l'a rendue la dernière fois qu'il a
 * répondu. Elle sert le profil quand AniList est en panne, quelle qu'en soit la
 * durée — la copie Upstash, elle, meurt au bout de 24 h ou avec le quota.
 *
 * Une ligne de `user_data` HORS de DATA_KINDS : `toStored` l'écarte, donc la
 * synchro des appareils (GET /api/v2/account/sync) ne la voit jamais. Gzip +
 * base64 (~1/8 de la taille). Écrite seulement quand elle change (même garde que
 * putData) : une lecture de ligne, et une écriture par modification réelle.
 */
const SNAPSHOT_KIND = "anilist_snapshot";

export async function putAnilistSnapshot(userId: string, z: string): Promise<void> {
  const client = await db();
  if (!client) return;
  const payload = JSON.stringify({ at: Date.now(), z });
  await client.execute({
    sql: `INSERT INTO user_data (user_id, kind, payload, rev, updated_at)
          VALUES (?, ?, ?, 1, ?)
          ON CONFLICT(user_id, kind) DO UPDATE
            SET payload = excluded.payload,
                rev = user_data.rev + 1,
                updated_at = excluded.updated_at
          WHERE json_extract(user_data.payload, '$.z') IS NOT ?`,
    args: [userId, SNAPSHOT_KIND, payload, Date.now(), z],
  });
}

/* ── LE FIL D'ACTIVITÉ ANILIST DU COMPTE (03/11/2026, Luc) ────────────────────
 *
 * Chaque épisode marqué vu sur AniList, avec son heure : « A regardé l'épisode 4
 * de … ». C'est le seul historique daté qu'AniList garde, et il remonte à la
 * création du compte AniList. Il remplit la heatmap, le calendrier, l'objectif,
 * le bingo et le binge pour tout ce qui a été vu ailleurs que sur AniScroll.
 *
 * Lu par le navigateur du propriétaire (lib/anilist/feedImport.ts) puis rangé
 * ici, HORS de DATA_KINDS comme la copie AniList : la synchro des appareils ne
 * le voit pas. `e` = [secondes, id AniList, épisode], du plus récent au plus
 * ancien ; `last` = l'id de la dernière activité lue, pour ne relire ensuite que
 * les nouvelles.
 */
const FEED_KIND = "anilist_feed";
export type FeedEvent = [number, number, number];
/** `oldest` : la date (s) la plus ancienne déjà lue ; `done` : tout le passé est lu. */
export type AnilistFeed = {
  last: number;
  e: FeedEvent[];
  oldest?: number;
  done?: boolean;
  /** Les lignes « completed » : id AniList → secondes (lib/anilist/feedFins.ts). */
  c?: Record<number, number>;
  /** Où en est leur lecture du passé, comme `oldest` / `done` pour les épisodes. */
  cOldest?: number;
  cDone?: boolean;
};
/** ~22 octets l'épisode : 40 000 épisodes tiennent sous le Mo. */
export const FEED_MAX_EVENTS = 40_000;
const FEED_MAX_BYTES = 2 * 1024 * 1024;

export async function getAnilistFeed(userId: string): Promise<AnilistFeed | null> {
  const client = await db();
  if (!client) return null;
  const res = await client.execute({
    sql: `SELECT payload FROM user_data WHERE user_id = ? AND kind = ?`,
    args: [userId, FEED_KIND],
  });
  const raw = res.rows[0]?.payload;
  if (raw == null) return null;
  try {
    const p = JSON.parse(String(raw));
    if (!Array.isArray(p?.e) || typeof p?.last !== "number") return null;
    /* V2-B-2 (28/11/2026) : une ligne d'avant les plafonds (> 2 Mo) n'était
       plus jamais réécrite (putAnilistFeed la refuse) et restait relue telle
       quelle. Tronquée ICI aux plafonds, le prochain envoi la range réduite. */
    if (String(raw).length > FEED_MAX_BYTES) {
      p.e = p.e.slice(0, FEED_MAX_EVENTS);
      if (p.c && typeof p.c === "object") {
        p.c = Object.fromEntries(Object.entries(p.c).slice(0, MAX_COMPLETIONS));
      }
    }
    return p;
  } catch {
    return null;
  }
}

export async function putAnilistFeed(userId: string, feed: AnilistFeed): Promise<void> {
  const client = await db();
  if (!client) return;
  const json = JSON.stringify(feed);
  /* D-4 (28/11/2026) : 40 000 épisodes (~1 Mo) + 20 000 fins (~0,4 Mo) tiennent
     dessous. Au-delà, la ligne en base reste telle quelle (rien n'est effacé). */
  if (Buffer.byteLength(json, "utf8") > FEED_MAX_BYTES) return;
  await client.execute({
    sql: `INSERT INTO user_data (user_id, kind, payload, rev, updated_at)
          VALUES (?, ?, ?, 1, ?)
          ON CONFLICT(user_id, kind) DO UPDATE
            SET payload = excluded.payload,
                rev = user_data.rev + 1,
                updated_at = excluded.updated_at
          WHERE user_data.payload IS NOT excluded.payload`,
    args: [userId, FEED_KIND, json, Date.now()],
  });
}

/* ── LE PROFIL PRÊT À SERVIR (26/11/2026, passe vitesse du profil) ───────────
 *
 * Ce que la page de profil tire de la liste AniList (entrées normalisées et
 * compactées, stats, personnages, bannière automatique), rangé UNE fois au lieu
 * d'être recalculé à chaque vue : une vue lit cette ligne et la décompresse,
 * sans Upstash, sans analyser plusieurs Mo de liste brute, sans résoudre la
 * bannière. Rafraîchie en arrière-plan au-delà de 5 min (pages/en/profile/
 * [user].tsx). Hors de DATA_KINDS comme la copie AniList : la synchro des
 * appareils ne la voit jamais. Une ligne, quelle que soit sa taille : c'est le
 * nombre de lignes que Turso facture, pas les octets.
 */
const DIGEST_KIND = "profile_digest";
/** Au-delà, on ne range pas : une liste pareille se recalcule, comme avant. */
const DIGEST_MAX_BYTES = 900 * 1024;

export async function getProfileDigest(
  userId: string,
): Promise<{ v: number; at: number; z: string } | null> {
  const client = await db();
  if (!client) return null;
  const res = await client.execute({
    sql: `SELECT payload FROM user_data WHERE user_id = ? AND kind = ?`,
    args: [userId, DIGEST_KIND],
  });
  const raw = res.rows[0]?.payload;
  if (raw == null) return null;
  try {
    const p = JSON.parse(String(raw));
    return typeof p?.z === "string" && typeof p?.at === "number" && typeof p?.v === "number" ? p : null;
  } catch {
    return null;
  }
}

/** `at` = l'heure des DONNÉES (réponse AniList), pas celle de l'écriture. */
export async function putProfileDigest(userId: string, v: number, at: number, z: string): Promise<void> {
  const client = await db();
  if (!client) return;
  const payload = JSON.stringify({ v, at, z });
  if (payload.length > DIGEST_MAX_BYTES) return;
  await client.execute({
    sql: `INSERT INTO user_data (user_id, kind, payload, rev, updated_at)
          VALUES (?, ?, ?, 1, ?)
          ON CONFLICT(user_id, kind) DO UPDATE
            SET payload = excluded.payload,
                rev = user_data.rev + 1,
                updated_at = excluded.updated_at
          WHERE user_data.payload IS NOT excluded.payload`,
    args: [userId, DIGEST_KIND, payload, Date.now()],
  });
}

export async function getAnilistSnapshot(
  userId: string,
): Promise<{ at: number; z: string } | null> {
  const client = await db();
  if (!client) return null;
  const res = await client.execute({
    sql: `SELECT payload FROM user_data WHERE user_id = ? AND kind = ?`,
    args: [userId, SNAPSHOT_KIND],
  });
  const raw = res.rows[0]?.payload;
  if (raw == null) return null;
  try {
    const p = JSON.parse(String(raw));
    return typeof p?.z === "string" && typeof p?.at === "number" ? p : null;
  } catch {
    return null;
  }
}
