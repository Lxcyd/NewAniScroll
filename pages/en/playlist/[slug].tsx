import type { GetStaticPaths, GetStaticProps } from "next";
import Ouverte from "@/components/playlists/Ouverte";
import { playlist, PLAYLISTS, type AnimePlaylist } from "@/lib/playlists";
import { contenu } from "@/lib/playlists/contenu";
import { pourLaPage, type RangsPage } from "@/lib/db/playlistRangs";
import { aUneSuite } from "@/lib/playlists/suite";

/* Fabriquee d'avance, comme toutes les autres, avec les 24 premiers de chaque ordre : changer d'ordre ne demande rien. Refaite
   une fois par jour au plus, apres le calcul de la nuit ; sans la base, la page sort quand meme et reessaie dans l'heure. */
export const getStaticPaths: GetStaticPaths = () => ({ paths: PLAYLISTS.map((p) => `/en/playlist/${p.slug}`), fallback: false });
export const getStaticProps: GetStaticProps = async ({ params }) => {
  const p = PLAYLISTS.find((p) => p.slug === params!.slug)!;
  const { cle } = p;
  const animes = contenu(cle);
  if (!aUneSuite(p)) return { props: { cle, animes } };
  const nuit = await pourLaPage(cle, animes);
  const la = !!nuit && Object.keys(nuit.rangs.tris).length > 0;
  return { props: { cle, animes, ...(la && nuit) }, revalidate: la ? 86_400 : 3_600 };
};

/** `key` : d'une playlist a une autre, une page neuve (tri, arrivee). */
export default function PagePlaylist({ cle, animes, rangs }: { cle: string; animes: AnimePlaylist[]; rangs?: RangsPage }) {
  return <Ouverte key={cle} p={playlist(cle)} animes={animes} rangs={rangs} />;
}
