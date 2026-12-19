import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]";
import { isAdminVerified } from "@/lib/auth/requireAdmin";
import { getTursoClient } from "@/lib/db/turso";

/**
 * GET /api/v2/admin/couverture — les animes dont on connait tous les lecteurs,
 * et ce qui manque aux autres. UNE ligne, calculee chaque jour hors du site par
 * tools/sondes/couverture.mts. Gardee 12 h par le navigateur de l'admin.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  res.setHeader("Cache-Control", "private, no-store");
  if (!(await isAdminVerified(session))) return res.status(403).json({ error: "Forbidden" });
  const db = getTursoClient();
  if (!db) return res.status(503).json({ error: "DB unavailable" });
  try {
    const r = await db.execute("SELECT data FROM couverture_lecteurs WHERE k = 'tout'");
    const data = r.rows[0]?.data;
    if (!data) return res.status(404).json({ error: "Pas encore calculee" });
    res.setHeader("Cache-Control", "private, max-age=43200");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(200).send(String(data));
  } catch (e: any) {
    console.warn("[couverture]", e?.message);
    return res.status(503).json({ error: "DB unavailable" });
  }
}
