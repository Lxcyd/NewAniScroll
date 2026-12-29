import Link from "next/link";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PlayIcon } from "@heroicons/react/24/solid";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { duree } from "@/lib/home/temps";
import { watchHref } from "@/lib/prefs/clickTarget";
import { Affiche, couleur, Note, Titre, type Anime } from "./Cartes";
import { useMaintenant } from "./Rangee";
import { useApercu } from "./Reprise";

/** PIOCHE DANS TA LISTE : un anime oublie de « A voir », un autre chaque jour, ou au bouton. */
export default function Pioche({ aVoir }: { aVoir: Anime[] }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  const [n, setN] = useState(0);
  const a = m && aVoir.length ? aVoir[(Math.floor(m / 86_400_000) + n) % aVoir.length] : null;
  const p = useApercu(a?.id);
  const resume = useTranslatedText(p?.description);
  if (!a) return null;
  const total = p?.episodes && p.duration ? p.episodes * p.duration : 0;
  return (
    <section className="as-section as-bloc" data-rangee="pioche">
      <div className="as-pioche" style={{ ["--c" as any]: p?.coverImage?.color || couleur(a) }}>
        <Affiche a={a} titre={false} />
        <div>
          <small>{t("home.piocheTitre")}</small>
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
            {aVoir.length > 1 && (
              <button type="button" className="as-bouton as-bouton-doux" onClick={() => setN(n + 1)}>
                {t("home.unAutre")}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
