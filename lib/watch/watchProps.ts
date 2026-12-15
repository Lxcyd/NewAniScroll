/**
 * LES PROPS DE LA PAGE DE LECTURE, calculables des deux cotes (10/12/2026).
 *
 * Le serveur (getServerSideProps de pages/en/anime/watch/[...info].js) et la
 * fiche (lib/anime/watchCta.ts, a l'intention de regarder) en tirent les MEMES
 * props : la fiche les remet au routeur, et le clic sur « Regarder » ne fait
 * plus l'aller-retour `/_next/data`. Tout ce que ces props contiennent, la
 * fiche l'a deja affiche (couverture, description, recommandations…).
 */

/* The SSR fetches FULL_MEDIA_FIELDS because the server-side caches this page
   primes (`primeMediaCache`) are shared with the info page, which needs the
   whole record. The PROP, though, is serialised into the HTML of every episode
   open, and four of those fields are dead weight here — measured 22/08/2026 on
   an `info` prop of 30 kB:

     characters        7.2 kB   info-page tab only
     streamingEpisodes 5.7 kB   read server-side by /api/v2/episode/[id], which
                                runs its own AniList query — never read here
     relations         3.8 kB   info-page "Related" only; the season chain
                                resolves it server-side from the media cache
     externalLinks     1.2 kB   info-page only

   Nothing rendered by this page or anything it mounts touches them (checked
   across the page, the player, the episode list, details, serverSelector,
   Recommendations, the navbars and RateModal). Trimming happens HERE, at the
   props boundary, and only here: `primeMediaCache` above already stored the
   complete object, so the caches keep everything. `recommendations` (8.2 kB)
   stays — the rail at the bottom of the page renders it. */
export function trimForWatch(media: any): any {
  if (!media) return null;
  const { characters, streamingEpisodes, relations, externalLinks, ...rest } = media;
  return rest;
}

/**
 * Un episode pas encore diffuse n'a pas de page : 404 (09/12/2026). Avant,
 * `?num=11` d'une serie a 10 episodes sortis montait le lecteur, qui disait
 * « Serveur indisponible » comme si le site etait en panne. On ne juge que sur
 * une date FUTURE : une copie en cache dont `nextAiringEpisode` est deja passe
 * ne dit plus rien de sur (l'episode vient peut-etre de sortir), et la page
 * s'ouvre comme avant. La 404 ne vit qu'une minute au bord et jamais au-dela de
 * la sortie, sinon le cache la servirait apres la diffusion.
 *
 * Rend la duree de cache de la 404 (secondes), ou null si la page existe.
 */
export function unairedTtl(media: any, epiNumber: unknown): number | null {
  if (!media || epiNumber == null) return null;
  const numDemande = Number(epiNumber);
  const next = media.nextAiringEpisode;
  const sortSec = next?.airingAt ? next.airingAt - Date.now() / 1000 : 0;
  const pasNumero = !Number.isInteger(numDemande) || numDemande < 1;
  const pasSorti =
    (media.status === "NOT_YET_RELEASED" && (!next?.airingAt || sortSec > 0)) ||
    (next?.episode && sortSec > 0 && numDemande >= next.episode);
  /* Serie TERMINEE et numero au-dela de son total (15/12/2026 : l'episode 13
     d'Akane-banashi, 12 episodes, s'ouvrait sur « serveur indisponible »).
     Seulement FINISHED : une serie en cours peut voir son total corrige. */
  const auDela =
    media.status === "FINISHED" && Number(media.episodes) > 0 && Number.isInteger(numDemande) && numDemande > Number(media.episodes);
  if (!pasNumero && !pasSorti && !auDela) return null;
  return pasNumero || auDela ? 3600 : sortSec > 0 ? Math.max(1, Math.min(60, Math.floor(sortSec))) : 60;
}

/** Les props telles que getServerSideProps les rend (valeurs de query : des chaines). */
export function watchPageProps(
  query: { info?: string[]; num?: string; dub?: string; id?: string },
  media: any,
) {
  const [aniId, provider] = query.info || [];
  const epiNumber = query.num;
  const watchId = aniId && epiNumber ? `${aniId}-${epiNumber}` : query.id || null;
  return {
    provider: provider || null,
    watchId: watchId || null,
    epiNumber: epiNumber || null,
    dub: query.dub || null,
    info: trimForWatch(media),
    aniId: aniId || null,
  };
}

/** La query que getServerSideProps recevrait pour ce lien de lecture
    (`/en/anime/watch/<id>/<slug>?id=…&num=…&dub=…`), ou null. */
export function watchQueryOf(href: string): { info: string[]; num?: string; dub?: string; id?: string } | null {
  const [path, search = ""] = href.split("#")[0].split("?");
  const m = path.match(/^\/en\/anime\/watch\/(.+)$/);
  if (!m) return null;
  const sp = new URLSearchParams(search);
  try {
    return {
      info: m[1].split("/").map(decodeURIComponent),
      num: sp.get("num") ?? undefined,
      dub: sp.get("dub") ?? undefined,
      id: sp.get("id") ?? undefined,
    };
  } catch {
    return null;
  }
}
