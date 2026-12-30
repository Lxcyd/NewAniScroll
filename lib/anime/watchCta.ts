/**
 * Le bouton « Regarder » de la fiche anime : son libelle, sa cible, et ce qu'on
 * prechauffe quand la main s'en approche.
 *
 * Partage par la fiche PC (components/anime/v2/Hero.tsx) et la fiche mobile
 * (components/anime/v2/mobile/InfoPageMobile.tsx). La version mobile avait sa
 * propre copie, qui avait derive : un anime pas encore sorti y menait a un
 * episode 1 inexistant (404), un anime termine a l'episode « progression + 1 »
 * (29 sur 28) au lieu de reprendre au debut.
 */
import type { NextRouter } from "next/router";
import type { TFunction } from "i18next";
import i18n from "i18next";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import { slugifyTitle } from "@/components/anime/v2/helpers";
import { DEFAULT_SERVER_ID } from "@/lib/servers";
import { prefetchEpisodeList } from "@/lib/watch/episodePrefetch";
import { preloadPlayerCode } from "@/lib/watch/playerCode";
import { chargeDispo } from "@/lib/watch/dispo";
import { chaufferPourClic, getPlannedServer, getPrefetchedSource, sourceKey } from "@/lib/watch/sourcePrefetch";
import { preconnectOrigin } from "@/lib/watch/streamUrl";
import { handWatchToRouter } from "@/lib/navigation/warmAnimeData";
import { unairedTtl, watchPageProps, watchQueryOf } from "@/lib/watch/watchProps";
export { watchQueryOf };

export function parseEpNumFromWatchUrl(url?: string): number | null {
  if (!url) return null;
  const m = url.match(/[?&]num=(\d+)/);
  return m ? Number(m[1]) : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** « Oct 4, 2026 », en francais « 4 oct. 2026 ». */
function dateCourte(y: number, m: number, d?: number): string {
  if (!(i18n.language || "").toLowerCase().startsWith("fr")) return d ? `${MONTHS[m]} ${d}, ${y}` : `${MONTHS[m]} ${y}`;
  return new Date(y, m, d ?? 1).toLocaleDateString("fr", { ...(d ? { day: "numeric" } : null), month: "short", year: "numeric" });
}

export type WatchCta = {
  /** Pas encore diffuse : pas d'episode a lire, le bouton annonce la date. */
  isNotYetReleased: boolean;
  /** Termine dans la liste de l'utilisateur : on reprend a l'episode 1. */
  isCompleted: boolean;
  label: string;
  href: string;
  epNum: number;
  /** Saison reunie (lib/anime/useWatchCta) : le numero a l'ecran, et la fiche ou il se lit. */
  affiche?: number;
  aniId?: number;
  /** « Oct 4, 2026 » (ou « Oct 2026 », « 2026 ») pour un anime a venir. */
  comingSoonLine: string | null;
  /** La personne est a jour : le bouton reste sur le dernier episode diffuse,
   *  et voici le suivant (airingAt en secondes). */
  nextEp: { num: number; airingAt: number } | null;
};

/** Date du prochain episode dans le fuseau du visiteur : a poser APRES le
 *  montage (au rendu serveur ce serait le fuseau de Vercel). Jour en toutes
 *  lettres ; « jeu. 10 déc., 15:56 » se lisait mal (09/12/2026). Deux formes,
 *  choisies par Luc :
 *  - bouton de la fiche (`short`) : « Jeudi 10 déc. 15h56 » — le mois entier
 *    renvoyait l'heure a la ligne, et tout separateur faisait trop de signes
 *    a cote de « déc. » ;
 *  - rappel du lecteur (episodeLists.tsx) : « jeudi 10 décembre · 15:56 ». */
export function formatNextEpDate(
  airingAt: number,
  locale?: string,
  { short = false, capitalize = false }: { short?: boolean; capitalize?: boolean } = {},
): string {
  const d = new Date(airingAt * 1000);
  const day = d.toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: short ? "short" : "long",
  });
  const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  // Bouton, en francais : « 15h56 », sans separateur ni « : ».
  const shortTime =
    locale?.startsWith("fr") ? `${d.getHours()}h${String(d.getMinutes()).padStart(2, "0")}` : time;
  const s = short ? `${day} ${shortTime}` : `${day} · ${time}`;
  return capitalize ? s.charAt(0).toLocaleUpperCase(locale) + s.slice(1) : s;
}

/** Le bouton de la fiche au telephone, ou la forme longue ne tient pas (25/12/2026, Luc) :
 *  « 05/12 15h56 ». En anglais, le mois d'abord (« 12/05 3:56 PM »), sauf si l'appareil est
 *  regle sur un anglais qui met le jour d'abord (Royaume-Uni, Australie…). */
export function formatNextEpCourt(airingAt: number, langue?: string, appareil = navigator.language): string {
  const d = new Date(airingAt * 1000);
  const fr = !!langue?.startsWith("fr");
  const locale = fr ? "fr-FR" : /^en-/i.test(appareil) ? appareil : "en-US";
  const jour = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit" })
    .formatToParts(d)
    .filter((p) => p.type === "day" || p.type === "month")
    .map((p) => p.value.padStart(2, "0"))
    .join("/");
  const heure = fr ? `${d.getHours()}h${String(d.getMinutes()).padStart(2, "0")}` : d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  return `${jour} ${heure}`;
}

export function watchCta(
  info: AniListInfoTypes,
  watchUrl: string | undefined,
  statusLabel: string | null,
  t: TFunction,
): WatchCta {
  const isNotYetReleased = info.status === "NOT_YET_RELEASED";
  const isCompleted = statusLabel === "COMPLETED";
  const label = isNotYetReleased
    ? t("anime.comingSoonCta")
    : isCompleted
    ? t("anime.rewatchCta")
    : t("anime.watchNowCta");
  let epNum = isCompleted ? 1 : parseEpNumFromWatchUrl(watchUrl) ?? 1;
  // Le `?id=` est cosmetique mais nomme un hote : il vient de DEFAULT_SERVER_ID
  // (lib/prefs/clickTarget.ts), jamais ecrit en dur.
  const watchSlug = slugifyTitle(info?.title) || "watch";
  const epUrl = (n: number) =>
    `/en/anime/watch/${info.id}/${watchSlug}?id=${DEFAULT_SERVER_ID}-${info.id}-${n}&num=${n}`;
  const epUn = epUrl(1);
  let href = isNotYetReleased ? "#" : isCompleted ? epUn : watchUrl || epUn;

  /* A jour d'une serie en cours (09/12/2026) : « progression + 1 » visait un
     episode pas encore diffuse (EP 11 alors que le 11 sort demain) et le
     lecteur disait « serveur indisponible ». On reste sur le dernier episode
     diffuse — le lecteur y reprend a la position gardee — et la fiche annonce
     la sortie du suivant. */
  let nextEp: WatchCta["nextEp"] = null;
  const next = info.nextAiringEpisode;
  if (!isNotYetReleased && !isCompleted && next?.episode && next.airingAt) {
    const lastAired = next.episode - 1;
    if (lastAired >= 1 && epNum > lastAired) {
      epNum = lastAired;
      href = epUrl(lastAired);
      nextEp = { num: next.episode, airingAt: next.airingAt };
    }
  }

  /* Au-dela du dernier episode (15/12/2026, Akane-banashi : 12/12 vus, statut
     encore « Prevu ») : « progression + 1 » visait un episode 13 qui n'existe
     pas, et le lecteur disait « serveur indisponible ». On reste sur le
     dernier, comme pour une serie a jour. */
  const total = info.episodes;
  if (!isNotYetReleased && !isCompleted && !nextEp && total && total > 0 && epNum > total) {
    epNum = total;
    href = epUrl(total);
  }

  let comingSoonLine: string | null = null;
  if (isNotYetReleased) {
    const airingAt = info.nextAiringEpisode?.airingAt;
    if (airingAt) {
      const d = new Date(airingAt * 1000);
      comingSoonLine = dateCourte(d.getFullYear(), d.getMonth(), d.getDate());
    } else if (info.startDate?.year) {
      const sd = info.startDate;
      comingSoonLine = sd.month ? dateCourte(Number(sd.year), sd.month - 1) : String(sd.year);
    }
  }
  return { isNotYetReleased, isCompleted, label, href, epNum, comingSoonLine, nextEp };
}

/**
 * Prechauffe le chemin de lecture des que la main montre l'intention de
 * regarder (survol, appui) : la route, le code du lecteur, la liste des
 * episodes, et l'embed du lecteur prevu (son jeton est lie a l'IP et a
 * l'instant, celui de la page info se perime en 60 s). Rien qui coute un appel
 * a nos fonctions — cf. le commentaire d'origine dans Hero.tsx.
 */
export function warmWatchPath(
  info: AniListInfoTypes,
  cta: WatchCta,
  router: NextRouter,
): void {
  if (cta.isNotYetReleased || !info?.id) return;
  try {
    router.prefetch(cta.href, undefined, { priority: true });
  } catch {}
  preloadPlayerCode();
  // L'episode est dans une autre fiche de la meme saison : `info` n'est pas la sienne.
  if (cta.aniId && cta.aniId !== info.id) return void prefetchEpisodeList(cta.aniId, { priority: "high" });
  handWatchProps(info, cta.href);
  try {
    const srv = getPlannedServer(info.id);
    if (srv) {
      const data = getPrefetchedSource(sourceKey(info.id, cta.epNum, srv, "sub"));
      const ce = data?.clientExtract;
      if (ce?.type === "vidmoly" && ce.embedUrl) preconnectOrigin(ce.embedUrl);
      /* Extraction refaite si elle a plus de 40 s, manifestes, et le segment
         ENTIER (sur mobile, c'est ici qu'il part) : la video est prete au
         clic. Sans effet tant que la fiche n'a pas resolu de source. */
      void chaufferPourClic(info.id, cta.epNum, "sub");
    }
  } catch {}
  void prefetchEpisodeList(info.id, {
    releasing: (info as any)?.status === "RELEASING",
    priority: "high",
  });
}

/* Le temps qu'attend une page de lecture remise au routeur : un survol, puis
   le clic. Au-dela elle est rendue et le clic redemande au serveur. */
const WATCH_HOLD_MS = 60_000;
const warmedAvail = new Set<string>();

/**
 * Remet au routeur les props de la page de lecture (10/12/2026) : la fiche a
 * deja tout ce qu'elles contiennent, le clic ne fait donc plus l'aller-retour
 * `/_next/data`. Un episode que le serveur jugerait pas encore sorti (404) est
 * laisse au serveur.
 */
function handWatchProps(info: AniListInfoTypes, href: string): void {
  if (typeof window === "undefined" || !(info as any)?.title || !(info as any)?.coverImage) return;
  try {
    const query = watchQueryOf(href);
    if (!query) return;
    if (unairedTtl(info, query.num) != null) return;
    const props = watchPageProps(query, { ...(info as any), mediaListEntry: null });
    if (!handWatchToRouter(href, props, WATCH_HOLD_MS)) return;
    /* Les lecteurs connus de l'episode (ep_hosts / avail), a l'adresse EXACTE
       que la page demandera : servie par le cache du navigateur (60 s), elle
       allume les chips des la premiere image. Une requete de bord. */
    const num = parseInt(String(query.num), 10);
    if (num > 0 && !warmedAvail.has(`${info.id}:${num}:${query.dub ? 1 : 0}`)) {
      warmedAvail.add(`${info.id}:${num}:${query.dub ? 1 : 0}`);
      // Deja en main depuis la fiche, le plus souvent (lib/watch/dispo.ts).
      void chargeDispo(info.id, num, query.dub ? "dub" : "sub");
    }
  } catch {
    /* au pire, le clic demande au serveur comme avant */
  }
}
