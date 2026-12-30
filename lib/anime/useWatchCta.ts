import { useEffect, useState } from "react";
import type { TFunction } from "i18next";
import type { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import { fusionDe, numeroAffiche } from "@/lib/anilist/saisonsFusionnees";
import { LOCAL_LIST_EVENT, peekLocalEntry } from "@/lib/list/localList";
import { DEFAULT_SERVER_ID } from "@/lib/servers";
import { slugifyTitle } from "@/components/anime/v2/helpers";
import { watchCta, type WatchCta } from "./watchCta";

/**
 * Le bouton « Regarder » d'une fiche, numero A L'ECRAN compris.
 *
 * Une saison reunie (lib/anilist/saisonsFusionnees) se reprend au premier episode pas vu,
 * dans la fiche ou il est : sans ca, « 2nd & 3rd STAGE » jamais ouvert proposait l'episode 2.
 * La progression de l'autre fiche se lit apres le montage (elle vit sur l'appareil).
 */
export function useWatchCta(
  info: AniListInfoTypes,
  watchUrl: string | undefined,
  statusLabel: string | null,
  t: TFunction,
): WatchCta {
  const cta = watchCta(info, watchUrl, statusLabel, t);
  const fusion = fusionDe(info.id);
  const [vus, setVus] = useState<Record<number, number>>({});
  useEffect(() => {
    if (!fusion) return;
    const lis = () =>
      setVus(
        Object.fromEntries(
          fusion.membres.map((m) => {
            const e = peekLocalEntry(m.id);
            return [m.id, e?.status === "COMPLETED" ? m.episodes : e?.progress ?? 0];
          }),
        ),
      );
    lis();
    window.addEventListener(LOCAL_LIST_EVENT, lis);
    return () => window.removeEventListener(LOCAL_LIST_EVENT, lis);
  }, [fusion]);
  if (!fusion || cta.isNotYetReleased) return cta;

  const vu = (m: { id: number; episodes: number }) =>
    m.id !== info.id ? vus[m.id] ?? 0 : cta.isCompleted ? m.episodes : Math.max(vus[m.id] ?? 0, (Number(watchUrl?.match(/[?&]num=(\d+)/)?.[1]) || 1) - 1);
  const suivant = fusion.membres.find((m) => vu(m) < m.episodes);
  const id = (suivant ?? fusion.membres[0]).id;
  const num = suivant ? vu(suivant) + 1 : 1;
  return {
    ...cta,
    isCompleted: !suivant,
    label: t(suivant ? "anime.watchNowCta" : "anime.rewatchCta"),
    epNum: num,
    affiche: numeroAffiche(id, num),
    aniId: id,
    href: `/en/anime/watch/${id}/${slugifyTitle(info.title) || "watch"}?id=${DEFAULT_SERVER_ID}-${id}-${num}&num=${num}`,
  };
}
