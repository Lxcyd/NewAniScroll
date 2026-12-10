/**
 * Les saisons d'une franchise, passees de la fiche a la page de lecture
 * (10/12/2026). La fiche les a dans ses props (`seasonList`, meme
 * `resolveSeasonList` que /api/v2/seasons) : la page de lecture ne les
 * redemande plus quand on arrive de la fiche.
 *
 * Meme forme que la reponse de /api/v2/seasons/[id]. Rangees sous l'id de
 * CHAQUE saison de la liste : la liste est la meme pour toute la franchise.
 */
export type SeasonRow = {
  id: number;
  number: number;
  label: string;
  year: number | null;
  episodes: number | null;
  format: string | null;
  status: string | null;
};

const TTL_MS = 30 * 60_000;
const store = new Map<number, { rows: SeasonRow[]; at: number }>();

export function setPrefetchedSeasons(list: any[] | null | undefined): void {
  if (!Array.isArray(list) || !list.length) return;
  const rows: SeasonRow[] = list.map((s) => ({
    id: s.id,
    number: s.number,
    label: s.label,
    year: s.year ?? null,
    episodes: s.episodes ?? null,
    format: s.format ?? null,
    status: s.status ?? null,
  }));
  const at = Date.now();
  for (const r of rows) if (Number.isFinite(Number(r.id))) store.set(Number(r.id), { rows, at });
}

export function getPrefetchedSeasons(id: number): SeasonRow[] | null {
  const e = store.get(id);
  if (!e || Date.now() - e.at > TTL_MS) return null;
  return e.rows;
}
