export type StudioEpisode = { n: number; title: string | null; img: string | null };

const demandes = new Map<number, Promise<StudioEpisode[]>>();

/** Les épisodes d'un anime, par la route de la fiche (cachée 30 j). Une seule demande par anime,
    refaite après un échec. Seul dans ce fichier : l'accueil l'importe sans les lecteurs. */
export function fetchEpisodes(aniId: number, releasing = false): Promise<StudioEpisode[]> {
  const connue = demandes.get(aniId);
  if (connue) return connue;
  const d = (async () => {
    const r = await fetch(`/api/v2/episode/${aniId}?releasing=${releasing}`);
    if (!r.ok) throw new Error(`episode ${r.status}`);
    const payload = await r.json();
    if (!Array.isArray(payload)) return [];
    const provider = payload.find((p: any) => p?.providerId === "megaplay") || payload[0];
    return (provider?.episodes || [])
      .filter((e: any) => Number.isFinite(Number(e?.number)))
      .map((e: any) => ({ n: Number(e.number), title: e.title || null, img: e.img || null }));
  })();
  demandes.set(aniId, d);
  d.catch(() => demandes.delete(aniId));
  return d;
}
