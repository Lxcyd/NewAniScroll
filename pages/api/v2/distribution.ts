import type { NextApiRequest, NextApiResponse } from "next";
import { animesDuPerso, rolesDuComedien } from "@/lib/db/distribution";

/**
 * GET /api/v2/distribution?perso=<id> | ?comedien=<id>  ->  { lignes: Apparition[] | null }
 *
 * La fenetre d'un personnage ou d'une voix (FenetrePerso). `null` : pas dans la
 * base, la fenetre demande a AniList. Refait une fois par nuit : garde un jour
 * au bord ; un `null`, une heure.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const perso = Number(req.query.perso);
  const comedien = Number(req.query.comedien);
  const id = perso || comedien;
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Missing or invalid id" });
  const lignes = perso ? await animesDuPerso(id) : await rolesDuComedien(id);
  res.setHeader("Cache-Control", `public, max-age=${lignes ? 3600 : 300}`);
  res.setHeader(
    "CDN-Cache-Control",
    lignes ? "public, s-maxage=86400, stale-while-revalidate=604800" : "public, s-maxage=3600",
  );
  return res.status(200).json({ lignes });
}
