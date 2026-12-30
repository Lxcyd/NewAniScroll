import { PLAYLISTS, type Famille, type Playlist } from ".";

/** Sans accents, majuscules ni ponctuation : « science fiction » trouve « Science-fiction ». */
const nu = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * CHERCHER UNE PLAYLIST : son nom (dans les deux langues) d'abord, puis sa categorie, puis sa phrase,
 * qui cite des animes. Pas les animes eux-memes : contenu.json ne va jamais au navigateur.
 */
export function cherche(q: string, famille: (f: Famille) => string): Playlist[] {
  const c = nu(q);
  if (!c) return [];
  const mots = c.split(" ");
  const colle = c.replace(/ /g, "");
  const tous = (s: string) => mots.every((m) => s.includes(m));
  const rang = (p: Playlist): number => {
    const noms = [nu(p.nom.fr), nu(p.nom.en)];
    if (noms.some((n) => n.startsWith(c))) return 0;
    if (noms.some((n) => tous(n) || n.replace(/ /g, "").includes(colle))) return 1;
    if (tous(nu(famille(p.famille)))) return 2;
    return tous(nu(`${p.phrase.fr} ${p.phrase.en}`)) ? 3 : 9;
  };
  return PLAYLISTS.map((p) => [rang(p), p] as const)
    .filter(([r]) => r < 9)
    .sort((a, b) => a[0] - b[0])
    .map(([, p]) => p);
}
