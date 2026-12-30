import { useTranslation } from "react-i18next";
import Tuile from "@/components/playlists/Tuile";
import { duree, heure } from "@/lib/home/temps";
import { adresse, deFamille, FAMILLES, langue, playlist, type AnimePlaylist, type Famille } from "@/lib/playlists";
import Bloc from "./Bloc";
import { Affiche, Large, Note } from "./Cartes";
import Rangee, { Defile, Tete, useImages, useMaintenant } from "./Rangee";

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

/** UNE PLAYLIST A L'HONNEUR : le titre de toutes les rangees, puis sa tuile a gauche et ses animes a droite. */
export function ALHonneur({ cle, l }: { cle: string; l: AnimePlaylist[] }) {
  const { t, i18n } = useTranslation();
  const lg = langue(i18n.language);
  const p = playlist(cle);
  const images = useImages();
  return (
    <section className="as-section" data-rangee={`honneur-${cle}`}>
      <Tete titre={p.nom[lg]} sous={p.phrase[lg]} lien={adresse(p)} texteLien={t("home.toutVoir")} />
      <div className="as-cote">
        <div className="as-honneur">
          <Tuile p={p} attend={!images} />
        </div>
        <Suite id={`honneur-${cle}`} l={l} />
      </div>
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
              {m && <em className="as-etiquette">{t("home.finiA", { heure: heure(m + a.duree * 60_000, i18n.language) })}</em>}
              <Note note={a.note} l={i18n.language} />
            </>
          }
        />
      ))}
    </Rangee>
  );
}
