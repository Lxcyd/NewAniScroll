/**
 * Bridge between a NextAuth session and the `users` row it points at.
 *
 * Every account route starts here so the identity always comes from the
 * signed cookie (`uid` in the JWT) and never from the request body — the
 * exact hole the legacy /api/user/* routes had.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../../pages/api/auth/[...nextauth]";
import { findById, type UserRecord } from "./users";
import { staleSession } from "./sessionVersion";
import { CONFIRME_MS } from "./sessions";

/** The fields our callbacks put on session.user. */
export type SessionUser = {
  uid?: string;
  tag?: string;
  username?: string | null;
  email?: string | null;
  emailVerified?: boolean;
  role?: "user" | "admin";
  name?: string | null;
  image?: any;
  /** AniList access token — kept for the existing AniList calls. */
  token?: string;
  anilistId?: number | null;
  /** Cette connexion (lib/auth/sessions.ts), et quand le mot de passe y a ete donne. */
  sid?: string;
  confirmeLe?: number;
};

export type SessionOuverte = { user: UserRecord; sid?: string; /** Mot de passe donne il y a moins d'une heure. */ confirme: boolean };

/* 29/11/2026 : la même lecture `users` qu'avant, plus la version comparée. */
async function readSessionUser(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<{ user: UserRecord | null; expired: boolean; sid?: string; confirme?: boolean }> {
  const session = (await getServerSession(req, res, authOptions)) as any;
  const uid = session?.user?.uid;
  if (!uid || typeof uid !== "string") {
    return { user: null, expired: !!session?.user?.revoked };
  }
  const user = await findById(uid);
  if (!user || user.status === "disabled") return { user: null, expired: false };
  if (staleSession(session.user, user)) return { user: null, expired: true };
  return { user, expired: false, sid: session.user.sid, confirme: Date.now() - Number(session.user.confirmeLe || 0) < CONFIRME_MS };
}

export async function getSessionUser(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<UserRecord | null> {
  return (await readSessionUser(req, res)).user;
}

/** Same, but writes the 401 for you. Returns null once it has answered. */
export async function requireUser(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<UserRecord | null> {
  return (await requireSession(req, res))?.user ?? null;
}

/** Actions sensibles : mot de passe donne ici il y a moins d'une heure, sinon 403 et la fenetre
 *  s'ouvre cote page (components/auth/Confirme.tsx). */
export async function requireConfirmed(req: NextApiRequest, res: NextApiResponse): Promise<SessionOuverte | null> {
  const s = await requireSession(req, res);
  if (!s || s.confirme) return s;
  res.status(403).json({ error: "confirmationRequise", par: s.user.passwordHash ? "password" : "anilist" });
  return null;
}

export async function requireSession(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<SessionOuverte | null> {
  const { user, expired, sid, confirme } = await readSessionUser(req, res);
  if (!user) {
    res.status(401).json({ error: "unauthenticated", ...(expired && { reason: "session_expired" }) });
    return null;
  }
  return { user, sid, confirme: !!confirme };
}
