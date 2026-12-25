import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]";
import {
  createAccount,
  findByEmail,
  findById,
  toPublicUser,
  upgradeToAccount,
} from "@/lib/auth/users";
import { hashPassword, validatePassword } from "@/lib/auth/password";
import { validateUsername } from "@/lib/auth/username";
import { issueToken } from "@/lib/auth/tokens";
import { setVerifyCookie } from "@/lib/auth/verifyCookie";
import { originFromRequest, sendVerifyEmail } from "@/lib/auth/mail";
import { checkThrottle, clientIp } from "@/lib/auth/throttle";
import { getUsersClient } from "@/lib/db/turso-users";
import { CONFIRME_MS } from "@/lib/auth/sessions";
import { getAllData, isDataKind, putData } from "@/lib/auth/userData";

/**
 * Create an AniScroll account.
 *
 * Two shapes, one route:
 *   - no session          → a brand-new account;
 *   - active AniList one  → UPGRADE that row instead of creating a second.
 *     This is the "compte AniScroll par-dessus AniList" case: one account, the
 *     AniScroll side taking precedence, the anilist_id kept.
 *
 * `snapshot` optionally carries the visitor's local data so a guest doesn't
 * lose their list by signing up. It is written under the new user id before
 * we answer, so the client can sign in and pull immediately.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!getUsersClient()) return res.status(503).json({ error: "accounts-unavailable" });

  const ip = clientIp(req);
  const gate = await checkThrottle(`signup:ip:${ip}`, 5, 60 * 60 * 1000);
  if (!gate.ok) {
    return res.status(429).json({ error: "throttled", retryAfterMs: gate.retryAfterMs });
  }

  const email = String(req.body?.email || "").trim();
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ error: "email" });
  }
  const usernameError = validateUsername(username);
  if (usernameError) return res.status(400).json({ error: "username", code: usernameError });
  const passwordError = validatePassword(password);
  if (passwordError) return res.status(400).json({ error: "password", code: passwordError });

  // The e-mail is the only thing that has to be free. Two accounts may share a
  // pseudo — their tags are what tell them apart.
  if (await findByEmail(email)) return res.status(409).json({ error: "emailTaken" });

  const session = (await getServerSession(req, res, authOptions)) as any;
  const existingId: string | undefined = session?.user?.uid;

  let user;
  let upgraded = false;
  try {
    const passwordHash = await hashPassword(password);
    if (existingId) {
      const existing = await findById(existingId);
      // Only an AniList-only row can be upgraded; a real account signing up
      // again is a mistake, not an upgrade.
      if (existing && !existing.passwordHash) {
        /* Poser un mot de passe sur un compte AniList, c'est en prendre la cle (25/12/2026). */
        if (Date.now() - Number(session.user.confirmeLe || 0) > CONFIRME_MS) {
          return res.status(403).json({ error: "confirmationRequise", par: "anilist" });
        }
        user = await upgradeToAccount(existingId, { username, email, passwordHash });
        upgraded = !!user;
      }
    }
    if (!user) user = await createAccount({ username, email, passwordHash });
  } catch (err: any) {
    // Lost a race on one of the UNIQUE indexes between the checks above and
    // the insert. The index is the authority, so report the conflict.
    if (/UNIQUE/i.test(String(err?.message))) {
      return res.status(409).json({ error: "conflict" });
    }
    console.error("[signup]", err);
    return res.status(500).json({ error: "server" });
  }
  if (!user) return res.status(500).json({ error: "server" });

  // Carry this browser's data over, best effort — a rejected category (too
  // large, unknown kind) must not fail the signup itself.
  //
  // On an UPGRADE the account may already hold data written from another
  // device (an AniList-only account syncs like any other). Overwriting it with
  // whatever this browser happens to have would destroy it, so we only fill
  // the categories the account has nothing for. A brand-new account has
  // nothing at all, so it takes everything.
  const snapshot = req.body?.snapshot;
  if (snapshot && typeof snapshot === "object") {
    const alreadyStored = upgraded
      ? new Set((await getAllData(user.id)).map((entry) => entry.kind))
      : new Set<string>();

    for (const [kind, payload] of Object.entries(snapshot)) {
      if (!isDataKind(kind) || alreadyStored.has(kind)) continue;
      try {
        await putData(user.id, kind, payload);
      } catch {}
    }
  }

  const token = await issueToken(user.id, "verify");
  if (token) setVerifyCookie(res, user.id);
  if (token) await sendVerifyEmail(email, token, originFromRequest(req));

  return res.status(201).json({ user: toPublicUser(user) });
}
