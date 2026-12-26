import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import Toggle from "@/components/shared/Toggle";
import { setBadgeAnnonce, useBadgeAnnonce } from "@/lib/prefs/badgePrefs";
import { RECENT_CURSEUR, RECENT_MAX, setNotifPrefs, useNotifPrefs } from "@/lib/prefs/notifPrefs";
import { Carte, Choix, Groupe, Ligne, LigneCurseur, Section } from "./Lignes";

const PanneauPush = dynamic(() => import("@/components/notifications/PanneauPush"), {
  ssr: false,
  loading: () => <div className="h-[104px] rounded-xl bg-white/5 ring-1 ring-white/10" />,
});

type Simple = "nextSeason" | "planned" | "complete" | "friends" | "announced" | "oldSequel" | "resume";

export default function Notifications() {
  const { t } = useTranslation();
  const p = useNotifPrefs();
  const badges = useBadgeAnnonce();
  const simple = (k: Simple) => <Toggle key={k} label={t(`settings.notif.${k}`)} desc={t(`settings.notif.${k}Desc`)} checked={p[k]} onChange={(v) => setNotifPrefs({ [k]: v })} />;
  return (
    <Section id="notifications" titre={t("settings.notif.title")} desc={t("settings.notif.desc")}>
      <div className="[&>*]:!mb-0"><PanneauPush /></div>
      <Carte titre={t("settings.notif.lotEpisodes")}>
        <Groupe label={t("settings.notif.newEpisode")} desc={t("settings.notif.newEpisodeDesc")} checked={p.newEpisode} onChange={(v) => setNotifPrefs({ newEpisode: v })}>
          <div data-langue-alerte="">
            <Ligne large titre={t("settings.notif.langue")} desc={t("settings.notif.langueDesc")}>
              <Choix label={t("settings.notif.langue")} value={p.langue} onChange={(langue) => setNotifPrefs({ langue })} options={[{ value: "vostfr", label: "VOSTFR" }, { value: "vf", label: "VF" }, { value: "deux", label: t("settings.notif.langueDeux") }]} />
            </Ligne>
          </div>
          {/* Un cran apres 90 jours : toujours. */}
          <div data-recent="">
            <LigneCurseur
              titre={t("settings.notif.recent")}
              desc={t("settings.notif.recentDesc")}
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
        </Groupe>
        {(["planned", "complete", "resume"] as const).map(simple)}
      </Carte>
      <Carte titre={t("settings.notif.lotSuites")}>{(["nextSeason", "announced", "oldSequel"] as const).map(simple)}</Carte>
      <Carte titre={t("settings.notif.lotAutres")}>
        {simple("friends")}
        <Toggle label={t("settings.badges.annonce")} desc={t("settings.badges.annonceDesc")} checked={badges} onChange={setBadgeAnnonce} />
      </Carte>
    </Section>
  );
}
