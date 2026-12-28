import type { NextApiRequest, NextApiResponse } from "next";
import { requireSession } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { checkThrottle, resetThrottle } from "@/lib/auth/throttle";
import { confirmeSession } from "@/lib/auth/sessions";

/**
 * Le mot de passe redemande avant une action sensible, valable une heure sur cet appareil.
 *
 *   GET                → { confirme, par: "password" | "anilist" }
 *   POST { password }  → { confirme: true }
 *
 * Sans mot de passe (compte AniList seul), c'est une nouvelle connexion AniList qui confirme :
 * voir pages/api/auth/[...nextauth].ts.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "method" });
  const s = await requireSession(req, res);
  if (!s) return;
  const par = s.user.passwordHash ? "password" : "anilist";
  if (req.method === "GET") return res.status(200).json({ confirme: s.confirme, par });

  if (par === "anilist" || !s.sid) return res.status(400).json({ error: "generic" });
  // Le meme compteur que l'ancien champ « mot de passe actuel » : 5 essais par quart d'heure.
  const gate = await checkThrottle(`pw:try:${s.user.id}`, 5, 15 * 60 * 1000);
  if (!gate.ok) return res.status(429).json({ error: "throttled" });
  if (!(await verifyPassword(String(req.body?.password || ""), s.user.passwordHash))) return res.status(403).json({ error: "wrongPassword" });
  await resetThrottle(`pw:try:${s.user.id}`);
  if (!(await confirmeSession(s.sid, s.user.id, req.headers["user-agent"]))) return res.status(503).json({ error: "accounts-unavailable" });
  return res.status(200).json({ confirme: true });
}
