import { waitUntil } from "@/lib/http/waitUntil";
import type { NextApiRequest, NextApiResponse } from "next";
import { requireSession } from "@/lib/auth/session";
import { confirmeSession, deconnecteAutres } from "@/lib/auth/sessions";
import { issueSvProof } from "@/lib/auth/sessionVersion";
import {
  deleteAccount,
  setPasswordHash,
  toPublicUser,
  touchLastSeen,
} from "@/lib/auth/users";
import { hashPassword, validatePassword, verifyPassword } from "@/lib/auth/password";
import { getAllData } from "@/lib/auth/userData";
import { consumeCode } from "@/lib/auth/tokens";
import { checkThrottle } from "@/lib/auth/throttle";

/**
 * GET    → the current profile (never a password hash).
 * PATCH  → change the password: { password, code }.
 * DELETE → erase the account and every backed-up category.
 *
 * Export, PATCH and DELETE ask for the password given on this device less than
 * an hour ago (/api/v2/account/confirm); an AniList-only account signs in with
 * AniList again instead.
 *
 * `?export=1` on the GET returns every stored category as well, which is the
 * "export my data" button in settings — and the reason deleting is safe to
 * offer next to it.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireSession(req, res);
  if (!session) return;
  const { user, sid } = session;
  /* Mot de passe donne sur cet appareil depuis moins d'une heure (25/12/2026). Un onglet d'avant
     l'envoie encore dans la requete : il vaut confirmation. */
  const aConfirmer = () => res.status(403).json({ error: "confirmationRequise", par: user.passwordHash ? "password" : "anilist" });

  if (req.method === "GET") {
    waitUntil(touchLastSeen(user.id));
    if (req.query.export === "1") {
      if (!session.confirme) return aConfirmer();
      const data = await getAllData(user.id);
      return res.status(200).json({ user: toPublicUser(user), data });
    }
    return res.status(200).json({ user: toPublicUser(user) });
  }

  /**
   * Both sensitive actions below ask for the code mailed by
   * /api/v2/account/challenge. An open session is not enough on its own: a
   * borrowed laptop has the cookie, not the mailbox.
   *
   * Six digits only hold up behind a strict attempt limit, so verification is
   * throttled per user and the code is burned on first use either way.
   * An account with no address cannot be challenged, and falls back to the
   * session plus its current password.
   */
  async function codeAccepted(kind: "password" | "delete"): Promise<boolean> {
    if (!user!.email) return true;
    const gate = await checkThrottle(`code:try:${user!.id}:${kind}`, 5, 15 * 60 * 1000);
    if (!gate.ok) return false;
    return consumeCode(user!.id, kind, String(req.body?.code || ""));
  }

  /**
   * V2-A-6 (28/11/2026) : le mot de passe actuel était vérifié sans limite
   * (scrypt en CPU à chaque essai) et l'erreur disait LAQUELLE des deux
   * preuves était fausse — un oracle de mot de passe pour qui tient la
   * session. Désormais 5 essais / 15 min par compte AVANT verifyPassword, et
   * une seule erreur pour « mot de passe ou code » quand le compte a les deux.
   * Le code n'est pas brûlé sur un mauvais mot de passe (comme avant).
   */
  async function currentPasswordOk(): Promise<"ok" | "throttled" | "wrong" | "ask"> {
    if (session!.confirme) return "ok";
    if (!user!.passwordHash || !req.body?.currentPassword) return "ask";
    const gate = await checkThrottle(`pw:try:${user!.id}`, 5, 15 * 60 * 1000);
    if (!gate.ok) return "throttled";
    const current = String(req.body?.currentPassword || "");
    if (!(await verifyPassword(current, user!.passwordHash))) return "wrong";
    if (sid) await confirmeSession(sid, user!.id, req.headers["user-agent"]);
    return "ok";
  }
  const wrong = () =>
    res.status(403).json({ error: user!.email ? "wrongPasswordOrCode" : "wrongPassword" });

  if (req.method === "PATCH") {
    const password = String(req.body?.password || "");
    const passwordError = validatePassword(password);
    if (passwordError) {
      return res.status(400).json({ error: "password", code: passwordError });
    }
    const pw = await currentPasswordOk();
    if (pw === "ask") return aConfirmer();
    if (pw === "throttled") return res.status(429).json({ error: "throttled" });
    if (pw === "wrong") return wrong();
    if (!(await codeAccepted("password"))) return wrong();
    const sv = await setPasswordHash(user.id, await hashPassword(password));
    await deconnecteAutres(user.id, sid);
    // Les autres sessions tombent ; celle-ci rend la preuve par update().
    return res.status(200).json({ ok: true, ...(sv != null && { svProof: issueSvProof(user.id, sv) }) });
  }

  if (req.method === "DELETE") {
    const pw = await currentPasswordOk();
    if (pw === "ask") return aConfirmer();
    if (pw === "throttled") return res.status(429).json({ error: "throttled" });
    if (pw === "wrong") return wrong();
    if (!(await codeAccepted("delete"))) return wrong();
    await deleteAccount(user.id);
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "method" });
}
