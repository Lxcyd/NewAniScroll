import { useState } from "react";
import { useTranslation } from "react-i18next";
import InfosAffiche, { type Connu } from "@/components/shared/InfosAffiche";
import Toggle from "@/components/shared/Toggle";
import { INFOS, INFOS_OFFICE, remetInfosAffiche, setInfoAffiche, useInfosAffiche, type Info } from "@/lib/prefs/affichePrefs";
import { AFFICHE, TITRE } from "./aides/frieren";
import { Carte, Section } from "./Lignes";

const ETATS = ["enCours", "aVenir", "termine"] as const;
type Etat = (typeof ETATS)[number];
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
  const [m] = useState(Date.now);
  const change = (k: Info, on: boolean) => {
    setInfoAffiche(k, on);
    // L'affiche passe dans un etat ou l'info allumee se voit. « Nouveau » cache la pastille verte.
    if (!on) return;
    if (k === "nouveau") setEtat("enCours");
    if (k === "dates" && etat === "termine") setEtat("enCours");
    if (k === "episodes") setEtat("termine");
    if (k === "pastille" && (etat === "termine" || (etat === "enCours" && prefs.nouveau))) setEtat("aVenir");
  };
  return (
    <Section id="posters" titre={t("settings.affiches.title")} desc={t("settings.affiches.desc")}>
      <div className="as-reg-affiches">
        <div>
          <div className="as-reg-vitrine">
            <span className="as-reg-affiche">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={AFFICHE} alt={TITRE.english} loading="lazy" decoding="async" draggable={false} />
              <InfosAffiche id={0} a={exemple(etat, m)} exemple />
            </span>
            <div className="as-reg-dit">
              <b>{t("settings.affiches.exemple")}</b>
              <p>{t("settings.affiches.exempleDesc")}</p>
            </div>
            {/* Gris, jamais roses : ils changent l'exemple, pas un reglage (Luc, 01/01/2027). */}
            <div className="as-reg-etats" role="group" aria-label={t("settings.affiches.montrer")}>
              {ETATS.map((e) => (
                <button key={e} type="button" data-etat={e} aria-pressed={etat === e} onClick={() => setEtat(e)}>
                  {t(`settings.affiches.etats.${e}`)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Carte>
              {INFOS.map((k) => (
                <div key={k} data-info={k}>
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
