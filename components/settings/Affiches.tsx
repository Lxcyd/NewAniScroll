import { useState } from "react";
import { useTranslation } from "react-i18next";
import InfosAffiche, { type Connu } from "@/components/shared/InfosAffiche";
import Toggle from "@/components/shared/Toggle";
import { INFOS, INFOS_OFFICE, remetInfosAffiche, setInfoAffiche, useInfosAffiche, type Info } from "@/lib/prefs/affichePrefs";
import { AFFICHE, TITRE } from "./aides/frieren";
import { Carte, Choix, Section } from "./Lignes";

const ETATS = ["enCours", "aVenir", "termine"] as const;
type Etat = (typeof ETATS)[number];
/** Ou chaque info se voit : en allumer une montre l'affiche dans un etat qui l'a. */
const VISIBLE: Partial<Record<Info, readonly Etat[]>> = { pastille: ["enCours", "aVenir"], nouveau: ["enCours"], prochain: ["enCours", "aVenir"], date: ["aVenir"], episodes: ["termine", "enCours"] };

const JOUR = 86_400_000;
/** Frieren, comme si elle etait en cours, a venir ou terminee. Aucune demande au serveur. */
function exemple(etat: Etat, m: number): Connu {
  const commun = { averageScore: 91, episodes: 28, format: "TV", vf: true };
  if (etat === "termine") return { ...commun, status: "FINISHED" };
  const sortie = m + (etat === "enCours" ? 5.9 : 12.5) * JOUR;
  const d = new Date(sortie);
  return {
    ...commun,
    status: etat === "enCours" ? "RELEASING" : "NOT_YET_RELEASED",
    nextAiringEpisode: { episode: etat === "enCours" ? 13 : 1, airingAt: sortie / 1000 },
    startDate: etat === "aVenir" ? { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() } : null,
  };
}

/** CE QUI S'AFFICHE SUR LES AFFICHES (docs/COMPOSANTS.md) : la vraie affiche, avec les vrais dessins, change en direct. */
export default function Affiches() {
  const { t } = useTranslation();
  const prefs = useInfosAffiche();
  const [etat, setEtat] = useState<Etat>("enCours");
  const [vise, setVise] = useState<Info | null>(null);
  const [m] = useState(Date.now);
  const change = (k: Info, on: boolean) => {
    setInfoAffiche(k, on);
    const ou = VISIBLE[k];
    if (on && ou && !ou.includes(etat)) setEtat(ou[0]);
  };
  return (
    <Section id="posters" titre={t("settings.affiches.title")} desc={t("settings.affiches.desc")}>
      <div className="as-reg-affiches">
        <div>
          <div className="as-reg-vitrine">
            <span className="as-reg-affiche">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={AFFICHE} alt={TITRE.english} loading="lazy" decoding="async" draggable={false} />
              <InfosAffiche id={0} a={exemple(etat, m)} vise={vise && prefs[vise] ? vise : null} exemple />
            </span>
            <Choix value={etat} options={ETATS.map((e) => ({ value: e, label: t(`settings.affiches.etats.${e}`) }))} onChange={setEtat} label={t("settings.affiches.montrer")} />
          </div>
          <div>
            <Carte>
              {INFOS.map((k) => (
                <div key={k} data-info={k} onPointerEnter={(e) => e.pointerType === "mouse" && setVise(k)} onPointerLeave={() => setVise(null)}>
                  <Toggle checked={prefs[k]} onChange={(on) => change(k, on)} label={t(`settings.affiches.${k}`)} desc={t(`settings.affiches.${k}Desc`)} />
                </div>
              ))}
            </Carte>
            {/* Toujours la : la page ne bouge pas quand on allume une info. */}
            <button type="button" onClick={remetInfosAffiche} disabled={INFOS.every((k) => prefs[k] === INFOS_OFFICE[k])} className="mt-2 min-h-[44px] px-1 text-sm text-white/60 underline transition-opacity hover:text-white disabled:opacity-0">
              {t("settings.affiches.remettre")}
            </button>
          </div>
        </div>
      </div>
    </Section>
  );
}
