import { redis } from "@/lib/redis";
import { sleep } from "@/lib/utils/sleep";

/**
 * Per-episode anime ratings via Jikan (the unofficial MyAnimeList API).
 *
 * Why Jikan over TMDB: every AniList season entry carries its own MyAnimeList
 * id (`idMal`), and Jikan's `/anime/{idMal}/episodes` returns EXACTLY that
 * entry's episodes with a per-episode community `score`. So the mapping is 1:1
 * — no season-number guessing, which is what made TMDB mis-handle split-cours
 * shows (JJK seasons sharing scores, AoT seasons mislabelled / missing the
 * tail). MAL scores are on a /5 scale, so we ×2 to land on the same /10 scale
 * the grid's tiers expect.
 *
 * Keyless, but rate-limited (~3 req/s, 60/min). We cache aggressively in Redis
 * (7d for a hit, 1d for a miss) and the API route caches at the edge, so a
 * given anime is fetched from Jikan at most once per week.
 *
 * Everything degrades gracefully: no idMal, a Jikan outage, or a 404 returns
 * { source: "none", episodes: [] } and the grid shows grey cells.
 */

const JIKAN_BASE = "https://api.jikan.moe/v4";

const TTL_OK_S = 7 * 24 * 3600;
const TTL_MISS_S = 24 * 3600;

// Jikan paginates episodes 100 per page. Cap the pages we'll walk so a
// thousand-episode show (One Piece ≈ 12 pages) stays bounded.
const MAX_PAGES = 14;

export type EpisodeScore = {
  /** 1-based episode number within the season. */
  number: number;
  /** Score on a /10 scale, or null when unrated. */
  score: number | null;
  /* What AniList has no per-episode equivalent of, from the SAME Jikan page
     (no extra call). Omitted when empty to keep the cached blob small. */
  /** English episode title. */
  title?: string;
  /** First air date, YYYY-MM-DD. */
  aired?: string;
  /** MAL flags the episode as filler / recap. */
  filler?: true;
  recap?: true;
};

export type SeasonScores = {
  /** The AniList season id these scores belong to. */
  aniId: number;
  episodes: EpisodeScore[];
  /** Source marker so the UI can tell real data from a fallback. */
  source: "jikan" | "none";
};

export type ResolveInput = {
  aniId: number;
  /** MyAnimeList id for this AniList season — the precise lookup key. */
  idMal?: number | null;
};

/** Episode scores are MAL-id based, so the feature is "enabled" whenever we can
 *  reach Jikan — there's no API key to gate on. Kept for API-route parity. */
export function episodeScoresEnabled(): boolean {
  return true;
}

async function getJson<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const raw = await redis.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Cache key for a season's scores (by MAL id). */
function cacheKeyFor(idMal: number): string {
  // v3: rows gained title / aired / filler / recap (the episode list uses them).
  return `jikan:eps:v3:${idMal}`;
}

/**
 * Batch cache read for many seasons in ONE Redis round-trip (MGET). This is the
 * hot path: once an anime has been seen, every season is in Redis, so the whole
 * grid resolves from a single MGET instead of N serial GETs. Returns the cached
 * SeasonScores per input (null when not cached / no idMal).
 */
export async function getCachedSeasonScoresBatch(
  inputs: ResolveInput[],
): Promise<(SeasonScores | null)[]> {
  if (!redis || inputs.length === 0) return inputs.map(() => null);
  // Only MGET the inputs that have a key; map results back by index.
  const keyed = inputs.map((inp) => (inp.idMal ? cacheKeyFor(inp.idMal) : null));
  const realKeys = keyed.filter((k): k is string => k != null);
  if (realKeys.length === 0) return inputs.map(() => null);
  let raws: (string | null)[] = [];
  try {
    raws = await redis.mget(...realKeys);
  } catch {
    return inputs.map(() => null);
  }
  // Re-thread the MGET results (in realKeys order) back to input positions.
  const byKey = new Map<string, string | null>();
  realKeys.forEach((k, i) => byKey.set(k, raws[i]));
  return inputs.map((inp, i) => {
    const k = keyed[i];
    if (!k) return null;
    const raw = byKey.get(k);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as SeasonScores;
      return { ...parsed, aniId: inp.aniId };
    } catch {
      return null;
    }
  });
}

async function setJson(key: string, value: unknown, ttl: number): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttl);
  } catch {
    /* non-fatal */
  }
}

type JikanResult = { ok: boolean; data: any | null; rateLimited: boolean };

// Circuit breaker: once Jikan fails at the network level, skip it for a while
// and go straight to the MAL page. Without it each season waited out the 8 s
// timeout before falling back (Food Wars' 6 seasons ≈ a minute of grey grid).
const JIKAN_DOWN_KEY = "jikan:down";
const JIKAN_DOWN_S = 600;
let jikanDownUntil = 0;

async function jikanIsDown(): Promise<boolean> {
  if (Date.now() < jikanDownUntil) return true;
  if (!redis) return false;
  try {
    if (await redis.get(JIKAN_DOWN_KEY)) {
      jikanDownUntil = Date.now() + 60_000;
      return true;
    }
  } catch {
    /* non-fatal */
  }
  return false;
}

async function markJikanDown(): Promise<void> {
  jikanDownUntil = Date.now() + JIKAN_DOWN_S * 1000;
  await setJson(JIKAN_DOWN_KEY, 1, JIKAN_DOWN_S);
}

/** One Jikan GET with a single retry on 429 (rate limit). Distinguishes a
 *  rate-limited failure from a genuine empty/404 so the caller can avoid
 *  caching a transient miss. */
async function jikanFetch(path: string): Promise<JikanResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${JIKAN_BASE}${path}`, { signal: ctrl.signal });
      if (res.status === 429) {
        clearTimeout(timer);
        if (attempt === 0) {
          await sleep(1200); // back off once, then retry
          continue;
        }
        return { ok: false, data: null, rateLimited: true };
      }
      if (!res.ok) {
        clearTimeout(timer);
        return { ok: false, data: null, rateLimited: false };
      }
      const data = await res.json();
      clearTimeout(timer);
      return { ok: true, data, rateLimited: false };
    } catch {
      clearTimeout(timer);
      // Network/abort — treat like a transient failure (don't cache a miss).
      await markJikanDown();
      return { ok: false, data: null, rateLimited: true };
    }
  }
  return { ok: false, data: null, rateLimited: true };
}

const MONTHS: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/**
 * Fallback when Jikan is down (03/12/2026: api.jikan.moe refused every
 * connection, every grid went grey). Jikan itself scrapes this very page:
 * myanimelist.net/anime/{id}/x/episode lists 100 episodes per page with the
 * same /5 poll average in `data-raw`. Returns null on a transient failure.
 */
async function malEpisodesScrape(idMal: number): Promise<EpisodeScore[] | null> {
  const out: EpisodeScore[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    let html: string;
    try {
      const res = await fetch(
        `https://myanimelist.net/anime/${idMal}/x/episode?offset=${page * 100}`,
        {
          signal: ctrl.signal,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
          },
        },
      );
      if (res.status === 404) return out;
      if (!res.ok) return out.length ? out : null;
      html = await res.text();
    } catch {
      return out.length ? out : null;
    } finally {
      clearTimeout(timer);
    }
    const rows = html.split('class="episode-list-data"').slice(1);
    for (const row of rows) {
      const num = Number(/episode-number[^>]*data-raw="(\d+)"/.exec(row)?.[1]);
      if (!Number.isFinite(num) || num <= 0) continue;
      const ep: EpisodeScore = {
        number: num,
        score: toScore(Number(/episode-poll[^>]*data-raw="([\d.]+)"/.exec(row)?.[1])),
      };
      const title = /class="episode-title[^"]*">[\s\S]*?<a [^>]*>([^<]*)<\/a>/.exec(row)?.[1];
      if (title?.trim()) ep.title = decodeEntities(title.trim());
      const aired = /episode-aired[^>]*>\s*([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(row);
      if (aired && MONTHS[aired[1]]) {
        ep.aired = `${aired[3]}-${MONTHS[aired[1]]}-${aired[2].padStart(2, "0")}`;
      }
      const type = /icon-episode-type-bg">(Filler|Recap)</.exec(row)?.[1];
      if (type === "Filler") ep.filler = true;
      if (type === "Recap") ep.recap = true;
      out.push(ep);
    }
    if (rows.length < 100) break;
    await sleep(400);
  }
  return out;
}

/** MAL /5 score → /10 with one decimal, or null when unrated / 0. */
function toScore(v: unknown): number | null {
  if (typeof v !== "number" || v <= 0) return null;
  return Math.round(v * 2 * 10) / 10;
}

/**
 * Per-episode scores for one AniList season, looked up by its MAL id. Never
 * throws; returns { source: "none", episodes: [] } when unavailable.
 */
export async function getSeasonEpisodeScores(
  input: ResolveInput,
): Promise<SeasonScores> {
  const empty: SeasonScores = { aniId: input.aniId, episodes: [], source: "none" };
  if (!input.idMal) return empty;

  const cacheKey = cacheKeyFor(input.idMal);
  const cached = await getJson<SeasonScores>(cacheKey);
  if (cached) return { ...cached, aniId: input.aniId };

  const episodes: EpisodeScore[] = [];
  let page = 1;
  let hasNext = true;
  let transientFail = false;
  if (await jikanIsDown()) {
    hasNext = false;
    transientFail = true;
  }
  while (hasNext && page <= MAX_PAGES) {
    const r = await jikanFetch(`/anime/${input.idMal}/episodes?page=${page}`);
    if (!r.ok) {
      // Rate-limited / network blip → bail without caching so the next request
      // retries. A genuine 404 (no episode data) just yields an empty list and
      // is cached as a miss below.
      if (r.rateLimited) transientFail = true;
      break;
    }
    const list: any[] = r.data?.data || [];
    for (const e of list) {
      const num = Number(e.mal_id);
      if (!Number.isFinite(num)) continue;
      const row: EpisodeScore = { number: num, score: toScore(e.score) };
      const title = typeof e.title === "string" ? e.title.trim() : "";
      if (title) row.title = title;
      if (typeof e.aired === "string") row.aired = e.aired.slice(0, 10);
      if (e.filler) row.filler = true;
      if (e.recap) row.recap = true;
      episodes.push(row);
    }
    hasNext = !!r.data?.pagination?.has_next_page;
    page += 1;
    // Gentle pacing between pages to stay within Jikan's rate limit.
    if (hasNext && page <= MAX_PAGES) await sleep(400);
  }

  // Jikan down or cut short → read MyAnimeList's own episode page instead.
  if (transientFail || episodes.length === 0) {
    const scraped = await malEpisodesScrape(input.idMal);
    if (scraped && scraped.length >= episodes.length) {
      episodes.length = 0;
      episodes.push(...scraped);
      transientFail = false;
    }
  }

  if (episodes.length === 0) {
    // Only cache a real miss; a transient rate-limit must be retried next time.
    if (!transientFail) await setJson(cacheKey, empty, TTL_MISS_S);
    return empty;
  }
  // A partial list after a transient failure isn't worth a week in Redis.
  if (transientFail) return { aniId: input.aniId, episodes, source: "jikan" };

  // Jikan numbers episodes from 1 per MAL entry, which already matches AniList's
  // per-season numbering — no renumbering needed.
  episodes.sort((a, b) => a.number - b.number);
  const result: SeasonScores = { aniId: input.aniId, episodes, source: "jikan" };
  await setJson(cacheKey, result, TTL_OK_S);
  return result;
}
