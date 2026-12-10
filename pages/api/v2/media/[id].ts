import { withTiming } from "@/lib/http/withTiming";
import type { NextApiRequest, NextApiResponse } from "next";
import { getMediaMeta } from "@/lib/anilist/getMediaMeta";
import { setEdgeErrorCache } from "@/lib/http/edgeCache";
import { getRemovedMedia } from "@/prisma/removed";

/**
 * GET /api/v2/media/[id]
 *
 * Client-side Media fetch for the watch page's instant SPA navigation. The
 * watch page navigates with `router.push` (SPA — React tree stays mounted, no
 * full reload) and renders the player as soon as it has `info`. To avoid the
 * blocking SSR re-fetch on every navigation, the page mounts with whatever
 * `info` is in the shared client cache (primed by the anime info page) and
 * falls back to this endpoint when it's a cold/direct hit.
 *
 * `info` (FULL_MEDIA_FIELDS) is served from the warm three-layer cache
 * (memory → AniList → Turso) — almost always a memory hit because the info
 * page primed it.
 *
 * SHAREABLE, DELIBERATELY. This used to read the session and merge the
 * signed-in user's `mediaListEntry` into the payload, which made the whole
 * ~30 kB response per-user and forced `private, no-store` — measured
 * 2026-08-22 as the only endpoint on the site that never reached the edge
 * cache (every other /api/v2 route probed came back HIT on a second request).
 * The per-user field moved to its own tiny endpoint, GET
 * /api/v2/list-entry/[id], so the heavy metadata is identical for everyone and
 * the CDN serves it. Same split the anime info page and the watch SSR already
 * made for their per-user bits.
 *
 * `mediaListEntry: null` stays in the shape so callers that spread this
 * response keep the field they expect; the watch page's backfill effect fills
 * it in for signed-in viewers.
 */

const TTL_S = 30 * 60;

async function handler(req: NextApiRequest, res: NextApiResponse) {
  const id = Number(req.query.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ error: "Missing or invalid id" });
  }

  /* Un titre retire (DMCA) : la page de lecture s'affiche maintenant sans
     getServerSideProps (lib/watch/watchInstant.ts), c'est donc ici qu'on le
     refuse — 410, la page redirige vers /en/removed comme le faisait le SSR.
     Liste en memoire 10 min (prisma/removed.ts), lue en meme temps que l'info. */
  const [media, removed] = await Promise.all([getMediaMeta(id), getRemovedMedia().catch(() => null)]);
  if (removed?.some((i: any) => +i?.aniId === id)) {
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.status(410).json({ error: "Removed", removed: true });
  }
  if (!media) {
    // Cache the miss briefly too — a bad id in a shared link would otherwise
    // re-invoke the function (and the whole three-layer lookup) on every hit.
    // A bare `Cache-Control` never did that: it only reaches the browser, so
    // the edge kept waking the function anyway. The watch page re-requests this
    // route whenever `info` is null, which during an AniList outage is always.
    setEdgeErrorCache(res);
    return res.status(404).json({ error: "Anime not found" });
  }

  //  - `Cache-Control`     → browser, 5 min.
  //  - `CDN-Cache-Control` → Vercel's edge. 30 min + a day of
  //    stale-while-revalidate, matching the watch page's own SSR window:
  //    episodes can appear on an airing show while a copy is cached, and this
  //    payload is the same metadata that page serves.
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader(
    "CDN-Cache-Control",
    `public, s-maxage=${TTL_S}, stale-while-revalidate=86400`,
  );
  return res.status(200).json({ ...media, mediaListEntry: null });
}

export default withTiming("media", handler);
