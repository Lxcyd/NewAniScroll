/**
 * LA PAGE DE LECTURE AFFICHEE A L'INSTANT, D'OU QU'ON VIENNE (11/12/2026, Luc).
 *
 * Seul « Regarder » de la fiche remettait les props au routeur avant le clic
 * (lib/anime/watchCta.ts, handWatchProps). Toutes les autres entrees — liste
 * d'episodes de la fiche, « Continuer » de l'accueil, profil, episode suivant
 * dans la page de lecture — attendaient getServerSideProps, barre et squelette
 * compris. Luc : « charger la page instant puis le plus vite possible la video ;
 * comme sur le profil, meme si on n'a pas tout on affiche la page ».
 *
 * Next emet `routeChangeStart` AVANT de lire son cache de donnees
 * (router.js, change() → getRouteInfo → fetchNextData). On y depose des props
 * construites ici :
 *  - `info` = l'info COMPLETE deja en memoire (fiche visitee, page de lecture
 *    precedente), jamais un apercu partiel : la page ne recharge pas une info
 *    qui a deja un id ;
 *  - sinon `info: null` — la page la charge elle-meme (`getPrefetchedInfo` puis
 *    `GET /api/v2/media/<id>`, chemin qui existait pour les arrivees froides).
 * Les deux cas que le serveur refuse restent gardes : un episode pas encore
 * sorti (jamais depose quand l'info le dit) et un titre retire (l'API media
 * repond 410, la page redirige comme le faisait le serveur).
 */
import { contreSaLangue } from "@/lib/prefs/animeLangPref";
import Router from "next/router";
import { handWatchToRouter } from "@/lib/navigation/warmAnimeData";
import { unairedTtl, watchPageProps, watchQueryOf } from "@/lib/watch/watchProps";
import { getPrefetchedInfo, setPrefetchedInfo } from "@/lib/watch/infoPrefetch";

/* Le temps de la navigation qui suit : le routeur prend l'entree tout de suite. */
const HOLD_MS = 10_000;

function infoConnue(id: number): any | null {
  const a = getPrefetchedInfo(id);
  return a?.id && a.title && a.coverImage ? a : null;
}

export function deposeLecture(url: string): void {
  if (typeof window === "undefined") return;
  const href = url.replace(/^\/fr\//, "/en/");
  const query = watchQueryOf(href);
  if (!query) return;
  const id = Number(query.info[0]);
  if (!Number.isFinite(id) || id <= 0 || !query.num) return;
  const info = infoConnue(id);
  if (info && unairedTtl(info, query.num) != null) return; // la 404 reste au serveur
  const props = watchPageProps(query, info ? { ...info, mediaListEntry: null } : null);
  handWatchToRouter(href, props, HOLD_MS);
}

/** A installer une fois, sur l'instance reelle du routeur (`Router.router`). */
export function installWatchInstant(router: any): void {
  if (typeof window === "undefined" || !router?.events || router.__asWatchInstant) return;
  router.__asWatchInstant = true;
  router.events.on("routeChangeStart", (url: string, opts?: { shallow?: boolean }) => {
    if (opts?.shallow) return;
    try {
      deposeLecture(url);
    } catch {
      /* rien de depose : le chemin normal (getServerSideProps) */
    }
  });
}

/* ── LA VIDEO, A L'INTENTION SUR UN LIEN DE LECTURE (11/12/2026, refait le
   19/12/2026) ──────────────────────────────────────────────────────────────
   UNE regle pour tout le site : un lien `/anime/watch/…`, ou un element
   `data-lecture="<meme adresse>"` (les boutons qui font `router.push` : episode
   suivant des cartes, saisons, defilement). Souris posee 80 ms, ou appui : la
   chaine de la fiche part (lib/watch/lanceLecture), lecteurs de repli compris,
   jusqu'a la video cachee. Souris partie sans clic : tout s'arrete apres 1,5 s,
   ou des le survol suivant. Telephone : a l'appui seulement.

   QUOTAS. La carte des lecteurs est une reponse de bord ; `/source` ne part que
   si elle n'a pas l'adresse. Sans clic, une page ne depense pas plus que
   CARTES_MAX_PAGE cartes et PAYANTS_MAX_PAGE preparations sans adresse. */
const INTENTION_MS = 80;
const INTENTION_AVANT_MS = 150;
const ABANDON_MS = 1500;
const CARTES_MAX_PAGE = 40;
const PAYANTS_MAX_PAGE = 10;
const DEJA_MS = 5 * 60_000;
const deja = new Map<string, number>();

/** `appui` : le clic est sur, plus de plafond. `mort` : la souris est partie. */
type Intention = { href: string; appui: boolean; mort: boolean; a: number; plafond?: boolean; defaire?: () => void };

let page = "";
let cartes = 0;
let payants = 0;

const modules = () =>
  Promise.all([
    import("@/lib/watch/playerCode"),
    import("@/lib/watch/sourcePrefetch"),
    import("@/lib/watch/earlySource"),
    import("@/lib/watch/dispo"),
    import("@/lib/watch/premiereImage"),
    import("@/lib/watch/progress"),
    import("@/lib/watch/lanceLecture"),
    import("@/lib/watch/streamUrl"),
  ]);

/** Le code de la page de lecture elle-meme (aucune fonction : `prefetch` ne tire
    que le JS d'une page a getServerSideProps). Sans lui, un fichier lent depasse
    l'attente de Next (3,8 s), qui RECHARGE toute la page : la video preparee
    etait perdue (19/12/2026, depart depuis l'accueil). */
function codeDeLaPage(href: string): void {
  void Router.prefetch(href.replace(/^\/fr\//, "/en/")).catch(() => {});
}

async function chauffeLien(moi: Intention): Promise<void> {
  const { href } = moi;
  const query = watchQueryOf(href.replace(/^\/fr\//, "/en/"));
  const id = Number(query?.info[0]);
  const ep = parseInt(String(query?.num), 10);
  if (!query || !Number.isFinite(id) || id <= 0 || !(ep > 0)) return;
  if ((navigator as any).connection?.saveData) return;
  const sub: "sub" | "dub" = query.dub ? "dub" : "sub"; // comme la page (`dub ? …`)
  // L'episode deja ouvert : rien a preparer.
  if (estOuvert(id, ep)) return;
  const k = `${id}:${ep}:${sub}`;
  const age = Date.now() - (deja.get(k) || 0);
  if (age < 5000) return;
  if (page !== window.location.pathname) {
    page = window.location.pathname;
    cartes = payants = 0;
  }
  if (!moi.appui && cartes >= CARTES_MAX_PAGE) return void (moi.plafond = true);
  cartes++;
  deja.set(k, Date.now());
  const [{ preloadPlayerCode }, sp, { serveurAnticipe }, { chargeDispo }, { premiereImage }, { getResumeTime }, ll, { preconnecteCdnVus, preconnecteLecteur }] =
    await modules();
  if (moi.mort) return void deja.delete(k);
  preloadPlayerCode();
  codeDeLaPage(href);
  preconnecteCdnVus();
  const connue = infoConnue(id);
  if (connue && unairedTtl(connue, ep) != null) return;
  /* L'info complete (fiche commune, une requete de bord) : la page de lecture
     s'ouvre avec, au lieu de `info: null` (accueil, profil ; 12/12/2026). On ne
     l'attend plus pour la video : la chaine n'a besoin que de l'id. */
  if (!connue)
    void import("@/lib/fiche/store")
      .then(({ loadFiche }) => loadFiche(id, 1, false, undefined, false))
      .then((p) => p?.info?.id && setPrefetchedInfo(id, p.info))
      .catch(() => {});
  const force = new URLSearchParams(href.split("?")[1] || "").get("server");
  const surSaLecture = new RegExp(`/anime/watch/${id}(?:[/?#]|$)`).test(window.location.pathname);
  /* Depuis la page de lecture de ce titre, le lecteur qui joue passe devant. */
  const premier = surSaLecture ? ll.lecteurActif(id) : "";
  const anticipeSans = force || premier || sp.getPlannedServer(id) || serveurAnticipe(id, null, null);
  if (anticipeSans) preconnecteLecteur(anticipeSans);
  /* L'instantane de disponibilite de l'episode : la page le reprendra pour
     choisir son lecteur, et il porte souvent l'adresse. */
  const dispo = await Promise.race([
    chargeDispo(id, ep, sub),
    new Promise<null>((r) => setTimeout(() => r(null), 400)),
  ]);
  if (moi.mort) return void deja.delete(k);
  const permis = (s: string) => (s && !dispo?.absent.includes(s) ? s : "");
  const connus = dispo?.carte ? [...dispo.ok, ...(dispo.probable || [])] : null;
  const prevu = contreSaLangue(id, sp.getPlannedServer(id), connus) ? "" : sp.getPlannedServer(id);
  const srv = force || permis(premier) || permis(prevu) || serveurAnticipe(id, null, dispo);
  const adresse = srv ? sp.getPrefetchedSource(sp.sourceKey(id, ep, srv, sub)) : null;
  if (!adresse && !moi.appui && ++payants > PAYANTS_MAX_PAGE) {
    moi.plafond = true;
    return void deja.delete(k);
  }
  // Deja fait, et l'image de la reprise ACTUELLE est toujours la.
  if (srv && age < DEJA_MS && premiereImage(sp.sourceKey(id, ep, srv, sub), getResumeTime(id, ep))) return;

  const ordinateur = !window.matchMedia?.("(pointer: coarse)").matches;
  if (ordinateur && sub === "sub" && !force) {
    const lance = ll.lanceLecture(infoConnue(id) || { id }, ep, { presse: true, premier });
    if (lance) {
      moi.defaire = () => {
        deja.delete(k);
        ll.abandonneLecture(id, ep);
        window.dispatchEvent(new CustomEvent("aniscroll:chauffe-lachee"));
      };
      return;
    }
    // La fiche l'a deja prepare : ses jetons (une minute) et sa video a jour.
    if (srv) {
      ll.prepareSecours(id, ep, srv);
      void sp.chaufferPourClic(id, ep, sub, srv);
    }
    return;
  }
  if (!srv) return;
  if (adresse && !adresse.carte) return void sp.chaufferPourClic(id, ep, sub, srv);
  const info = getPrefetchedInfo(id);
  const titre = info?.title?.romaji || info?.title?.english || undefined;
  void sp.warmChain([srv], { aniId: id, episode: ep, sub, title: titre }, { max: 1, plein: true });
}

/** Cet episode est celui de la page de lecture ouverte. */
function estOuvert(id: number, ep: number): boolean {
  return (
    new RegExp(`/anime/watch/${id}(?:[/?#]|$)`).test(window.location.pathname) &&
    parseInt(new URLSearchParams(window.location.search).get("num") || "", 10) === ep
  );
}

function lienLecture(t: EventTarget | null): HTMLElement | null {
  const a = (t as Element | null)?.closest?.('a[href*="/anime/watch/"], [data-lecture]') as HTMLElement | null;
  return a && (a as HTMLAnchorElement).target !== "_blank" ? a : null;
}
const adresseDe = (a: Element) => a.getAttribute("data-lecture") || a.getAttribute("href") || "";

/* ── L'ACCUEIL AU REPOS (12/12/2026) : quel lecteur a ces episodes ? ───────
   Les quatre premiers liens de lecture (le heros, « Continuer ») : leur carte,
   une reponse de bord de quelques Ko, aucune video. Au survol, l'extraction
   part sans attendre de savoir lequel ouvrir. */
const CARTES_MAX = 4;
const CARTES_REPOS_MS = 2500;

async function chargeCartesAccueil(): Promise<void> {
  if (!/^\/(en|fr)?\/?$/.test(window.location.pathname) || (navigator as any).connection?.saveData) return;
  const { chargeDispo } = await import("@/lib/watch/dispo");
  const vus = new Set<string>();
  for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/anime/watch/"]'))) {
    const q = watchQueryOf((a.getAttribute("href") || "").replace(/^\/fr\//, "/en/"));
    const id = Number(q?.info[0]);
    const ep = parseInt(String(q?.num), 10);
    const sub = q?.dub ? "dub" : "sub";
    if (!(id > 0) || !(ep > 0) || vus.has(`${id}:${ep}:${sub}`)) continue;
    vus.add(`${id}:${ep}:${sub}`);
    void chargeDispo(id, ep, sub);
    if (vus.size >= CARTES_MAX) return;
  }
}

/** Ecouteurs delegues sur le document ; renvoie leur nettoyage. */
export function installWatchIntent(): () => void {
  let timer: number | null = null;
  let abandon: number | null = null;
  let courant: Element | null = null;
  let intention: Intention | null = null;
  const sansAbandon = () => {
    if (abandon != null) window.clearTimeout(abandon);
    abandon = null;
  };
  const stop = () => {
    if (timer != null) window.clearTimeout(timer);
    timer = null;
    courant = null;
  };
  const actif = (() => {
    try {
      return localStorage.getItem("aniscroll:chauffe5") !== "0";
    } catch {
      return true;
    }
  })();
  const lache = () => {
    sansAbandon();
    const i = intention;
    intention = null;
    if (!i || i.appui || !actif) return;
    i.mort = true;
    i.defaire?.();
  };
  const lance = (href: string, appui: boolean) => {
    if (intention?.href === href) {
      if (appui) intention.appui = true;
      /* Le clic refait ce que le plafond avait refuse, et rafraichit un survol
         ancien (le jeton d'un embed vaut une minute). */
      if (!appui || (!intention.plafond && Date.now() - intention.a < 40_000)) return;
    } else lache();
    const i: Intention = { href, appui, mort: false, a: Date.now() };
    intention = i;
    void chauffeLien(i).catch(() => {});
  };
  /* Un lien qui GLISSE sous la souris immobile (la liste d'episodes defile apres
     un clic, une page arrive) n'est pas une intention : il volait le debit a la
     video qu'on venait de demander (19/12/2026). Il attend que la main bouge. */
  let x = -1;
  let y = -1;
  let glisse = false;
  const bouge = (e: PointerEvent) => {
    const oui = e.clientX !== x || e.clientY !== y;
    x = e.clientX;
    y = e.clientY;
    return oui;
  };
  const onMove = (e: PointerEvent) => {
    if (!bouge(e) || !glisse) return;
    glisse = false;
    arme(e);
  };
  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    glisse = !bouge(e);
    if (!glisse) arme(e);
  };
  const arme = (e: PointerEvent) => {
    const a = lienLecture(e.target);
    if (!a || a === courant) return;
    stop();
    courant = a;
    const href = adresseDe(a);
    if (intention?.href === href) return sansAbandon(); // revenue a temps
    if (actif) void import("@/lib/watch/streamUrl").then((m) => m.preconnecteLecteur()).catch(() => {});
    timer = window.setTimeout(() => lance(href, false), actif ? INTENTION_MS : INTENTION_AVANT_MS);
  };
  const onOut = (e: PointerEvent) => {
    if (!courant) return;
    const to = e.relatedTarget as Node | null;
    if (to && courant.contains(to)) return;
    stop();
    sansAbandon();
    if (intention && !intention.appui) abandon = window.setTimeout(lache, ABANDON_MS);
  };
  const onDown = (e: PointerEvent) => {
    const a = lienLecture(e.target);
    if (!a || e.button > 1) return;
    sansAbandon();
    lance(adresseDe(a), true);
  };
  /* On part (souris, clavier, `router.push`) : ce qui est pret sert peut-etre a
     la page qui arrive, plus rien a defaire. */
  const part = () => {
    sansAbandon();
    intention = null;
  };
  Router.events.on("routeChangeStart", part);
  const repos = window.setTimeout(() => {
    void chargeCartesAccueil().catch(() => {});
    /* Le code de la preparation et du lecteur, au repos, la ou un lien de lecture
       est a l'ecran : au premier survol ces fichiers passaient avant la video. */
    if (!actif || (navigator as any).connection?.saveData || window.matchMedia?.("(pointer: coarse)").matches) return;
    const lien = document.querySelector('a[href*="/anime/watch/"], [data-lecture]');
    if (!lien) return;
    const go = () => {
      codeDeLaPage(adresseDe(lien));
      void modules().then(([{ preloadPlayerCode }]) => preloadPlayerCode()).catch(() => {});
    };
    if ("requestIdleCallback" in window) window.requestIdleCallback(go, { timeout: 5000 });
    else go();
  }, CARTES_REPOS_MS);
  document.addEventListener("pointerover", onOver, { passive: true });
  document.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerout", onOut, { passive: true });
  document.addEventListener("pointerdown", onDown, { passive: true });
  return () => {
    stop();
    sansAbandon();
    window.clearTimeout(repos);
    Router.events.off("routeChangeStart", part);
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerout", onOut);
    document.removeEventListener("pointerdown", onDown);
  };
}
