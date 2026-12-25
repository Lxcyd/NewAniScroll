import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth/session";
import { checkThrottle, memoryThrottle } from "@/lib/auth/throttle";
import { deposeTout, effaceTests, lisBoite, LOT, rangeBoite } from "@/lib/db/boite";
import { changeRappels } from "@/lib/db/rappels";
import { essaisDe, remplissage } from "@/lib/notifications/essais";
import { FILTRES, type Filtre } from "@/lib/notifications/types";

/**
 * La boite des notifications (lib/notifications/boite.ts). La LECTURE est jointe a la synchro
 * du compte (sync.ts, `?boite=`) : pas d'appel de plus par page.
 *
 *   POST { lignes: [{ cle, lu, retire, n? }] }   lu, enleve, ou une sortie calculee ici
 *   POST { action: "effaceTests" }
 *   POST { action: "essais", famille, combien, sauf, depuis }   de fausses cartes (Reglages) → { boite }
 *   POST { action: "remplis", depuis }                    une cloche bien remplie → { boite }
 *   POST { action: "rappels", pose, ote, dits, appareil } « Ajouter un rappel » (lib/db/rappels)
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
  if (action === undefined && (!Array.isArray(lignes) || lignes.length > LOT)) return res.status(400).json({ error: "lignes" });
  try {
    if (action === "essais" || action === "remplis") {
      if (!(await checkThrottle(`essais:${moi.id}`, 20, 600_000)).ok) return res.status(429).json({ error: "rate" });
      const { famille, combien, depuis } = req.body;
      const sauf: string[] = Array.isArray(req.body.sauf) ? req.body.sauf.slice(0, 60).map(String) : [];
      const f: Filtre = FILTRES.includes(famille) ? famille : "tout";
      const now = Date.now();
      await deposeTout(moi.id, action === "remplis" ? remplissage(now) : essaisDe(f, combien === 3 ? 3 : 1, now, sauf).map((n) => ({ n })));
      /* La relecture s'arrete 2 s avant maintenant : sans recul, elle manquerait ces cartes. */
      const boite = await lisBoite(moi.id, Math.min(Number(depuis) || 0, now - 1));
      return boite ? res.status(200).json({ boite }) : res.status(503).json({ error: "indisponible" });
    }
    const faire = { effaceTests: () => effaceTests(moi.id), rappels: () => changeRappels(moi.id, req.body) }[action as string] ?? (action === undefined ? () => rangeBoite(moi.id, lignes) : null);
    if (!faire) return res.status(400).json({ error: "action" });
    const ok = await faire();
    return ok ? res.status(200).json({ ok: true }) : res.status(503).json({ error: "indisponible" });
  } catch (e) {
    console.error("[boite]", (e as Error)?.message);
    return res.status(500).json({ error: "erreur" });
  }
}
