/**
 * Les langues de plusieurs animes d'un coup (26/12/2026) : la recherche et la cloche. Chaque anime est
 * garde 6 h dans Redis : une recherche refaite ne relit pas la base.
 */
import { redis } from "@/lib/redis";
import { languesAnime } from "./languesAnime";

export const LOT_MAX = 16;
/** `der` : le dernier episode en VF, s'il est connu. */
export type LanguesCourtes = { vf: boolean; vo: boolean | null; der: number | null };
const TTL_S = 6 * 3600;
const cle = (id: number) => `langues:v1:${id}`;

/** Sans reponse de la base, l'anime est absent du resultat : rien n'est retenu. */
export async function languesLot(l: { id: number; mal: number }[]): Promise<Record<number, LanguesCourtes>> {
  const out: Record<number, LanguesCourtes> = {};
  const gardees = redis ? await redis.mget(...l.map((x) => cle(x.id))).catch(() => []) : [];
  await Promise.all(
    l.map(async ({ id, mal }, i) => {
      try {
        const g = gardees[i];
        if (g) return void (out[id] = typeof g === "string" ? JSON.parse(g) : g);
      } catch {
        /* illisible : on relit la base */
      }
      const r = await languesAnime(id, mal, false);
      if (!r) return;
      out[id] = { vf: r.vf, vo: r.vo, der: r.eps?.at(-1) ?? null };
      // Sans numero MAL, le catalogue des doublages n'a pas ete lu : la reponse ne vaut que pour cette fois.
      if (redis && mal) await redis.set(cle(id), JSON.stringify(out[id]), "EX", TTL_S).catch(() => null);
    }),
  );
  return out;
}
