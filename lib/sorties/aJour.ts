import { anilistFetch } from "@/lib/anilist/anilistFetch";
import AUTRES from "./autres.json";
import { ANNEE, SORTIES, type Sortie } from "./index";

const Q = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids){id averageScore popularity status startDate{year month day}
relations{edges{relationType node{type averageScore}}}}}}`;
const TOUTES: Sortie[] = [...SORTIES, ...(AUTRES as Omit<Sortie, "moins">[]).map((s) => ({ ...s, moins: true as const }))];

/** Les vrais inconnus ne se montrent pas (Luc, 01/01/2027, « Fanren Xiu Xian Zhuan Movie », 240 personnes) : il faut
    etre dans la liste d'au moins 500 personnes sur AniList. Relu chaque jour : un titre qui perce arrive tout seul. */
const CONNU = 500;

const note = (m: any): number | null =>
  m.averageScore ?? m.relations?.edges?.find((e: any) => e.relationType === "PREQUEL" && e.node?.type === "ANIME" && e.node.averageScore)?.node.averageScore ?? null;

/**
 * Les sorties qui ont une banniere (Luc, 01/01/2027 : sans banniere, pas affiche), avec les dates et les notes
 * du jour (cote serveur). AniList en panne : celles du depot. `frais` : tout a repondu.
 */
export async function aJour(): Promise<{ l: Sortie[]; frais: boolean }> {
  const lus = new Map<number, any>();
  let frais = true;
  for (let i = 0; i < TOUTES.length; i += 50) {
    const ids = TOUTES.slice(i, i + 50).map((s) => s.id);
    const r: any = await anilistFetch({ query: Q, variables: { ids }, label: "sorties", cacheSeconds: 3600 }).catch(() => null);
    const l: any[] | undefined = r?.data?.Page?.media;
    l?.forEach((m) => lus.set(m.id, m));
    if (!l) frais = false;
  }
  const l = TOUTES.flatMap((s) => {
    const m = lus.get(s.id);
    if (!m) return s;
    const d = m.startDate ?? {};
    // Annule, ou repousse a une autre annee : ce n'est plus une sortie de l'annee.
    if (m.status === "CANCELLED" || (d.year && d.year !== ANNEE)) return [];
    return { ...s, an: d.year ?? null, mois: (d.year && d.month) || null, jour: (d.year && d.day) || null, pop: m.popularity ?? s.pop, note: note(m) ?? s.note };
  });
  return { l: l.filter((s) => !s.moins || s.pop >= CONNU), frais };
}
