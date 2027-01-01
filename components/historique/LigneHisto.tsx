import Link from "next/link";
import { useTranslation } from "react-i18next";
import { PlayIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { coverUrl } from "@/lib/images/cover";
import { animeHref, watchHref } from "@/lib/prefs/clickTarget";
import { duree, type Ligne } from "@/lib/profile/historique";

export type Oeuvre = { nom: string; affiche: string | null; image: string | null; suivant: number | null };

export function useDuree() {
  const { t } = useTranslation();
  return (sec: number) => {
    const { h, m } = duree(sec);
    if (!h) return t("history.min", { m: sec > 0 ? Math.max(1, m) : 0 });
    return m ? t("history.hMin", { h, m: String(m).padStart(2, "0") }) : t("history.h", { h });
  };
}

/** Une ligne de l'historique : des episodes qui se suivent, ou tout un anime (`resume`). */
export default function LigneHisto({ l, o, resume, quand, retire }: { l: Ligne; o: Oeuvre; resume: boolean; quand: string; retire: () => void }) {
  const { t } = useTranslation();
  const temps = useDuree();
  const [premier, dernier] = [l.eps[0], l.eps[l.eps.length - 1]];
  // Tout un anime : on reprend au dernier episode regarde, pas au plus grand numero.
  const ici = resume ? l.eps.reduce((a, b) => (b.at > a.at ? b : a)) : dernier;
  const quoi = resume
    ? t("history.vus", { count: l.eps.length })
    : premier === dernier
      ? t("home.episodeNum", { num: dernier.ep })
      : t("history.de", { de: premier.ep, a: dernier.ep });
  const image = (!resume && o.image) || o.affiche;
  return (
    <li className="as-hi-ligne">
      <Link href={watchHref(ici.aniId, ici.ep)} prefetch={false} data-regarder="" draggable={false} className="as-hi-image as-clip-bg" aria-label={`${o.nom}, ${t("home.episodeNum", { num: ici.ep })}`}>
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image === o.affiche ? coverUrl(image, "card") || image : image} alt="" loading="lazy" decoding="async" draggable={false} />
        )}
        <em className="as-jouer">
          <PlayIcon className="h-5 w-5" />
        </em>
        {!ici.fini && ici.part > 0 && (
          <span className="as-part">
            <i style={{ width: `${ici.part * 100}%` }} />
          </span>
        )}
      </Link>
      <div className="as-hi-texte">
        <Link href={animeHref(l.aniId, "info")} prefetch={false} draggable={false} className="as-hi-nom">
          {o.nom}
        </Link>
        <p className="as-hi-quoi">{quoi}</p>
        <p className="as-hi-detail">
          <span>{quand}</span>
          <span>{t("history.regarde", { temps: temps(l.sec) })}</span>
          {!resume && (ici.fini ? <span className="as-hi-fini">{t("home.completed")}</span> : ici.reste > 0 && <span>{t("history.reste", { temps: temps(ici.reste) })}</span>)}
        </p>
      </div>
      {(!ici.fini || o.suivant) && (
        <Link href={watchHref(ici.aniId, ici.fini ? o.suivant! : ici.ep)} prefetch={false} data-regarder="" draggable={false} className="as-bouton as-bouton-doux as-hi-suite">
          <PlayIcon className="h-4 w-4" />
          {ici.fini ? t("home.episodeNum", { num: o.suivant }) : t("home.resume")}
        </Link>
      )}
      <button type="button" className="as-hi-croix" aria-label={t("home.removeFromHistory")} title={t("home.removeFromHistory")} onClick={retire}>
        <XMarkIcon className="h-5 w-5" />
      </button>
    </li>
  );
}
