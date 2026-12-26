import { useTranslation } from "react-i18next";
import Toggle from "@/components/shared/Toggle";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { setShowAdult, useShowAdult } from "@/lib/prefs/adultPrefs";
import { setClickTarget, useClickTarget } from "@/lib/prefs/clickTarget";
import { PREVIEW_MAX_DELAY, PREVIEW_MIN_DELAY, setPreviewDelay, setPreviewEnabled, usePreviewPrefs } from "@/lib/prefs/previewPrefs";
import { setSansCourts, useSansCourts } from "@/lib/prefs/programmePrefs";
import { setHideSpoilers, setPorteeSpoilers, useHideSpoilers, usePorteeSpoilers } from "@/lib/prefs/spoilerPrefs";
import Aide from "./Aide";
import { Carte, Choix, Groupe, Ligne, LigneCurseur, Section } from "./Lignes";

export default function Navigation() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const cible = useClickTarget();
  const apercu = usePreviewPrefs();
  const spoilers = useHideSpoilers();
  const portee = usePorteeSpoilers();
  const sansCourts = useSansCourts();
  const adulte = useShowAdult();
  return (
    <Section id="browsing" titre={t("settings.browsing.title")}>
      <Carte>
        <Ligne large aide={<Aide id="clic" />} titre={t("settings.browsing.openOn")} desc={t("settings.browsing.openOnDesc")}>
          <Choix label={t("settings.browsing.openOn")} value={cible} onChange={setClickTarget} options={[{ value: "info", label: t("settings.browsing.infoPage") }, { value: "watch", label: t("settings.browsing.watchPage") }]} />
        </Ligne>
        <Groupe
          label={t(touch ? "settings.browsing.holdPreview" : "settings.browsing.hoverPreview")}
          desc={t(touch ? "settings.browsing.holdPreviewDesc" : "settings.browsing.hoverPreviewDesc")}
          checked={apercu.enabled}
          onChange={setPreviewEnabled}
        >
          {/* Au doigt, c'est l'appui long qui ouvre : pas de delai de survol. */}
          {!touch && (
            <LigneCurseur titre={t("settings.browsing.hoverDelay")} min={PREVIEW_MIN_DELAY / 1000} max={PREVIEW_MAX_DELAY / 1000} step={0.1} decimales={1} value={apercu.delay / 1000} unite={t("settings.unites.s")} onChange={(s) => setPreviewDelay(Math.round(s * 1000))} />
          )}
        </Groupe>
        <Groupe aide={<Aide id="spoilers" />} label={t("settings.browsing.hideSpoilers")} desc={t("settings.browsing.hideSpoilersDesc")} checked={spoilers} onChange={setHideSpoilers}>
          <Ligne large titre={t("settings.browsing.portee")}>
            <Choix label={t("settings.browsing.portee")} value={portee} onChange={setPorteeSpoilers} options={[{ value: "tous", label: t("settings.browsing.porteeTous") }, { value: "nonvus", label: t("settings.browsing.porteeNonvus") }]} />
          </Ligne>
        </Groupe>
        <Toggle label={t("settings.browsing.sansCourts")} desc={t("settings.browsing.sansCourtsDesc")} checked={sansCourts} onChange={setSansCourts} />
        <Toggle id="showAdult" label={t("settings.browsing.showAdult")} desc={t("settings.browsing.showAdultDesc")} checked={adulte} onChange={setShowAdult} />
      </Carte>
    </Section>
  );
}
