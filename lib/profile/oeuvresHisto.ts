import { useEffect, useState } from "react";
import { getLocalList, type LocalTitle } from "@/lib/list/localList";

/**
 * Les titres et les affiches de l'historique : la liste de l'appareil d'abord, puis ce que le lecteur a note
 * (`artplayer_settings`), et AniList, 50 titres par requete depuis le navigateur, pour ceux hors de la liste.
 */
export type Recent = { aniTitle?: string; cover?: string; image?: string; episode?: number; nextNumber?: number | null };
export type Connu = { title: LocalTitle; affiche: string | null; recent?: Recent; total: number | null };

const demandes = new Map<number, { title: LocalTitle; affiche: string | null } | null>();
const Q = "query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id title{romaji english native} coverImage{extraLarge}}}}";

export function lisRecents(): Map<number, Recent> {
  const out = new Map<number, Recent>();
  try {
    for (const v of Object.values<any>(JSON.parse(localStorage.getItem("artplayer_settings") || "{}") || {})) if (v?.aniId) out.set(Number(v.aniId), v);
  } catch {
    /* illisible : les titres viendront d'AniList */
  }
  return out;
}

/** `cle` change quand la liste ou l'historique change. */
export function useOeuvres(ids: number[], cle: unknown): (id: number) => Connu {
  const [, redessine] = useState(0);
  const [base, setBase] = useState<{ liste: ReturnType<typeof getLocalList>; recents: Map<number, Recent> }>({ liste: {}, recents: new Map() });
  const tous = ids.join();
  useEffect(() => {
    const liste = getLocalList();
    setBase({ liste, recents: lisRecents() });
    const manque = ids.filter((id) => !demandes.has(id) && !(liste[id]?.title && liste[id]?.coverImage));
    manque.forEach((id) => demandes.set(id, null));
    void (async () => {
      for (let i = 0; i < manque.length; i += 50) {
        const lot = manque.slice(i, i + 50);
        const r = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ query: Q, variables: { ids: lot } }),
        }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        // Refuse ou en panne : redemande a la prochaine visite de la page.
        if (!r) return manque.slice(i).forEach((id) => demandes.delete(id));
        for (const m of r.data?.Page?.media ?? []) demandes.set(m.id, { title: m.title, affiche: m.coverImage?.extraLarge ?? null });
        redessine((n) => n + 1);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tous, cle]);
  return (id) => {
    const l = base.liste[id], recent = base.recents.get(id), d = demandes.get(id);
    return {
      title: l?.title ?? d?.title ?? { romaji: recent?.aniTitle ?? `#${id}` },
      affiche: l?.coverImage ?? recent?.cover ?? d?.affiche ?? null,
      recent,
      // Le total d'une serie qui sort encore compte des episodes a venir.
      total: l?.mediaStatus === "FINISHED" ? l.total : null,
    };
  };
}
