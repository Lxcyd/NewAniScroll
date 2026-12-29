/**
 * LA GRANDE CARTE « POUR TOI » (Luc, 30/12/2026) : quatre raisons de lancer un anime. La suite d'un anime
 * fini, un conseil des fans de ceux que tu as aimes, un anime laisse en route, un de ta liste « A voir ».
 */
import { useEffect, useMemo, useState } from "react";
import type { Anime } from "@/components/home/Cartes";
import { timeoutSignal } from "@/lib/net/timeoutSignal";
import { apresChargement } from "@/lib/ui/afterLoad";
import type { MaListe } from "./maListe";

export type Genre = "suite" | "reco" | "reprendre" | "avoir" | "saison";
/** `source` : l'anime qui l'explique ; `ep` : l'episode a lancer. */
export type Proposition = { a: Anime; genre: Genre; source?: Anime; ep: number };
export type Propositions = Partial<Record<Genre | "tout", Proposition[]>>;

const MAX = 12;
const CLE = "aniscroll.propositions";
const SAISONS = ["TV", "TV_SHORT", "ONA"];
const CARTE = "id type format status isAdult title{romaji english} coverImage{extraLarge color} bannerImage";
const Q = `query($r:[Int],$s:[Int]){r:Page(perPage:3){media(id_in:$r){id recommendations(sort:RATING_DESC,perPage:25){nodes{rating mediaRecommendation{${CARTE}}}}}}s:Page(perPage:50){media(id_in:$s){id relations{edges{relationType node{${CARTE}}}}}}}`;

/** Ce qu'AniList repond, par anime de depart. */
type Trouve = { recos: [number, Anime[]][]; suites: [number, Anime[]][] };
type Garde = Trouve & { cle: string };
let garde: Garde | null = null;

const jour = () => Math.floor(Date.now() / 86_400_000);
/** La liste commence ailleurs chaque jour. */
export const tourne = <T,>(l: T[], j: number): T[] => (l.length ? [...l.slice(j % l.length), ...l.slice(0, j % l.length)] : l);
const carte = (m: any): Anime => ({ id: m.id, title: m.title, coverImage: m.coverImage, large: m.bannerImage });
const montrable = (m: any) => m?.type === "ANIME" && !m.isAdult && (m.status === "FINISHED" || m.status === "RELEASING");

/** Lit la reponse. Une suite est une vraie saison (meme regle que lib/notifications/anilist.ts), deja sortie. */
export function lis(d: any): Trouve {
  return {
    recos: (d.r?.media ?? []).map((m: any) => [
      m.id,
      m.recommendations.nodes.filter((n: any) => n.rating > 0 && montrable(n.mediaRecommendation)).map((n: any) => carte(n.mediaRecommendation)),
    ]),
    suites: (d.s?.media ?? []).map((m: any) => [
      m.id,
      m.relations.edges.filter((e: any) => e.relationType === "SEQUEL" && montrable(e.node) && SAISONS.includes(e.node.format)).map((e: any) => carte(e.node)),
    ]),
  };
}

/** Un de chaque a son tour, sans deux fois le meme anime. */
function melange(listes: Proposition[][]): Proposition[] {
  const vus = new Set<number>();
  const l: Proposition[] = [];
  for (let i = 0; i < Math.max(0, ...listes.map((x) => x.length)); i++)
    for (const x of listes) if (x[i] && !vus.has(x[i].a.id)) vus.add(x[i].a.id), l.push(x[i]);
  return l;
}
const unique = (l: Proposition[]) => melange([l]);

export function compose(m: MaListe, t: Trouve | null, saison: Anime[], j: number): Propositions {
  const connus = new Map([...m.finis, ...m.aimes].map((a) => [a.id, a]));
  const de = (l: [number, Anime[]][] | undefined, genre: Genre, pris: Set<number>) =>
    (l ?? []).flatMap(([id, x]) => {
      const source = connus.get(id);
      return source ? [x.filter((a) => !pris.has(a.id)).map((a): Proposition => ({ a, genre, source, ep: 1 }))] : [];
    });
  const coupe = (l: Proposition[]) => tourne(unique(l), j).slice(0, MAX);
  const suite = coupe(de(t?.suites, "suite", m.commences).flat());
  const reco = melange(de(t?.recos, "reco", m.ids)).slice(0, MAX);
  const reprendre = coupe(m.laches.map((a) => ({ a, genre: "reprendre", ep: a.progress + 1 })));
  const avoir = coupe(m.aVoir.map((a) => ({ a, genre: "avoir", ep: 1 })));
  const tout = melange([suite, reco, reprendre, avoir]).slice(0, MAX);
  // Ni compte ni liste : les mieux notes de la saison, et la carte le dit.
  if (!tout.length) return { tout: coupe(saison.filter((a) => !m.ids.has(a.id)).map((a) => ({ a, genre: "saison", ep: 1 }))) };
  return { tout, suite, reco, reprendre, avoir };
}

function lisGarde(): Garde | null {
  if (garde) return garde;
  try {
    return (garde = JSON.parse(localStorage.getItem(CLE) || "null"));
  } catch {
    return null;
  }
}

/**
 * Une requete AniList par jour, depuis le navigateur, et une de plus quand tu finis un anime. `cherche` :
 * la reponse n'est pas encore la, les cartes attendent pour ne pas changer sous les yeux.
 */
export function usePropositions(m: MaListe, saison: Anime[], pret: boolean): { l: Propositions; cherche: boolean } {
  const j = jour();
  const r = tourne(m.aimes.slice(0, 8), j).slice(0, 3).map((a) => a.id);
  const s = [...new Set([...m.finis, ...m.aimes].map((a) => a.id))].slice(0, 32);
  const cle = pret && s.length ? `${j}:${r.join()}:${s.join()}` : "";
  const [g, setG] = useState<Garde | null>(() => (typeof window !== "undefined" && cle ? lisGarde() : null));
  const [rate, setRate] = useState("");
  useEffect(() => {
    if (!cle) return;
    const connu = lisGarde();
    if (connu?.cle === cle) return setG(connu);
    let vivant = true;
    void apresChargement()
      .then(async () => {
        if (!vivant) return;
        const rep = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: Q, variables: { r, s } }),
          signal: timeoutSignal(15_000),
        });
        const d = (await rep.json())?.data;
        if (!d?.s) throw new Error("AniList muet");
        garde = { ...lis(d), cle };
        try {
          localStorage.setItem(CLE, JSON.stringify(garde));
        } catch {}
        if (vivant) setG(garde);
      })
      .catch(() => {
        // AniList ne repond pas : la derniere reponse, sinon ce que la liste donne seule.
        if (vivant) setG(connu), setRate(cle);
      });
    return () => {
      vivant = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);
  const cherche = !!cle && g?.cle !== cle && rate !== cle;
  const l = useMemo(() => compose(m, g, saison, j), [m, g, saison, j]);
  return { l, cherche };
}
