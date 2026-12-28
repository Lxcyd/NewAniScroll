import type { ProfileEntry } from "./types";

/**
 * Le dernier épisode SORTI à l'instant `now` (epoch ms), ou null si inconnu.
 *
 * La liste AniList du profil est servie depuis une copie (jusqu'à 24 h) : elle
 * peut annoncer comme « prochain » un épisode dont l'heure est passée. Il
 * compte alors comme sorti. `now = 0` (avant l'hydratation) : comme annoncé.
 */
export function lastAired(
  e: Pick<ProfileEntry, "nextEpisode" | "airingAt" | "aired">,
  now: number,
): number | null {
  if (!e.nextEpisode) return e.aired ?? null;
  return e.airingAt && e.airingAt <= now ? e.nextEpisode : e.nextEpisode - 1;
}
