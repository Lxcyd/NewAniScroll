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

/* ── LA VIDEO, A L'INTENTION SUR UN LIEN DE LECTURE (11/12/2026) ──────────
   Survol de 150 ms (souris) ou appui (tactile) sur un lien `/anime/watch/…`
   d'un titre dont un lecteur est deja RETENU (la fiche l'a choisi par l'ordre
   habituel et `ep_hosts`, ou la page de lecture l'a joue) : on resout ce seul
   lecteur pour CET episode, manifestes et premier segment compris (suivi au
   fil de l'eau par le lecteur). Une resolution par episode et par 5 min, que
   le clic aurait de toute facon demandee. Sans lecteur retenu (accueil,
   profil sans fiche visitee) : rien, la page de lecture choisit elle-meme. */
const INTENTION_MS = 150;
/** Un bouton « Regarder » (`data-regarder`) : on ne passe pas dessus par hasard. */
const REGARDER_MS = 80;
const DEJA_MS = 5 * 60_000;
const deja = new Map<string, number>();

async function chauffeLien(href: string): Promise<void> {
  const query = watchQueryOf(href.replace(/^\/fr\//, "/en/"));
  const id = Number(query?.info[0]);
  const ep = parseInt(String(query?.num), 10);
  if (!query || !Number.isFinite(id) || id <= 0 || !(ep > 0)) return;
  if ((navigator as any).connection?.saveData) return;
  const sub: "sub" | "dub" = query.dub ? "dub" : "sub"; // comme la page (`dub ? …`)
  const k = `${id}:${ep}:${sub}`;
  const age = Date.now() - (deja.get(k) || 0);
  if (age < 5000) return;
  const [{ preloadPlayerCode }, sp, { serveurAnticipe }, { chargeDispo }, { premiereImage }, { getResumeTime }] = await Promise.all([
    import("@/lib/watch/playerCode"),
    import("@/lib/watch/sourcePrefetch"),
    import("@/lib/watch/earlySource"),
    import("@/lib/watch/dispo"),
    import("@/lib/watch/premiereImage"),
    import("@/lib/watch/progress"),
  ]);
  preloadPlayerCode();
  void import("@/lib/watch/streamUrl").then((m) => m.preconnecteCdnVus());
  /* L'info complete (fiche commune, une requete de bord) : la page de lecture
     s'ouvre avec, au lieu de `info: null` (accueil, profil ; 12/12/2026). */
  const connue = infoConnue(id);
  const infoP: Promise<any | null> = connue
    ? Promise.resolve(connue)
    : import("@/lib/fiche/store")
        .then(({ loadFiche }) => loadFiche(id, 1, false, undefined, false))
        .then((p) => {
          if (p?.info?.id) setPrefetchedInfo(id, p.info);
          return p?.info ?? null;
        })
        .catch(() => null);
  /* L'instantane de disponibilite de l'episode (12/12/2026) : la page le
     reprendra pour choisir son lecteur, et il ecarte ici un lecteur connu
     absent. Servi par le bord ; on ne l'attend pas plus de 400 ms. */
  const dispo = await Promise.race([
    chargeDispo(id, ep, sub),
    new Promise<null>((r) => setTimeout(() => r(null), 400)),
  ]);
  const prevu = sp.getPlannedServer(id);
  /* Sans lecteur retenu par une fiche : celui que la page prendra sans
     ambiguite (meme regle que le script du <head>, 11/12/2026). */
  const retenu = prevu && !dispo?.absent.includes(prevu) ? prevu : "";
  const anticipe = serveurAnticipe(id, new URLSearchParams(href.split("?")[1] || "").get("server"), dispo);
  /* Depuis la page de lecture de ce titre, le lecteur qui joue passe avant le
     pari de la fiche : on a pu en changer depuis (12/12/2026). */
  const surSaLecture = new RegExp(`/anime/watch/${id}(?:[/?#]|$)`).test(window.location.pathname);
  const srv = surSaLecture ? anticipe || retenu : retenu || anticipe;
  // Deja fait, et l'image de la reprise ACTUELLE est toujours la.
  if (srv && age < DEJA_MS && premiereImage(sp.sourceKey(id, ep, srv, sub), getResumeTime(id, ep))) return;
  deja.set(k, Date.now());
  if (srv && sub === "sub") void import("@/lib/watch/lanceLecture").then((m) => m.prepareSecours(id, ep, srv));
  /* Une source venue de la carte (lib/watch/dispo.ts) n'a pas ete essayee : sans
     fiche passee par la, c'est la chaine complete qui la prouve. */
  const prete = srv ? sp.getPrefetchedSource(sp.sourceKey(id, ep, srv, sub)) : null;
  if (prete && (!prete.carte || retenu || surSaLecture)) return void sp.chaufferPourClic(id, ep, sub, srv);
  /* D'ailleurs que de la page de lecture (accueil, « Continuer », profil) : la
     chaine complete de la fiche (12/12/2026). Un lecteur qui refuse laisse la
     place au suivant ICI, et la page sait lequel ouvrir. Le pari part tout de
     suite ; l'info, le temps d'une requete de bord. Ordinateur seulement. */
  if (sub === "sub" && !surSaLecture && !/[?&]server=/.test(href) && !window.matchMedia?.("(pointer: coarse)").matches) {
    if (srv) void sp.resolveSource({ aniId: id, episode: ep, server: srv, sub }, { priority: "high" });
    const [fiche, m] = await Promise.all([infoP, import("@/lib/watch/lanceLecture")]);
    if (fiche && unairedTtl(fiche, ep) == null) return m.lanceLecture(fiche, ep, { presse: true });
  }
  if (!srv) return;
  const info = getPrefetchedInfo(id);
  const titre = info?.title?.romaji || info?.title?.english || undefined;
  void sp.warmChain([srv], { aniId: id, episode: ep, sub, title: titre }, { max: 1, plein: true });
}

function lienLecture(t: EventTarget | null): HTMLAnchorElement | null {
  const a = (t as Element | null)?.closest?.('a[href*="/anime/watch/"]') as HTMLAnchorElement | null;
  return a && a.target !== "_blank" ? a : null;
}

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
  let courant: Element | null = null;
  const stop = () => {
    if (timer != null) window.clearTimeout(timer);
    timer = null;
    courant = null;
  };
  const href = (a: HTMLAnchorElement) => a.getAttribute("href") || "";
  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const a = lienLecture(e.target);
    if (!a || a === courant) return;
    stop();
    courant = a;
    timer = window.setTimeout(() => void chauffeLien(href(a)).catch(() => {}), a.hasAttribute("data-regarder") ? REGARDER_MS : INTENTION_MS);
  };
  const onOut = (e: PointerEvent) => {
    if (!courant) return;
    const to = e.relatedTarget as Node | null;
    if (to && courant.contains(to)) return;
    stop();
  };
  const onDown = (e: PointerEvent) => {
    const a = lienLecture(e.target);
    if (a) void chauffeLien(href(a)).catch(() => {});
  };
  const repos = window.setTimeout(() => void chargeCartesAccueil().catch(() => {}), CARTES_REPOS_MS);
  document.addEventListener("pointerover", onOver, { passive: true });
  document.addEventListener("pointerout", onOut, { passive: true });
  document.addEventListener("pointerdown", onDown, { passive: true });
  return () => {
    stop();
    window.clearTimeout(repos);
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("pointerout", onOut);
    document.removeEventListener("pointerdown", onDown);
  };
}
