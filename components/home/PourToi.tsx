import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import type { MaListe } from "@/lib/home/maListe";
import { cardSrcSet, coverUrl } from "@/lib/images/cover";
import { usePropositions, type Proposition } from "@/lib/home/propositions";
import { duree } from "@/lib/home/temps";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { animeHref, watchHref } from "@/lib/prefs/clickTarget";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import Bloc from "./Bloc";
import { couleur, fondClip, Note, Titre, type Anime } from "./Cartes";
import { Defile, useImages, useMaintenant } from "./Rangee";

/** Les infos d'un anime (grande image, resume, episodes), les memes que l'apercu au survol. `actif` : pas avant. */
export function useApercu(id: number, actif: boolean): PreviewData | null {
  const [d, setD] = useState<PreviewData | null>(() => peekPreview(id) ?? null);
  useEffect(() => {
    if (!actif || d) return;
    let vivant = true;
    void fetchPreview(id, false).then((x) => vivant && setD(x));
    return () => {
      vivant = false;
    };
  }, [id, actif, d]);
  return d;
}

/** Une proposition, en grand : l'affiche, le titre, le resume, de quoi la lancer. */
function Grande({ x, proche }: { x: Proposition; proche: boolean }) {
  const { t, i18n } = useTranslation();
  const images = useImages();
  const { a, genre, ep } = x;
  const p = useApercu(a.id, proche);
  const resume = useTranslatedText(p?.description);
  const total = p?.episodes && p.duration ? p.episodes * p.duration : 0;
  const fond = p && (p.bannerImage || p.coverImage?.extraLarge);
  const affiche = a.coverImage ?? a.cover ?? p?.coverImage;
  return (
    <article className="as-reco" data-genre={genre} style={fondClip(`color-mix(in srgb, ${p?.coverImage?.color || couleur(a)} 24%, #0c0d10)`)}>
      {images && fond && (
        <span className="as-reco-cadre">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="as-reco-fond as-crossfade" src={fond} alt="" decoding="async" draggable={false} />
        </span>
      )}
      <Link href={animeHref(a.id, "info")} prefetch={false} draggable={false} className="as-reco-affiche as-clip-bg" tabIndex={-1} aria-hidden style={fondClip(couleur(a))}>
        {images && affiche && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl(affiche, "card") || ""} srcSet={cardSrcSet(affiche)} alt="" decoding="async" loading={proche ? "eager" : "lazy"} draggable={false} />
        )}
      </Link>
      <div className="as-reco-texte">
        <h3>
          <Titre a={a} />
        </h3>
        <p className="as-resume">{resume}</p>
        <p className="as-infos">
          {total > 0 && <span>{t("home.enTout", { count: p!.episodes!, duree: duree(total, i18n.language) })}</span>}
          <Note note={p?.averageScore} l={i18n.language} />
        </p>
        <div className="as-boutons">
          <Link href={watchHref(a.id, ep)} prefetch={false} data-regarder="" draggable={false} className="as-bouton">
            <PlayIcon className="h-5 w-5" />
            {genre === "reprendre" ? t("home.reprendreEp", { num: ep }) : t("home.lancer1")}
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

function Cartes({ id, l }: { id: string; l: Proposition[] }) {
  const [ici, setIci] = useState(0);
  return (
    <Defile id={id} n={l.length} className="as-rg-une" cran={setIci}>
      {l.map((x, i) => (
        <Grande key={x.a.id} x={x} proche={Math.abs(i - ici) < 2} />
      ))}
    </Defile>
  );
}

/** La premiere carte d'un reglage, prete avant le clic : elle arrive avec son image. */
function prepare(l: Proposition[]) {
  const x = l[0];
  if (!x || peekPreview(x.a.id)) return;
  void fetchPreview(x.a.id, false).then((p) => {
    const fond = p && (p.bannerImage || p.coverImage?.extraLarge);
    if (fond) new Image().src = fond;
  });
}

const ONGLETS = ["tout", "suite", "reco", "reprendre", "avoir"] as const;

/**
 * POUR TOI (docs/COMPOSANTS.md ; Luc, 30/12/2026) : de grandes cartes qu'on fait glisser une par une, et un
 * reglage pour choisir ce qu'elles proposent. Sa place est gardee pendant qu'elles se choisissent : `attend`.
 */
export default function PourToi({ liste, saison, attend }: { liste: MaListe; saison: Anime[]; attend: boolean }) {
  const { t } = useTranslation();
  const m = useMaintenant();
  const { l, cherche } = usePropositions(liste, saison, !attend);
  const vide = !m || attend || cherche;
  // « Tout » et un seul autre : le meme contenu deux fois.
  const seul = ONGLETS.filter((k) => l[k]?.length).length < 3;
  return (
    <Bloc
      id="reco"
      titre={t("home.pourToi")}
      attend={vide}
      retenu
      className="as-pourtoi"
      onglets={ONGLETS.map((k) => {
        const x = l[k] ?? [];
        return (
          (k === "tout" ? vide || x.length > 0 : !seul && x.length > 0) && {
            id: k,
            nom: seul ? t("home.pourToi") : t(`home.pourToiOnglets.${k}`),
            prepare: () => prepare(x),
            rend: () => (vide ? <div className="as-bloc"><div className="as-reco" /></div> : <Cartes id={`reco-${k}`} l={x} />),
          }
        );
      })}
    />
  );
}
