import type { NextApiRequest, NextApiResponse } from "next";
import { measureBannerTone } from "@/lib/color/bannerTone";

/**
 * GET /api/v2/banner-tone?u=<image url>
 *
 * Returns { l: number } — the mean WCAG relative luminance of the top of that
 * image, i.e. the strip the navbar floats over. The caller decides what to do
 * with it (see lib/color/navContrast.ts, which flips the navbar to dark chrome
 * past its threshold).
 *
 * WHY THIS IS A SERVER ROUTE. Reading the pixels in the browser is free — a
 * canvas over the <img> that is already on screen — but the canvas is tainted
 * unless the image was loaded in CORS mode, and AniList's CDN cannot be relied
 * on for that: Cloudflare ignores `Vary: origin` when caching, so whether a
 * request gets `Access-Control-Allow-Origin` back depends on whether that edge
 * PoP happens to hold an Origin-tagged copy. curl sees the header; the browser
 * gets ERR_FAILED because a plain (no-Origin) load populated the cache first —
 * which is exactly what happened on every banner on dev.aniscroll.com.
 *
 * Server-side none of that applies, and the answer is a few bytes that the CDN
 * can hold forever (a banner's pixels never change), so this costs one
 * invocation per banner in existence, not one per page view.
 */

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const raw = Array.isArray(req.query.u) ? req.query.u[0] : req.query.u;
  const r = await measureBannerTone(raw);
  if ("error" in r) return res.status(r.status).json({ error: r.error });
  // Immutable by nature: the bytes behind an AniList image URL never change
  // (a new artwork gets a new filename). Long s-maxage = the CDN answers
  // every visitor and this function runs once per banner, ever.
  res.setHeader(
    "Cache-Control",
    "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800"
  );
  return res.status(200).json({ l: r.l });
}
