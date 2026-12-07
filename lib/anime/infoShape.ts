/* Module à part (07/12/2026) : lib/db/anime.ts en a besoin, et ficheProps
   importe la moitié du serveur. Réexporté par lib/anime/ficheProps.ts. */

/**
 * La ligne Turso a-t-elle ete ecrite par CETTE page (mediaInfoQuery) ?
 *
 * `anime.data` est ecrit par trois requetes differentes et fusionne en surface
 * (lib/db/anime.ts, upsertAnime) : une ecriture de la page de lecture remplace
 * `tags`, `recommendations` et `studios` par sa version, qui n'a pas les
 * sous-champs que la page affiche. On verifie donc ces sous-champs-la, pas un
 * indicateur de premier niveau qui survivrait a la fusion.
 */
export function hasInfoShape(d: any): boolean {
  if (!d || typeof d !== "object") return false;
  for (const k of ["siteUrl", "tags", "studios", "relations", "recommendations", "rankings", "externalLinks"]) {
    if (!(k in d)) return false;
  }
  if (!d.coverImage || !(d.title?.userPreferred || d.title?.romaji || d.title?.english)) return false;
  if (Array.isArray(d.tags) && d.tags.length && !("isGeneralSpoiler" in (d.tags[0] ?? {}))) return false;
  const rec = d.recommendations?.nodes?.find((n: any) => n?.mediaRecommendation)?.mediaRecommendation;
  if (rec && !("averageScore" in rec && "seasonYear" in rec)) return false;
  const studio = d.studios?.edges?.[0]?.node;
  if (studio && !("siteUrl" in studio)) return false;
  return true;
}
