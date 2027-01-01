import Link from "next/link";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import type { MaListe, Suivi } from "@/lib/home/maListe";
import InfosAffiche from "@/components/shared/InfosAffiche";
import type { Info } from "@/lib/prefs/affichePrefs";
import { cardSrcSet, coverUrl } from "@/lib/images/cover";
import { onFanartError, useFanartSrc } from "@/lib/images/fanartFallback";
import { animeHref, watchHref } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { previewAnchor } from "@/lib/preview/anchor";
import { formatCountdownCourt } from "@/lib/utils/getTimes";
import { couleur, fondClip } from "./Cartes";
import { monEpisode } from "./FicheAmi";
import { useApercu } from "./PourToi";
import { useImages } from "./Rangee";

/**
 * UN ANIME « EN COURS », EN BANNIERE (docs/COMPOSANTS.md ; Luc, 01/01/2027, idee n° 2 sur 20) : son affiche, son logo,
 * ou l'on en est, l'episode a lancer et « Plus d'infos ». Ni resume, ni titre d'episode.
 */
export default function FicheCours({ a, liste, historique, maintenant }: { a: Suivi; liste: MaListe; historique: any[]; maintenant: number | null }) {
  const { t, i18n } = useTranslation();
  const images = useImages();
  const nom = pickTitle(a.title, useTitlePref());
  const p = useApercu(a.id, images);
  // Le titre seul : le « clearart » de la fiche a un personnage dessus (Luc, 01/01/2027).
  const logo = useFanartSrc(p?.logo ?? (p?.titleImage?.kind === "logo" ? p.titleImage.url : null));
  const [sans, setSans] = useState(false);
  const affiche = p?.coverImage ?? a.coverImage ?? a.cover;
  const fond = p && (p.bannerImage || a.large || p.coverImage?.extraLarge);

  const total = a.episodes ?? p?.episodes ?? 0;
  const sortis = a.prochain ? a.prochain.episode - 1 : total;
  // Tout ce qui est sorti est vu : rien a lancer, on dit quand arrive le prochain.
  const ep = sortis > 0 && a.progress >= sortis ? 0 : monEpisode(a.id, { liste, historique }, total) || 1;
  const reste = a.prochain && maintenant ? Math.floor(a.prochain.airingAt - maintenant / 1000) : 0;
  const borne = total || sortis;
  // Ce que la banniere ecrit deja a cote de l'affiche.
  const dit: Info[] = [];
  if (total) dit.push("episodes");
  if (!ep && reste > 0) dit.push("dates");

  return (
    <article className="as-reco as-cours" style={fondClip(`color-mix(in srgb, ${p?.coverImage?.color || couleur(a)} 24%, #0c0d10)`)}>
      {images && fond && (
        <span className="as-reco-cadre">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="as-reco-fond as-crossfade" src={fond} alt="" decoding="async" draggable={false} />
        </span>
      )}
      <Link href={animeHref(a.id, "info")} prefetch={false} draggable={false} className="as-reco-affiche as-clip-bg" tabIndex={-1} aria-hidden style={fondClip(couleur(a))} {...previewAnchor(a.id)}>
        {images && affiche && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl(affiche, "card") || ""} srcSet={cardSrcSet(affiche)} alt="" decoding="async" draggable={false} />
        )}
        <InfosAffiche id={a.id} a={a} sans={dit} />
      </Link>
      <div className="as-reco-texte">
        <h3 className="as-fiche-titre">
          {logo && !sans ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={nom} decoding="async" draggable={false} onError={(e) => (/fanart/.test(e.currentTarget.src) ? onFanartError(e) : setSans(true))} />
          ) : (
            <span>{nom}</span>
          )}
        </h3>
        <div className="as-cours-ou">
          <span>
            {borne ? t("profile.blocks.season.progress", { progress: a.progress, total: borne }) : t("profile.blocks.season.progressOpen", { progress: a.progress })}
            {!ep && reste > 0 && ` · ${t("home.episodeNum", { num: a.prochain!.episode })} ${t("home.dansTemps", { temps: formatCountdownCourt(reste, i18n.language) })}`}
          </span>
          {borne > 0 && (
            <i>
              <i style={{ width: `${Math.min(100, (a.progress / borne) * 100)}%` }} />
            </i>
          )}
        </div>
        <div className="as-boutons">
          {ep > 0 && (
            <Link href={watchHref(a.id, ep)} prefetch={false} data-regarder="" draggable={false} className="as-bouton">
              <PlayIcon className="h-5 w-5" />
              {t("home.episodeNum", { num: ep })}
            </Link>
          )}
          <Link href={animeHref(a.id, "info")} prefetch={false} draggable={false} className="as-bouton as-bouton-doux">
            <InformationCircleIcon className="h-5 w-5" />
            {t("home.plusInfos")}
          </Link>
        </div>
      </div>
    </article>
  );
}
