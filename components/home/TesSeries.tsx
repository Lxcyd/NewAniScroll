import Link from "next/link";
import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import { dernieresSorties, parVisionnage, type MaListe } from "@/lib/home/maListe";
import { ilYA } from "@/lib/home/temps";
import { notify } from "@/lib/notifications/noticeStore";
import { watchHref } from "@/lib/prefs/clickTarget";
import { profileHref } from "@/lib/profile/href";
import { touchHistory } from "@/lib/profile/history";
import { formatCountdownCourt } from "@/lib/utils/getTimes";
import { finishedEnough, getProgress } from "@/lib/watch/progress";
import CaseRose from "@/components/shared/CaseRose";
import { useDensite } from "@/components/shared/Densite";
import { Affiche, Large } from "./Cartes";
import FicheCours from "./FicheCours";
import Rangee, { useDesTablette, useMaintenant } from "./Rangee";

/* Construit dans le navigateur seulement : son menu ne pese pas sur le premier chargement. */
const HistoryOptions = dynamic(() => import("./historyOptions"), { ssr: false });

/** Jusque-la, « En cours » est en bannieres : sept affiches remplissent la ligne (Luc, 01/01/2027). */
const BANNIERES = 6;

/* L'etiquette le dit deja. */
const DATES = ["dates"] as const;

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

/**
 * EN COURS : tout ce que tu regardes, et rien d'autre ; le dernier regarde d'abord (Luc, 01/01/2027).
 * Peu d'animes : des bannieres (FicheCours), qui remplissent la largeur. Beaucoup : des affiches, et le choix
 * « Affiches / Bannieres » a cote du titre (bannieres : une seule ligne qui defile). Au telephone, des la deuxieme.
 */
export function EnCours({ liste, historique, user }: { liste: MaListe; historique: any[]; user: any }) {
  const { t, i18n } = useTranslation();
  const m = useMaintenant();
  const tablette = useDesTablette();
  const { suivis } = liste;
  const l = parVisionnage(suivis, historique);
  const beaucoup = l.length > (tablette ? BANNIERES : 1);
  const [choix, setChoix] = useDensite("encours");
  const bannieres = !beaucoup || choix === 1;
  const fiche = { liste, historique, maintenant: m };
  const neufs = new Map((m ? dernieresSorties(suivis, m) : []).filter((x) => !x.vu).map((x) => [x.a.id, x]));
  return (
    <Rangee
      id="encours"
      titre={t("home.enCours")}
      {...(user && { lien: `${profileHref(user)}#current`, texteLien: t("home.toutVoir") })}
      n={l.length}
      className={bannieres ? `as-rg-cours ${beaucoup ? "" : `as-par-${l.length}`}` : undefined}
      action={
        beaucoup && (
          <div className="as-seg as-formes" role="group" aria-label={t("home.affichage")}>
            {([2, 1] as const).map((d) => {
              const choisi = bannieres === (d === 1);
              return (
                <button key={d} type="button" aria-pressed={choisi} onClick={() => setChoix(d)}>
                  {choisi && <CaseRose />}
                  <i data-forme={d} aria-hidden />
                  {t(d === 1 ? "home.bannieres" : "home.affiches")}
                </button>
              );
            })}
          </div>
        )
      }
    >
      {l.map((a) => {
        if (bannieres) return <FicheCours key={a.id} a={a} {...fiche} />;
        const neuf = neufs.get(a.id);
        if (neuf) {
          const { episode, sortLe } = neuf;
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
        }
        const n = a.prochain;
        const r = n ? Math.max(0, n.episode - a.progress - 1) : 0;
        const reste = n && m ? Math.floor(n.airingAt - m / 1000) : 0;
        return (
          <Affiche
            key={a.id}
            a={a}
            sans={DATES}
            sous={
              r > 0 ? (
                <span className="as-retard">{t("home.retard", { count: r })}</span>
              ) : (
                a.progress > 0 && (a.episodes ? t("profile.blocks.season.progress", { progress: a.progress, total: a.episodes }) : t("profile.blocks.season.progressOpen", { progress: a.progress }))
              )
            }
            sur={
              reste > 0 && (
                <em className="as-etiquette">
                  {t("home.episodeNum", { num: n!.episode })} {t("home.dansTemps", { temps: formatCountdownCourt(reste, i18n.language) })}
                </em>
              )
            }
          />
        );
      })}
    </Rangee>
  );
}
