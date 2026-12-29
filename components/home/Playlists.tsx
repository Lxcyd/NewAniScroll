import Link from "next/link";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import Tuile, { TitrePlaylist } from "@/components/playlists/Tuile";
import { vue } from "@/lib/home/homeStore";
import { adresse, deFamille, FAMILLES, image, langue, playlist, type AnimePlaylist, type Famille } from "@/lib/playlists";
import { decolle, prepare } from "@/lib/playlists/envol";
import { Affiche, Note } from "./Cartes";
import Rangee, { Defile, Tete, useImages } from "./Rangee";

/** Une rangee de tuiles. */
export function RangeeTuiles({ id, titre, cles }: { id: string; titre: string; cles: string[] }) {
  const { t } = useTranslation();
  const images = useImages();
  return (
    <Rangee id={id} titre={titre} lien="/en/playlists" texteLien={t("playlists.toutes")} n={cles.length}>
      {cles.map((c) => (
        <Tuile key={c} p={playlist(c)} attend={!images} />
      ))}
    </Rangee>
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
    <section className="as-section as-cote as-cote-tuile" data-rangee={`honneur-${cle}`}>
      <div className="as-honneur">
        <Tuile p={p} attend={!images} />
        <p>{p.phrase[langue(i18n.language)]}</p>
      </div>
      <Suite id={`honneur-${cle}`} l={l} />
    </section>
  );
}

/** UN GENRE EN VEDETTE, un autre chaque semaine : sa grande image derriere, qui s'ouvre comme une tuile. */
export function EnVedette({ cle, l }: { cle: string; l: AnimePlaylist[] }) {
  const { t, i18n } = useTranslation();
  const p = playlist(cle);
  const lg = langue(i18n.language);
  const images = useImages();
  return (
    <section className="as-section as-vedette" data-rangee="vedette">
      <Link
        href={adresse(p)}
        prefetch={false}
        data-playlist={cle}
        className="as-vedette-haut"
        onPointerEnter={(e) => e.pointerType === "mouse" && prepare(cle)}
        onPointerDown={() => prepare(cle)}
        onClick={(e) => {
          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.button) decolle(e.currentTarget, p, lg);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {images && <img className="as-pl-image" src={image(cle, "g")} alt="" loading="lazy" decoding="async" style={{ objectPosition: `${p.cadre[0]}% ${p.cadre[1]}%` }} />}
        <span className="as-pl-degrade" />
        <TitrePlaylist p={p} className="as-pl-titre" ref_="var(--as-pl-ref)" />
        <span className="as-pl-dessous">
          <span>{p.phrase[lg]}</span>
          <span className="as-vedette-tout">
            {t("home.toutVoir")}
            <ChevronRightIcon className="h-4 w-4" strokeWidth={2.4} />
          </span>
        </span>
      </Link>
      <Suite id="vedette" l={l} />
    </section>
  );
}

/** TOUTES LES PLAYLISTS, un onglet par famille. */
export function ToutesPlaylists() {
  const { t } = useTranslation();
  const images = useImages();
  const [f, setF] = useState<Famille>(() => (vue.famille as Famille) || "genres");
  return (
    <section className="as-section" data-rangee="toutes">
      <Tete titre={t("playlists.toutes")} />
      <div className="as-familles">
        <div className="as-seg scrollbar-hide" role="group" aria-label={t("playlists.toutes")}>
          {FAMILLES.map((x) => (
            <button key={x} type="button" aria-pressed={f === x} onClick={() => setF(((vue.famille = x), x))}>
              {t(`playlists.familles.${x}`)}
            </button>
          ))}
        </div>
        <div className="as-tuiles as-crossfade" key={f}>
          {deFamille(f).map((p) => (
            <Tuile key={p.cle} p={p} attend={!images} />
          ))}
        </div>
      </div>
    </section>
  );
}
