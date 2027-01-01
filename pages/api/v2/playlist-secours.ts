import type { NextApiRequest, NextApiResponse } from "next";
import { catalogueRepli } from "@/lib/db/catalogueRepli";
import { setEdgeCache, setEdgeErrorCache } from "@/lib/http/edgeCache";
import { FILTRES, secours, type Tri } from "@/lib/playlists/suite";

/** GET ?cle=action&tri=note : le classement d'une playlist depuis notre base. Demande par le navigateur SEULEMENT quand
    AniList ne lui repond pas (lib/playlists/suite.ts) ; garde 6 h au bord, le meme pour tous. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { cle, tri } = req.query as Record<string, string>;
  if (!Object.prototype.hasOwnProperty.call(FILTRES, cle) || !["toi", "tendances", "note", "recents"].includes(tri)) return res.status(400).json({ error: "cle, tri" });
  const animes = secours(cle, tri as Exclude<Tri, "sortie">, await catalogueRepli());
  if (animes.length) setEdgeCache(res, 6 * 3600);
  else setEdgeErrorCache(res);
  return res.status(200).json({ animes });
}
