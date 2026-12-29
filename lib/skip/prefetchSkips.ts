// Les generiques d'un episode, charges une fois et partages.
//
// Hors de SkipOverlay.tsx expres : la page de lecture l'importe pour chauffer le
// cache des que l'anime et l'episode sont connus, et SkipOverlay est un morceau
// ssr:false qui embarque @vidstack/react.
//
// NOS MESURES SEULEMENT (Luc, 29/12/2026) : AniSkip et Anime-Skip sont retires.
// Rien de sur = rien d'affiche ; un timing faux coute plus qu'un timing absent.

import { serverToHost } from "@/lib/hostRegistry";
import { loadHostSkips } from "@/lib/watch/episodeRuntime";

/* `source` : "v2" = mesure sur CE lecteur ; "meme-duree" = reprise d'au moins deux
   autres lecteurs d'accord, a duree egale (lib/skip/memeDuree.ts). */
export type Skip = { start: number; end: number; type: string; pts?: number; source?: string };

/* En dessous, aucun bouton « passer » n'a de sens. */
const MIN_SKIP_S = 5;

/** Une entree par lecteur : la place d'un generique depend du fichier (SnK ep1 : 2:02 chez
    l'un, 2:19 chez l'autre). */
export const SKIP_MEMO = new Map<string, Skip[]>();
export const skipMemoKey = (mal: number, ep: number, server = "") => `${mal}:${ep}:${server}`;

/**
 * Les generiques de cet episode sur ce lecteur ([] si rien de sur). Ils arrivent avec la
 * saison (/api/v2/runtimes, un appel par anime et par lecteur que la page fait deja) :
 * aucun appel par episode. Un appel rate n'est pas retenu comme « rien ».
 */
export async function prefetchSkips(
  malId?: number | null,
  episode?: number | null,
  server?: string | null,
): Promise<Skip[]> {
  if (!malId || !episode || !server || !serverToHost(server)) return [];
  const key = skipMemoKey(malId, episode, server);
  const cached = SKIP_MEMO.get(key);
  if (cached) return cached;
  const saison = await loadHostSkips(malId, server);
  if (!saison) return [];
  const out: Skip[] = [];
  const row = saison[episode];
  if (row) {
    const [opStart, opEnd, edStart, edEnd, clock, repris] = row;
    const pts = { source: repris ? "meme-duree" : "v2", ...(clock != null ? { pts: clock } : null) };
    if (opStart != null && opEnd != null && opEnd - opStart >= MIN_SKIP_S)
      out.push({ start: opStart, end: opEnd, type: "op", ...pts });
    if (edStart != null && edEnd != null && edEnd - edStart >= MIN_SKIP_S)
      out.push({ start: edStart, end: edEnd, type: "ed", ...pts });
    out.sort((a, b) => a.start - b.start);
  }
  SKIP_MEMO.set(key, out);
  return out;
}
