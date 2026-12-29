import { useTranslation } from "react-i18next";
import Tuile from "@/components/playlists/Tuile";
import { duree, heure } from "@/lib/home/temps";
import { deFamille, FAMILLES, langue, playlist, type AnimePlaylist, type Famille } from "@/lib/playlists";
import Bloc from "./Bloc";
import { Affiche, Large, Note } from "./Cartes";
import Rangee, { Defile, useImages, useMaintenant } from "./Rangee";

function Tuiles({ f }: { f: Famille }) {
  const images = useImages();
  const f0 = deFamille(f);
  // Deux lignes qui se lisent de gauche a droite quand tout tient a l'ecran.
  const moitie = Math.ceil(f0.length / 2);
  const l = f0.length > 10 ? f0 : f0.map((_, i) => f0[i % 2 ? moitie + (i - 1) / 2 : i / 2]);
  return (
    <Defile id={`playlists-${f}`} n={l.length} className="as-rg-double">
      {l.map((p) => (
        <Tuile key={p.cle} p={p} attend={!images} />
      ))}
    </Defile>
  );
}

/** PLAYLISTS : un onglet par famille, les tuiles sur deux lignes. */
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

const Suite = ({ id, l }: { id: string; l: AnimePlaylist[] }) => {
  const { i18n } = useTranslation();
  return (
    <Defile id={id} n={l.length}>
      {l.map((a) => (
        <Affiche key={a.id} a={a} sur={<Note note={a.note} l={i18n.language} />} />
      ))}
    </Defile>
  );
};

/** UNE PLAYLIST A L'HONNEUR : sa tuile a gauche, ses animes a droite. */
export function ALHonneur({ cle, l }: { cle: string; l: AnimePlaylist[] }) {
  const { i18n } = useTranslation();
  const p = playlist(cle);
  const images = useImages();
  return (
    <section className="as-section as-cote" data-rangee={`honneur-${cle}`}>
      <div className="as-honneur">
        <Tuile p={p} attend={!images} />
        <p>{p.phrase[langue(i18n.language)]}</p>
      </div>
      <Suite id={`honneur-${cle}`} l={l} />
    </section>
  );
}

/** UN FILM CE SOIR : l'heure a laquelle il finit, lance maintenant. */
export function Films({ l, lien }: { l: any[]; lien: string }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  return (
    <Rangee id="films" titre={t("home.film")} sous={t("home.filmSous")} lien={lien} texteLien={t("home.toutVoir")} n={l.length}>
      {l.map((a) => (
        <Large
          key={a.id}
          a={a}
          sous={duree(a.duree, i18n.language)}
          sur={
            <>
              {m && <em className="as-etiquette as-etiquette-claire">{t("home.finiA", { heure: heure(m + a.duree * 60_000, i18n.language) })}</em>}
              <Note note={a.note} l={i18n.language} />
            </>
          }
        />
      ))}
    </Rangee>
  );
}
