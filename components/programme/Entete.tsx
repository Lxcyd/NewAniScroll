import { useTranslation } from "react-i18next";
import CaseRose from "@/components/shared/CaseRose";
import Mur from "@/components/sorties/Mur";
import { ANNEE } from "@/lib/sorties";

export type Section = "semaine" | "annee";

/** LA TETE DU PROGRAMME (docs/COMPOSANTS.md ; Luc, 02/01/2027, n° 9 et 8 sur 20) : une grande image faite des
    bannieres de l'annee qui defilent, le titre en tres grand, et « Semaine / Annee ». */
export default function Entete({ section, choisit }: { section: Section; choisit: (s: Section) => void }) {
  const { t } = useTranslation();
  return (
    <header className="as-pg-tete">
      <Mur />
      <h1 key={section}>{section === "annee" ? ANNEE : t("schedule.cetteSemaine")}</h1>
      <div className="as-seg as-pg-sections" role="group" aria-label={t("schedule.montrer")}>
        {(["semaine", "annee"] as const).map((s) => (
          <button key={s} type="button" data-section={s} aria-pressed={section === s} onClick={() => choisit(s)}>
            {section === s && <CaseRose />}
            {t(`schedule.${s}`)}
          </button>
        ))}
      </div>
    </header>
  );
}
