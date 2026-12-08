/**
 * LA PAGE ANIME N'ATTEND PLUS ANILIST (08/12/2026, docs/FICHES-EN-BASE-PLAN.md §7).
 *
 * Avant : une copie Turso « périmée » (1 h pour une série en cours, 30 j sinon)
 * faisait attendre AniList avant la réponse (330-580 ms, ou son délai entier
 * s'il est en panne). Maintenant la page sert la copie complète tout de suite,
 * et ce module relit AniList APRÈS la réponse (`waitUntil`) :
 *   1. la ligne Turso est réécrite (upsertAnime, attendu : rien n'est coupé) ;
 *   2. la page en cache Redis (`anime:vN:<id>`) est remplacée par la nouvelle ;
 *   3. les fiches préchargées (`fentry:…:<lang>:<id>`) sont oubliées, elles se
 *      rebâtissent depuis la nouvelle ligne à la prochaine demande.
 * Le visiteur suivant a la version à jour. Pendant une panne AniList, rien ne
 * ralentit : la relecture échoue après la réponse, sans effet.
 */
import { redis } from "@/lib/redis";
import { anilistFetch } from "@/lib/anilist/anilistFetch";
import { mediaInfoQuery } from "@/lib/graphql/query";
import { upsertAnime } from "@/lib/db/anime";
import { colorFor } from "@/lib/anime/ficheProps";
import { FENTRY_KEY, FICHE_LANG_LIST } from "@/lib/anime/cacheKeys";
import { waitUntil } from "@/lib/http/waitUntil";

/** Une relecture en vol par titre et par processus. */
const enVol = new Set<number>();

/** Durée de vie en Redis de la page d'un titre, selon sa diffusion. */
export function pageCacheSeconds(info: any): number {
  return info?.nextAiringEpisode?.episode ? 60 * 10 : 60 * 60 * 24 * 30;
}

export function refreshCopyLater(id: number, cacheKey: string): void {
  if (enVol.has(id)) return;
  enVol.add(id);
  waitUntil(
    (async () => {
      const resp = await anilistFetch({
        cacheSeconds: 0,
        query: mediaInfoQuery,
        variables: { id },
        label: `info-refresh:${id}`,
      });
      const media = resp?.data?.Media;
      if (!media?.id) return;
      await upsertAnime(media);
      if (!redis) return;
      await Promise.all([
        redis.set(cacheKey, JSON.stringify({ info: media, color: colorFor(media) }), "EX", pageCacheSeconds(media)),
        redis.del(...FICHE_LANG_LIST.map((l) => FENTRY_KEY(l, id))),
      ]);
    })()
      .catch((e: any) => console.warn(`[anime refresh] ${id}:`, e?.message))
      .finally(() => enVol.delete(id)),
  );
}
