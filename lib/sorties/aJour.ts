import { anilistFetch } from "@/lib/anilist/anilistFetch";
import { ANNEE, SORTIES, type Sortie } from "./index";

const Q = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids){id averageScore popularity startDate{year month day}
relations{edges{relationType node{type averageScore}}}}}}`;

/** Les sorties avec leurs dates et leurs notes du jour (cote serveur). `frais` : AniList a repondu. */
export async function aJour(): Promise<{ l: Sortie[]; frais: boolean }> {
  const ids = SORTIES.map((s) => s.id);
  const lots = [ids.slice(0, 50), ids.slice(50)].filter((x) => x.length);
  const rep = await Promise.all(lots.map((x) => anilistFetch({ query: Q, variables: { ids: x }, label: "sorties", cacheSeconds: 3600 }).catch(() => null)));
  const lus = new Map<number, any>(rep.flatMap((r: any) => r?.data?.Page?.media ?? []).map((m: any) => [m.id, m]));
  const l = SORTIES.map((s) => {
    const m = lus.get(s.id);
    if (!m) return s;
    const avant = m.relations?.edges?.find((e: any) => e.relationType === "PREQUEL" && e.node?.type === "ANIME" && e.node.averageScore)?.node.averageScore;
    const d = m.startDate ?? {};
    // Repousse a une autre annee : ce n'est plus une sortie de l'annee.
    if (d.year && d.year !== ANNEE) return null;
    return { ...s, an: d.year ?? null, mois: d.year ? (d.month ?? null) : null, jour: d.year ? (d.day ?? null) : null, pop: m.popularity ?? s.pop, note: m.averageScore ?? avant ?? s.note };
  }).filter((s): s is Sortie => !!s);
  return { l, frais: lus.size === ids.length };
}
