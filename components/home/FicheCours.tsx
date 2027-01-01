import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import type { MaListe, Suivi } from "@/lib/home/maListe";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { cardSrcSet, coverUrl } from "@/lib/images/cover";
import { onFanartError, useFanartSrc } from "@/lib/images/fanartFallback";
import { animeHref, watchHref } from "@/lib/prefs/clickTarget";
import { useCacheSpoiler } from "@/lib/prefs/spoilerPrefs";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { previewAnchor } from "@/lib/preview/anchor";
import { fetchEpisodes } from "@/lib/anime/episodesAnime";
import { formatCountdownCourt } from "@/lib/utils/getTimes";
import { couleur, fondClip } from "./Cartes";
import { monEpisode } from "./FicheAmi";
import { useApercu } from "./PourToi";
import { useImages } from "./Rangee";

/** Le titre de l'episode a voir ; rien si les spoilers sont caches, ou si la source ne dit que « Episode 12 ». */
function useTitreEpisode(id: number, n: number, actif: boolean, diffusion: boolean): string {
  const cache = useCacheSpoiler()(false);
  const [brut, setBrut] = useState<string | null>(null);
  useEffect(() => {
    setBrut(null);
    if (!actif || cache || !n) return;
    let vivant = true;
    fetchEpisodes(id, diffusion)
      .then((l) => {
        const x = l.find((e) => e.n === n)?.title;
        if (vivant && x && !/^(episode|épisode|ep\.?)\s*\d+$/i.test(x.trim())) setBrut(x);
      })
      .catch(() => {});
    return () => {
      vivant = false;
    };
  }, [id, n, actif, diffusion, cache]);
  return useTranslatedText(brut) || "";
}

/**
 * « EN COURS », QUAND IL Y A PEU D'ANIMES (docs/COMPOSANTS.md ; Luc, 01/01/2027, idees 1 et 2 sur 20 reunies) : une
 * banniere par anime, avec son affiche, son logo, ou l'on en est, l'episode a voir et le resume.
 * `cote` : la meme sans affiche, a droite des affiches, pour le dernier regarde.
 */
export default function FicheCours({ a, liste, historique, maintenant, cote }: { a: Suivi; liste: MaListe; historique: any[]; maintenant: number | null; cote?: boolean }) {
  const { t, i18n } = useTranslation();
  const images = useImages();
  const nom = pickTitle(a.title, useTitlePref());
  const p = useApercu(a.id, images);
  const resume = useTranslatedText(p?.description);
  // Le titre seul : le « clearart » de la fiche a un personnage dessus (Luc, 01/01/2027).
  const logo = useFanartSrc(p?.titleImage?.kind === "logo" ? p.titleImage.url : null);
  const [sans, setSans] = useState(false);
  const affiche = p?.coverImage ?? a.coverImage ?? a.cover;
  const fond = p && (p.bannerImage || a.large || p.coverImage?.extraLarge);

  const total = a.episodes ?? p?.episodes ?? 0;
  const sortis = a.prochain ? a.prochain.episode - 1 : total;
  // Tout ce qui est sorti est vu : rien a lancer, on dit quand arrive le prochain.
  const aJour = sortis > 0 && a.progress >= sortis;
  const ep = aJour ? 0 : monEpisode(a.id, { liste, historique }, total) || 1;
  const titreEp = useTitreEpisode(a.id, ep, images, a.status === "RELEASING");
  const reste = a.prochain && maintenant ? Math.floor(a.prochain.airingAt - maintenant / 1000) : 0;
  const borne = total || sortis;

  return (
    <article className={`as-reco as-cours${cote ? " as-cours-cote" : ""}`} style={fondClip(`color-mix(in srgb, ${p?.coverImage?.color || couleur(a)} 24%, #0c0d10)`)}>
      {images && fond && (
        <span className="as-reco-cadre">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="as-reco-fond as-crossfade" src={fond} alt="" decoding="async" draggable={false} />
        </span>
      )}
      {!cote && (
        <Link href={animeHref(a.id, "info")} prefetch={false} draggable={false} className="as-reco-affiche as-clip-bg" tabIndex={-1} aria-hidden style={fondClip(couleur(a))} {...previewAnchor(a.id)}>
          {images && affiche && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl(affiche, "card") || ""} srcSet={cardSrcSet(affiche)} alt="" decoding="async" draggable={false} />
          )}
        </Link>
      )}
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
          <span>{borne ? t("profile.blocks.season.progress", { progress: a.progress, total: borne }) : t("profile.blocks.season.progressOpen", { progress: a.progress })}</span>
          {borne > 0 && (
            <i>
              <i style={{ width: `${Math.min(100, (a.progress / borne) * 100)}%` }} />
            </i>
          )}
        </div>
        <p className="as-cours-ep">
          {ep ? t("home.episodeNum", { num: ep }) : reste > 0 ? `${t("home.episodeNum", { num: a.prochain!.episode })} ${t("home.dansTemps", { temps: formatCountdownCourt(reste, i18n.language) })}` : ""}
          {titreEp && ` : ${titreEp}`}
        </p>
        <p className="as-resume">{resume}</p>
        <div className="as-boutons">
          {ep > 0 && (
            <Link href={watchHref(a.id, ep)} prefetch={false} data-regarder="" draggable={false} className="as-bouton">
              <PlayIcon className="h-5 w-5" />
              {ep > 1 ? t("home.reprendreEp", { num: ep }) : t("home.lancer1")}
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
