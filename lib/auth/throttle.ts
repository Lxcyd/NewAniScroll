/**
 * Fixed-window rate limiting for the auth routes, stored in Turso.
 *
 * Deliberately NOT in Upstash: the free tier (~500k commands/month) is
 * already the site's tightest budget (see the Upstash cap note in ops), and
 * login attempts are exactly the kind of unbounded traffic that would eat it.
 * Turso's row writes are cheap by comparison and the accuracy of a fixed
 * window is plenty for "slow down a password guesser".
 */

import { ensureUsersSchema, getUsersClient } from "../db/turso-users";
import type { NextApiRequest } from "next";
import { getClientIp } from "../net/clientIp";

export type ThrottleResult = { ok: boolean; retryAfterMs: number };

/**
 * Count one attempt against `key`. Returns ok:false once `max` is reached
 * inside the window. When the DB is unavailable the call fails OPEN — an
 * accounts feature that can't reach its database is already broken, and
 * locking everyone out on top of it helps nobody.
 */
export async function checkThrottle(
  key: string,
  max: number,
  windowMs: number,
  /** V2-B-1 : le poids de l'appel (1 par défaut ; la synchro pèse ses octets). */
  weight = 1,
): Promise<ThrottleResult> {
  const client = getUsersClient();
  if (!client) return { ok: true, retryAfterMs: 0 };

  try {
    await ensureUsersSchema();
    const now = Date.now();
    const w = Math.max(1, Math.floor(weight));

    /* V2-B-3 (28/11/2026) : UNE requête atomique. Le SELECT puis UPDATE
       d'avant laissait passer une rafale parallèle (toutes lisaient le même
       compte) : 10 essais de mot de passe / 15 min en devenaient des centaines.
       Une fenêtre échue repart à `w` ; sinon le compteur monte, même refusé
       (la fenêtre, elle, ne s'allonge pas). Une ligne lue, une écrite — avant :
       deux requêtes. */
    const res = await client.execute({
      sql: `INSERT INTO auth_throttle (key, count, reset_at) VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
              count = CASE WHEN auth_throttle.reset_at <= ? THEN excluded.count
                           ELSE auth_throttle.count + excluded.count END,
              reset_at = CASE WHEN auth_throttle.reset_at <= ? THEN excluded.reset_at
                              ELSE auth_throttle.reset_at END
            RETURNING count, reset_at`,
      args: [key, w, now + windowMs, now, now],
    });
    const row = res.rows[0];
    if (!row) return { ok: true, retryAfterMs: 0 };
    if (Number(row.count) > max) {
      return { ok: false, retryAfterMs: Math.max(0, Number(row.reset_at) - now) };
    }
    return { ok: true, retryAfterMs: 0 };
  } catch {
    return { ok: true, retryAfterMs: 0 };
  }
}

/** Rend `n` unités à un compteur (V3-B-6 : envoi qui n'a rien changé). */
export async function refundThrottle(key: string, n: number): Promise<void> {
  try {
    const client = getUsersClient();
    if (!client || n <= 0) return;
    await client.execute({ sql: `UPDATE auth_throttle SET count = MAX(0, count - ?) WHERE key = ?`, args: [n, key] });
  } catch {}
}

/**
 * Même fenêtre fixe, EN MÉMOIRE de l'instance (V2-R-8, 28/11/2026) : pour les
 * lectures fréquentes (GET de la synchro, du fil AniList) qu'un compteur Turso
 * doublerait — une écriture à chaque chargement de page. Approximatif (une
 * instance ne voit pas les autres), suffisant contre une boucle.
 */
const memHits = new Map<string, { n: number; reset: number }>();
export function memoryThrottle(key: string, max: number, windowMs: number): ThrottleResult {
  const now = Date.now();
  if (memHits.size > 5000) {
    for (const [k, v] of memHits) if (v.reset <= now) memHits.delete(k);
    if (memHits.size > 5000) memHits.clear();
  }
  const cur = memHits.get(key);
  if (!cur || cur.reset <= now) {
    memHits.set(key, { n: 1, reset: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  cur.n += 1;
  return cur.n > max ? { ok: false, retryAfterMs: cur.reset - now } : { ok: true, retryAfterMs: 0 };
}

/** Clear a counter after a success, so a good login resets the budget. */
export async function resetThrottle(key: string): Promise<void> {
  try {
    const client = getUsersClient();
    if (!client) return;
    await client.execute({ sql: `DELETE FROM auth_throttle WHERE key = ?`, args: [key] });
  } catch {}
}

/**
 * Caller IP (lib/net/clientIp). Falls back to a constant so a missing header
 * throttles globally rather than not at all.
 */
export function clientIp(req: NextApiRequest): string {
  return getClientIp(req) || "unknown";
}
