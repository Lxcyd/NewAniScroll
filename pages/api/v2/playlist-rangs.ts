import type { NextApiRequest, NextApiResponse } from "next";
import { rangDe } from "@/lib/db/playlistRangs";
import { setEdgeCache, setEdgeErrorCache } from "@/lib/http/edgeCache";
import { FILTRES, type TriAnilist } from "@/lib/playlists/suite";

/** GET ?cle=action&tri=note : le classement de la nuit, pour « Voir plus » (lib/playlists/suite.ts). Une ligne lue ; un jour au bord. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { cle, tri } = req.query as Record<string, string>;
  if (!Object.prototype.hasOwnProperty.call(FILTRES, cle) || !["toi", "tendances", "note", "recents"].includes(tri)) return res.status(400).json({ error: "cle, tri" });
  const c = await rangDe(cle, tri as TriAnilist);
  if (c) setEdgeCache(res, 86_400);
  else setEdgeErrorCache(res);
  return res.status(200).json({ c });
}
