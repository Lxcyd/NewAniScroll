/**
 * /api/v2/source/inspect, EXECUTE ICI (31/12/2026) — sans Vercel.
 *
 * La verification de nuit de player_map demandait ~530 fois par nuit a
 * dev.aniscroll.com a quoi un titre correspond chez anime-sama et voir-anime :
 * autant de Fluid CPU, sur un plafond de 4 h par mois. Meme principe que
 * source-locale.mts : le MEME code que la route, dans le processus courant.
 *
 * Demande un chargeur TypeScript : `node --import tsx …`.
 */
import { inspectAnimeSama, inspectVoiranime } from "../../pages/api/v2/source/index.js";

export async function inspecte(aniId: number, source: string, lang: string): Promise<any> {
  if (source === "voiranime") return inspectVoiranime(aniId, lang);
  if (source === "animesama") return inspectAnimeSama(aniId, lang);
  return null;
}
