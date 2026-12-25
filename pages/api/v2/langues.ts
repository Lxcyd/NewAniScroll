/** Les langues d'un anime pour sa fiche (lib/db/languesAnime). Lecture seule, gardee au bord 6 h :
    un anime lu cent fois ne coute qu'une lecture de la base. */
import type { NextApiRequest, NextApiResponse } from "next";
import { languesAnime } from "@/lib/db/languesAnime";

const entier = (x: unknown) => (/^\d{1,8}$/.test(String(x)) ? Number(x) : 0);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const id = entier(req.query.id);
  if (!id) return res.status(400).json({ error: "id" });
  const r = await languesAnime(id, entier(req.query.mal));
  res.setHeader("Cache-Control", r ? "public, max-age=1800" : "no-store");
  if (r) res.setHeader("CDN-Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
  return res.status(200).json(r ?? { inconnu: true });
}
