import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth/session";
import { checkThrottle } from "@/lib/auth/throttle";
import { ciblesDe } from "@/lib/notifications/appareils";
import { pousseA } from "@/lib/notifications/envoi";
import { jetonsDe } from "@/lib/tele/jeton";
import { chargeTele } from "@/lib/tele/alerte";

/** GET : de quoi commander, 24 h, la tele lancee par ce compte (lib/tele/compte.ts). L'appareil
    garde la reponse : un appel par jour. Sans TELE_SECRET, la fonction n'existe pas.
    POST { tele, titre, episode, sauf } : « AniScroll joue sur Salle TV », aux autres appareils du
    compte. Une par minute au plus. JSON seulement : un formulaire d'un autre site ne passe pas. */
const TTL_S = 600;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "method" });
  if (req.method === "POST" && !String(req.headers["content-type"] ?? "").startsWith("application/json")) return res.status(415).json({ error: "json" });
  if (!process.env.TELE_SECRET) return res.status(404).json({ error: "off" });
  const user = await requireUser(req, res);
  if (!user) return;
  const jetons = jetonsDe(user.id, user.sessionVersion);
  if (!jetons) return res.status(404).json({ error: "off" });
  if (req.method === "GET") return res.status(200).json(jetons);
  if (!(await checkThrottle(`tele:${user.id}`, 1, 60_000)).ok) return res.status(429).json({ error: "rate" });
  try {
    const b = req.body ?? {};
    const cibles = (await ciblesDe(user.id)).filter((c) => c.id !== b.sauf);
    const quand = Date.now();
    const r = cibles.length ? await pousseA(cibles, (c) => chargeTele(b, c.langue, jetons.manette, quand), { ttlS: TTL_S }) : { envoyes: 0 };
    return res.status(200).json({ envoyes: r.envoyes });
  } catch (e) {
    console.error("[tele-jeton]", (e as Error)?.message);
    return res.status(503).json({ error: "indisponible" });
  }
}
