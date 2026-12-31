import { useTranslation } from "react-i18next";
import Tuile from "@/components/playlists/Tuile";
import { deFamille, FAMILLES, type AnimePlaylist, type Famille } from "@/lib/playlists";
import Bloc from "./Bloc";
import { Affiche, Note } from "./Cartes";
import Rangee, { Defile, useImages } from "./Rangee";

function Tuiles({ f }: { f: Famille }) {
  const images = useImages();
  const l = deFamille(f);
  return (
    <Defile id={`playlists-${f}`} n={l.length}>
      {l.map((p) => (
        <Tuile key={p.cle} p={p} attend={!images} />
      ))}
    </Defile>
  );
}

/** PLAYLISTS : un onglet par famille, les tuiles sur une seule ligne (Luc, 30/12/2026). */
export function BlocPlaylists() {
  const { t } = useTranslation();
  return (
    <Bloc
      id="playlists"
      titre={t("playlists.titre")}
      onglets={FAMILLES.map((f) => ({ id: f, nom: t(`playlists.familles.${f}`), lien: "/en/playlists", texteLien: t("playlists.toutes"), rend: () => <Tuiles f={f} /> }))}
    />
  );
}

/** UNE RANGEE D'AFFICHES : le titre seul, « Tout voir », la note en haut a droite de chaque affiche (Luc, 31/12/2026). */
export function Affiches({ id, titre, lien, l }: { id: string; titre: string; lien: string; l: AnimePlaylist[] }) {
  const { t, i18n } = useTranslation();
  return (
    <Rangee id={id} titre={titre} lien={lien} texteLien={t("home.toutVoir")} n={l.length}>
      {l.map((a) => (
        <Affiche key={a.id} a={a} sur={<Note note={a.note} l={i18n.language} />} />
      ))}
    </Rangee>
  );
}
