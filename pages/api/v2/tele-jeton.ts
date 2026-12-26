import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth/session";
import { jetonsDe } from "@/lib/tele/jeton";

/** GET : de quoi commander, 24 h, la tele lancee par ce compte (lib/tele/compte.ts). L'appareil
    garde la reponse : un appel par jour. Sans TELE_SECRET, la fonction n'existe pas. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  if (!process.env.TELE_SECRET) return res.status(404).json({ error: "off" });
  const user = await requireUser(req, res);
  if (!user) return;
  const jetons = jetonsDe(user.id, user.sessionVersion);
  return jetons ? res.status(200).json(jetons) : res.status(404).json({ error: "off" });
}
