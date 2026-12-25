/** L'heure d'UN episode chez AniList, passee ou a venir. `nextAiringEpisode` ne la dit plus une
    fois l'episode sorti, et jamais pour le dernier d'une saison. Navigateur et tache GitHub. */
export const heureDe = (id: number, ep: number, media = "") =>
  `Page(perPage:1){airingSchedules(mediaId:${Math.floor(id)},episode:${Math.floor(ep)}){airingAt ${media}}}`;
/** En ms ; null = pas (ou plus) de date. */
export const lisHeure = (p: any): number | null => {
  const t = p?.airingSchedules?.[0]?.airingAt;
  return typeof t === "number" ? t * 1000 : null;
};
