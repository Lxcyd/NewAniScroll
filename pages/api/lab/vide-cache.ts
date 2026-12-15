import type { NextApiRequest, NextApiResponse } from "next";

/**
 * GET /api/lab/vide-cache — banc de lecture (/fr/lab/lecture), 15/12/2026.
 *
 * Seul moyen, depuis une page, de vider le cache HTTP du navigateur : l'en-tete
 * `Clear-Site-Data: "cache"`. Chrome range les fichiers des CDN video dans la
 * partition du site visite (aniscroll.com), qu'il vide avec. Sans ca, un
 * episode deja vu repartait en 200 ms au lieu de 8 s, Ctrl+Maj+R compris.
 * Ne lit rien, n'ecrit rien : une invocation de quelques millisecondes.
 */
export default function handler(_req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Clear-Site-Data", '"cache"');
  res.setHeader("Cache-Control", "no-store");
  res.status(204).end();
}
