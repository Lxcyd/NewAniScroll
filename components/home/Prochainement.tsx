import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { BellIcon } from "@heroicons/react/24/outline";
import { BellIcon as BellPleine } from "@heroicons/react/24/solid";
import { jourMois } from "@/lib/home/temps";
import { notify } from "@/lib/notifications/noticeStore";
import { etatPush, proposePush } from "@/lib/notifications/push";
import { useEpisodeAlert } from "@/lib/prefs/episodeAlerts";
import { Affiche } from "./Cartes";
import Rangee, { useMaintenant } from "./Rangee";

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
      onClick={() => {
        bascule({ mediaId: a.id, title: a.title, coverImage: a.coverImage?.extraLarge ?? null, fromEpisode: episode, airingAt: airingAt * 1000 });
        if (actif) return;
        notify.success(t(etatPush(uid) === "allume" ? "anime.alertPose" : "anime.alertPoseCloche", { ep: episode }), {
          id: "rappel",
          ...(uid && etatPush(uid) === "eteint" ? { action: { label: t("anime.alertActive"), onClick: proposePush } } : {}),
        });
      }}
    >
      <Icone className="h-5 w-5" />
      {t(actif ? "home.rappelPose" : "home.meRappeler")}
    </button>
  );
}

/** PROCHAINEMENT : les premiers episodes a venir, dans l'ordre des dates. */
export default function Prochainement({ l }: { l: any[] }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  const aVenir = l.filter((a) => !m || a.nextAiringEpisode.airingAt * 1000 > m);
  return (
    <Rangee id="prochainement" titre={t("home.prochainement")} sous={t("home.onTePrevient")} lien="/en/schedule" texteLien={t("nav.schedule")} n={aVenir.length}>
      {aVenir.map((a) => (
        <Affiche key={a.id} a={a} className="as-avec-pied" sur={m && <em className="as-etiquette">{jourMois(a.nextAiringEpisode.airingAt * 1000, i18n.language)}</em>} pied={<Rappel a={a} />} />
      ))}
    </Rangee>
  );
}
