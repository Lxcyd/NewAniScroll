import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import { duree } from "@/lib/home/temps";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { animeHref, watchHref } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { Note, Titre, type Anime } from "./Cartes";
import type { Recos } from "./ParceQue";
import { useImages, useMaintenant } from "./Rangee";

/** Les infos d'un anime (grande image, resume, episodes), les memes que l'apercu au survol. */
export function useApercu(id: number | undefined): PreviewData | null {
  const [d, setD] = useState<PreviewData | null>(() => (id ? peekPreview(id) ?? null : null));
  useEffect(() => {
    let vivant = true;
    setD(id ? peekPreview(id) ?? null : null);
    if (id) void fetchPreview(id, false).then((x) => vivant && setD(x));
    return () => {
      vivant = false;
    };
  }, [id]);
  return d;
}

/** L'anime du jour dans une liste, `n` crans plus loin. */
export const duJour = <T,>(l: T[], m: number, n = 0): T | undefined => l[(Math.floor(m / 86_400_000) + n) % l.length];

/**
 * UNE RECOMMANDATION, en grand, avant les playlists (30/12/2026, Luc) : un anime conseille par les fans
 * de ceux que tu as aimes ; sans notes, un des mieux notes de la saison, et la raison le dit. Sa place
 * est gardee pendant qu'elle se choisit : `attend`.
 */
export default function Recommandation({ recos, saison, ids, attend }: { recos: Recos | null; saison: Anime[]; ids: Set<number>; attend: boolean }) {
  const { t, i18n } = useTranslation();
  const pref = useTitlePref();
  const images = useImages();
  const m = useMaintenant();
  const [n, setN] = useState(0);
  const l: Anime[] = recos ? recos.l : saison.filter((a) => !ids.has(a.id));
  const a = m && !attend ? duJour(l, m, n) : undefined;
  const p = useApercu(a?.id);
  const resume = useTranslatedText(p?.description);
  if (!l.length && !attend) return null;
  const total = p?.episodes && p.duration ? p.episodes * p.duration : 0;
  const fond = p && (p.bannerImage || p.coverImage?.extraLarge);
  return (
    <section className="as-section as-bloc" data-rangee="reco">
      <div className="as-reco" style={{ backgroundColor: p?.coverImage?.color ? `color-mix(in srgb, ${p.coverImage.color} 24%, #0c0d10)` : undefined }}>
        {images && fond && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={fond} className="as-reco-fond as-crossfade" src={fond} alt="" decoding="async" loading="lazy" />
        )}
        {a && (
          <div className="as-reco-texte">
            <small>{recos ? t("home.recoAime", { titre: pickTitle(recos.source.title, pref) }) : t("home.recoSaison")}</small>
            <h2>
              <Titre a={a} />
            </h2>
            <p className="as-resume">{resume}</p>
            <p className="as-infos">
              {total > 0 && <span>{t("home.enTout", { count: p!.episodes!, duree: duree(total, i18n.language) })}</span>}
              <Note note={p?.averageScore} l={i18n.language} />
            </p>
            <div className="as-boutons">
              <Link href={watchHref(a.id, 1)} prefetch={false} data-regarder="" className="as-bouton">
                <PlayIcon className="h-5 w-5" />
                {t("home.lancer1")}
              </Link>
              <Link href={animeHref(a.id, "info")} prefetch={false} className="as-bouton as-bouton-doux">
                <InformationCircleIcon className="h-5 w-5" />
                {t("home.plusInfos")}
              </Link>
              {l.length > 1 && (
                <button type="button" className="as-bouton as-bouton-doux" onClick={() => setN(n + 1)}>
                  {t("home.uneAutre")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
