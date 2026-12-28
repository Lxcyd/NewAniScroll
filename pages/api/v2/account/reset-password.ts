import { waitUntil } from "@/lib/http/waitUntil";
import type { NextApiRequest, NextApiResponse } from "next";
import { consumeToken, pruneTokens } from "@/lib/auth/tokens";
import { hashPassword, validatePassword } from "@/lib/auth/password";
import {
  findById,
  markEmailVerified,
  setPasswordHash,
} from "@/lib/auth/users";
import { checkThrottle, clientIp } from "@/lib/auth/throttle";
import { issueSvProof } from "@/lib/auth/sessionVersion";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]";
import { getSessionUser } from "@/lib/auth/session";
import { deconnecteAutres } from "@/lib/auth/sessions";

/**
 * Finish a password reset: { token, password }.
 *
 * Reaching a reset link proves control of the mailbox, so a still-unverified
 * address is marked verified here — otherwise a user who never clicked the
 * signup mail would stay unverified forever after a reset.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });

  const gate = await checkThrottle(`resetdo:ip:${clientIp(req)}`, 20, 60 * 60 * 1000);
  if (!gate.ok) {
    return res.status(429).json({ error: "throttled", retryAfterMs: gate.retryAfterMs });
  }

  const token = String(req.body?.token || "");
  const password = String(req.body?.password || "");
  if (!token) return res.status(400).json({ error: "token" });

  const passwordError = validatePassword(password);
  if (passwordError) return res.status(400).json({ error: "password", code: passwordError });

  const userId = await consumeToken(token, "reset");
  if (!userId) return res.status(400).json({ error: "invalidToken" });

  const ici = await getSessionUser(req, res); // avant : la version de session va changer
  const sid = ici?.id === userId ? ((await getServerSession(req, res, authOptions)) as any)?.user?.sid : undefined;
  const sv = await setPasswordHash(userId, await hashPassword(password));
  await deconnecteAutres(userId, sid);

  const user = await findById(userId);
  if (user && user.email && !user.emailVerifiedAt) await markEmailVerified(userId);

  waitUntil(pruneTokens());
  /* 29/11/2026 : si CE navigateur était connecté à ce compte, il le reste. */
  return res.status(200).json({ ok: true, ...(sv != null && { svProof: issueSvProof(userId, sv) }) });
}
