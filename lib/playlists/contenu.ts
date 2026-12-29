/** Les animes des playlists : 350 Ko, a n'importer que dans getStaticProps / getServerSideProps. */
import brut from "./contenu.json";
import type { AnimePlaylist } from ".";

const { listes, animes } = brut as unknown as { listes: Record<string, number[]>; animes: Record<string, AnimePlaylist> };
export const contenu = (cle: string, max = Infinity): AnimePlaylist[] => (listes[cle] ?? []).slice(0, max).map((id) => animes[id]);
