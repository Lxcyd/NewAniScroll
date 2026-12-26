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
import { getAnimeLang } from "@/lib/prefs/animeLangPref";
import { getAnimeServer } from "@/lib/prefs/animeServerPref";
import { getEffectiveLangOrder, pickServerForLangs } from "@/lib/prefs/langPref";
import SERVERS, { DEFAULT_SERVER_ID, getServersByLang } from "@/lib/servers";
import { estInterdit } from "@/lib/prefs/lecteursPref";
import { lisibleIci } from "@/lib/watch/serverVisibility";
import { chargeDispo, dispoConnue, presents, sourceCarte, type Dispo } from "@/lib/watch/dispo";
import { echecsRecents } from "@/lib/prefs/echecsLecture";
import { sleep } from "@/lib/utils/sleep";
import { vfPossible } from "@/lib/watch/dubCatalog";
import { serveurAnticipe } from "@/lib/watch/earlySource";
import { sansFrembed } from "@/lib/watch/frembedCatalog";
import { prechargeManifeste } from "@/lib/watch/hlsPreload";
import { prechargeNatif } from "@/lib/watch/nativeHls";
import { episodeLocal, FINIES_EVENT, getResumeTime } from "@/lib/watch/progress";
import { serverPerfRank } from "@/lib/watch/serverPerf";
import {
  clearPrefetchedSourcesFor,
  getPrefetchedSource,
  sourceKey,
  markPlannedFailed,
  oubliePari,
  resolveSource,
  setPlannedServer,
  setVerifiedServer,
  warmChain,
} from "@/lib/watch/sourcePrefetch";
import { playbackUrl, preconnecteCdnVus } from "@/lib/watch/streamUrl";
import { abandonneSegments } from "@/lib/watch/segmentPreload";
import { lacheVideoDe } from "@/lib/watch/videoGardee";

type Lecture = { id: number; ep: number; /** La position preparee. */ at: number; refais: () => void; quand: number; ac: AbortController; cible: Promise<string>; candidats: string[]; finie?: boolean; prouve?: string };
let courante: Lecture | null = null;
/** Au-dela, une relance reverifie (les sources vivent 20 min). */
const VALIDE_MS = 5 * 60_000;

/** Le lecteur prevu pour cet anime (les skips sont stockes PAR HOTE). */
export function cibleLecture(id: number): Promise<string> {
  return courante?.id === id ? courante.cible : Promise.resolve(DEFAULT_SERVER_ID);
}

/* ── LA PAGE DE LECTURE REJOINT LA CHAINE (19/12/2026) ─────────────────────
   Clic avant la fin de la preparation : la page ouvre le premier candidat, mais
   la chaine peut en prouver un autre avant lui. Elle le dit ici, et la page le
   suit tant qu'aucune image n'est affichee. */
const ecoutes = new Set<() => void>();
export function surPreuve(f: () => void): () => void {
  ecoutes.add(f);
  return () => void ecoutes.delete(f);
}
/** Le lecteur que la chaine a prouve jouable pour cet episode, ou "". */
export function lecteurProuve(id: number | string, ep: number): string {
  return (courante?.id === Number(id) && courante.ep === ep && courante.prouve) || "";
}
/* LA POSITION ARRIVE APRES LA FICHE (19/12/2026) : juste apres une connexion, le
   compte rend ses positions et sa liste une fois la video deja preparee, a 0. On
   la refait a la bonne place (l'adresse est en main : aucun appel chez nous). */
let suivie = false;
function suisPosition(): void {
  if (suivie) return;
  suivie = true;
  const verifie = () => {
    const c = courante;
    if (!c || c.ac.signal.aborted || Math.abs(getResumeTime(c.id, c.ep) - c.at) < 0.5) return;
    // L'episode ouvert joue deja : il n'y a plus rien a preparer.
    const num = parseInt(new URLSearchParams(window.location.search).get("num") || "", 10);
    if (window.location.pathname.includes(`/anime/watch/${c.id}`) && num === c.ep) return;
    c.refais();
  };
  for (const e of ["aniscroll:cloudPullDone", FINIES_EVENT]) window.addEventListener(e, verifie);
}
/** La chaine de cet episode essaie encore ses lecteurs, replis compris. */
export function chaineActive(id: number | string, ep: number): boolean {
  return courante?.id === Number(id) && courante.ep === ep && !courante.finie;
}

/** Le lecteur que la page de lecture a ouvert : celui de ses autres episodes. */
let actif: { id: number; server: string } | null = null;
export function declareLecteur(id: number | string, server: string): void {
  actif = { id: Number(id), server };
}
export function lecteurActif(id: number | string): string {
  return actif?.id === Number(id) ? actif.server : "";
}

/** La souris est partie sans cliquer : la video, les segments et les lecteurs de
    repli que CE survol avait lances s'arretent. */
export function abandonneLecture(id: number, ep: number): void {
  if (courante?.id === id && courante.ep === ep) {
    arreteLecture(id);
    oubliePari(id);
  }
  lacheVideoDe(`${id}:${ep}`);
  abandonneSegments(`${id}:${ep}:`);
}

/** `aniscroll:chauffe5 = "0"` : les delais et l'abandon d'avant le 19/12/2026. */
export function chauffe5(): boolean {
  try {
    return localStorage.getItem("aniscroll:chauffe5") !== "0";
  } catch {
    return true;
  }
}
/** Un lecteur sain repond en quelques centaines de ms ; muet 1 s, le suivant
    part avec lui (2,5 s avant : frembed muet coutait 2,3 s, banc du 16/12). */
const DOUTE_MS = 1000;

/** Une autre langue vient d'etre choisie : ce qui se preparait n'est plus le bon lecteur. */
export function relanceLecture(id: number): void {
  const c = courante;
  oubliePari(id);
  if (c?.id !== id) return;
  arreteLecture(id);
  lacheVideoDe(id);
  c.refais();
}
/** Demandee sur la fiche, la VF est essayee meme sans doublage officiel connu. */
const vfPermise = (info: any) => getAnimeLang(info.id) === "vf" || vfPossible(info.idMal);

/** On quitte cet anime : plus aucun lecteur de repli a essayer. */
export function arreteLecture(id: number): void {
  if (courante?.id !== id) return;
  courante.ac.abort();
  courante = null;
}

/** L'episode que « Regarder » ouvrira, ou null (pas sorti, telephone, economie
    de donnees). */
function episodeVise(info: any, pseudo: string | null | undefined, invite: boolean): number | null {
  if (!info?.id || (navigator as any).connection?.saveData || window.matchMedia?.("(pointer: coarse)").matches) return null;
  const liste = seedListStatus(Number(info.id), pseudo, invite);
  const n = liste ? Math.max(1, liste.progress + 1) : Math.min(episodeLocal(info.id), info.episodes || Infinity);
  const slug = slugifyTitle(info.title) || "watch";
  const cta = watchCta(
    info,
    `/en/anime/watch/${info.id}/${slug}?id=${DEFAULT_SERVER_ID}-${info.id}-${n}&num=${n}`,
    liste?.statusLabel ?? null,
    ((k: string) => k) as any,
  );
  return cta.isNotYetReleased ? null : cta.epNum;
}

/**
 * La pop-up s'ouvre. Ordinateur seulement : sur mobile tout part au doigt sur
 * « Regarder ». Episode : la liste si on l'a deja en memoire, sinon la
 * progression de cet appareil.
 */
export function ouvreLecture(info: any, pseudo: string | null | undefined, invite: boolean): void {
  const ep = episodeVise(info, pseudo, invite);
  if (ep) lanceLecture(info, ep);
}

/**
 * LE CLIC VIENT D'AVOIR LIEU, LA FICHE N'EST PAS ENCORE LA (14/12/2026). La carte
 * des lecteurs ne demande que l'id et l'episode : elle attendait pourtant toute
 * la fiche (0,2 a 0,8 s mesurees apres l'ouverture). Elle part avec, et la page du
 * lecteur aussi quand la carte en donne l'adresse. `ouvreLecture` reprend les
 * deux ; un episode mal devine ne coute qu'une reponse de bord. Ordinateur
 * seulement, comme le reste.
 */
export function devanceLecture(id: number, pseudo: string | null | undefined, invite: boolean): void {
  if ((navigator as any).connection?.saveData || window.matchMedia?.("(pointer: coarse)").matches) return;
  const liste = seedListStatus(id, pseudo, invite);
  const ep = liste ? Math.max(1, liste.progress + 1) : episodeLocal(id);
  void chargeDispo(id, ep, "sub").then((d) => {
    const server = d && [serveurAnticipe(id, null, d), ...d.ok].find((s) => d.sources?.[s]);
    const ce = server && sourceCarte(id, ep, server, "sub")?.clientExtract;
    if (ce?.type === "vidmoly" && ce.embedUrl) warmVidmolyClient(ce.embedUrl);
  });
}

/* ── AU SURVOL D'UN ANIME, AVANT LE CLIC (12/12/2026, accord de Luc) ───────
   La souris s'arrete sur une carte : on resout l'adresse du lecteur qu'on
   ouvrirait, et ses manifestes. Aucun morceau de video. Le clic reprend tout
   (requetes partagees) et n'a plus que la video a charger.
   Cout : une requete `source` par anime, donc bornee ; c'est la seule
   preparation du site qui pese sur le quota Vercel sans clic. */
export const SURVOL_MS = 250;
const SURVOL_MAX_PAR_PAGE = 10;
const SURVOL_DEJA_MS = 5 * 60_000;
const survoles = new Map<number, number>();
let survolPage = "";
let survolNb = 0;

export function survolActif(): boolean {
  try {
    return localStorage.getItem("aniscroll:survolSource") !== "0";
  } catch {
    return true;
  }
}

export async function devineLecture(info: any, pseudo: string | null | undefined, invite: boolean): Promise<void> {
  const ep = survolActif() ? episodeVise(info, pseudo, invite) : null;
  if (!ep || courante?.id === info.id || Date.now() - (survoles.get(info.id) || 0) < SURVOL_DEJA_MS) return;
  if (survolPage !== window.location.pathname) {
    survolPage = window.location.pathname;
    survolNb = 0;
  }
  if (survolNb >= SURVOL_MAX_PAR_PAGE) return;
  survolNb++;
  survoles.set(info.id, Date.now());
  const [server] = await candidatsDe(info, ep, chargeDispo(info.id, ep, "sub"));
  if (!server) return;
  const data = await resolveSource({ ...paramsDe(info, ep), server }, { priority: "low" });
  const ce = data?.clientExtract;
  if (ce?.type === "vidmoly" && ce.embedUrl) return warmVidmolyClient(ce.embedUrl); // page du lecteur et manifeste
  const flux = data?.streams?.[0] || data?.sources?.[0];
  if (!flux || ce) return;
  if (flux.native) return prechargeNatif(flux);
  const url = flux.directUrl ? playbackUrl(flux, data?.referer) : null; // jamais le Worker sur un survol
  if (url && /\.m3u8(\?|$)/i.test(flux.url)) prechargeManifeste(url);
}

const paramsDe = (info: any, episode: number) => ({
  aniId: info.id,
  episode,
  sub: "sub" as const,
  title: info?.title?.romaji || info?.title?.english || undefined,
  mediaMeta: { id: info.id, idMal: info.idMal, title: info.title, synonyms: info.synonyms, relations: info.relations },
});

/** La pop-up se ferme, peut-etre avant que la fiche ait ete montee. */
export function fermeLecture(id: number): void {
  window.setTimeout(() => {
    if (new RegExp(`/anime/(watch/)?${id}(?:[/?#]|$)`).test(window.location.pathname)) return;
    arreteLecture(id);
    clearPrefetchedSourcesFor(id);
    lacheVideoDe(id);
  }, 2500);
}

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
export async function candidatsDe(info: any, ep: number, dispoP: Promise<Dispo | null>): Promise<string[]> {
  const pinned = getAnimeServer(info.id);
  const order = getEffectiveLangOrder(info.id);
  /* Les hotes que l'instantane a prouves SANS source pour cet episode.
     Vide sur un instantane ancien (forme historique : un simple tableau
     de confirmes, donc `absent` absent) — on retombe alors sur le choix
     a l'aveugle, qui est correct, simplement moins econome. */
  /* `chargeDispo` : la requete que la page de lecture reprendra. Et ces
     absents ecartent AUSSI le lecteur retenu ou epingle (12/12/2026) : la
     page de lecture les ecarte, la fiche prechauffait donc un lecteur que
     personne n'ouvrirait. */
  const dispo = await dispoP;
  const morts = new Set<string>([...(dispo?.absent || []), ...echecsRecents(info.id, ep)]);
  /* La reserve ci-dessus (`ok` = connaissance partielle) valait pour les seuls
     verdicts de visiteurs. Avec la CARTE des copies (12/12/2026) on sait pour
     presque tous les lecteurs : un present passe devant un inconnu, comme dans
     la page de lecture. */
  const vivants = dispo?.carte ? new Set(presents(dispo)) : null;
  const liste: string[] = [];
  /* Un lecteur que ce navigateur ne sait pas lire n'en est pas un (15/12/2026) :
     anizone sans HLS natif (Firefox, Chrome d'avant sa mise a jour). La page de
     lecture cache son chip (lisibleIci) ; la fiche le prechauffait quand meme,
     et le lecteur reellement ouvert partait a froid. */
  const illisible = (id: string) => {
    const s = (SERVERS as any[]).find((x) => x.id === id);
    return !!s && (!lisibleIci(s) || estInterdit(id));
  };
  const ajoute = (id?: string | null) => {
    if (id && !liste.includes(id) && !morts.has(id) && !illisible(id)) liste.push(id);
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
  const sansVf = vfPermise(info) ? null : (["vf"] as const);
  if (order) {
    for (let i = 0; i < 3; i++) {
      /* Un seul appel, la ou il y en avait deux : le second n'etait qu'un
         repli pour la liste blanche epuisee, et il n'y a plus de liste
         blanche. Les morts rejoignent `failed`, comme les deja-choisis. */
      const regle = { failed: new Set([...liste, ...morts]), deprioriser: sansVf ? [...sansVf] : null, sansInterdits: true };
      const pick =
        (vivants?.size ? pickServerForLangs(order, { ...regle, confirmed: vivants }) : null) || pickServerForLangs(order, regle);
      if (!pick) break;
      ajoute(pick);
    }
  }
  // 3. Sans classement : le defaut, puis les plus rapides mesures. Inconnu de la
  //    carte, le defaut passe apres ceux qu'elle connait (meme regle qu'au 2).
  if (!vivants?.size || vivants.has(DEFAULT_SERVER_ID)) ajoute(DEFAULT_SERVER_ID);
  const groups = getServersByLang(serverPerfRank);
  const rapides = [...groups.multi, ...groups.vo, ...groups.vf].map((s: any) => s.id);
  /* Ceux que la carte connait d'abord (14/12/2026). Sans ordre de langues choisi
     (premiere visite), on attendait le « non » d'anizone puis de megaplay avec
     l'adresse d'un voir-anime deja en main : 2 s perdues (20646). */
  if (vivants) rapides.filter((id) => vivants.has(id)).forEach(ajoute);
  ajoute(DEFAULT_SERVER_ID);
  rapides.forEach(ajoute);
  /* Frembed est classe premier (CDN direct, ~100 ms) mais son catalogue
     ne compte que quelques centaines de fiches : hors de cette liste, le
     prechauffer c'est payer une resolution pour s'entendre dire non.
     Liste inconnue = on ne filtre pas. */
  return sansFrembed(liste, info.id).slice(0, 3);
}

/**
 * LE LECTEUR DE SECOURS, pret au moment du clic (12/12/2026) : la page d'embed
 * du candidat suivant, lue par le navigateur (aucune video, aucun appel chez
 * nous). Son jeton vaut une minute : c'est la fenetre ou un lecteur rate.
 */
export function prepareSecours(id: number, ep: number, sauf: string): void {
  if (courante?.id !== id || courante.ep !== ep) return;
  for (const s of courante.candidats) {
    if (s === sauf) continue;
    const ce = getPrefetchedSource(sourceKey(id, ep, s, "sub"))?.clientExtract;
    if (ce?.type === "vidmoly" && ce.embedUrl) return warmVidmolyClient(ce.embedUrl);
  }
}

/** `presse` : la souris est sur « Regarder ». On n'attend pas qu'un lecteur muet
    s'avoue vaincu pour preparer le suivant.
    `premier` : depuis la page de lecture, le lecteur qui joue ; il passe devant,
    et seuls ceux de sa langue le remplacent, s'il est MORT sur cet episode.
    Rend `true` si cet appel a lance la preparation. */
export function lanceLecture(info: any, resumeEp: number, { presse = false, premier = "" } = {}): boolean {
  const at = getResumeTime(info.id, resumeEp);
  if (
    courante?.id === info.id &&
    courante?.ep === resumeEp &&
    Math.abs(courante!.at - at) < 0.5 &&
    Date.now() - courante!.quand < VALIDE_MS
  )
    return false;
  suisPosition();
  courante?.ac.abort();
  // Les verdicts sont par anime : ceux d'un autre episode faussaient celui-ci.
  if (!premier && courante?.id === info.id) oubliePari(info.id);
  const ac = new AbortController();
  const moi: Lecture = { id: info.id, ep: resumeEp, at, refais: () => void lanceLecture(info, resumeEp, { presse, premier }), quand: Date.now(), ac, cible: Promise.resolve(DEFAULT_SERVER_ID), candidats: [] };
  courante = moi;

  const params = paramsDe(info, resumeEp);
  const dispoP = chargeDispo(info.id, resumeEp, "sub");
  preconnecteCdnVus(); // CDN ansembed/vidmoly deja vus : ~180 ms de connexion d'avance

  /* La disponibilite et la source ENSEMBLE quand un lecteur a deja joue cet
     anime : il a toutes les chances d'etre le bon, et `warmChain` reprendra
     cette requete (elle est partagee). */
  /* Sinon le lecteur que la page prendrait sans ambiguite (12/12/2026) : la
     source n'attend plus disponibilite puis catalogue VF. Jamais un lecteur VF
     pour une serie qui n'en a pas. */
  let connu = premier || getAnimeServer(info.id) || getAnimeHost(info.id);
  if (!connu) {
    const pari = serveurAnticipe(info.id, null, dispoConnue(info.id, resumeEp, "sub"));
    if (pari && (vfPermise(info) || !getServersByLang().vf.some((x: any) => x.id === pari))) connu = pari;
  }
  /* La carte d'abord, 150 ms au plus : elle porte le plus souvent la source, et
     l'appel a /source n'a plus lieu d'etre. */
  const choisi = connu;
  if (choisi && sansFrembed([choisi], info.id).length)
    void Promise.race([dispoP, sleep(150)]).then((d) => {
      const la = d ? presents(d as Dispo) : [];
      if (ac.signal.aborted || (d as Dispo | null | void)?.absent?.includes(choisi)) return;
      // Un lecteur par defaut que la carte ne connait pas, quand elle en connait : pas d'appel.
      if (choisi !== DEFAULT_SERVER_ID || !la.length || la.includes(choisi))
        void resolveSource({ ...params, server: choisi }, { priority: "high" });
    });

  const candidatsP = candidatsDe(info, resumeEp, dispoP).then(async (c) => {
    if (!premier) return c;
    const langue = (s: string) => (SERVERS as any[]).find((x) => x.id === s)?.lang;
    const absent = (await dispoP)?.absent.includes(premier);
    return [...(absent ? [] : [premier]), ...c.filter((s) => s !== premier && langue(s) === langue(premier))].slice(0, 3);
  });
  moi.cible = candidatsP.then((c) => c[0] || DEFAULT_SERVER_ID);
  void candidatsP.then((candidats) => {
    if (ac.signal.aborted) return;
    /* Le premier candidat n'est qu'un PARI tant que rien ne l'a prouve —
       il sert au clic tres rapide, pas de certitude. Le verdict vient de
       `onPlanned` (flux prouve jouable) et de `onFailed` (prouve mort), et
       c'est lui que la page de lecture suit. Publier le pari comme un
       verdict etait le defaut signale : dix secondes sur la page info,
       clic, frembed demarre et echoue alors qu'on avait de quoi savoir. */
    if (!premier) setPlannedServer(info.id, candidats[0] || DEFAULT_SERVER_ID);
    const morts = new Set<string>();
    moi.candidats = candidats;
    const sur = presents(dispoConnue(info.id, resumeEp, "sub")).includes(candidats[0]);
    void warmChain(
      candidats,
      params,
      {
        signal: ac.signal,
        // Un lecteur que personne n'a vu marcher n'a pas droit a 2,5 s d'attente.
        /* Fiche qui se charge, lecteur annonce present : on garde 2,5 s. A 1 s la
           page elle-meme le retardait, et anizone etait prepare en double (3 a
           6 Mo, 19/12/2026). */
        douteMs: premier ? undefined : chauffe5() ? (presse || !sur ? DOUTE_MS : undefined) : presse ? 600 : sur ? undefined : 900,
        /* Le segment ENTIER du lecteur retenu, des la fiche, sur
           ordinateur seulement (decision de Luc, 10/12/2026) : mobile et
           economie de donnees le prennent a l'intention (warmWatchPath).
           Il est servi au lecteur depuis la memoire : la video est prete
           au clic, en qualite maximale. */
        plein: !(navigator as any).connection?.saveData && !window.matchMedia?.("(pointer: coarse)").matches,
        onPlanned: (srv) => {
          if (ac.signal.aborted) return;
          /* D'un episode a l'autre on garde son lecteur : un autre ne le
             remplace que s'il est mort, pas s'il est lent. */
          if (premier && srv !== premier && candidats[0] === premier && !morts.has(premier)) return;
          if (!premier) setVerifiedServer(info.id, srv);
          moi.cible = Promise.resolve(srv);
          if (moi.prouve === srv) return;
          moi.prouve = srv;
          ecoutes.forEach((f) => f());
        },
        onFailed: (srv) => {
          morts.add(srv);
          if (!ac.signal.aborted && !premier) markPlannedFailed(info.id, srv);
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
    ).finally(() => (moi.finie = true));
  });
  return true;
}
