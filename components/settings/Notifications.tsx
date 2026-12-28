import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import Toggle from "@/components/shared/Toggle";
import { RECENT_CURSEUR, RECENT_MAX, setNotifPrefs, sortiesDe, sortiesVoulues, useNotifPrefs } from "@/lib/prefs/notifPrefs";
import Aide from "./Aide";
import { Carte, LigneCurseur, Section } from "./Lignes";

const PanneauPush = dynamic(() => import("@/components/notifications/PanneauPush"), {
  ssr: false,
  loading: () => <div className="h-[104px] rounded-xl bg-white/5 ring-1 ring-white/10" />,
});

type Simple = "nextSeason" | "planned" | "complete" | "friends" | "announced" | "oldSequel" | "resume" | "tele";

export default function Notifications() {
  const { t } = useTranslation();
  const p = useNotifPrefs();
  const { sortie, vf } = sortiesDe(p);
  const simple = (k: Simple) => <Toggle key={k} label={t(`settings.notif.${k}`)} desc={t(`settings.notif.${k}Desc`)} checked={p[k]} onChange={(v) => setNotifPrefs({ [k]: v })} />;
  return (
    <Section id="notifications" titre={t("settings.notif.title")} desc={t("settings.notif.desc")}>
      <PanneauPush />
      <Carte titre={t("settings.notif.lotEpisodes")}>
        <Toggle label={t("settings.notif.newEpisode")} desc={t("settings.notif.newEpisodeDesc")} checked={sortie} onChange={(v) => setNotifPrefs(sortiesVoulues(v, vf))} />
        <Toggle aide={<Aide id="vf" />} label={t("settings.notif.episodeVf")} desc={t("settings.notif.episodeVfDesc")} checked={vf} onChange={(v) => setNotifPrefs(sortiesVoulues(sortie, v))} />
        {/* Pour les deux. Un cran apres 90 jours : toujours. */}
        <div data-recent="">
          <LigneCurseur
            titre={t("settings.notif.recent")}
            desc={t("settings.notif.recentDesc")}
            disabled={!sortie && !vf}
            min={1}
            max={RECENT_CURSEUR + 1}
            bornes={[1, RECENT_MAX]}
            value={p.recentDays}
            rail={{ value: p.recentDays || RECENT_CURSEUR + 1, onChange: (v) => setNotifPrefs({ recentDays: v > RECENT_CURSEUR ? 0 : v }) }}
            zero="∞"
            unite={t("settings.notif.jours", { count: p.recentDays, context: p.recentDays ? undefined : "toujours" })}
            onChange={(v) => setNotifPrefs({ recentDays: v })}
          />
        </div>
      </Carte>
      <Carte titre={t("settings.notif.lotListe")}>{(["planned", "complete", "resume"] as const).map(simple)}</Carte>
      <Carte titre={t("settings.notif.lotSuites")}>{(["nextSeason", "announced", "oldSequel"] as const).map(simple)}</Carte>
      <Carte titre={t("settings.notif.friends")}>{simple("friends")}</Carte>
      {process.env.NEXT_PUBLIC_CAST_APP_ID && <Carte titre={t("settings.notif.lotTele")}>{simple("tele")}</Carte>}
    </Section>
  );
}
