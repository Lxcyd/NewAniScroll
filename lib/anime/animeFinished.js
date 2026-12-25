/* L'anime a-t-il FINI sa diffusion ? (20/11/2026, Luc)
   Le dernier episode SORTI d'un anime en cours n'est pas son dernier episode :
   le marquer « Termine » ou proposer la note y etait faux. FINISHED et
   CANCELLED disent fini ; sans statut (vieille copie), un total connu et
   aucune prochaine diffusion valent fin. */
export function animeFinished(info) {
  const s = info?.status;
  if (s) return s === "FINISHED" || s === "CANCELLED";
  return info?.episodes != null && !info?.nextAiringEpisode;
}
