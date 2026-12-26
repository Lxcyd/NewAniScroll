/**
 * « ANIMES EN COURS », JAMAIS PRESQUE VIDE (26/12/2026, Luc) : les titres en diffusion de sa
 * liste d'abord, puis les plus populaires en diffusion, jusqu'a `PLACES`.
 */
export const PLACES = 15;

export function completeEnCours(siens: any[], populaires: any[] | null | undefined, maintenant = Date.now()): any[] {
  if (siens.length >= PLACES || !populaires?.length) return siens;
  const vus = new Set(siens.map((m) => m.id));
  const ajouts = populaires
    .filter((m) => m && !vus.has(m.id))
    .slice(0, PLACES - siens.length)
    .map((m) => {
      /* La page est gardee des heures : le temps restant part de l'heure de sortie. */
      const n = m.nextAiringEpisode;
      const reste = n ? n.airingAt - Math.floor(maintenant / 1000) : 0;
      return { ...m, nextAiringEpisode: reste > 0 ? { episode: n.episode, timeUntilAiring: reste } : null };
    });
  return [...siens, ...ajouts];
}
