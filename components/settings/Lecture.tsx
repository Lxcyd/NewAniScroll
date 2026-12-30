import dynamic from "next/dynamic";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Toggle from "@/components/shared/Toggle";
import { AMBIENT_BLUR_MIN, useWatchProvider } from "@/lib/context/watchPageProvider";
import { setAmbientLights, useAmbientLights } from "@/lib/prefs/ambientLights";
import { setDataSaver, useDataSaver } from "@/lib/prefs/dataSaver";
import { LECTEURS, useLecteurs } from "@/lib/prefs/lecteursPref";
import { SEEK_STEP_MAX, SEEK_STEP_MIN, setPlayerPrefs, usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { useUneSeule } from "@/lib/ui/uneSeule";
import Aide from "./Aide";
import { BTN, Carte, Fenetres, Groupe, Ligne, LigneCurseur, Section } from "./Lignes";
import FenetreLecteurs from "./FenetreLecteurs";

const LangPreferenceModal = dynamic(() => import("@/components/watch/primary/LangPreferenceModal"), { ssr: false });
// L'editeur du clavier est lourd et rarement ouvert.
const ShortcutEditor = dynamic(() => import("@/components/watch/primary/ShortcutEditor"), { ssr: false });

export default function Lecture() {
  const { t } = useTranslation();
  const lecture = usePlayerPrefs();
  const economie = useDataSaver();
  const lumiere = useAmbientLights();
  const { ambientBlur, setAmbientBlur, setAmbientLights: poseLumiere } = useWatchProvider();
  const lecteurs = useLecteurs();
  const [ouverte, setOuverte] = useState<"" | "langues" | "lecteurs" | "clavier">("");
  const ferme = () => setOuverte("");
  useUneSeule(!!ouverte, ferme);

  const ordre = lecteurs.auto ? [] : lecteurs.ordre.filter((id) => !lecteurs.interdits.includes(id));
  const resume = [
    ordre.length ? ordre.slice(0, 3).map((id) => LECTEURS.find((l) => l.id === id)!.nom).join(", ") : t("settings.lecteurs.auto"),
    lecteurs.interdits.length ? t("settings.lecteurs.nInterdits", { count: lecteurs.interdits.length }) : "",
  ].filter(Boolean).join(" · ");

  return (
    <Section id="player" titre={t("settings.player.title")}>
      <Carte titre={t("settings.player.choix")}>
        <Ligne aide={<Aide id="langues" />} titre={t("player.langPref.settingsOrderLabel")} desc={t("player.langPref.settingsOrderDesc")}>
          <button type="button" className={BTN} onClick={() => setOuverte("langues")}>{t("player.langPref.settingsButton")}</button>
        </Ligne>
        <Ligne aide={<Aide id="lecteurs" />} titre={t("settings.lecteurs.titre")} desc={<span data-lecteurs-resume="">{resume}</span>}>
          <button type="button" data-lecteurs="" className={BTN} onClick={() => setOuverte("lecteurs")}>{t("player.langPref.settingsButton")}</button>
        </Ligne>
      </Carte>
      <Carte titre={t("settings.player.controles")}>
        <LigneCurseur titre={t("settings.player.seekStep")} desc={t("settings.player.seekStepDesc")} min={SEEK_STEP_MIN} max={SEEK_STEP_MAX} value={lecture.seekStep} unite={t("settings.unites.s")} onChange={(s) => setPlayerPrefs({ seekStep: s })} />
        <Ligne titre={t("shortcuts.title")} desc={t("shortcuts.settingsDesc")}>
          <button type="button" className={BTN} onClick={() => setOuverte("clavier")}>{t("player.langPref.settingsButton")}</button>
        </Ligne>
      </Carte>
      <Carte titre={t("settings.player.image")}>
        <Toggle label={t("settings.player.forceMaxQuality")} desc={t("settings.player.forceMaxQualityDesc")} checked={lecture.forceMaxQuality} onChange={(v) => setPlayerPrefs({ forceMaxQuality: v })} />
        <Groupe
          aide={<Aide id="ambiance" />}
          label={t("settings.player.ambiance")}
          desc={t(economie ? "settings.player.ambianceEconomie" : "settings.player.ambianceDesc")}
          checked={lumiere}
          onChange={(v) => {
            setAmbientLights(v);
            poseLumiere(v); // le lecteur deja ouvert suit
          }}
        >
          <LigneCurseur titre={t("settings.player.ambientBlur")} min={AMBIENT_BLUR_MIN} max={100} value={ambientBlur} unite="%" onChange={setAmbientBlur} />
        </Groupe>
        <Toggle label={t("settings.dataSaver.toggle")} desc={t("settings.dataSaver.toggleDesc")} checked={economie} onChange={setDataSaver} />
      </Carte>
      <Fenetres>
        <LangPreferenceModal open={ouverte === "langues"} onSave={ferme} />
        <FenetreLecteurs open={ouverte === "lecteurs"} onClose={ferme} />
        {ouverte === "clavier" && <ShortcutEditor onClose={ferme} reglages />}
      </Fenetres>
    </Section>
  );
}
