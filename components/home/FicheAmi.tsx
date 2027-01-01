import Link from "next/link";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import type { MaListe } from "@/lib/home/maListe";
import { duree } from "@/lib/home/temps";
import { genreLabel } from "@/lib/i18n/genreLabel";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { cardSrcSet, coverUrl } from "@/lib/images/cover";
import { onFanartError, useFanartSrc } from "@/lib/images/fanartFallback";
import { animeHref, watchHref } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { finishedEnough, getProgress } from "@/lib/watch/progress";
import { couleur, fondClip, Note, type Anime } from "./Cartes";
import { useApercu } from "./PourToi";
import { useImages } from "./Rangee";

export type MaProgression = { liste: MaListe; historique: any[] };

/** L'episode ou J'EN suis (pas celui de l'ami), jamais au-dela du dernier sorti ; 0 : pas commence, ou fini. */
export function monEpisode(id: number, { liste, historique }: MaProgression, total: number): number {
  if (liste.finis.some((a) => a.id === id)) return 0;
  const h = historique.find((x) => Number(x.aniId) === id);
  const vu = h && finishedEnough(getProgress(h.aniId, h.episode));
  const suivi = liste.suivis.find((a) => a.id === id);
  const fait = Math.max(suivi?.progress ?? liste.laches.find((a) => a.id === id)?.progress ?? 0, h ? Number(h.episode) - (vu ? 0 : 1) : 0);
  const sortis = suivi?.prochain ? suivi.prochain.episode - 1 : total;
  if (total && fait >= total) return 0;
  return h || fait ? Math.min(fait + 1, sortis || fait + 1) : 0;
}

/**
 * A COTE D'UN EPISODE SEUL, dans « Tes amis regardent » (docs/COMPOSANTS.md ; Luc, 01/01/2027, idee n° 15 sur 20),
 * pour combler la place vide, donc jamais au telephone : la fiche de l'anime, avec son fond, son vrai logo et les deux boutons du site. Meme carte que « Pour toi ».
 */
export default function FicheAmi({ a, moi }: { a: Anime & { fond?: string | null; logo?: string | null }; moi: MaProgression }) {
  const { t, i18n } = useTranslation();
  const images = useImages();
  const nom = pickTitle(a.title, useTitlePref());
  const p = useApercu(a.id, images);
  const resume = useTranslatedText(p?.description);
  // Le titre seul : le « clearart » de la fiche a un personnage dessus (Luc, 01/01/2027).
  const logo = useFanartSrc(a.logo || (p?.titleImage?.kind === "logo" ? p.titleImage.url : null));
  const [sans, setSans] = useState(false);
  const affiche = p?.coverImage ?? a.coverImage ?? a.cover;
  // Un vrai fond 16:9 plutot que la banniere, tres allongee, d'AniList.
  const fond = a.fond || (p && (p.bannerImage || a.large || p.coverImage?.extraLarge));
  const ep = monEpisode(a.id, moi, p?.episodes ?? 0);
  const genres = (p?.genres ?? []).slice(0, 3).map((g) => genreLabel(t, g));
  return (
    <article className="as-reco as-fiche-ami" style={fondClip(`color-mix(in srgb, ${p?.coverImage?.color || couleur(a)} 24%, #0c0d10)`)}>
      {images && fond && (
        <span className="as-reco-cadre">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="as-reco-fond as-crossfade" src={fond} alt="" decoding="async" draggable={false} />
        </span>
      )}
      <Link href={animeHref(a.id, "info")} prefetch={false} draggable={false} className="as-reco-affiche as-clip-bg" tabIndex={-1} aria-hidden style={fondClip(couleur(a))}>
        {images && affiche && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl(affiche, "card") || ""} srcSet={cardSrcSet(affiche)} alt="" decoding="async" draggable={false} />
        )}
      </Link>
      <div className="as-reco-texte">
        {/* Sans logo, le titre ecrit. */}
        <h3 className="as-fiche-titre">
          {logo && !sans ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={nom} decoding="async" draggable={false} onError={(e) => (/fanart/.test(e.currentTarget.src) ? onFanartError(e) : setSans(true))} />
          ) : (
            <span>{nom}</span>
          )}
        </h3>
        <p className="as-details">
          <Note note={p?.averageScore} l={i18n.language} />
          {!!p?.episodes && <span>{p.episodes > 1 || !p.duration ? t("home.nbEpisodes", { count: p.episodes }) : duree(p.duration, i18n.language)}</span>}
          {!!p?.seasonYear && <span>{p.seasonYear}</span>}
          {genres.length > 0 && <span>{genres.join(", ")}</span>}
        </p>
        <p className="as-resume">{resume}</p>
        <div className="as-boutons">
          <Link href={watchHref(a.id, ep || 1)} prefetch={false} data-regarder="" draggable={false} className="as-bouton">
            <PlayIcon className="h-5 w-5" />
            {ep ? t("home.reprendreEp", { num: ep }) : t("home.lancer1")}
          </Link>
          <Link href={animeHref(a.id, "info")} prefetch={false} draggable={false} className="as-bouton as-bouton-doux">
            <InformationCircleIcon className="h-5 w-5" />
            {t("home.plusInfos")}
          </Link>
        </div>
      </div>
    </article>
  );
}
