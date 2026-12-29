import type { GetStaticPaths, GetStaticProps } from "next";
import Ouverte from "@/components/playlists/Ouverte";
import { playlist, PLAYLISTS, type AnimePlaylist } from "@/lib/playlists";
import { contenu } from "@/lib/playlists/contenu";

/* Fabriquee d'avance, comme toutes les autres : aucune fonction Vercel a la visite. */
export const getStaticPaths: GetStaticPaths = () => ({ paths: PLAYLISTS.map((p) => `/en/playlist/${p.slug}`), fallback: false });
export const getStaticProps: GetStaticProps = ({ params }) => {
  const { cle } = PLAYLISTS.find((p) => p.slug === params!.slug)!;
  return { props: { cle, animes: contenu(cle) } };
};

/** `key` : d'une playlist a une autre, une page neuve (tri, arrivee). */
export default function PagePlaylist({ cle, animes }: { cle: string; animes: AnimePlaylist[] }) {
  return <Ouverte key={cle} p={playlist(cle)} animes={animes} />;
}
