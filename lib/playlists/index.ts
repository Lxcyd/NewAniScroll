/**
 * LES PLAYLISTS (29/12/2026, Luc). `catalogue.json` (noms, phrases, place du titre) est lu par le
 * navigateur ; `contenu.json` (les animes) seulement a la fabrication des pages, cf. contenu.ts.
 * Les deux sortent de tools/playlists/fabrique.py.
 */
import catalogue from "./catalogue.json";

export type Famille = "genres" | "envies" | "themes" | "studios" | "univers" | "plateformes" | "epoques";
type Deux<T> = { fr: T; en: T };
/** [fichier, largeur/hauteur, largeur en % de la tuile, decalage x %, decalage y %] : centre a l'oeil. */
export type Titre = [string, number, number, number, number];
export type Playlist = {
  cle: string;
  slug: string;
  famille: Famille;
  /** Le point de l'image a garder quand elle est rognee, en %. */
  cadre: [number, number];
  nom: Deux<string>;
  phrase: Deux<string>;
  titre: Deux<Titre>;
  /** La couleur moyenne de l'image : elle tient la place en attendant (ajoute.py). */
  c: string;
  /** La couleur de l'ombre du titre ; absente pour un vrai logo (couleurs.json). */
  o?: string;
  /** Empreinte de l'image, posee par ajoute.py. */
  v?: string;
};

export const PLAYLISTS = catalogue as unknown as Playlist[];
export const FAMILLES: Famille[] = ["genres", "envies", "themes", "studios", "univers", "plateformes", "epoques"];
const index = new Map(PLAYLISTS.map((p) => [p.cle, p]));
export const playlist = (cle: string): Playlist => index.get(cle)!;
export const deFamille = (f: Famille) => PLAYLISTS.filter((p) => p.famille === f);
export const langue = (l?: string): "fr" | "en" => (l?.startsWith("fr") ? "fr" : "en");
export const adresse = (p: Playlist) => `/en/playlist/${p.slug}`;
/** `v` : une image remplacee change d'adresse, sinon le navigateur garde l'ancienne une semaine. */
export const image = (cle: string, taille: "t" | "g") => {
  const v = index.get(cle)?.v;
  return `/playlists/${taille}/${cle}.webp${v ? `?v=${v}` : ""}`;
};

/** L'ombre du titre, la meme sur la tuile, en vol et sur la page : sinon elle changerait de couleur a l'arrivee. */
export const ombreTitre = (p: Playlist): Record<string, string> => (p.o ? { "--ombre": `0 2px 9px ${p.o}` } : {});

/** Un anime d'une playlist, tel que les pages le recoivent. */
export type AnimePlaylist = {
  id: number;
  title: { romaji: string; english: string | null };
  cover: string;
  color: string | null;
  note: number | null;
  pop: number;
  annee: number | null;
  eps: number | null;
  duree: number | null;
  format: string;
  status: string;
  genres: string[];
};
