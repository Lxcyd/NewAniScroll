import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth/session";
import { memoryThrottle } from "@/lib/auth/throttle";
import { effaceTests, LOT, rangeBoite } from "@/lib/db/boite";

/**
 * La boite des notifications (lib/notifications/boite.ts). La LECTURE est jointe a la synchro
 * du compte (sync.ts, `?boite=`) : pas d'appel de plus par page.
 *
 *   POST { lignes: [{ cle, lu, retire, n? }] }   lu, enleve, ou une sortie calculee ici
 *   POST { action: "effaceTests" }
 *
 * L'identite vient du cookie : on n'ecrit que dans SA boite.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return res.status(415).json({ error: "json" });
  const moi = await requireUser(req, res);
  if (!moi) return;
  if (!memoryThrottle(`boite:${moi.id}`, 120, 600_000).ok) return res.status(429).json({ error: "rate" });
  const { action, lignes } = req.body ?? {};
  if (action !== "effaceTests" && (!Array.isArray(lignes) || lignes.length > LOT)) return res.status(400).json({ error: "lignes" });
  try {
    const ok = action === "effaceTests" ? await effaceTests(moi.id) : await rangeBoite(moi.id, lignes);
    return ok ? res.status(200).json({ ok: true }) : res.status(503).json({ error: "indisponible" });
  } catch (e) {
    console.error("[boite]", (e as Error)?.message);
    return res.status(500).json({ error: "erreur" });
  }
}
