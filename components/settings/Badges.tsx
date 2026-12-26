import { useTranslation } from "react-i18next";
import Toggle from "@/components/shared/Toggle";
import { setBadgeAnnonce, useBadgeAnnonce } from "@/lib/prefs/badgePrefs";
import { Carte, Section } from "./Lignes";

/** A part des notifications : c'est une animation sur le site, rien n'est envoye a l'appareil (27/12/2026, Luc). */
export default function Badges() {
  const { t } = useTranslation();
  const annonce = useBadgeAnnonce();
  return (
    <Section id="badges" titre={t("settings.badges.title")}>
      <Carte>
        <Toggle label={t("settings.badges.annonce")} desc={t("settings.badges.annonceDesc")} checked={annonce} onChange={setBadgeAnnonce} />
      </Carte>
    </Section>
  );
}
