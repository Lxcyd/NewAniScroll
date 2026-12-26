import { originalFanartUrl } from "@/lib/images/fanartFallback";
import { unwrapWsrv, wsrvUrl } from "@/lib/images/imgProxy";

/** Au-dela, on passe a l'image suivante : une source qui traine laissait la ligne vide. */
export const VIGNETTE_MAX_MS = 6000;

/**
 * La vignette d'un episode AU DOIGT (26/12/2026, Luc : « tres lentement, voire pas du tout »).
 * Elle fait ~130 px, donc ~400 vrais pixels : inutile d'y mettre un fond de 1920x1080, que
 * l'iPhone decodait une fois par ligne. AniList reste en direct (wsrv le refuse).
 */
export function vignetteEpisode(url: string): string {
  if (/^https:\/\/image\.tmdb\.org\/t\/p\/(w780|w1280|original)\//.test(url)) return url.replace(/\/t\/p\/\w+\//, "/t/p/w500/");
  const fanart = originalFanartUrl(url) ?? (url.startsWith("https://assets.fanart.tv/fanart/") ? url : null) ?? unwrapWsrv(url);
  return (fanart && wsrvUrl(fanart, 480)) || url;
}
