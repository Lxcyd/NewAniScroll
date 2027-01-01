import { anilistFetch } from "@/lib/anilist/anilistFetch";
import DEPOT from "./autres.json";
import { ANNEE, SORTIES, type Autre, type Sortie } from "./index";

const CHAMPS = `id averageScore popularity format status title{english romaji} coverImage{extraLarge color} startDate{year month day}
relations{edges{relationType node{type averageScore}}}`;
const ANNONCES = `query($p:Int){Page(page:$p,perPage:50){media(type:ANIME,isAdult:false,startDate_greater:${ANNEE - 1}9999,startDate_lesser:${ANNEE + 1}0000,sort:POPULARITY_DESC){${CHAMPS}}}}`;
const PAR_ID = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids){${CHAMPS}}}}`;

const lis = async (query: string, variables: Record<string, unknown>): Promise<any[] | null> => {
  const r: any = await anilistFetch({ query, variables, label: "sorties", cacheSeconds: 3600 }).catch(() => null);
  return r?.data?.Page?.media ?? null;
};
const jour = (m: any) => {
  const d = m.startDate ?? {};
  return d.year ? { an: d.year as number, mois: (d.month ?? null) as number | null, jour: (d.day ?? null) as number | null } : { an: null, mois: null, jour: null };
};
const note = (m: any): number | null =>
  m.averageScore ?? m.relations?.edges?.find((e: any) => e.relationType === "PREQUEL" && e.node?.type === "ANIME" && e.node.averageScore)?.node.averageScore ?? null;

/**
 * TOUT ce qu'AniList annonce pour l'annee, avec les dates et les notes du jour (cote serveur) : `l` a une
 * banniere faite a la main, `autres` une affiche. AniList en panne : ce qui est au depot. `frais` : tout a repondu.
 */
export async function aJour(): Promise<{ l: Sortie[]; autres: Autre[]; frais: boolean }> {
  const lus = new Map<number, any>();
  let frais = true;
  // 282 titres au 01/01/2027, soit 6 pages ; la borne evite une boucle sans fin.
  for (let p = 1; p <= 14; p++) {
    const r = await lis(ANNONCES, { p });
    r?.forEach((m) => lus.set(m.id, m));
    if (!r) frais = false;
    if (!r || r.length < 50) break;
  }
  const annonces = [...lus.values()];
  // Sans annee, ou repousses : on les demande par leur numero.
  const reste = SORTIES.map((s) => s.id).filter((id) => !lus.has(id));
  for (let i = 0; i < reste.length; i += 50) {
    const r = await lis(PAR_ID, { ids: reste.slice(i, i + 50) });
    r?.forEach((m) => lus.set(m.id, m));
    if (!r) frais = false;
  }

  const l = SORTIES.map((s) => {
    const m = lus.get(s.id);
    if (!m) return s;
    const j = jour(m);
    // Repousse a une autre annee : ce n'est plus une sortie de l'annee.
    return j.an && j.an !== ANNEE ? null : { ...s, ...j, pop: m.popularity ?? s.pop, note: note(m) ?? s.note };
  }).filter((s): s is Sortie => !!s);

  const aBanniere = new Set(SORTIES.map((s) => s.id));
  const autres: Autre[] = !frais
    ? (DEPOT as Autre[]).filter((a) => !aBanniere.has(a.id))
    : annonces
        .filter((m) => !aBanniere.has(m.id) && m.status !== "CANCELLED" && m.format !== "MUSIC")
        .map((m) => ({ id: m.id, title: m.title, cover: m.coverImage?.extraLarge ?? null, color: m.coverImage?.color ?? null, ...jour(m), pop: m.popularity ?? 0, note: note(m) }));
  return { l, autres, frais };
}
