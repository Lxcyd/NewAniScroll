/**
 * CE QUE L'ACCUEIL SAIT DE TA LISTE, d'ou qu'elle vienne : AniList (deja lue par GetMedia) ou la liste
 * du site, pour un invite ou un compte AniScroll seul.
 */
import { useMemo } from "react";
import type { Anime } from "@/components/home/Cartes";
import { useLocalList } from "@/lib/list/localList";
import { LACHE_JOURS } from "./homeStore";

/** `vuLe` : sa derniere activite dans la liste, en ms. */
export type Suivi = Anime & { progress: number; prochain: { episode: number; airingAt: number } | null; vuLe: number };
export type Aime = Anime & { note: number };
/** Laisse en route apres `progress` episodes. */
export type Lache = Anime & { progress: number };
export type MaListe = { suivis: Suivi[]; aVoir: Anime[]; aimes: Aime[]; laches: Lache[]; finis: Anime[]; ids: Set<number>; commences: Set<number> };

const SEMAINE = 7 * 86_400;
const sans = (l: number[], moins: number[]) => {
  const m = new Set(moins);
  return new Set(l.filter((x) => !m.has(x)));
};
const parNote = (a: Aime, b: Aime) => b.note - a.note;

/** Un episode deja sorti l'attend : a jour sur une serie en diffusion n'est pas « lache ». */
const enReste = (progress: number, statut: string, total: number | null | undefined, prochain: number | undefined) =>
  progress > 0 && (prochain ? progress < prochain - 1 : statut === "FINISHED" && !!total && progress < total);

/** `diffusion` : les animes en cours du serveur, seule source d'horaires hors d'AniList. */
export function useMaListe(listes: any[], ids: number[], prevus: number[], anilist: boolean, diffusion: any[] | undefined): MaListe {
  const locale = useLocalList();
  return useMemo(() => {
    if (anilist) {
      const s = Math.floor(Date.now() / 1000);
      const carte = (e: any): Anime => ({ id: e.media.id, title: e.media.title, coverImage: e.media.coverImage, large: e.media.bannerImage });
      const de = (st: string) => (listes || []).filter((l) => l.status === st).flatMap((l) => l.entries);
      const suivis = new Map<number, Suivi>();
      for (const e of de("CURRENT").concat(de("REPEATING"))) {
        const n = e.media.nextAiringEpisode;
        const prochain = n ? { episode: n.episode, airingAt: s + n.timeUntilAiring } : null;
        suivis.set(e.media.id, { ...carte(e), status: e.media.status, episodes: e.media.episodes, nextAiringEpisode: prochain, progress: e.progress || 0, prochain, vuLe: (e.updatedAt || 0) * 1000 });
      }
      return {
        suivis: [...suivis.values()],
        aVoir: de("PLANNING").filter((e) => e.media.status !== "NOT_YET_RELEASED").map(carte).reverse(),
        aimes: de("COMPLETED").filter((e) => e.score >= 8).map((e) => ({ ...carte(e), note: e.score })).sort(parNote),
        laches: [...de("CURRENT").filter((e) => e.updatedAt < s - LACHE_JOURS * 86_400), ...de("PAUSED")]
          .filter((e) => enReste(e.progress, e.media.status, e.media.episodes, e.media.nextAiringEpisode?.episode))
          .map((e) => ({ ...carte(e), progress: e.progress })),
        finis: de("COMPLETED").map(carte),
        ids: new Set(ids),
        commences: sans(ids, prevus),
      };
    }
    const airs = new Map((diffusion || []).map((m) => [m.id, m]));
    const carte = (e: (typeof locale)[number]): Anime => ({ id: e.mediaId, title: e.title ?? {}, coverImage: e.coverImage ?? undefined });
    return {
      suivis: locale
        .filter((e) => e.status === "CURRENT" || e.status === "REPEATING")
        .map((e) => {
          const d = airs.get(e.mediaId);
          const prochain = d?.nextAiringEpisode ?? null;
          return { ...carte(e), ...(d && { coverImage: d.coverImage }), status: d?.status ?? e.mediaStatus ?? undefined, episodes: e.total ?? undefined, nextAiringEpisode: prochain, progress: e.progress || 0, prochain, vuLe: e.activityAt ?? e.updatedAt };
        }),
      aVoir: locale.filter((e) => e.status === "PLANNING" && e.mediaStatus !== "NOT_YET_RELEASED").map(carte).reverse().slice(0, 16),
      aimes: locale
        .filter((e) => e.status === "COMPLETED" && (e.score ?? 0) >= 8)
        .map((e) => ({ ...carte(e), note: e.score! }))
        .sort(parNote)
        .slice(0, 16),
      laches: locale
        .filter((e) => e.status === "PAUSED" || (e.status === "CURRENT" && (e.activityAt ?? e.updatedAt) < Date.now() - LACHE_JOURS * 86_400_000))
        .filter((e) => enReste(e.progress, e.mediaStatus ?? "", e.total, airs.get(e.mediaId)?.nextAiringEpisode?.episode))
        .map((e) => ({ ...carte(e), progress: e.progress }))
        .slice(0, 16),
      finis: locale
        .filter((e) => e.status === "COMPLETED")
        .sort((a, b) => (b.activityAt ?? b.updatedAt) - (a.activityAt ?? a.updatedAt))
        .map(carte)
        .slice(0, 16),
      ids: new Set(locale.map((e) => e.mediaId)),
      commences: new Set(locale.filter((e) => e.status !== "PLANNING").map((e) => e.mediaId)),
    };
  }, [listes, ids, prevus, anilist, diffusion, locale]);
}

/**
 * « EN COURS » (Luc, 01/01/2027) : TOUT ce qui est « En cours » dans sa liste, en diffusion ou non, et rien d'autre ;
 * le dernier regarde d'abord. `historique` : les lectures de cet appareil, connues avant que la liste le soit.
 */
export function parVisionnage(suivis: Suivi[], historique: { aniId?: any; createdAt?: any }[]): Suivi[] {
  const ici = new Map<number, number>();
  for (const h of historique) {
    const le = new Date(h.createdAt || 0).getTime() || 0;
    ici.set(Number(h.aniId), Math.max(le, ici.get(Number(h.aniId)) ?? 0));
  }
  const quand = (a: Suivi) => Math.max(a.vuLe || 0, ici.get(a.id) ?? 0);
  return [...suivis].sort((a, b) => quand(b) - quand(a));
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
