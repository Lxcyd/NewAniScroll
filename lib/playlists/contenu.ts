/** Les animes des playlists : 350 Ko, a n'importer que dans getStaticProps / getServerSideProps. */
import brut from "./contenu.json";
import type { AnimePlaylist } from ".";

const { listes, animes } = brut as unknown as { listes: Record<string, number[]>; animes: Record<string, AnimePlaylist> };
/** Les plus populaires d'AniList, tous ou un format : le meme ordre que « Tout voir ». */
export const populaires = (max: number, format?: string): AnimePlaylist[] =>
  Object.values(animes).filter((a) => !format || a.format === format).sort((a, b) => b.pop - a.pop).slice(0, max);
export const contenu = (cle: string, max = Infinity): AnimePlaylist[] => (listes[cle] ?? []).slice(0, max).map((id) => animes[id]);
