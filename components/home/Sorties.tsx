import Link from "next/link";
import { useTranslation } from "react-i18next";
import { CalendarIcon } from "@heroicons/react/24/outline";
import Mur from "@/components/sorties/Mur";
import { ANNEE } from "@/lib/sorties";

/**
 * LE BANDEAU DES SORTIES (docs/COMPOSANTS.md ; Luc, 01/01/2027, n° 18 sur 20) : les bannieres de l'annee
 * defilent en lignes penchees derriere elle. Tout le bandeau mene au Programme, section Annee.
 */
export default function Sorties() {
  const { t } = useTranslation();
  return (
    <section className="as-section as-so-bandeau" data-rangee="sorties">
      <Link href="/en/schedule?vue=annee" draggable={false}>
        <Mur />
        <b>{ANNEE}</b>
        <span className="as-so-texte">
          <h2>{t("sorties.bandeau")}</h2>
          <span>{t("sorties.bandeauSous")}</span>
        </span>
        <span className="as-bouton">
          <CalendarIcon className="h-6 w-6" strokeWidth={2.2} />
          {t("sorties.voir")}
        </span>
      </Link>
    </section>
  );
}
