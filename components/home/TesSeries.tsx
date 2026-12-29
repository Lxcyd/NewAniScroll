import Link from "next/link";
import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { PLACES } from "@/lib/home/enCours";
import { dernieresSorties, type Suivi } from "@/lib/home/maListe";
import { ilYA } from "@/lib/home/temps";
import { notify } from "@/lib/notifications/noticeStore";
import { watchHref } from "@/lib/prefs/clickTarget";
import { profileHref } from "@/lib/profile/href";
import { touchHistory } from "@/lib/profile/history";
import { formatCountdownCourt } from "@/lib/utils/getTimes";
import Bloc from "./Bloc";
import { Large } from "./Cartes";
import { Defile, useMaintenant } from "./Rangee";

/* Construit dans le navigateur seulement : son menu ne pese pas sur le premier chargement. */
const HistoryOptions = dynamic(() => import("./historyOptions"), { ssr: false });

/** Episodes sortis et pas encore vus. */
const retard = (a: any) => (a.nextAiringEpisode && a.progress != null ? Math.max(0, a.nextAiringEpisode.episode - a.progress - 1) : 0);

function Nouveaux({ l, m }: { l: ReturnType<typeof dernieresSorties>; m: number }) {
  const { t, i18n } = useTranslation();
  return (
    <Defile id="nouveaux" n={l.length}>
      {l.map(({ a, episode, sortLe, vu }) => (
        <Large
          key={a.id}
          a={a}
          href={watchHref(a.id, episode)}
          sous={ilYA(sortLe, m, i18n.language)}
          sur={
            <>
              <em className="as-etiquette">{t("home.episodeNum", { num: episode })}</em>
              {!vu && <u className="as-point" title={t("home.pasVu")} />}
            </>
          }
        />
      ))}
    </Defile>
  );
}

function EnCours({ l }: { l: any[] }) {
  const { t, i18n } = useTranslation();
  return (
    <Defile id="encours" n={l.length}>
      {l.map((a) => {
        const n = a.nextAiringEpisode;
        const r = retard(a);
        return (
          <Large
            key={a.id}
            a={{ ...a, large: a.large ?? a.bannerImage }}
            sous={r > 0 && <span className="as-retard">{t("home.retard", { count: r })}</span>}
            sur={
              n && (
                <em className="as-etiquette">
                  {t("home.episodeNum", { num: n.episode })} {t("home.dansTemps", { temps: formatCountdownCourt(n.timeUntilAiring, i18n.language) })}
                </em>
              )
            }
          />
        );
      })}
    </Defile>
  );
}

/** L'historique : l'episode regarde, ou il en est, l'episode suivant et la croix. */
function Vus({ l, retire }: { l: any[]; retire: (watchId: string | null, aniId: string | null) => void }) {
  const { t } = useTranslation();
  return (
    <Defile id="vus" n={l.length}>
      {l.map((h) => {
        const lien = (id: string, num: number) => `/en/anime/watch/${h.aniId}/${h.provider}?id=${encodeURIComponent(id || "")}&num=${num}${h.dub ? `&dub=${h.dub}` : ""}`;
        const part = h.timeWatched && h.duration ? (h.timeWatched / h.duration) * 100 : 0;
        const nom = h.aniTitle || h.title || "";
        return (
          <div key={h.watchId || h.aniId} className="group/item relative">
            <div className="as-hist-actions invisible absolute right-1 top-1 z-40 flex scale-90 flex-col gap-1 opacity-0 transition-[transform,opacity,visibility] duration-200 ease-out group-focus-within/item:visible group-focus-within/item:opacity-100 group-hover/item:visible group-hover/item:scale-100 group-hover/item:opacity-100">
              <HistoryOptions remove={retire} watchId={h.watchId} aniId={h.aniId} />
              {h.nextId && (
                <Link href={lien(h.nextId, h.nextNumber)} prefetch={false} data-regarder="" title={t("home.playNext")} aria-label={t("home.playNext")}>
                  <ChevronRightIcon className="h-6 w-6 shrink-0 rounded-full bg-primary p-1 transition-colors hover:text-action" />
                </Link>
              )}
            </div>
            <Large
              a={{ id: Number(h.aniId), title: { romaji: nom, english: nom }, large: h.image || h.cover }}
              href={lien(h.watchId, h.episode)}
              sous={t("home.episodeNum", { num: h.episode })}
              sur={
                part > 0 && (
                  <span className="as-part as-part-carte">
                    <i style={{ width: `${part > 90 ? 100 : part}%` }} />
                  </span>
                )
              }
            />
          </div>
        );
      })}
    </Defile>
  );
}

type Props = { suivis: Suivi[]; enCours: any[]; vus: any[]; attend: boolean; user: any; change: (x: any) => void };

/** TES SERIES : les episodes qui viennent de sortir, ce que tu suis, ce que tu as regarde. */
export default function TesSeries({ suivis, enCours, vus, attend, user, change }: Props) {
  const { t } = useTranslation();
  const m = useMaintenant();
  const nouveaux = m ? dernieresSorties(suivis, m).slice(0, 15) : [];
  const hier = m ? new Date(m).setHours(0, 0, 0, 0) - 86_400_000 : 0;
  const retire = (watchId: string | null, aniId: string | null) => {
    const courant = JSON.parse(localStorage.getItem("artplayer_settings") || "{}") || {};
    const garde = Object.fromEntries(Object.entries(courant).filter(([k, v]: [string, any]) => !(watchId && k === String(watchId)) && !(aniId && v?.aniId === aniId)));
    localStorage.setItem("artplayer_settings", JSON.stringify(garde));
    touchHistory();
    change(watchId || aniId);
    if (user?.name) notify.success(t("home.episodeRemoved"));
  };
  return (
    <Bloc
      id="series"
      titre={t("home.tesSeries")}
      attend={attend || !m}
      className="as-onglets-larges"
      onglets={[
        nouveaux.length > 0 && { id: "nouveaux", nom: t("home.newEpisodes"), compte: nouveaux.filter((x) => !x.vu && x.sortLe >= hier).length, rend: () => <Nouveaux l={nouveaux} m={m!} /> },
        enCours.length > 0 && {
          id: "encours",
          nom: t("home.enCours"),
          ...(user && { lien: `${profileHref(user)}#current`, texteLien: t("home.toutVoir") }),
          rend: () => <EnCours l={enCours.slice(0, PLACES)} />,
        },
        vus.length > 0 && { id: "vus", nom: t("home.recentlyWatched"), lien: "/en/anime/recently-watched", texteLien: t("home.toutVoir"), rend: () => <Vus l={vus.slice(0, 15)} retire={retire} /> },
      ]}
    />
  );
}
