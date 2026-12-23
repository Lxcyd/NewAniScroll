import type { AnimeReportContext } from "@/components/shared/ReportModal";

/** L'anime de la page a l'ecran, pour « Signaler un probleme » du menu : la barre du bas
    vit hors des pages, chaque page (et chaque fiche) declare donc le sien. */
type Source = () => { el: Element; anime: AnimeReportContext | null } | null;
const sources = new Set<Source>();

export function declareSignalement(s: Source): () => void {
  sources.add(s);
  return () => void sources.delete(s);
}

export function signalementCourant(): AnimeReportContext | null {
  // Une page figee sous une fiche, ou gardee, n'est pas celle que l'on regarde.
  const vues = [...sources].map((s) => s()).filter((v) => v && !v.el.closest("[data-gardee], [data-fige]"));
  return vues.pop()?.anime ?? null;
}
