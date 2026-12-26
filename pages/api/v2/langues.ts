/** Les langues d'un anime pour sa fiche (lib/db/languesAnime). Lecture seule, gardee au bord 6 h :
    un anime lu cent fois ne coute qu'une lecture de la base.
    `?ids=154587.52991,21.21` (anilist.mal, 16 au plus) : plusieurs d'un coup, en court (languesLot). */
import type { NextApiRequest, NextApiResponse } from "next";
import { languesAnime } from "@/lib/db/languesAnime";
import { LOT_MAX, languesLot } from "@/lib/db/languesLot";

const entier = (x: unknown) => (/^\d{1,8}$/.test(String(x)) ? Number(x) : 0);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.query.ids) {
    const l = [...new Map(String(req.query.ids).split(",").slice(0, LOT_MAX).map((x) => {
      const [id, mal] = x.split(".");
      return [entier(id), { id: entier(id), mal: entier(mal) }] as const;
    })).values()].filter((x) => x.id);
    if (!l.length) return res.status(400).json({ error: "ids" });
    const r = await languesLot(l);
    const entiere = l.every((x) => r[x.id]);
    res.setHeader("Cache-Control", entiere ? "public, max-age=1800" : "no-store");
    if (entiere) res.setHeader("CDN-Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    return res.status(200).json(r);
  }
  const id = entier(req.query.id);
  if (!id) return res.status(400).json({ error: "id" });
  const r = await languesAnime(id, entier(req.query.mal));
  res.setHeader("Cache-Control", r ? "public, max-age=1800" : "no-store");
  if (r) res.setHeader("CDN-Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
  return res.status(200).json(r ?? { inconnu: true });
}
