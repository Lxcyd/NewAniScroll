/**
 * OU APPARAIT UN PERSONNAGE, QUI UN COMEDIEN A DOUBLE (FenetrePerso ; Luc, 30/12/2026).
 *
 * D'abord notre base (/api/v2/distribution, refaite chaque nuit) : tout en une fois, AniList en panne ou pas. Sinon,
 * AniList, lu du navigateur. Il rend 25 lignes par page et accepte 30 demandes par minute : on lit
 * donc 8 pages PAR DEMANDE (200 lignes ; 8 alias du meme champ, son plafond). Yuuki Kaji, 516 roles : 3 demandes au
 * lieu de 21. Les reponses restent en memoire le temps de la visite ; un echec n'est jamais garde.
 */
import type { Apparition } from "@/lib/db/distribution";
import { ANILIST_ENDPOINT } from "./endpoint";

export type { Apparition };
export type Langue = "JAPANESE" | "FRENCH";
export type Page = { lignes: Apparition[]; suite: boolean };

const memoire = new Map<string, Promise<any>>();
function demande(query: string, variables: Record<string, unknown>): Promise<any> {
  const cle = JSON.stringify([query, variables]);
  const deja = memoire.get(cle);
  if (deja) return deja;
  const p = fetch(ANILIST_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
  }).then(async (r) => {
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.data) throw new Error(`AniList ${r.status}`);
    return j.data;
  });
  memoire.set(cle, p);
  p.catch(() => memoire.delete(cle));
  return p;
}

const ANIME = "id type isAdult format seasonYear startDate { year } title { romaji english native userPreferred }";
/** Le lot `n` (1, 2…) d'un champ : ses 8 pages en une demande. */
const LOT = 8;
const lot = (champ: string, args: string, n: number, edges: string) =>
  Array.from({ length: LOT }, (_, i) => {
    const p = (n - 1) * LOT + i + 1;
    return `p${i}: ${champ}(${args}, perPage: 25, page: ${p}) { pageInfo { hasNextPage } edges { ${edges} } }`;
  }).join(" ");
const lisLot = (o: any): { edges: any[]; suite: boolean } => {
  const pages = Array.from({ length: LOT }, (_, i) => o?.[`p${i}`]);
  return { edges: pages.flatMap((p) => p?.edges ?? []), suite: !!pages[LOT - 1]?.pageInfo?.hasNextPage };
};
const image = (u?: string | null) => (u && !/\/default\.(jpg|png)$/.test(u) ? u : null);
const ligne = (n: any): Omit<Apparition, "image"> => ({
  id: n.id,
  title: n.title,
  format: n.format ?? null,
  annee: n.seasonYear ?? n.startDate?.year ?? null,
});

/** Notre base. `null` : elle ne sait pas, ou ne repond pas. */
async function base(de: "perso" | "comedien", id: number): Promise<Page | null> {
  try {
    const r = await fetch(`/api/v2/distribution?${de}=${id}`);
    const lignes: Apparition[] | null = r.ok ? (await r.json()).lignes : null;
    return lignes && { lignes, suite: false };
  } catch {
    return null;
  }
}

/** Les animes d'un personnage, du plus ancien au plus recent. */
export async function animesDuPersonnage(perso: number, page: number): Promise<Page> {
  const garde = page === 1 ? await base("perso", perso) : null;
  if (garde) return garde;
  const d = await demande(
    `query ($id: Int) { Character(id: $id) { ${lot("media", "type: ANIME, sort: START_DATE", page, `node { ${ANIME} coverImage { large } }`)} } }`,
    { id: perso },
  );
  const { edges, suite } = lisLot(d.Character);
  return {
    lignes: edges
      .filter((e) => e?.node && !e.node.isAdult)
      .map((e) => ({ ...ligne(e.node), image: e.node.coverImage?.large ?? null })),
    suite,
  };
}

/**
 * L'identifiant du comedien, quand notre base ne l'a pas encore (releve d'avant le 30/12/2026) : on le lit chez le personnage, d'abord pour
 * l'anime de la fiche, sinon dans un autre ou le meme nom le double. `null` : introuvable.
 */
async function comedien(perso: number, anime: number, langue: Langue, nom: string): Promise<number | null> {
  const d = await demande(
    `query ($id: Int, $l: StaffLanguage) { Character(id: $id) { media(type: ANIME, sort: POPULARITY_DESC, perPage: 25) {
      edges { node { id } voiceActors(language: $l) { id name { full } } } } } }`,
    { id: perso, l: langue },
  );
  const edges: any[] = d.Character?.media?.edges ?? [];
  const ici = edges.filter((e) => e.node?.id === anime);
  for (const e of [...ici, ...edges]) {
    const v = e.voiceActors?.find((x: any) => x.name?.full === nom);
    if (v) return v.id;
  }
  return null;
}

/** Les personnages d'un comedien, les animes les plus connus d'abord. Un personnage peut revenir : l'appelant
    n'en garde qu'un. */
export async function personnagesDuComedien(
  de: { perso: number; anime: number; langue: Langue; nom: string; id?: number },
  page: number,
): Promise<Page> {
  const garde = page === 1 && de.id ? await base("comedien", de.id) : null;
  if (garde) return { ...garde, lignes: garde.lignes.filter((a) => a.perso?.id !== de.perso) };
  const id = de.id ?? (await comedien(de.perso, de.anime, de.langue, de.nom));
  if (id == null) return { lignes: [], suite: false };
  const d = await demande(
    `query ($id: Int) { Staff(id: $id) { ${lot("characterMedia", "sort: POPULARITY_DESC", page, `node { ${ANIME} } characters { id name { full } image { large } }`)} } }`,
    { id },
  );
  const { edges, suite } = lisLot(d.Staff);
  return {
    lignes: edges
      .filter((e) => e?.node?.type === "ANIME" && !e.node.isAdult)
      .flatMap((e) =>
        (e.characters ?? [])
          .filter((c: any) => c?.id && c.id !== de.perso)
          .map((c: any) => ({ ...ligne(e.node), image: image(c.image?.large), perso: { id: c.id, nom: c.name?.full || "?" } })),
      ),
    suite,
  };
}
