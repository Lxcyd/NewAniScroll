import { useTranslation } from "react-i18next";
import { CLOSE_BTN } from "@/components/fiche/closeButton";
import { basculePlein, usePanneau } from "@/lib/notifications/panneau";

/** Le panneau de droite prend toute la fenetre, et revient (essai demande par Luc, 25/12/2026).
    A gauche de la croix, dans les deux menus. */
export default function BoutonPlein() {
  const { t } = useTranslation();
  const { plein } = usePanneau();
  const nom = String(t(`notifications.${plein ? "quitterPlein" : "pleinEcran"}`));
  return (
    <button type="button" data-plein-ecran="" aria-pressed={plein} onClick={basculePlein} aria-label={nom} title={nom} className={`${CLOSE_BTN} shrink-0`}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={plein ? "M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6" : "M14 4h6v6M20 4l-6 6M10 20H4v-6M4 20l6-6"} />
      </svg>
    </button>
  );
}
