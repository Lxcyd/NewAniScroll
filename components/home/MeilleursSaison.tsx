import Link from "next/link";
import { useTranslation } from "react-i18next";
import { coverUrl } from "@/lib/images/cover";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { previewAnchor } from "@/lib/preview/anchor";
import { Note, Titre } from "./Cartes";
import { Tete, useImages } from "./Rangee";

export type Saison = { saison: string; annee: number; l: any[] };

/** LES MEILLEURS DE LA SAISON : le premier en grand, les sept suivants en liste. */
export default function MeilleursSaison({ s }: { s: Saison }) {
  const { t, i18n } = useTranslation();
  const cible = useClickTarget();
  const images = useImages();
  const [un, ...suite] = s.l;
  if (suite.length < 3) return null;
  return (
    <section className="as-section" data-rangee="saison">
      <Tete titre={t("home.meilleursSaison")} sous={t("home.selonAnilist", { saison: t(`home.saisons.${s.saison}`), annee: s.annee })} lien={`/en/search/anime?season=${s.saison.toLowerCase()}&year=${s.annee}`} texteLien={t("home.toutVoir")} />
      <div className="as-classement">
        <Link href={animeHref(un.id, cible)} className="as-premier" {...previewAnchor(un.id)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {images && <img src={un.large || un.bannerImage || coverUrl(un.coverImage, "full") || ""} alt="" loading="lazy" decoding="async" />}
          <span>
            <strong>1</strong>
            <b>
              <Titre a={un} />
            </b>
            <Note note={un.averageScore} l={i18n.language} />
          </span>
        </Link>
        <ol start={2}>
          {suite.map((a, i) => (
            <li key={a.id} {...previewAnchor(a.id)}>
              <Link href={animeHref(a.id, cible)}>
                <strong>{i + 2}</strong>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {images ? <img src={coverUrl(a.coverImage, "tiny") || ""} srcSet={`${coverUrl(a.coverImage, "tiny")} 1x, ${coverUrl(a.coverImage, "card")} 2x`} alt="" loading="lazy" decoding="async" /> : <i />}
                <b>
                  <Titre a={a} />
                </b>
                <Note note={a.averageScore} l={i18n.language} />
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
