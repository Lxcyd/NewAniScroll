/**
 * AUTOUR DE LA FICHE OUVERTE (docs/PRECHARGEMENT-PLAN.md §5-6, tour 2 du
 * 05/12/2026). En pop-up comme sur une vraie page de fiche, au repos :
 *
 *  1. les 8 premières recommandations (celles du carrousel à l'écran) en
 *     P.NEAR, AVANT les onglets : c'est le clic le plus probable (Luc : « quand
 *     on clique sur une recommandation, l'animé n'est pas du tout préchargé ») ;
 *  2. les onglets (P.TABS : personnages, épisodes MAL, liste des illustrations
 *     — pas leurs images, pas les notes) ;
 *  3. le reste des recommandations (P.LINKS).
 *
 * Données seulement (~6 Ko par titre, servies par le bord) ; les images des
 * recommandations partent quand leur carrousel est à l'écran
 * (components/anime/v2/Recommendations, `warmImages`).
 */
import { P, schedule } from "@/lib/fiche/scheduler";
import { loadFiche, saveData } from "@/lib/fiche/store";

const FIRST_RECS = 8;

export function recIds(info: any): number[] {
  return (info?.recommendations?.nodes || [])
    .map((n: any) => Number(n?.mediaRecommendation?.id))
    .filter((r: number) => r > 0)
    .slice(0, 25);
}

export function warmAround(props: any) {
  const info = props?.info;
  const id = Number(info?.id);
  if (!id || saveData()) return;
  const recs = recIds(info);
  for (const r of recs.slice(0, FIRST_RECS)) void loadFiche(r, P.NEAR, false, undefined, false);
  void schedule(`tab:chars:${id}`, P.TABS, () =>
    import("@/components/anime/v2/CharactersTab").then((m) => m.fetchCharacters(id)),
  ).catch(() => {});
  if (info.idMal) {
    void schedule(`tab:eps:${info.idMal}`, P.TABS, () =>
      import("@/components/anime/v2/Episodes").then((m) => m.loadMalEpisodes(Number(info.idMal))),
    ).catch(() => {});
  }
  void schedule(`tab:fanarts:${id}`, P.TABS, () =>
    import("@/lib/hooks/useFanarts").then((m) => m.fetchFanarts(id)),
  ).catch(() => {});
  for (const r of recs.slice(FIRST_RECS)) void loadFiche(r, P.LINKS, false, undefined, false);
}
