import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import Toggle from "@/components/shared/Toggle";
import { notify } from "@/lib/notifications/noticeStore";
import { setPlayerPrefs, usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { setSyncPrefs, useSyncPrefs } from "@/lib/prefs/syncPrefs";
import Aide from "./Aide";
import { Carte, Groupe, LigneCurseur, Section } from "./Lignes";

/** Ce que le site fait tout seul dans la liste, avec ou sans AniList. */
export default function MaListe() {
  const { t } = useTranslation();
  const p = useSyncPrefs();
  const { rateOnComplete } = usePlayerPrefs();
  /* La mise en pause s'applique en quittant ce menu : on a le temps de regler le nombre de jours. */
  const aFaire = useRef(false);
  useEffect(
    () => () => {
      if (!aFaire.current) return;
      aFaire.current = false;
      void import("@/lib/list/syncEngine").then((m) => m.runAutoPauseSweep()).catch(() => {});
    },
    [],
  );
  return (
    <Section id="list" titre={t("settings.maListe.title")} desc={t("settings.maListe.desc")}>
      <Carte>
        <Toggle label={t("settings.sync.autoProgress")} desc={t("settings.sync.autoProgressDesc")} checked={p.autoProgress} onChange={(v) => setSyncPrefs({ autoProgress: v })} />
        {/* Independant de la ligne d'au-dessus : l'historique et la tele s'en servent aussi. */}
        <LigneCurseur aide={<Aide id="vu" />} titre={t("settings.sync.threshold")} desc={t("settings.sync.thresholdDesc")} min={0} max={100} step={5} value={Math.round(p.syncThreshold * 100)} unite="%" onChange={(n) => setSyncPrefs({ syncThreshold: n / 100 })} />
        <Toggle label={t("settings.sync.autoWatching")} desc={t("settings.sync.autoWatchingDesc")} checked={p.autoWatching} onChange={(v) => setSyncPrefs({ autoWatching: v })} />
        <Groupe
          aide={<Aide id="pause" />}
          label={t("settings.sync.autoPause")}
          desc={t("settings.sync.autoPauseDesc")}
          checked={p.autoPause}
          onChange={(v) => {
            setSyncPrefs({ autoPause: v });
            aFaire.current = v;
            if (v) notify(t("settings.sync.autoPausePending"), { icon: "⏳" });
          }}
        >
          <LigneCurseur titre={t("settings.sync.autoPauseDays")} min={1} max={90} bornes={[1, 3650]} value={p.autoPauseDays} unite={t("settings.notif.jours", { count: p.autoPauseDays })} onChange={(n) => setSyncPrefs({ autoPauseDays: n })} />
        </Groupe>
        <Toggle label={t("settings.player.rateOnComplete")} desc={t("settings.player.rateOnCompleteDesc")} checked={rateOnComplete} onChange={(v) => setPlayerPrefs({ rateOnComplete: v })} />
      </Carte>
    </Section>
  );
}
