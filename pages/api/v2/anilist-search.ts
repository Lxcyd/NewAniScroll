import type { NextApiRequest, NextApiResponse } from "next";
import { clientIp, memoryThrottle } from "@/lib/auth/throttle";
import { aniAdvanceSearch } from "@/lib/anilist/aniAdvanceSearch";
import { searchAnime } from "@/lib/db/anime";
import { catalogueRepli, pageRepli } from "@/lib/db/catalogueRepli";
import { setEdgeErrorCache } from "@/lib/http/edgeCache";

/**
 * Server-side wrapper around `aniAdvanceSearch` so the search page can
 * call it from the browser without pulling the ioredis-backed AniList
 * limiter into the client bundle (which would fail webpack with
 * "Module not found: Can't resolve 'dns'").
 *
 * Body: same shape as `aniAdvanceSearch`'s argument, serialised as JSON.
 * Returns: AniList `Page` shape (pageInfo + media), or null on failure.
 *
 * The actual fetch goes through the global anilistFetch limiter (which
 * dedups, caches in Redis for 30s, and respects the 28 req/min budget).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // GET `?p=<JSON>` : les memes arguments que le corps du POST, mais dans l'URL,
  // donc cachables au bord — le s-maxage ci-dessous ne servait a rien sur un
  // POST. Le client construit toujours l'objet dans le meme ordre de cles, donc
  // une meme recherche donne une meme URL.
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "GET or POST only" });
  }

  try {
    let body: any = req.body || {};
    if (req.method === "GET") {
      try {
        body = JSON.parse(typeof req.query.p === "string" ? req.query.p : "{}") || {};
      } catch {
        return res.status(400).json({ error: "bad p" });
      }
    }
    /* Chaque appel d'ici va chez AniList avec NOTRE quota (31/12/2026) : 120 / 10 min par IP,
       hors reponses du bord, et des tailles bornees. */
    if (!memoryThrottle(`recherche:${clientIp(req)}`, 120, 10 * 60_000).ok) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(429).json({ error: "rate" });
    }
    const borne = (v: unknown, max: number) => (v == null ? undefined : Math.min(max, Math.max(1, Math.floor(Number(v)) || 1)));
    const demande = {
      search: typeof body.search === "string" ? body.search.slice(0, 200) : undefined,
      type: body.type,
      genres: Array.isArray(body.genres) ? body.genres.slice(0, 60).filter((g: any) => g && typeof g === "object") : undefined,
      page: borne(body.page, 5000),
      sort: body.sort,
      format: body.format,
      season: body.season,
      seasonYear: body.seasonYear,
      perPage: borne(body.perPage, 50),
      adult: body.adult === true,
    };
    const page = await aniAdvanceSearch(demande);
    /* AniList muet : notre base (01/01/2027). Une minute au bord : AniList reprend la main des son retour. */
    if (!page && (!body.type || body.type === "ANIME")) {
      const l = demande.search ? (await searchAnime(demande.search, 40)).filter((m) => m && (demande.adult || !m.isAdult)) : await catalogueRepli();
      if (l.length) {
        setEdgeErrorCache(res);
        return res.status(200).json(pageRepli(l, demande, !!demande.search));
      }
    }
    // Un echec (null) n'est pas une reponse : ne pas le garder au bord.
    if (!page) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json(page);
    }
    // Navigateur : 30 s, comme avant. Bord : 10 min puis stale-while-revalidate
    // un jour. Mesure du 18/09/2026 : la page de recherche par defaut (sans
    // texte) attendait 5,1 s un MISS — et avec 30 s de bord, presque chaque
    // visite en etait un. Un classement par popularite ne bouge pas en dix
    // minutes ; au-dela, le visiteur recoit la copie tout de suite pendant que
    // le bord la rafraichit.
    res.setHeader("Cache-Control", "public, max-age=30");
    res.setHeader(
      "CDN-Cache-Control",
      "public, s-maxage=600, stale-while-revalidate=86400",
    );
    return res.status(200).json(page);
  } catch (e: any) {
    console.error("[/api/v2/anilist-search] error:", e?.message);
    return res.status(500).json({ error: "Search failed" });
  }
}
