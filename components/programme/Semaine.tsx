import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { fondClip } from "@/components/home/Cartes";
import { useMaintenant } from "@/components/home/Rangee";
import CaseRose from "@/components/shared/CaseRose";
import PastilleDiffusion from "@/components/shared/PastilleDiffusion";
import { useColle } from "@/lib/mobile/useColle";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { useInfosAffiche } from "@/lib/prefs/affichePrefs";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { estCourt, useSansCourts } from "@/lib/prefs/programmePrefs";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { previewAnchor } from "@/lib/preview/anchor";
import { parJour, type Diffusion, type Rang } from "@/lib/programme/semaine";
import { image, type Sortie } from "@/lib/sorties";
import { timeStamptoAMPM } from "@/lib/utils/getTimes";
import RangsOs from "./RangsOs";

/** Dans l'ordre de la semaine ; la valeur est celle de `Date.getDay()`. */
const JOURS = [1, 2, 3, 4, 5, 6, 0];
const CLES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const ONGLETS = ["tous", ...JOURS.map(String)];

/** L'affiche, et a cote la banniere : celle de la page des sorties si l'anime en a une, sinon celle d'AniList
    avec son titre en toutes lettres, sinon son affiche recadree. */
function Carte({ r, s, vite }: { r: Rang; s?: Sortie; vite?: boolean }) {
  const { t } = useTranslation();
  const pref = useTitlePref();
  const cible = useClickTarget();
  const infos = useInfosAffiche();
  const m = r.media;
  const nom = pickTitle(m.title, pref);
  const quoi = t(r.a > r.de ? "schedule.episodes" : "schedule.episode");
  const numero = r.a > r.de ? `${r.de}-${r.a}` : `${r.de}`;
  const teinte = m.coverImage?.color || "#8d90a0";
  const fond = s ? image(s, "b") : m.bannerImage || m.coverImage?.extraLarge;
  const charge = vite ? "eager" : "lazy";
  return (
    <Link className="as-pg-carte" href={animeHref(m.id, cible)} title={nom} aria-label={`${nom}, ${quoi} ${numero}`} prefetch={false} draggable={false}>
      <span className="as-pg-affiche as-clip-bg" style={fondClip(teinte)} {...previewAnchor(m.id)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {m.coverImage?.extraLarge && <img src={m.coverImage.extraLarge} alt="" loading={charge} decoding="async" draggable={false} />}
        {infos.pastille && <PastilleDiffusion status={m.status} className="as-programme-pastille" />}
      </span>
      <span className="as-pg-ban">
        <span className="as-so-ban as-clip-bg" data-ecrit={!s || undefined} data-affiche={(!s && !m.bannerImage) || undefined} style={{ ...fondClip(s?.fond ?? "#1c1e25"), "--c": s?.couleur ?? `color-mix(in oklab, ${teinte} 55%, #fff)`, "--r": s?.ratio } as CSSProperties}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {fond && <img className="as-so-fond" src={fond} alt="" loading={charge} decoding="async" draggable={false} />}
          {s ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="as-so-logo" src={image(s, "l")} alt="" loading={charge} decoding="async" draggable={false} />
          ) : (
            <span className="as-pg-nom">{nom}</span>
          )}
          <span className="as-so-date">
            <span className="as-so-quoi">{quoi}</span>
            <span className="as-so-an" data-long={numero.length > 4 || undefined}>{numero}</span>
          </span>
        </span>
      </span>
    </Link>
  );
}

/** LA SEMAINE (docs/COMPOSANTS.md ; Luc, 02/01/2027, n° 20 sur 20) : la journee de haut en bas, l'heure a gauche ;
    un trait rose dit ou l'on en est, ce qui est sorti s'assombrit. */
export default function Semaine({ diffusions, sorties }: { diffusions: Diffusion[]; sorties: Sortie[] }) {
  const { t, i18n } = useTranslation();
  const mnt = useMaintenant();
  const sansCourts = useSansCourts();
  const [choisi, setChoisi] = useState<string | null>(null);
  const jourCi = mnt == null ? null : new Date(mnt).toDateString();
  const jour = choisi ?? (mnt == null ? "" : String(new Date(mnt).getDay()));
  const tout = useRef<HTMLDivElement>(null);
  const barre = useRef<HTMLDivElement>(null);
  const corps = useRef<HTMLDivElement>(null);
  const belles = useMemo(() => new Map(sorties.map((s) => [s.id, s])), [sorties]);
  // Les jours sont ceux du visiteur : ranges chez lui, et de nouveau a minuit.
  const jours = useMemo(
    () => (jourCi ? parJour(sansCourts ? diffusions.filter((d) => !estCourt(d.media)) : diffusions, new Date(jourCi)) : []),
    [diffusions, sansCourts, jourCi],
  );
  const montres = jour === "tous" ? jours : jours.filter((j) => String(j.date.getDay()) === jour);

  useColle(barre);
  /* Au telephone la barre des jours defile de cote : le jour choisi reste au milieu. */
  useEffect(() => {
    const l = barre.current!.firstElementChild as HTMLElement;
    const b = l.querySelector<HTMLElement>("[aria-pressed=true]");
    if (b) l.scrollTo({ left: b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2, behavior: "smooth" });
  }, [jour]);
  const choisit = (d: string) => {
    setChoisi(d);
    // Au doigt la barre reste collee : le nouveau jour commence a son debut, sous elle.
    const haut = tout.current!.getBoundingClientRect().top - parseFloat(getComputedStyle(barre.current!).top || "0");
    if (isTouchUI() && haut < 0) window.scrollBy({ top: haut, behavior: "instant" });
  };
  useSwipeTabs(corps, ONGLETS, jour, choisit, mnt != null);

  const titre = (d: Date) => {
    const ecart = Math.round((+d - +new Date(jourCi!)) / 86_400_000);
    const date = d.toLocaleDateString(i18n.language, { weekday: "long", day: "numeric", month: "long" });
    const quand = ecart === 0 ? "today" : ecart === 1 ? "demain" : ecart === -1 ? "hier" : null;
    return (
      <h2>
        {quand ? t(`schedule.${quand}`) : date[0].toUpperCase() + date.slice(1)}
        {quand && <small>{date}</small>}
      </h2>
    );
  };
  const trait = (
    <li key="maintenant" className="as-pg-mnt">
      <b>{mnt != null && timeStamptoAMPM(mnt / 1000, i18n.language)}</b>
      <i aria-hidden />
      <span>{t("schedule.maintenant")}</span>
    </li>
  );

  return (
    <div ref={tout} className="as-pg-semaine">
      <div ref={barre} className="as-sched-bar">
        <div className="as-seg" role="group" aria-label={t("schedule.semaine")}>
          {ONGLETS.map((d) => (
            <button key={d} type="button" data-jour={d} aria-pressed={jour === d} onClick={() => choisit(d)}>
              {jour === d && <CaseRose />}
              {d === "tous" ? t("schedule.all") : t(`days.${CLES[+d]}`)}
            </button>
          ))}
        </div>
      </div>
      <div ref={corps} className="as-pg-corps">
        {mnt == null ? (
          <RangsOs />
        ) : (
          <div key={jour} className="as-pg-arrive">
            {montres.map(({ date, rangs }, k) => {
              const ici = date.toDateString() === jourCi;
              const suite = rangs.findIndex((r) => r.at * 1000 > mnt);
              return (
                <section key={+date}>
                  {titre(date)}
                  {!rangs.length && <p className="as-pg-rien">{t("sorties.vide")}</p>}
                  {!!rangs.length && (
                    <ol className="as-pg-frise">
                      {rangs.flatMap((r, i) => [
                        ici && i === suite && trait,
                        <li key={r.cle} className="as-pg-rang" data-sorti={r.at * 1000 <= mnt || undefined}>
                          <b className="as-pg-h">{timeStamptoAMPM(r.at, i18n.language)}</b>
                          <Carte r={r} s={belles.get(r.media.id)} vite={!k && i < 4} />
                        </li>,
                      ])}
                      {ici && suite < 0 && trait}
                    </ol>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
