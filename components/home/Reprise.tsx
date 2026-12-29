import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PlayIcon } from "@heroicons/react/24/solid";
import { watchHref } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { finishedEnough, getProgress } from "@/lib/watch/progress";
import { useImages } from "./Rangee";

export type AReprendre = { id: number; titre: string; episode: number; reste: number | null; part: number; image: string | null; suivant: number | null };

/** Le premier de l'historique qu'il reste a voir : l'episode entame, ou le suivant s'il est fini. */
export function aReprendre(historique: any[] | null): AReprendre | null {
  for (const h of historique ?? []) {
    if (!h?.aniId || !h.episode) continue;
    const p = getProgress(h.aniId, h.episode);
    const fini = finishedEnough(p);
    if (fini && !h.nextNumber) continue;
    const encore = !fini && p?.duration ? Math.max(0, p.duration - p.time) : null;
    return {
      id: Number(h.aniId),
      titre: h.aniTitle || h.title || "",
      episode: fini ? Number(h.nextNumber) : Number(h.episode),
      reste: encore == null ? null : Math.max(1, Math.round(encore / 60)),
      part: !fini && p?.duration ? Math.min(100, (p.time / p.duration) * 100) : 0,
      image: h.image || h.cover || null,
      suivant: fini ? null : h.nextNumber ? Number(h.nextNumber) : null,
    };
  }
  return null;
}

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

/** REPRENDRE, en grand : l'episode en cours, le temps qu'il reste, les suivants. */
export default function Reprise({ r }: { r: AReprendre }) {
  const { t } = useTranslation();
  const pref = useTitlePref();
  const images = useImages();
  const p = useApercu(r.id);
  const titre = p?.title ? pickTitle(p.title, pref) : r.titre;
  const dernier = p?.nextAiringEpisode?.episode ? p.nextAiringEpisode.episode - 1 : p?.episodes ?? r.suivant ?? r.episode;
  const suite = [1, 2, 3].map((n) => r.episode + n).filter((n) => n <= dernier);
  const fond = p?.bannerImage || (p ? r.image : null);
  return (
    <section className="as-section as-bloc" data-rangee="reprise">
      <div className="as-reprise" style={{ backgroundColor: p?.coverImage?.color ? `color-mix(in srgb, ${p.coverImage.color} 24%, #0c0d10)` : undefined }}>
        {images && fond && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="as-reprise-fond" src={fond} alt="" decoding="async" loading="lazy" />
        )}
        <div className="as-reprise-texte">
          <small>{t("home.resume")}</small>
          <h2>{titre}</h2>
          <p>{r.reste ? t("home.resteMin", { num: r.episode, count: r.reste }) : t("home.episodeNum", { num: r.episode })}</p>
          {r.part > 0 && (
            <span className="as-part">
              <i style={{ width: `${r.part}%` }} />
            </span>
          )}
          <Link href={watchHref(r.id, r.episode)} prefetch={false} data-regarder="" className="as-bouton">
            <PlayIcon className="h-5 w-5" />
            {t("home.resume")}
          </Link>
        </div>
        {suite.length > 0 && (
          <ol className="as-suite" aria-label={t("home.episodesSuivants")}>
            {suite.map((n) => (
              <li key={n}>
                <Link href={watchHref(r.id, n)} prefetch={false}>
                  <b>{t("home.episodeNum", { num: n })}</b>
                  <small>{n === p?.episodes ? t("home.dernierEpisode") : p?.duration ? `${p.duration} min` : "\u00a0"}</small>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
