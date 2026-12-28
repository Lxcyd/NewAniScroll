import type { NextApiRequest, NextApiResponse } from "next";
import { requireConfirmed, requireUser } from "@/lib/auth/session";
import { consumeToken, emailDuJeton, issueToken } from "@/lib/auth/tokens";
import { originFromRequest, sendEmailChanged, sendNewEmail } from "@/lib/auth/mail";
import { findByEmail, revokeTokens, setEmail } from "@/lib/auth/users";
import { checkThrottle } from "@/lib/auth/throttle";

/**
 * Changer d'adresse e-mail, en deux temps.
 *
 *   POST { email }  → envoie un lien a la NOUVELLE adresse. Mot de passe demande.
 *   PUT  { token }  → le lien ouvert : l'adresse change.
 *
 * Le PUT demande une session de CE compte. Sans elle, une faute de frappe donnerait le compte a
 * l'inconnu qui recoit le lien : l'adresse suffit ensuite a refaire le mot de passe. L'ancienne
 * adresse est prevenue, et ses liens en attente meurent.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "POST") {
    const s = await requireConfirmed(req, res);
    if (!s) return;
    const email = String(req.body?.email || "").trim();
    if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "email" });
    if (!s.user.passwordHash || !s.user.email) return res.status(400).json({ error: "noEmail" });
    const gate = await checkThrottle(`email:change:${s.user.id}`, 5, 60 * 60 * 1000);
    if (!gate.ok) return res.status(429).json({ error: "throttled" });
    if (await findByEmail(email)) return res.status(409).json({ error: "emailTaken" });
    const token = await issueToken(s.user.id, "email", email);
    if (!token) return res.status(503).json({ error: "accounts-unavailable" });
    if (!(await sendNewEmail(email, token, originFromRequest(req)))) return res.status(502).json({ error: "generic" });
    return res.status(200).json({ ok: true, email });
  }

  if (req.method === "PUT") {
    const user = await requireUser(req, res);
    if (!user) return;
    const token = String(req.body?.token || "");
    const email = emailDuJeton(token);
    // `user.id` avant de bruler le jeton : l'ouvrir depuis un autre compte ne le perd pas.
    if (!email || (await consumeToken(token, "email", user.id)) !== user.id) return res.status(400).json({ error: "invalidToken" });
    if (!(await setEmail(user.id, email))) return res.status(409).json({ error: "emailTaken" });
    await revokeTokens(user.id);
    if (user.email) await sendEmailChanged(user.email, email, originFromRequest(req));
    return res.status(200).json({ ok: true, email });
  }

  return res.status(405).json({ error: "method" });
}
