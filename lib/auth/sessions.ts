/**
 * OU LE COMPTE EST CONNECTE (25/12/2026, Luc). Serveur seulement.
 *
 * Le jeton NextAuth se suffit a lui-meme : rien ne permettait d'en couper un seul. Chaque
 * connexion a maintenant une ligne `sessions`, et le jeton porte son identifiant (`sid`).
 *
 *   - Connexion : ligne creee (pages/api/auth/[...nextauth], qui a la requete).
 *   - Jeton d'avant : `sid` tire de SON `jti`, donc le meme pour les appels simultanes d'une page.
 *   - Chaque lecture de session cote serveur relit la ligne (callback `session`) : une ligne.
 *   - `pose` dans le jeton = la ligne a existe. Disparue depuis, la session est refusee : le
 *     menage des vieilles lignes ne peut donc pas ressusciter une session coupee.
 *
 * `confirmed_at` : le mot de passe a ete donne ici il y a moins d'une heure. C'est ce que
 * demandent les actions sensibles (`requireConfirmed`, lib/auth/session.ts).
 */
import { createHash, randomBytes } from "node:crypto";
import { usersDb as db } from "../db/turso-users";
import { waitUntil } from "../http/waitUntil";
import { lisAppareil } from "../ui/nomAppareil";
import { changeAppareil, appareilsDe } from "../notifications/appareils";

export const CONFIRME_MS = 60 * 60 * 1000;
const HEURE = 60 * 60 * 1000;
/** Au-dela, le cookie (30 jours) est mort depuis longtemps. */
const OUBLI_MS = 60 * 24 * HEURE;

export type SessionVue = { id: string; nom: string; sorte: "ios" | "android" | "pc"; creeLe: number; vuLe: number; ici: boolean };

export const nouveauSid = () => randomBytes(16).toString("base64url");
/** Le `sid` d'un jeton d'avant ce lot. */
export const sidDe = (token: { sid?: unknown; jti?: unknown } | null | undefined): string | undefined =>
  typeof token?.sid === "string"
    ? token.sid
    : token?.jti
      ? createHash("sha256").update(`sid:${token.jti}`).digest("base64url").slice(0, 22)
      : undefined;

export const nomDe = (ua: unknown) => lisAppareil(String(ua ?? "").slice(0, 400));

/** Une connexion. Rend vrai si la ligne est posee. */
export async function ouvreSession(sid: string, userId: string, ua: unknown, confirme: boolean): Promise<boolean> {
  const c = await db();
  if (!c) return false;
  const now = Date.now();
  const { nom, sorte } = nomDe(ua);
  await c.execute({
    sql: `INSERT INTO sessions (id, user_id, nom, sorte, created_at, seen_at, confirmed_at) VALUES (?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET seen_at = excluded.seen_at, nom = excluded.nom, sorte = excluded.sorte,
            confirmed_at = COALESCE(excluded.confirmed_at, sessions.confirmed_at)
          WHERE sessions.user_id = excluded.user_id AND sessions.revoked_at IS NULL`,
    args: [sid, userId, nom, sorte, now, now, confirme ? now : null],
  });
  waitUntil(c.execute({ sql: "DELETE FROM sessions WHERE user_id = ? AND seen_at < ?", args: [userId, now - OUBLI_MS] }));
  return true;
}

export type EtatSession = { coupee: boolean; confirmeLe: number; vuLe: number; existe: boolean };

/** La ligne d'une session. Base absente ou muette : on ne coupe personne. */
export async function etatSession(sid: string | undefined, userId: string, pose: boolean): Promise<EtatSession> {
  const rien = { coupee: false, confirmeLe: 0, vuLe: 0, existe: false };
  if (!sid) return rien;
  try {
    const c = await db();
    if (!c) return rien;
    const r = (await c.execute({ sql: "SELECT user_id, seen_at, confirmed_at, revoked_at FROM sessions WHERE id = ?", args: [sid] })).rows[0];
    if (!r) return { ...rien, coupee: pose };
    if (r.revoked_at != null || String(r.user_id) !== userId) return { ...rien, coupee: true, existe: true };
    return { coupee: false, confirmeLe: Number(r.confirmed_at ?? 0), vuLe: Number(r.seen_at), existe: true };
  } catch {
    return rien;
  }
}

/** Ouverture d'une page : la ligne est la, et datee a l'heure pres. */
export async function passeSession(sid: string, userId: string, pose: boolean, ua: unknown): Promise<{ coupee: boolean; pose: boolean }> {
  const e = await etatSession(sid, userId, pose);
  if (e.coupee) return { coupee: true, pose };
  if (e.existe && Date.now() - e.vuLe < HEURE) return { coupee: false, pose: true };
  return { coupee: false, pose: (await ouvreSession(sid, userId, ua, false).catch(() => false)) || pose };
}

export async function confirmeSession(sid: string, userId: string, ua: unknown): Promise<boolean> {
  return ouvreSession(sid, userId, ua, true);
}

/** La meme personne se reconnecte, ou part : cette ligne-la ne sert plus. */
export async function fermeSession(sid: string | undefined): Promise<void> {
  if (!sid) return;
  await (await db())?.execute({ sql: "UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", args: [Date.now(), sid] });
}

/** Les notifications de cet appareil : pour les couper avec lui. */
export async function notePush(sid: string | undefined, userId: string, push: string): Promise<void> {
  if (!sid) return;
  await (await db())?.execute({ sql: "UPDATE sessions SET push_id = ? WHERE id = ? AND user_id = ? AND push_id IS NOT ?", args: [push, sid, userId, push] });
}

export async function sessionsDe(userId: string, ici: string | undefined): Promise<SessionVue[]> {
  const c = await db();
  if (!c) return [];
  const r = await c.execute({
    sql: "SELECT id, nom, sorte, created_at, seen_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND seen_at > ? ORDER BY seen_at DESC LIMIT 50",
    args: [userId, Date.now() - 31 * 24 * HEURE],
  });
  return r.rows
    .map((x) => ({ id: String(x.id), nom: String(x.nom), sorte: x.sorte as SessionVue["sorte"], creeLe: Number(x.created_at), vuLe: Number(x.seen_at), ici: String(x.id) === ici }))
    .sort((a, b) => Number(b.ici) - Number(a.ici));
}

/** Coupe UN appareil de ce compte, et ses notifications. */
export async function deconnecte(userId: string, sid: string): Promise<void> {
  const c = await db();
  if (!c) return;
  const r = await c.execute({
    sql: "UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL RETURNING push_id",
    args: [Date.now(), sid, userId],
  });
  const push = r.rows[0]?.push_id;
  if (push) await changeAppareil(userId, String(push), "retire").catch((e) => console.error("[sessions] push", e?.message));
}

/** Coupe tous les appareils sauf celui-ci. Leurs notifications aussi, meme sans `push_id`. */
export async function deconnecteAutres(userId: string, sid: string | undefined): Promise<void> {
  const c = await db();
  if (!c) return;
  await c.execute({ sql: "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?", args: [Date.now(), userId, sid ?? null] });
  const moi = sid ? (await c.execute({ sql: "SELECT push_id FROM sessions WHERE id = ?", args: [sid] })).rows[0]?.push_id : null;
  try {
    for (const a of (await appareilsDe(userId)) ?? []) if (a.id !== moi) await changeAppareil(userId, a.id, "retire");
  } catch (e: any) {
    console.error("[sessions] push", e?.message);
  }
}
