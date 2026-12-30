import { useEffect, useState } from "react";
import { voisinAilleurs } from "@/lib/anilist/saisonsFusionnees";
import { prefetchEpisodeList, getPrefetchedEpisodes } from "@/lib/watch/episodePrefetch";

/** La fiche et les episodes d'un anime, pour la telecommande : elle vit hors de la page de
    lecture et change de saison sans elle. */
export type InfosAnime = {
  info: any;
  /** Les episodes tels que `EpisodeLists` les veut. */
  carte: any[] | undefined;
  fournisseur: string;
  episodes: any[];
};

const garde = new Map<string, Promise<InfosAnime | null>>();

export function chargeInfos(aniId: number, dub: boolean): Promise<InfosAnime | null> {
  const cle = `${aniId}:${dub}`;
  const deja = garde.get(cle);
  if (deja) return deja;
  const p = (async () => {
    const r = await fetch(`/api/v2/media/${aniId}`);
    if (!r.ok) return null;
    const info = await r.json();
    const brut =
      getPrefetchedEpisodes(aniId, dub) ||
      (await prefetchEpisodeList(aniId, { releasing: info.status === "RELEASING", dub, priority: "high" })) ||
      [];
    const carte = brut.find((i: any) => i?.map === true) || brut[0];
    const liste = brut[0];
    return {
      info,
      carte: carte?.episodes,
      fournisseur: liste?.providerId || "",
      episodes: liste?.episodes?.slice(0, carte?.episodes?.length ?? liste.episodes.length) || [],
    };
  })().catch(() => null);
  garde.set(cle, p);
  void p.then((v) => {
    if (!v?.episodes.length) garde.delete(cle); // un hoquet se redemande
  });
  return p;
}

export function useInfos(aniId: number | undefined, dub: boolean): InfosAnime | null {
  const [v, setV] = useState<{ cle: string; infos: InfosAnime | null } | null>(null);
  const cle = `${aniId}:${dub}`;
  useEffect(() => {
    if (!aniId) return;
    let la = true;
    void chargeInfos(aniId, dub).then((infos) => la && setV({ cle, infos }));
    return () => {
      la = false;
    };
  }, [aniId, dub, cle]);
  return v?.cle === cle ? v.infos : null;
}

/** L'episode a `ecart` de celui-ci, s'il est sorti. `reel` : il est dans une autre fiche de
    la meme saison (lib/anilist/saisonsFusionnees). */
export function voisin(infos: InfosAnime | null, episode: number, ecart: 1 | -1): any | null {
  if (!infos) return null;
  const n = episode + ecart;
  const aVenir = Number(infos.info?.nextAiringEpisode?.episode);
  if (ecart > 0 && Number.isFinite(aVenir) && n >= aVenir) return null;
  const ici = infos.episodes.find((e) => Number(e.number) === n);
  if (ici) return ici;
  const r = voisinAilleurs(infos.info?.id, episode, ecart);
  return r && { number: r.num, reel: r };
}
