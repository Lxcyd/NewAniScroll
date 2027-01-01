import Link from "next/link";
import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import { PLACES } from "@/lib/home/enCours";
import { dernieresSorties, type Suivi } from "@/lib/home/maListe";
import { ilYA } from "@/lib/home/temps";
import { notify } from "@/lib/notifications/noticeStore";
import { watchHref } from "@/lib/prefs/clickTarget";
import { profileHref } from "@/lib/profile/href";
import { touchHistory } from "@/lib/profile/history";
import { formatCountdownCourt } from "@/lib/utils/getTimes";
import { finishedEnough, getProgress } from "@/lib/watch/progress";
import { Affiche, Large } from "./Cartes";
import Rangee, { useMaintenant } from "./Rangee";

/* Construit dans le navigateur seulement : son menu ne pese pas sur le premier chargement. */
const HistoryOptions = dynamic(() => import("./historyOptions"), { ssr: false });

/* L'etiquette le dit deja. */
const PROCHAIN = ["prochain"] as const;

/** Episodes sortis et pas encore vus. */
const retard = (a: any) => (a.nextAiringEpisode && a.progress != null ? Math.max(0, a.nextAiringEpisode.episode - a.progress - 1) : 0);

/**
 * VU RECEMMENT : la premiere rangee, c'est elle qui sert a reprendre (30/12/2026, Luc). Un episode
 * entame reprend ou il en est ; fini, la carte mene au suivant.
 */
export function Vus({ historique, user, change }: { historique: any[]; user: any; change: (x: any) => void }) {
  const { t } = useTranslation();
  const retire = (watchId: string | null, aniId: string | null) => {
    const courant = JSON.parse(localStorage.getItem("artplayer_settings") || "{}") || {};
    const garde = Object.fromEntries(Object.entries(courant).filter(([k, v]: [string, any]) => !(watchId && k === String(watchId)) && !(aniId && v?.aniId === aniId)));
    localStorage.setItem("artplayer_settings", JSON.stringify(garde));
    touchHistory();
    change(watchId || aniId);
    if (user?.name) notify.success(t("home.episodeRemoved"));
  };
  const l = historique.slice(0, 15);
  return (
    <Rangee id="vus" titre={t("home.recentlyWatched")} lien="/en/anime/recently-watched" texteLien={t("home.toutVoir")} n={l.length}>
      {l.map((h) => {
        const lien = (id: string, num: number) => `/en/anime/watch/${h.aniId}/${h.provider}?id=${encodeURIComponent(id || "")}&num=${num}${h.dub ? `&dub=${h.dub}` : ""}`;
        const p = getProgress(h.aniId, h.episode);
        const fini = finishedEnough(p);
        const suivant = fini && h.nextId ? Number(h.nextNumber) : 0;
        const [vu, total] = p?.duration ? [p.time, p.duration] : [h.timeWatched || 0, h.duration || 0];
        const nom = h.aniTitle || h.title || "";
        return (
          <div key={h.watchId || h.aniId} className="group/item relative">
            <div className="as-hist-actions invisible absolute right-1 top-1 z-40 flex scale-90 flex-col gap-1 opacity-0 transition-[transform,opacity,visibility] duration-200 ease-out group-focus-within/item:visible group-focus-within/item:opacity-100 group-hover/item:visible group-hover/item:scale-100 group-hover/item:opacity-100">
              <HistoryOptions remove={retire} watchId={h.watchId} aniId={h.aniId} />
              {h.nextId && !suivant && (
                <Link href={lien(h.nextId, h.nextNumber)} prefetch={false} data-regarder="" title={t("home.playNext")} aria-label={t("home.playNext")}>
                  <ChevronRightIcon className="h-6 w-6 shrink-0 rounded-full bg-primary p-1 transition-colors hover:text-action" />
                </Link>
              )}
            </div>
            <Large
              a={{ id: Number(h.aniId), title: { romaji: nom, english: nom }, large: h.image || h.cover }}
              href={suivant ? lien(h.nextId, suivant) : lien(h.watchId, h.episode)}
              sous={
                suivant
                  ? t("home.aSuivre", { num: suivant })
                  : !fini && total > vu && vu > 0
                    ? t("home.resteMin", { num: h.episode, count: Math.max(1, Math.round((total - vu) / 60)) })
                    : t("home.episodeNum", { num: h.episode })
              }
              sur={
                <>
                  <em className="as-jouer">
                    <PlayIcon className="h-5 w-5" />
                  </em>
                  {!fini && total > 0 && vu > 0 && (
                    <span className="as-part">
                      <i style={{ width: `${Math.min(100, (vu / total) * 100)}%` }} />
                    </span>
                  )}
                </>
              }
            />
          </div>
        );
      })}
    </Rangee>
  );
}

/** EN COURS : les affiches de ce que tu suis. Un episode sorti cette semaine et pas vu passe devant. */
export function EnCours({ suivis, enCours, user }: { suivis: Suivi[]; enCours: any[]; user: any }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  const nouveaux = m ? dernieresSorties(suivis, m).filter((x) => !x.vu) : [];
  const devant = new Set(nouveaux.map((x) => x.a.id));
  const suite = enCours.filter((a) => !devant.has(a.id)).slice(0, Math.max(0, PLACES - nouveaux.length));
  return (
    <Rangee id="encours" titre={t("home.enCours")} {...(user && { lien: `${profileHref(user)}#current`, texteLien: t("home.toutVoir") })} n={nouveaux.length + suite.length}>
      {nouveaux.map(({ a, episode, sortLe }) => {
        // Le prochain a voir : le nouveau, ou celui ou tu en es reste.
        const num = Math.min(episode, a.progress + 1);
        return (
          <Affiche
            key={a.id}
            a={a}
            href={watchHref(a.id, num)}
            sous={<span className="as-retard">{num < episode ? t("home.retard", { count: episode - a.progress }) : t("home.sorti", { quand: ilYA(sortLe, m!, i18n.language) })}</span>}
            sur={
              <>
                <em className="as-etiquette">{t("home.episodeNum", { num })}</em>
                <u className="as-point" title={t("home.pasVu")} />
              </>
            }
          />
        );
      })}
      {suite.map((a) => {
        const n = a.nextAiringEpisode;
        const r = retard(a);
        return (
          <Affiche
            key={a.id}
            a={a}
            sans={PROCHAIN}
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
    </Rangee>
  );
}
