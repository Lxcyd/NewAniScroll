import type { NextApiRequest, NextApiResponse } from "next";
import { requireConfirmed, requireSession } from "@/lib/auth/session";
import { deconnecte, deconnecteAutres, sessionsDe } from "@/lib/auth/sessions";

/**
 * Ou ce compte est connecte.
 *
 *   GET                                   → { sessions }
 *   POST { action: "deconnecte", id }     → coupe cet appareil
 *   POST { action: "autres" }             → coupe tous les autres
 *
 * Couper demande le mot de passe (`requireConfirmed`) : sinon, qui emprunte une session
 * pourrait mettre dehors son proprietaire.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "GET") {
    const s = await requireSession(req, res);
    if (!s) return;
    return res.status(200).json({ sessions: await sessionsDe(s.user.id, s.sid) });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "method" });

  const s = await requireConfirmed(req, res);
  if (!s) return;
  const id = req.body?.id;
  if (req.body?.action === "autres") await deconnecteAutres(s.user.id, s.sid);
  else if (req.body?.action === "deconnecte" && typeof id === "string" && /^[\w-]{22}$/.test(id) && id !== s.sid) await deconnecte(s.user.id, id);
  else return res.status(400).json({ error: "action" });
  return res.status(200).json({ sessions: await sessionsDe(s.user.id, s.sid) });
}
