/**
 * OU APPARAIT UN PERSONNAGE, QUI UN COMEDIEN A DOUBLE (FenetrePerso ; Luc, 30/12/2026).
 *
 * Lu du navigateur, au clic : ni Vercel ni Turso. 25 lignes par page, le plafond d'AniList. Les reponses restent
 * en memoire le temps de la visite ; un echec n'est jamais garde.
 */
import { ANILIST_ENDPOINT } from "./endpoint";

export type Langue = "JAPANESE" | "FRENCH";
type Titre = { romaji?: string | null; english?: string | null; native?: string | null; userPreferred?: string | null };
export type Apparition = {
  /** L'anime, pour le lien. */
  id: number;
  title: Titre;
  /** L'affiche de l'anime, ou l'image du personnage double. */
  image: string | null;
  format: string | null;
  annee: number | null;
  /** Seulement pour un comedien : qui il double. */
  perso?: { id: number; nom: string };
};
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
const image = (u?: string | null) => (u && !/\/default\.(jpg|png)$/.test(u) ? u : null);
const ligne = (n: any): Omit<Apparition, "image"> => ({
  id: n.id,
  title: n.title,
  format: n.format ?? null,
  annee: n.seasonYear ?? n.startDate?.year ?? null,
});

/** Les animes d'un personnage, du plus ancien au plus recent. */
export async function animesDuPersonnage(perso: number, page: number): Promise<Page> {
  const d = await demande(
    `query ($id: Int, $page: Int) { Character(id: $id) { media(type: ANIME, sort: START_DATE, perPage: 25, page: $page) {
      pageInfo { hasNextPage } edges { node { ${ANIME} coverImage { large } } } } } }`,
    { id: perso, page },
  );
  const m = d.Character?.media;
  return {
    lignes: (m?.edges ?? [])
      .filter((e: any) => e?.node && !e.node.isAdult)
      .map((e: any) => ({ ...ligne(e.node), image: e.node.coverImage?.large ?? null })),
    suite: !!m?.pageInfo?.hasNextPage,
  };
}

/**
 * L'identifiant du comedien : notre base n'a que son nom et sa photo. On le lit chez le personnage, d'abord pour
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
  de: { perso: number; anime: number; langue: Langue; nom: string },
  page: number,
): Promise<Page> {
  const id = await comedien(de.perso, de.anime, de.langue, de.nom);
  if (id == null) return { lignes: [], suite: false };
  const d = await demande(
    `query ($id: Int, $page: Int) { Staff(id: $id) { characterMedia(sort: POPULARITY_DESC, perPage: 25, page: $page) {
      pageInfo { hasNextPage } edges { node { ${ANIME} } characters { id name { full } image { large } } } } } }`,
    { id, page },
  );
  const m = d.Staff?.characterMedia;
  return {
    lignes: (m?.edges ?? [])
      .filter((e: any) => e?.node?.type === "ANIME" && !e.node.isAdult)
      .flatMap((e: any) =>
        (e.characters ?? [])
          .filter((c: any) => c?.id && c.id !== de.perso)
          .map((c: any) => ({ ...ligne(e.node), image: image(c.image?.large), perso: { id: c.id, nom: c.name?.full || "?" } })),
      ),
    suite: !!m?.pageInfo?.hasNextPage,
  };
}
