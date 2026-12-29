import Link from "next/link";
import { useTranslation } from "react-i18next";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import Tuile, { TitrePlaylist } from "@/components/playlists/Tuile";
import { duree, heure } from "@/lib/home/temps";
import { adresse, deFamille, FAMILLES, image, langue, playlist, type AnimePlaylist, type Famille } from "@/lib/playlists";
import { decolle, prepare } from "@/lib/playlists/envol";
import Bloc from "./Bloc";
import { Affiche, Note } from "./Cartes";
import { Defile, useImages, useMaintenant } from "./Rangee";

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
      className="as-onglets-tuiles"
      onglets={FAMILLES.map((f) => ({ id: f, nom: t(`playlists.familles.${f}`), lien: "/en/playlists", texteLien: t("playlists.toutes"), rend: () => <Tuiles f={f} /> }))}
    />
  );
}

/** UNE PLAYLIST EN GRAND, qui s'ouvre comme une tuile, puis ses animes. `finit` : l'heure de fin de chaque film. */
function EnGrand({ cle, l, finit }: { cle: string; l: (AnimePlaylist & { duree?: number | null })[]; finit?: boolean }) {
  const { t, i18n } = useTranslation();
  const p = playlist(cle);
  const lg = langue(i18n.language);
  const images = useImages();
  const m = useMaintenant();
  return (
    <div className="as-vedette">
      <Link
        href={adresse(p)}
        prefetch={false}
        data-playlist={cle}
        className="as-vedette-haut"
        onPointerEnter={(e) => e.pointerType === "mouse" && prepare(cle)}
        onPointerDown={() => prepare(cle)}
        onClick={(e) => {
          if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
          e.preventDefault();
          decolle(e.currentTarget, p, lg, adresse(p));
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
      <Defile id={`grand-${cle}`} n={l.length}>
        {l.map((a) => (
          <Affiche
            key={a.id}
            a={a}
            sous={finit && a.duree ? duree(a.duree, i18n.language) : undefined}
            sur={
              <>
                {finit && m && a.duree && <em className="as-etiquette as-etiquette-claire">{t("home.finiA", { heure: heure(m + a.duree * 60_000, i18n.language) })}</em>}
                <Note note={a.note} l={i18n.language} />
              </>
            }
          />
        ))}
      </Defile>
    </div>
  );
}

/** A VOIR ABSOLUMENT : le genre de la semaine, les incontournables, un film pour ce soir. */
export function AVoir({ vedette, honneur, films }: { vedette: { cle: string; l: AnimePlaylist[] }; honneur: AnimePlaylist[]; films: AnimePlaylist[] }) {
  const { t, i18n } = useTranslation();
  const nom = (cle: string) => playlist(cle).nom[langue(i18n.language)];
  return (
    <Bloc
      id="avoir"
      titre={t("home.aVoirAbsolument")}
      className="as-onglets-grands"
      onglets={[
        { id: "vedette", nom: nom(vedette.cle), rend: () => <EnGrand cle={vedette.cle} l={vedette.l} /> },
        { id: "incont", nom: nom("incont"), rend: () => <EnGrand cle="incont" l={honneur} /> },
        { id: "film", nom: t("home.film"), rend: () => <EnGrand cle="film" l={films} finit /> },
      ]}
    />
  );
}
