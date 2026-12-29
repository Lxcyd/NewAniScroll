/**
 * CE QUE L'ACCUEIL SAIT DE TA LISTE, d'ou qu'elle vienne : AniList (deja lue par GetMedia) ou la liste
 * du site, pour un invite ou un compte AniScroll seul.
 */
import { useMemo } from "react";
import type { Anime } from "@/components/home/Cartes";
import { useLocalList } from "@/lib/list/localList";

export type Suivi = Anime & { progress: number; prochain: { episode: number; airingAt: number } | null };
export type Aime = Anime & { note: number };
export type MaListe = { suivis: Suivi[]; aVoir: Anime[]; aimes: Aime[]; ids: Set<number> };

const SEMAINE = 7 * 86_400;
const parNote = (a: Aime, b: Aime) => b.note - a.note;

/** `diffusion` : les animes en cours du serveur, seule source d'horaires hors d'AniList. */
export function useMaListe(listes: any[], ids: number[], anilist: boolean, diffusion: any[] | undefined): MaListe {
  const locale = useLocalList();
  return useMemo(() => {
    if (anilist) {
      const s = Math.floor(Date.now() / 1000);
      const carte = (e: any): Anime => ({ id: e.media.id, title: e.media.title, coverImage: e.media.coverImage, large: e.media.bannerImage });
      const de = (st: string) => (listes || []).filter((l) => l.status === st).flatMap((l) => l.entries);
      const suivis = new Map<number, Suivi>();
      for (const e of de("CURRENT").concat(de("REPEATING"))) {
        const n = e.media.nextAiringEpisode;
        suivis.set(e.media.id, { ...carte(e), progress: e.progress || 0, prochain: n ? { episode: n.episode, airingAt: s + n.timeUntilAiring } : null });
      }
      return {
        suivis: [...suivis.values()],
        aVoir: de("PLANNING").filter((e) => e.media.status !== "NOT_YET_RELEASED").map(carte).reverse(),
        aimes: de("COMPLETED").filter((e) => e.score >= 8).map((e) => ({ ...carte(e), note: e.score })).sort(parNote),
        ids: new Set(ids),
      };
    }
    const airs = new Map((diffusion || []).map((m) => [m.id, m]));
    const carte = (e: (typeof locale)[number]): Anime => ({ id: e.mediaId, title: e.title ?? {}, coverImage: e.coverImage ?? undefined });
    return {
      suivis: locale
        .filter((e) => e.status === "CURRENT" && airs.has(e.mediaId))
        .map((e) => ({ ...carte(e), coverImage: airs.get(e.mediaId).coverImage, progress: e.progress || 0, prochain: airs.get(e.mediaId).nextAiringEpisode })),
      aVoir: locale.filter((e) => e.status === "PLANNING" && e.mediaStatus !== "NOT_YET_RELEASED").map(carte).reverse().slice(0, 16),
      aimes: locale
        .filter((e) => e.status === "COMPLETED" && (e.score ?? 0) >= 8)
        .map((e) => ({ ...carte(e), note: e.score! }))
        .sort(parNote)
        .slice(0, 16),
      ids: new Set(locale.map((e) => e.mediaId)),
    };
  }, [listes, ids, anilist, diffusion, locale]);
}

/** Le dernier episode sorti de chaque anime suivi, il y a une semaine au plus, le plus recent d'abord. */
export function dernieresSorties(suivis: Suivi[], maintenant = Date.now()) {
  const s = maintenant / 1000;
  return suivis
    .flatMap((a) => {
      const n = a.prochain;
      /* AniList ne donne que le PROCHAIN : le precedent est sorti une semaine avant. Plus de sept
         jours a attendre : une pause, on ne sait pas quand il est sorti. */
      if (!n || n.episode < 2) return [];
      const sortLe = n.airingAt - SEMAINE;
      return sortLe > s || s - sortLe > SEMAINE ? [] : [{ a, episode: n.episode - 1, sortLe: sortLe * 1000, vu: a.progress >= n.episode - 1 }];
    })
    .sort((x, y) => y.sortLe - x.sortLe);
}
