/**
 * LE SCEAU SERVEUR DES BADGES (28/11/2026, décision de Luc ; remplace le filtre
 * « moitié » de la vague 1, V2-B-7 / V2-R-2).
 *
 * La collection est écrite par le navigateur du propriétaire : n'importe qui
 * peut s'y accorder « 500 terminés ». La liste, elle, fait foi (déclarative,
 * acceptée par Luc). Donc :
 *
 *   - À chaque envoi `badges` (lib/auth/userData.ts putData), le serveur mesure
 *     chaque badge obtenu, pas encore scellé et MESURABLE depuis la liste
 *     (serverClean.ts measurableFromList) contre la liste déjà en base — la
 *     sauvegarde `list` ET la ligne `profile_digest` (liste AniList dérivée par
 *     le serveur). Justifié par l'une des deux : `sealed[id] = maintenant`.
 *     Pas justifié : rien, on retentera au prochain envoi.
 *   - Au rendu chez un visiteur (pages/en/profile/[user].tsx) : scellé →
 *     montré ; non scellé mesurable → montré seulement si la liste SERVIE le
 *     justifie, et seulement si elle est fiable (sinon montré) ; non mesurable
 *     (épisodes, gestes) → montré.
 *
 * Un badge scellé ne se perd plus jamais à l'affichage, même si des titres
 * quittent la liste ensuite (invariant 1 de store.ts) : c'est ce qui manquait
 * au filtre « moitié ».
 *
 * Fonctions pures (aucune base ici) ; serveur seulement (zlib).
 */
import { gunzipSync } from "zlib";
import { BY_ID } from "./catalog";
import { derive } from "./derive";
import { parseFacts } from "./facts";
import { measure } from "./measure";
import { isBadgeId, measurableFromList } from "./serverClean";
import type { BadgeState } from "./store";
import { toLocal } from "./visitorProgress";
import { unpackEntries } from "../profile/packEntries";
import type { LocalEntry, LocalListMap } from "../list/localList";
import type { ProfileEntry } from "../profile/types";

const STATUSES = new Set(["CURRENT", "PLANNING", "COMPLETED", "DROPPED", "PAUSED", "REPEATING"]);
const num = (v: unknown, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : null;
};
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : undefined);

/** La sauvegarde `list` (LocalEntry écrits par le navigateur), types ramenés :
 *  derive ne doit pas lever sur un `status: 5`. Les champs d'œuvre restent. */
export function listFromLocal(raw: unknown): LocalListMap {
  const out: LocalListMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const e of Object.values(raw as Record<string, unknown>)) {
    if (!e || typeof e !== "object") continue;
    const x = e as Record<string, unknown>;
    const id = x.mediaId;
    if (!Number.isInteger(id) || (id as number) <= 0 || (id as number) >= 10_000_000) continue;
    const st = typeof x.status === "string" ? x.status.toUpperCase() : "";
    out[id as number] = {
      ...(x as unknown as LocalEntry),
      mediaId: id as number,
      status: (STATUSES.has(st) ? st : null) as LocalEntry["status"],
      score: num(x.score, 100),
      progress: num(x.progress, 100_000) ?? 0,
      total: num(x.total, 100_000),
      repeat: num(x.repeat, 1000) ?? 0,
      updatedAt: num(x.updatedAt, Date.now() + 86_400_000) ?? 0,
      title: x.title && typeof x.title === "object" ? (x.title as LocalEntry["title"]) : undefined,
      genres: strs(x.genres),
      tags: strs(x.tags),
    } as LocalEntry;
  }
  return out;
}

/** Les entrées d'une page de profil, lues comme le fait le visiteur. */
export function listFromEntries(entries: ProfileEntry[]): LocalListMap {
  const out: LocalListMap = {};
  for (const e of entries) if (e && Number.isInteger(e.mediaId)) out[e.mediaId] = toLocal(e);
  return out;
}

/** Le format de la ligne `profile_digest` (écrite par [user].tsx). */
export const DIGEST_V = 1;

/** Les entrées de la ligne `profile_digest` (`{ v, at, z }`, z = gzip+base64),
 *  avec les contrôles de lireDigest de [user].tsx (V3-B-5, 29/11/2026) : bonne
 *  version, liste du compte AniList ACTUELLEMENT lié, pas une copie de panne. */
export function digestEntries(payload: unknown, anilistName: string | null | undefined): ProfileEntry[] | null {
  try {
    const row = typeof payload === "string" ? JSON.parse(payload) : payload;
    if (!anilistName || row?.v !== DIGEST_V || typeof row.z !== "string") return null;
    const body = JSON.parse(gunzipSync(Buffer.from(row.z, "base64")).toString("utf8"));
    if (body?.who !== anilistName.toLowerCase() || body.snap || !body.stats || !body.user) return null;
    return body.entries ? unpackEntries(body.entries) : null;
  } catch {
    return null;
  }
}

/** Pour chaque id : atteint, manqué, ou ni l'un ni l'autre (mesure `null`). */
function judge(
  list: LocalListMap,
  ids: string[],
  state: BadgeState,
  accountCreatedAt: number | null,
  now: number,
): { reached: Set<string>; missed: Set<string> } {
  const reached = new Set<string>();
  const missed = new Set<string>();
  const d = derive({
    progress: {},
    list,
    facts: parseFacts(null),
    favourites: null,
    vocab: null,
    accountCreatedAt,
    displayedHosts: [],
    now,
  });
  for (const id of ids) {
    if (!isBadgeId(id)) continue;
    const p = measure(BY_ID[id], d, state);
    if (!p) continue;
    (p[0] >= p[1] ? reached : missed).add(id);
  }
  return { reached, missed };
}

/**
 * Les ids que l'une des listes en base justifie. Une liste qui fait lever la
 * mesure ne scelle rien (on retentera), elle ne casse pas l'envoi.
 */
export function sealable(
  ids: string[],
  state: BadgeState,
  lists: LocalListMap[],
  accountCreatedAt: number | null,
  now = Date.now(),
): string[] {
  const todo = ids.filter((id) => measurableFromList(id));
  const ok = new Set<string>();
  for (const list of lists) {
    if (!todo.some((id) => !ok.has(id)) || !Object.keys(list).length) continue;
    try {
      for (const id of judge(list, todo.filter((id) => !ok.has(id)), state, accountCreatedAt, now).reached) ok.add(id);
    } catch {
      /* liste illisible : rien de scellé par elle */
    }
  }
  return [...ok];
}

/**
 * Chez un visiteur : les badges à NE PAS montrer — mesurables, non scellés, et
 * que la liste servie contredit (mesure connue, objectif pas atteint). Liste
 * non fiable → rien de caché. Toute erreur → rien de caché (V2-B-6).
 */
export function hiddenForVisitor(
  got: Record<string, number>,
  seals: Record<string, number>,
  entries: ProfileEntry[],
  opts: { listeFiable: boolean; accountCreatedAt: number | null },
  now = Date.now(),
): Set<string> {
  if (!opts.listeFiable || !entries.length) return new Set();
  const ids = Object.keys(got).filter((id) => measurableFromList(id) && !seals[id]);
  if (!ids.length) return new Set();
  try {
    return judge(listFromEntries(entries), ids, { v: 1, got }, opts.accountCreatedAt, now).missed;
  } catch {
    return new Set();
  }
}
