import type { NextApiRequest, NextApiResponse } from "next";
import {
  getSeasonEpisodeScores,
  getCachedSeasonScoresBatch,
  episodeScoresEnabled,
} from "@/lib/jikan/episodeScores";

/**
 * GET /api/v2/episode-scores/[id]?seasons=<json>
 *
 * Returns real per-episode scores for each season in the franchise so the
 * info-page Scores grid can paint true per-episode cells.
 *
 * Scores come from Jikan (MyAnimeList) keyed on each season's MAL id, which
 * maps 1:1 to that AniList entry's episodes — no season-number guessing.
 *
 * `seasons` is a URL-encoded JSON array of `{ aniId, idMal }` — the season
 * chain the info page already resolved at SSR, passed straight through so this
 * route does zero AniList work.
 *
 * Degrades gracefully: a season with no MAL id (or a Jikan miss) comes back
 * empty with source:"none" and the grid shows grey cells for it.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  let seasons: Array<{ aniId: number; idMal?: number | null }> = [];

  try {
    const raw = String(req.query.seasons || "[]");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) seasons = parsed.filter((s) => s && s.aniId);
  } catch {
    return res.status(400).json({ error: "Invalid `seasons` parameter" });
  }

  // Cap the fan-out — a franchise with dozens of entries shouldn't fire dozens
  // of Jikan chains in one request. The grid only shows a handful of columns.
  seasons = seasons.slice(0, 12);

  if (!episodeScoresEnabled()) {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.status(200).json({ enabled: false, seasons: [] });
  }

  try {
    const inputs = seasons.map((s) => ({
      aniId: Number(s.aniId),
      idMal: s.idMal ?? null,
    }));

    // Fast path: one Redis MGET pulls every season that's already cached. Once
    // an anime has been seen, ALL seasons are warm, so the whole grid resolves
    // from this single round-trip — no per-season serial GET, no Jikan calls.
    const cached = await getCachedSeasonScoresBatch(inputs);
    const results = [...cached];

    // Only the cache MISSES hit Jikan. Firing them all at once used to get the
    // later ones 429'd and cached as a miss (AoT S2/S3 came back empty). A 429
    // is now a transient failure (never cached) that falls back to the MAL
    // page, so small batches are safe.
    // Three at a time (03/12/2026): one by one, a cold 5-season franchise took
    // ~2.4 s. Jikan's page loop paces itself; MyAnimeList takes 3 in parallel.
    const missing = inputs.map((_, i) => i).filter((i) => !results[i]);
    const didFetch = missing.length > 0;
    for (let k = 0; k < missing.length; k += 3) {
      const batch = missing.slice(k, k + 3);
      const got = await Promise.all(batch.map((i) => getSeasonEpisodeScores(inputs[i])));
      batch.forEach((i, j) => (results[i] = got[j]));
    }

    // Long edge cache — episode scores barely change and the lib already caches
    // in Redis. SWR keeps it warm without blocking. When everything was warm we
    // can cache even more aggressively at the edge (nothing left to revalidate).
    // An empty season may be a source outage: keep it at the edge for an hour,
    // not a day (03/12/2026, Jikan down → grey grids pinned for 24 h).
    const anyEmpty = results.some((r) => !r || r.source === "none");
    res.setHeader(
      "Cache-Control",
      anyEmpty
        ? "public, s-maxage=3600, stale-while-revalidate=3600"
        : didFetch
          ? "public, s-maxage=86400, stale-while-revalidate=604800"
          : "public, s-maxage=604800, stale-while-revalidate=604800",
    );
    // The grid only needs number + score; titles & flags (the episode list's
    // business, see /api/v2/episode-meta) would multiply the payload.
    const slim = results.map((r) =>
      r ? { ...r, episodes: r.episodes.map((e) => ({ number: e.number, score: e.score })) } : r,
    );
    return res.status(200).json({ enabled: true, seasons: slim });
  } catch (e: any) {
    console.error("[episode-scores] error:", e?.message);
    // Never fail the grid — return an empty (fallback) payload.
    return res.status(200).json({ enabled: true, seasons: [] });
  }
}
