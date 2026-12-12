/**
 * PREPARER LA LECTURE D'UN ANIME : choisir le lecteur, resoudre sa source,
 * monter la video cachee (lib/watch/videoGardee).
 *
 * Vivait dans l'effet de la fiche, donc APRES son affichage, plus 300 ms de
 * pop-up, 200 ms de delai et jusqu'a 800 ms d'attente de la liste AniList :
 * Luc, qui clique « Regarder » 1 s apres, n'en profitait jamais (12/12/2026,
 * 1,3 a 4,5 s de noir). La pop-up le lance maintenant au clic sur l'anime
 * (`ouvreLecture`) ; la fiche le rejoint, ou le relance si la liste designe un
 * autre episode.
 */

import { slugifyTitle } from "@/components/anime/v2/helpers";
import { watchCta } from "@/lib/anime/watchCta";
import { warmVidmolyClient } from "@/lib/clientVidmoly";
import { seedListStatus } from "@/lib/list/seedStatus";
import { getAnimeHost } from "@/lib/prefs/animeHostMemory";
import { getAnimeServer } from "@/lib/prefs/animeServerPref";
import { getEffectiveLangOrder, pickServerForLangs } from "@/lib/prefs/langPref";
import { getServerPref } from "@/lib/prefs/serverPref";
import { DEFAULT_SERVER_ID, getServersByLang } from "@/lib/servers";
import { chargeDispo } from "@/lib/watch/dispo";
import { vfPossible } from "@/lib/watch/dubCatalog";
import { sansFrembed } from "@/lib/watch/frembedCatalog";
import { episodeLocal } from "@/lib/watch/progress";
import { serverPerfRank } from "@/lib/watch/serverPerf";
import {
  clearPrefetchedSourcesFor,
  markPlannedFailed,
  resolveSource,
  setPlannedServer,
  setVerifiedServer,
  warmChain,
} from "@/lib/watch/sourcePrefetch";
import { lacheVideoDe } from "@/lib/watch/videoGardee";

type Lecture = { id: number; ep: number; quand: number; ac: AbortController; cible: Promise<string> };
let courante: Lecture | null = null;
/** Au-dela, une relance reverifie (les sources vivent 20 min). */
const VALIDE_MS = 5 * 60_000;

/** Le lecteur prevu pour cet anime (les skips sont stockes PAR HOTE). */
export function cibleLecture(id: number): Promise<string> {
  return courante?.id === id ? courante.cible : Promise.resolve(DEFAULT_SERVER_ID);
}

/** On quitte cet anime : plus aucun lecteur de repli a essayer. */
export function arreteLecture(id: number): void {
  if (courante?.id !== id) return;
  courante.ac.abort();
  courante = null;
}

/**
 * La pop-up s'ouvre. Ordinateur seulement : sur mobile tout part au doigt sur
 * « Regarder ». Episode : la liste si on l'a deja en memoire, sinon la
 * progression de cet appareil.
 */
export function ouvreLecture(info: any, pseudo: string | null | undefined, invite: boolean): void {
  if (!info?.id || (navigator as any).connection?.saveData || window.matchMedia?.("(pointer: coarse)").matches) return;
  const liste = seedListStatus(Number(info.id), pseudo, invite);
  const n = liste ? Math.max(1, liste.progress + 1) : Math.min(episodeLocal(info.id), info.episodes || Infinity);
  const slug = slugifyTitle(info.title) || "watch";
  const cta = watchCta(
    info,
    `/en/anime/watch/${info.id}/${slug}?id=${DEFAULT_SERVER_ID}-${info.id}-${n}&num=${n}`,
    liste?.statusLabel ?? null,
    ((k: string) => k) as any,
  );
  if (!cta.isNotYetReleased) lanceLecture(info, cta.epNum);
}

/** La pop-up se ferme, peut-etre avant que la fiche ait ete montee. */
export function fermeLecture(id: number): void {
  window.setTimeout(() => {
    if (new RegExp(`/anime/(watch/)?${id}(?:[/?#]|$)`).test(window.location.pathname)) return;
    arreteLecture(id);
    clearPrefetchedSourcesFor(id);
    lacheVideoDe(id);
  }, 2500);
}

export function lanceLecture(info: any, resumeEp: number): void {
  if (courante?.id === info.id && courante?.ep === resumeEp && Date.now() - courante!.quand < VALIDE_MS) return;
  courante?.ac.abort();
  const ac = new AbortController();
  const moi: Lecture = { id: info.id, ep: resumeEp, quand: Date.now(), ac, cible: Promise.resolve(DEFAULT_SERVER_ID) };
  courante = moi;

  const mediaMeta = {
    id: info.id,
    idMal: (info as any).idMal,
    title: info.title,
    synonyms: (info as any).synonyms,
    relations: info.relations,
  };
  const titleStr = info?.title?.romaji || info?.title?.english || undefined;
  const params = { aniId: info.id, episode: resumeEp, sub: "sub" as const, title: titleStr, mediaMeta };
  const dispoP = chargeDispo(info.id, resumeEp, "sub");

  // On prechauffe LE serveur que la page de lecture va reellement ouvrir,
  // et lui seul.
  //
  // Avant : megaplay + `preferred_server`, en dur. C'etait juste tant que la
  // page de lecture demarrait sur megaplay. Depuis l'ordre de preference des
  // lecteurs, elle demarre sur le lecteur retenu pour cette serie, ou sur le
  // plus rapide de la langue n°1 — donc on prechauffait deux serveurs dont
  // AUCUN n'etait celui qui allait s'ouvrir : le scrape lourd etait paye
  // pour rien, et l'utilisateur attendait quand meme une extraction froide.
  //
  // Meme resolution que la page de lecture, dans le meme ordre (exception de
  // la serie -> serveur epingle -> ordre des langues -> megaplay), plus un
  // raffinement qu'elle ne peut pas s'offrir : l'instantane de disponibilite
  // (`/api/v2/availability`, un GET mis en cache CDN 10 min) dit ce qui a
  // reellement repondu pour cet episode.
  /* Ce commentaire creditait l'instantane d'une garantie qu'il ne rendait
     pas : « sans lui, un utilisateur qui classe la VF en n°1 ferait
     prechauffer un hote VF sur une serie qui n'en a pas ». Ce cas-la est
     tenu par `deprioriser: sansVf` (MyDubList, via `vfPossible`), qui ne
     depend pas de l'instantane — il tenait donc deja sans lui. Corrige le
     22/09/2026 en meme temps que la liste blanche ci-dessous, pour ne pas
     laisser une raison morte justifier le code qui la remplace. */
  /* On en lit `absent`, PAS `ok` (22/09/2026).
     L'instantane servait de liste blanche : le candidat n°1 etait le
     meilleur hote PARMI ceux qu'il confirmait. Or il ne contient que ce
     qu'un visiteur precedent a eu le temps de sonder — c'est un « ceux-ci
     marchent », jamais un « les autres, non ». Sur un episode dont
     l'instantane ne connaissait qu'un hote lent, on l'elisait donc n°1
     devant des hotes mieux classes que PERSONNE n'avait essayes ; et comme
     `warmChain` s'arrete au premier succes et que la page de lecture
     ouvre d'emblee un candidat `verifie`, rien ne rattrapait ensuite.
     Constate sur One Piece ep. 1 : ouverture sur Sibnet (rang 4) alors que
     Frembed (rang 1) et Ansembed (rang 2) servent la serie — ils
     n'apparaissaient qu'apres le fan-out de sondes de la page de lecture.
     `absent` est l'autre moitie de l'instantane et porte, elle, un vrai
     verdict d'absence : l'ecarter des candidats garde le benefice voulu
     (ne pas prechauffer un hote qui n'a pas l'episode) sans laisser une
     connaissance partielle gouverner le classement. */
  /* Non plus UN serveur, mais l'ORDRE dans lequel on les essaierait. Le
     prechauffage ne descendait pas cette liste : quand le premier ne
     repondait pas, plus personne ne prenait le relais et la page de
     lecture repartait a froid. `warmChain` ne lance le suivant que sur une
     mort ou un doute, donc le cas normal coute toujours UNE resolution. */
  const resolveWatchCandidates = async (): Promise<string[]> => {
    const pinned = getAnimeServer(info.id) || getServerPref();
    const order = getEffectiveLangOrder();
    /* Les hotes que l'instantane a prouves SANS source pour cet episode.
       Vide sur un instantane ancien (forme historique : un simple tableau
       de confirmes, donc `absent` absent) — on retombe alors sur le choix
       a l'aveugle, qui est correct, simplement moins econome. */
    /* `chargeDispo` : la requete que la page de lecture reprendra. Et ces
       absents ecartent AUSSI le lecteur retenu ou epingle (12/12/2026) : la
       page de lecture les ecarte, la fiche prechauffait donc un lecteur que
       personne n'ouvrirait. */
    const morts = new Set<string>((await dispoP)?.absent || []);
    const liste: string[] = [];
    const ajoute = (id?: string | null) => {
      if (id && !liste.includes(id) && !morts.has(id)) liste.push(id);
    };
    // 1. L'exception memorisee pour cette serie, ou le lecteur epingle…
    ajoute(pinned);
    // …puis celui qui a REELLEMENT joue cette serie la derniere fois. Le
    // prechauffer d'abord, c'est commencer par la reponse qu'on connait
    // deja au lieu de reparcourir un classement theorique.
    ajoute(getAnimeHost(info.id));
    // 2. Le classement de langues, epuise par appels successifs : chaque
    //    choix rejoint `failed` pour que le suivant en sorte un autre.
    /* Meme verdict que la page de lecture : sur une serie que MyDubList ne
       donne pas doublee en francais, prechauffer un lecteur VF c'est payer
       une resolution pour s'entendre dire non. On les renvoie en fin
       d'ordre sans les retirer — la liste est tronquee a 3, donc ils n'y
       figureront pas, mais ils restent atteignables par les sondes de la
       page de lecture. */
    const sansVf = vfPossible(info.idMal) ? null : (["vf"] as const);
    if (order) {
      for (let i = 0; i < 3; i++) {
        /* Un seul appel, la ou il y en avait deux : le second n'etait qu'un
           repli pour la liste blanche epuisee, et il n'y a plus de liste
           blanche. Les morts rejoignent `failed`, comme les deja-choisis. */
        const pick = pickServerForLangs(order, {
          failed: new Set([...liste, ...morts]),
          deprioriser: sansVf ? [...sansVf] : null,
        });
        if (!pick) break;
        ajoute(pick);
      }
    }
    // 3. Sans classement : le defaut, puis les plus rapides mesures.
    ajoute(DEFAULT_SERVER_ID);
    const groups = getServersByLang(serverPerfRank);
    for (const s of [...groups.multi, ...groups.vo, ...groups.vf]) ajoute(s.id);
    /* Frembed est classe premier (CDN direct, ~100 ms) mais son catalogue
       ne compte que quelques centaines de fiches : hors de cette liste, le
       prechauffer c'est payer une resolution pour s'entendre dire non.
       Liste inconnue = on ne filtre pas. */
    return sansFrembed(liste, info.id).slice(0, 3);
  };

  /* La disponibilite et la source ENSEMBLE quand un lecteur a deja joue cet
     anime : il a toutes les chances d'etre le bon, et `warmChain` reprendra
     cette requete (elle est partagee). */
  const connu = getAnimeServer(info.id) || getServerPref() || getAnimeHost(info.id);
  if (connu && sansFrembed([connu], info.id).length)
    void resolveSource({ ...params, server: connu }, { priority: "high" });

  const candidatsP = resolveWatchCandidates();
  moi.cible = candidatsP.then((c) => c[0] || DEFAULT_SERVER_ID);
  void candidatsP.then((candidats) => {
    if (ac.signal.aborted) return;
    /* Le premier candidat n'est qu'un PARI tant que rien ne l'a prouve —
       il sert au clic tres rapide, pas de certitude. Le verdict vient de
       `onPlanned` (flux prouve jouable) et de `onFailed` (prouve mort), et
       c'est lui que la page de lecture suit. Publier le pari comme un
       verdict etait le defaut signale : dix secondes sur la page info,
       clic, frembed demarre et echoue alors qu'on avait de quoi savoir. */
    setPlannedServer(info.id, candidats[0] || DEFAULT_SERVER_ID);
    void warmChain(
      candidats,
      params,
      {
        signal: ac.signal,
        /* Le segment ENTIER du lecteur retenu, des la fiche, sur
           ordinateur seulement (decision de Luc, 10/12/2026) : mobile et
           economie de donnees le prennent a l'intention (warmWatchPath).
           Il est servi au lecteur depuis la memoire : la video est prete
           au clic, en qualite maximale. */
        plein: !(navigator as any).connection?.saveData && !window.matchMedia?.("(pointer: coarse)").matches,
        onPlanned: (srv) => {
          if (ac.signal.aborted) return;
          setVerifiedServer(info.id, srv);
          moi.cible = Promise.resolve(srv);
        },
        onFailed: (srv) => {
          if (!ac.signal.aborted) markPlannedFailed(info.id, srv);
        },
        /* L'extraction de l'embed (ansembed/vidmoly) est faite par le
           NAVIGATEUR : elle ne coute rien au quota, et c'est le poste le
           plus lent du demarrage (2,2 s mesurees le 20/09). Son jeton est
           lie a l'IP et a l'instant, d'ou la reprise a usage unique et les
           60 s de validite cote clientVidmoly. */
        onStream: (_srv, data) => {
          const ce = data?.clientExtract;
          if (ce?.type === "vidmoly" && ce.embedUrl) warmVidmolyClient(ce.embedUrl);
        },
      },
    );
  });
}
