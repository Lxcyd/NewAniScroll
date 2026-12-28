import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getLang, LANG_EVENT, setLang, type Lang } from "@/lib/i18n/languagePref";
import { setTitlePref, useTitlePref } from "@/lib/prefs/titlePref";
import { Carte, Choix, Ligne, Section } from "./Lignes";

export default function Langue() {
  const { t } = useTranslation();
  const titres = useTitlePref();
  // Rendu « en » avant le montage : le serveur ne connait pas la langue.
  const [langue, setLangue] = useState<Lang>("en");
  useEffect(() => {
    const lis = () => setLangue(getLang());
    lis();
    window.addEventListener(LANG_EVENT, lis);
    return () => window.removeEventListener(LANG_EVENT, lis);
  }, []);
  return (
    <Section id="language" titre={t("language.label")}>
      <Carte>
        <Ligne large titre={t("settings.interfaceLanguage")}>
          <Choix<Lang> label={t("settings.interfaceLanguage")} value={langue} onChange={(l) => { setLangue(l); setLang(l); }} options={[{ value: "en", label: t("language.en") }, { value: "fr", label: t("language.fr") }]} />
        </Ligne>
        <Ligne large titre={t("settings.animeTitleLanguage")} desc={t("settings.animeTitleLanguageDesc")}>
          <Choix label={t("settings.animeTitleLanguage")} value={titres} onChange={setTitlePref} options={[{ value: "en", label: t("language.en") }, { value: "romaji", label: "Romaji" }]} />
        </Ligne>
      </Carte>
    </Section>
  );
}
