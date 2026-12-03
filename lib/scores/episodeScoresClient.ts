import type { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import type { SeasonEntry } from "@/lib/anilist/seasonChain";

/* Client side of /api/v2/episode-scores, shared by the Scores tab and the tab
   bar: hovering / focusing the "Notes" tab starts the request so it is already
   on its way at click time. Only visitors who aim at the tab pay for it (see the
   NOTE in Tabs.tsx on why a prefetch for EVERY visitor was removed). */

export type ApiSeason = {
  aniId: number;
  episodes: { number: number; score: number | null }[];
  source: "jikan" | "none";
};

export type ScoresPayload = { aniId: number; idMal: number | null }[];

/** The season list the grid shows, as the API expects it. */
export function scoresPayload(
  info: Pick<AniListInfoTypes, "id" | "idMal">,
  seasonList?: SeasonEntry[],
): ScoresPayload {
  if (seasonList && seasonList.length > 0) {
    return seasonList.map((s) => ({ aniId: s.id, idMal: s.idMal ?? null }));
  }
  return [{ aniId: info.id, idMal: info.idMal ?? null }];
}

/** sessionStorage key of a grid already shown in this tab session. */
export function scoresSessionKey(infoId: number, payload: ScoresPayload): string {
  return `aniscroll:scores:${infoId}:${payload.map((p) => p.idMal ?? "x").join(",")}`;
}

const requests = new Map<string, Promise<ApiSeason[] | null>>();

/** One request per (anime, season set) for the life of the page. A failure is
 *  forgotten so the next call retries. */
export function fetchEpisodeScores(
  infoId: number,
  payload: ScoresPayload,
): Promise<ApiSeason[] | null> {
  const url = `/api/v2/episode-scores/${infoId}?seasons=${encodeURIComponent(
    JSON.stringify(payload),
  )}`;
  const known = requests.get(url);
  if (known) return known;
  const p = fetch(url)
    .then((r) => (r.ok ? r.json() : null))
    .then((data: { seasons?: ApiSeason[] } | null) => data?.seasons ?? null)
    .catch(() => null)
    .then((seasons) => {
      if (!seasons || !seasons.some((s) => s.source === "jikan")) requests.delete(url);
      return seasons;
    });
  requests.set(url, p);
  return p;
}
