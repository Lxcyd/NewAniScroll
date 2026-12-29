import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { BellIcon } from "@heroicons/react/24/outline";
import { BellIcon as BellPleine } from "@heroicons/react/24/solid";
import { duree, jourMois } from "@/lib/home/temps";
import { notify } from "@/lib/notifications/noticeStore";
import { etatPush, proposePush } from "@/lib/notifications/push";
import { useEpisodeAlert } from "@/lib/prefs/episodeAlerts";
import Bloc from "./Bloc";
import { Affiche, Note } from "./Cartes";
import { Defile, useMaintenant } from "./Rangee";

export type Saison = { saison: string; annee: number; l: any[] };

/** Le meme rappel que sur la page de lecture (lib/prefs/episodeAlerts). */
function Rappel({ a }: { a: any }) {
  const { t } = useTranslation();
  const { actif, bascule } = useEpisodeAlert(a.id);
  const { data } = useSession();
  const uid: string | undefined = (data as any)?.user?.uid;
  const { episode, airingAt } = a.nextAiringEpisode;
  const Icone = actif ? BellPleine : BellIcon;
  return (
    <button
      type="button"
      className="as-rappel"
      aria-pressed={actif}
      aria-label={t(actif ? "home.rappelPose" : "home.meRappeler")}
      title={t(actif ? "home.rappelPose" : "home.meRappeler")}
      onClick={() => {
        bascule({ mediaId: a.id, title: a.title, coverImage: a.coverImage?.extraLarge ?? null, fromEpisode: episode, airingAt: airingAt * 1000 });
        if (actif) return;
        notify.success(t(etatPush(uid) === "allume" ? "anime.alertPose" : "anime.alertPoseCloche", { ep: episode }), {
          id: "rappel",
          ...(uid && etatPush(uid) === "eteint" ? { action: { label: t("anime.alertActive"), onClick: proposePush } } : {}),
        });
      }}
    >
      <Icone className="h-6 w-6" />
    </button>
  );
}

type Props = { tendances: any[]; saison: Saison; aVenir: any[]; finies: any[] };

/** EN CE MOMENT : ce qui marche, les mieux notes de la saison, ce qui arrive, ce qui vient de finir. */
export default function EnCeMoment({ tendances, saison: s, aVenir, finies }: Props) {
  const { t, i18n } = useTranslation();
  const l = i18n.language;
  const m = useMaintenant();
  const bientot = aVenir.filter((a) => !m || a.nextAiringEpisode.airingAt * 1000 > m);
  return (
    <Bloc
      id="moment"
      titre={t("home.enCeMoment")}
      className="as-onglets-affiches"
      onglets={[
        tendances.length > 0 && {
          id: "tendances",
          nom: t("home.tendances"),
          sous: t("home.tendancesSous"),
          lien: "/en/anime/trending",
          texteLien: t("home.toutVoir"),
          rend: () => (
            <Defile id="tendances" n={tendances.length}>
              {tendances.slice(0, 15).map((a) => (
                <Affiche key={a.id} a={a} sur={<Note note={a.averageScore} l={l} />} />
              ))}
            </Defile>
          ),
        },
        s.l.length > 3 && {
          id: "saison",
          nom: t("home.meilleursSaison"),
          sous: t("home.selonAnilist", { saison: t(`home.saisons.${s.saison}`), annee: s.annee }),
          lien: `/en/search/anime?season=${s.saison.toLowerCase()}&year=${s.annee}`,
          texteLien: t("home.toutVoir"),
          rend: () => (
            <Defile id="saison" n={s.l.length}>
              {s.l.map((a, i) => (
                <Affiche
                  key={a.id}
                  a={a}
                  sur={
                    <>
                      <strong className="as-rang">{i + 1}</strong>
                      <Note note={a.averageScore} l={l} />
                    </>
                  }
                />
              ))}
            </Defile>
          ),
        },
        bientot.length > 0 && {
          id: "prochainement",
          nom: t("home.prochainement"),
          sous: t("home.onTePrevient"),
          lien: "/en/schedule",
          texteLien: t("nav.schedule"),
          rend: () => (
            <Defile id="prochainement" n={bientot.length}>
              {bientot.map((a) => (
                <Affiche key={a.id} a={a} className="as-avec-pied" sur={m && <em className="as-etiquette">{jourMois(a.nextAiringEpisode.airingAt * 1000, l)}</em>} pied={<Rappel a={a} />} />
              ))}
            </Defile>
          ),
        },
        finies.length > 0 && {
          id: "finies",
          nom: t("home.finies"),
          sous: t("home.finiesSous"),
          rend: () => (
            <Defile id="finies" n={finies.length}>
              {finies.map((a) => (
                <Affiche key={a.id} a={a} sur={<em className="as-etiquette">{t("home.nbEpisodes", { count: a.episodes })}</em>} sous={a.duration ? t("home.dureeTotale", { duree: duree(a.episodes * a.duration, l) }) : undefined} />
              ))}
            </Defile>
          ),
        },
      ]}
    />
  );
}
