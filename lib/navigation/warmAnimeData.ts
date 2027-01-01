/**
 * Prechauffe les donnees d'une page `getServerSideProps` AVANT le clic.
 *
 * Le routeur pages de Next ne precharge jamais les donnees d'une page
 * `getServerSideProps` (`router.prefetch` ne tire que son JS). Un clic attend
 * donc toujours `/_next/data/<build>/…json`. On le demande plus tot, et on remet
 * la reponse au routeur (cf. handToRouter) : le clic ne fait alors plus aucun
 * aller-retour.
 *
 * Trois familles de pages en profitent :
 *
 *  - LA FICHE ANIME, quand un survol devient une INTENTION : 150 ms immobile sur
 *    la carte (un balayage de carrousel ne declenche rien), ou `pointerdown`
 *    (tactile, et souris juste avant le clic). Un survol volontaire sur un titre
 *    froid = une invocation, d'ou le seuil ;
 *  - LE PROFIL DU COMPTE CONNECTE, des l'ouverture du site (cf. warmOwnProfile),
 *    et a nouveau au survol de son lien si la copie a expire. C'est la page la
 *    plus lente du site (liste AniList entiere, plusieurs secondes sur un MISS) ;
 *  - LES PAGES DU MENU rendues par le serveur (accueil, planning, recherche), au
 *    survol ou a l'appui de leur lien.
 *
 * Rien en mode economie de donnees. La fiche seulement quand la carte mene a la
 * FICHE (preference de clic par defaut) : la page de lecture porte un `?id=` qui
 * entre en collision avec ses parametres de route, son URL de donnees n'est pas
 * reconstructible a coup sur.
 */
import { PREVIEW_ATTR } from "@/lib/preview/anchor";
import { getClickTarget } from "@/lib/prefs/clickTarget";
import { propsAccueil } from "@/lib/home/homeStore";
import { chargeCopie, copieEnMemoire, gardeCopie, publieFrais, tourCopie, type Qui } from "@/lib/profile/copieProfil";

const HOVER_INTENT_MS = 150;

/* Combien de temps une reponse prechauffee attend le clic. Au-dela, on la
   rend : la page serait servie telle qu'elle etait au prechauffage. La fiche
   suit le max-age du SSR ; le profil, la fraicheur de sa liste cote serveur
   (FRAIS_MS de pages/en/profile/[user].tsx) — le clic n'y verrait rien de plus
   ancien que ce que le serveur aurait lui-meme servi. */
const ANIME_HOLD_MS = 60_000;
const PROFILE_HOLD_MS = 5 * 60_000;

/** Les requetes en vol, par URL de donnees : jamais deux fois la meme. */
const inflight = new Set<string>();

/* La condition `has` du rewrite mobile de next.config.js, a l'identique. */
const MOBILE_UA =
  /^.*(Android|android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini).*$/;

/**
 * L'URL de donnees que le routeur demandera pour cette page.
 *
 * Meme calcul que lui (router.js → pageLoader.getDataHref, `skipInterpolation`,
 * la query de la route serialisee par URLSearchParams) : c'est la seule facon de
 * garantir la meme URL, donc la meme entree de cache.
 */
function dataHref(route: string, query: string, asPath: string): string | null {
  const w = window as any;
  const buildId: string | undefined = w.__NEXT_DATA__?.buildId;
  if (!buildId) return null;
  const search = query ? `?${query}` : "";
  const loader = w.next?.router?.pageLoader;
  if (loader?.getDataHref) {
    try {
      return loader.getDataHref({
        href: `${route}${search}`,
        asPath,
        skipInterpolation: true,
      });
    } catch {
      /* repli ci-dessous */
    }
  }
  return `/_next/data/${buildId}${asPath}.json${search}`;
}

function routerCache(): Record<string, unknown> | null {
  const sdc = (window as any).next?.router?.sdc;
  return sdc && typeof sdc === "object" ? sdc : null;
}

function isHeld(href: string): boolean {
  const sdc = routerCache();
  return !!sdc && sdc[new URL(href, window.location.href).href] !== undefined;
}

function warm(href: string, holdMs: number, recu?: (r: Response, text: string) => void): void {
  if ((navigator as any).connection?.saveData) return;
  if (inflight.has(href) || isHeld(href)) return;
  inflight.add(href);
  // Memes options que fetchRetry() de Next : credentials + x-nextjs-data.
  fetch(href, {
    credentials: "same-origin",
    headers: { "x-nextjs-data": "1" },
  })
    .then(async (r) => {
      if (!r.ok) return r.body?.cancel?.(); // un 5xx ne bloque pas un nouvel essai
      const text = await r.text();
      if (recu) recu(r, text);
      else handToRouter(href, r, text, holdMs);
    })
    .catch(() => {})
    .finally(() => inflight.delete(href));
}

/** L'URL de donnees de la fiche `id`, celle que le routeur demandera. Sur
    mobile, le rewrite UA de next.config.js ajoute `__m=1` AVANT les
    parametres de route (resolve-rewrites, puis le matcher de route) : meme
    ordre ici, sinon on viserait une autre entree de cache. */
export function animeDataHref(id: number): string | null {
  const q = MOBILE_UA.test(navigator.userAgent) ? `__m=1&id=${id}` : `id=${id}`;
  return dataHref("/en/anime/[...id]", q, `/en/anime/${id}`);
}

export function warmAnimeData(id: number): void {
  if (!Number.isFinite(id) || id <= 0) return;
  if (getClickTarget() !== "info") return;
  if (currentAnimeId() === id) return;
  const href = animeDataHref(id);
  if (href) warm(href, ANIME_HOLD_MS);
}

/**
 * LA FICHE PRECHARGEE, DONNEE AU ROUTEUR (04/12/2026, lib/fiche/store.ts).
 *
 * `/api/v2/fiche/<id>` rend les props EXACTES de la page : on les depose dans
 * `router.sdc` sous la forme d'une reponse `/_next/data`, pour qu'une vraie
 * navigation vers la fiche (lien suivi hors pop-up, Retour depuis une autre
 * page) parte sans aucune requete. Le routeur ne lit de la reponse que son
 * texte, son JSON et quelques en-tetes facultatifs (router.js, fetchNextData).
 */
export function handFicheToRouter(id: number, pageProps: unknown, holdMs: number): void {
  const href = animeDataHref(id);
  if (!href) return;
  const json = { pageProps, __N_SSP: true };
  const text = JSON.stringify(json);
  const response = new Response(text, { status: 200, headers: { "content-type": "application/json" } });
  // L'objet lui-même, pas une seconde copie re-parsée du texte (FICHE-POIDS-PLAN §B).
  handToRouter(href, response, text, holdMs, json);
}

/**
 * LA PAGE DE LECTURE, DONNEE AU ROUTEUR (10/12/2026).
 *
 * `href` est le lien « Regarder » de la fiche (`/en/anime/watch/<id>/<slug>?id=…&num=…`)
 * et `pageProps` les props que getServerSideProps rendrait, calculees par la
 * fiche a partir de ce qu'elle a deja (lib/watch/watchProps.ts). L'URL de
 * donnees suit le routeur a la lettre (router.js, change()) : la query du lien
 * D'ABORD, puis les parametres de route (`info`, un par segment). Si elle ne
 * correspondait pas, le clic referait simplement la requete : rien de casse.
 */
export function handWatchToRouter(href: string, pageProps: unknown, holdMs: number): boolean {
  const [path, search = ""] = href.split("#")[0].split("?");
  const m = path.match(/^\/en\/anime\/watch\/(.+)$/);
  if (!m) return false;
  const q = new URLSearchParams(search);
  for (const seg of m[1].split("/")) q.append("info", decodeURIComponent(seg));
  const dh = dataHref("/en/anime/watch/[...info]", q.toString(), path);
  if (!dh || isHeld(dh)) return !!dh;
  const json = { pageProps, __N_SSP: true };
  const text = JSON.stringify(json);
  const response = new Response(text, { status: 200, headers: { "content-type": "application/json" } });
  handToRouter(dh, response, text, holdMs, json);
  return true;
}

/**
 * Le profil a `path` (`/en/profile/<pseudo>-<tag>`, tel que profileHref le
 * construit). Sans effet sur tout autre chemin, et depuis le profil lui-meme.
 */
export function warmProfileData(path: string): void {
  const m = path.split(/[?#]/)[0].match(/^\/en\/profile\/([^/]+)$/);
  if (!m || m[1] === "me") return;
  const asPath = `/en/profile/${m[1]}`;
  if (window.location.pathname === asPath) return;
  if (monProfil?.path === asPath) return demandeMonProfil();
  const href = profilHref(asPath);
  if (href) warm(href, PROFILE_HOLD_MS);
}

function profilHref(asPath: string): string | null {
  let user: string;
  try {
    user = decodeURIComponent(asPath.slice("/en/profile/".length));
  } catch {
    return null;
  }
  return dataHref("/en/profile/[user]", new URLSearchParams({ user }).toString(), asPath);
}

/* SON PROPRE PROFIL AU TELEPHONE (26/12/2026, lib/profile/copieProfil.ts) : la copie de
   l'appareil est donnee au routeur au moment du depart, et la version fraiche, demandee
   comme avant (une requete par visite), la remplace a l'ecran. */
let monProfil: Qui | null = null;
/** La page est partie avec la copie : la version fraiche va a l'ecran, plus au routeur. */
let copieServie = false;

function demandeMonProfil(): void {
  const moi = monProfil;
  const href = moi && profilHref(moi.path);
  if (!moi || !href) return;
  const tour = tourCopie();
  warm(href, PROFILE_HOLD_MS, (r, text) => {
    const servie = copieServie;
    copieServie = false;
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      return;
    }
    const props = json.pageProps;
    const sien = props?.isOwner === true && !props.locked;
    if (sien && monProfil === moi) void gardeCopie(moi, text, tour);
    if (!servie) handToRouter(href, r, text, PROFILE_HOLD_MS, json);
    else if (sien && tour === tourCopie()) publieFrais(moi.path, props);
  });
}

function suisMonProfil(path: string, uid: string | null): void {
  if (!uid || (navigator as any).connection?.saveData) return void (monProfil = null);
  if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  if (monProfil?.uid === uid && monProfil.path === path) return;
  monProfil = { uid, path };
  void chargeCopie(monProfil);
}

/** A installer une fois. `routeChangeStart` part avant que Next lise son cache. */
export function installMonProfil(router: any): void {
  if (typeof window === "undefined" || !router?.events || router.__asMonProfil) return;
  router.__asMonProfil = true;
  router.events.on("routeChangeStart", (url: string, opts?: { shallow?: boolean }) => {
    if (opts?.shallow || !monProfil) return;
    const chemin = (u: string) => u.split(/[?#]/)[0].replace(/^\/fr\//, "/en/");
    // Deja dessus : quelqu'un redemande la page pour l'avoir fraiche.
    if (chemin(url) !== monProfil.path || chemin(router.asPath) === monProfil.path) return;
    const href = profilHref(monProfil.path);
    const copie = copieEnMemoire(monProfil);
    if (!href || !copie || isHeld(href)) return;
    let json: any;
    try {
      json = JSON.parse(copie.texte);
    } catch {
      return;
    }
    json.pageProps = { ...json.pageProps, copieDe: { at: copie.at, path: monProfil.path } };
    demandeMonProfil(); // d'abord : `warm` ne demande rien si le routeur a deja une reponse
    copieServie = true;
    handToRouter(href, new Response("{}", { status: 200, headers: { "content-type": "application/json" } }), "{}", 10_000, json);
  });
}

/**
 * Les pages du menu rendues par le serveur : accueil, planning, recherche.
 * Leur rendu est deja cache au bord ; le prechauffage retire l'aller-retour
 * restant, et le MISS quand le cache vient d'etre vide (deploiement).
 * `null` pour tout autre chemin.
 */
function menuRoute(path: string): { route: string; query: string; asPath: string } | null {
  const [beforeHash] = path.split("#");
  const [rawPath, rawQuery = ""] = beforeHash.split("?");
  const p = rawPath.replace(/\/+$/, "") || "/";
  // Le routeur fusionne la query du lien PUIS les parametres de route
  // (Object.assign) : meme ordre ici. Seule la recherche en porte une.
  const own = new URLSearchParams(rawQuery);
  if (p === "/en" || p === "/en/schedule") {
    // « Annee » du programme : `?vue=annee`, rien d'autre.
    if (rawQuery && !(p === "/en/schedule" && rawQuery === "vue=annee")) return null;
    return { route: p, query: rawQuery, asPath: p };
  }
  const s = p.match(/^\/en\/search\/(.+)$/);
  if (s && !own.has("param")) {
    try {
      for (const seg of s[1].split("/")) own.append("param", decodeURIComponent(seg));
    } catch {
      return null;
    }
    return { route: "/en/search/[...param]", query: own.toString(), asPath: p };
  }
  return null;
}

/**
 * LE RETOUR A L'ACCUEIL, SANS REQUETE (19/12/2026, lib/home/homeStore.ts).
 *
 * Next emet `routeChangeStart` avant de lire son cache de donnees : on y depose
 * les props de l'accueil deja vu dans cet onglet (logo, menu, bouton Retour ;
 * `/fr` est reecrit en `/en` avant le calcul de l'adresse). A installer une fois.
 */
export function installHomeReturn(router: any): void {
  if (typeof window === "undefined" || !router?.events || router.__asHomeReturn) return;
  router.__asHomeReturn = true;
  router.events.on("routeChangeStart", (url: string, opts?: { shallow?: boolean }) => {
    if (opts?.shallow || !/^\/(?:en|fr)\/?(?:#|$)/.test(url)) return;
    const pageProps = propsAccueil();
    const href = pageProps && dataHref("/en", "", "/en");
    if (!href) return;
    const json = { pageProps, __N_SSP: true };
    const text = JSON.stringify(json);
    handToRouter(href, new Response(text, { status: 200, headers: { "content-type": "application/json" } }), text, 10_000, json);
  });
}

export function warmMenuPage(path: string): void {
  const r = menuRoute(path);
  if (r?.route === "/en" && propsAccueil()) return; // deja en memoire
  if (!r || window.location.pathname.replace(/\/+$/, "") === r.asPath) return;
  const href = dataHref(r.route, r.query, r.asPath);
  if (href) warm(href, ANIME_HOLD_MS);
}

/**
 * Le profil du compte connecte, des que le navigateur souffle apres
 * l'ouverture du site : le premier clic sur « Profil » ne fait plus attendre la
 * liste. Le survol du lien prend le relais si la copie a expire entre-temps.
 *
 * Une fois toutes les 5 min par ONGLET, plus une fois par chargement : le
 * drapeau en memoire repartait a zero a chaque chargement complet, et le SSR du
 * profil n'est pas cache au bord — chaque rechargement coutait une invocation
 * (et, passe 5 min, un aller-retour AniList + un SET Upstash de plusieurs
 * centaines de Ko). La memoire reste le garde principal ; sessionStorage peut
 * manquer (navigation privee), on retombe alors sur l'ancien comportement.
 */
const OWN_PROFILE_WARM_KEY = "as:warm:ownProfile";
const OWN_PROFILE_WARM_MS = 5 * 60 * 1000;
let ownProfileWarmed = false;
export function warmOwnProfile(path: string, uid: string | null): void {
  suisMonProfil(path, uid);
  if (ownProfileWarmed) return;
  ownProfileWarmed = true;
  try {
    const last = Number(sessionStorage.getItem(OWN_PROFILE_WARM_KEY)) || 0;
    if (Date.now() - last < OWN_PROFILE_WARM_MS) return;
    sessionStorage.setItem(OWN_PROFILE_WARM_KEY, String(Date.now()));
  } catch {
    /* stockage indisponible : on prechauffe comme avant */
  }
  const go = () => {
    const w = window as any;
    try {
      w.next?.router?.prefetch?.(path); // le JS de la page, s'il n'est pas deja la
    } catch {
      /* rien : ce n'est qu'une avance */
    }
    warmProfileData(path);
  };
  if (typeof (window as any).requestIdleCallback === "function") {
    (window as any).requestIdleCallback(go, { timeout: 4000 });
  } else {
    window.setTimeout(go, 1500);
  }
}

function currentAnimeId(): number | null {
  const m = window.location.pathname.match(/^\/(?:en|fr)\/anime\/(\d+)/);
  return m ? Number(m[1]) : null;
}

/**
 * Depose la reponse dans le cache de donnees du routeur (`router.sdc`).
 *
 * Le cache HTTP du navigateur ne suffit PAS, mesure le 18/09 : le `max-age=60`
 * du SSR se compte depuis la generation au bord, et Vercel renvoie `Age` —
 * une fiche restee plus d'une minute au CDN arrive deja perimee, et le clic
 * repart sur le reseau (un HIT, ~100 ms, pas zero). Le profil, lui, n'est
 * jamais cachable (il depend de la session).
 *
 * `fetchNextData` (next/dist/shared/lib/router/router.js) lit
 * `inflightCache[cacheKey]` AVANT tout fetch, et pour une page SSP efface
 * l'entree apres usage. On y place donc exactement ce qu'il y aurait mis
 * lui-meme ({ dataHref, json, response, text, cacheKey }). Interne a Next 14 :
 * si la structure n'est pas la, on ne fait rien et le clic retombe sur le
 * chemin normal.
 */
function handToRouter(href: string, response: Response, text: string, holdMs: number, parsed?: unknown) {
  const sdc = routerCache();
  if (!sdc) return;
  let json: any = parsed;
  if (json === undefined) {
    try {
      json = JSON.parse(text);
    } catch {
      return;
    }
  }
  const cacheKey = new URL(href, window.location.href).href;
  if (sdc[cacheKey] !== undefined) return; // le routeur a deja la sienne
  const entry = Promise.resolve({ dataHref: href, json, response, text, cacheKey });
  sdc[cacheKey] = entry;
  window.setTimeout(() => {
    if (sdc[cacheKey] === entry) delete sdc[cacheKey];
  }, holdMs);
}

const FICHE_HREF = /^\/(?:en|fr)\/anime\/(\d+)(?:[/?#]|$)/;

function anchorId(target: EventTarget | null): { el: Element; id: number } | null {
  const el = (target as Element | null)?.closest?.(`[${PREVIEW_ATTR}]`);
  if (!el) {
    /* Avec lib/fiche (une requête de bord, pas une invocation), un simple lien
       de fiche compte aussi : cartes du graphe, recommandations, listes. */
    if (!animeIntent) return null;
    const a = (target as Element | null)?.closest?.("a[href]");
    const m = a?.getAttribute("href")?.match(FICHE_HREF);
    return a && m ? { el: a, id: Number(m[1]) } : null;
  }
  const id = Number(el.getAttribute(PREVIEW_ATTR));
  return Number.isFinite(id) && id > 0 ? { el, id } : null;
}

/** Un lien interne vers une page qu'on sait prechauffer : un profil (navbar,
 *  barre mobile, carte d'un membre…) ou une page du menu. */
function warmableLink(target: EventTarget | null): { el: Element; path: string } | null {
  const el = (target as Element | null)?.closest?.('a[href^="/en"]:not([target="_blank"])');
  if (!el) return null;
  const path = el.getAttribute("href") || "";
  if (path.startsWith("/en/profile/") || menuRoute(path)) return { el, path };
  return null;
}

function warmLink(path: string): void {
  if (path.startsWith("/en/profile/")) warmProfileData(path);
  else warmMenuPage(path);
}

/* L'INTENTION SUR UNE FICHE, REMPLACABLE (05/12/2026, docs/PRECHARGEMENT-PLAN.md).
   lib/fiche la prend (components/fiche/FicheSheet) : la fiche commune au bord,
   ses images, `/_next/data` seulement pour un titre manquant ; et un seuil de
   80 ms au lieu de 150 (une requete de bord ne coute plus une invocation). */
let animeIntent: ((id: number) => void) | null = null;
const FICHE_INTENT_MS = 80;
export function setAnimeIntent(fn: ((id: number) => void) | null): void {
  animeIntent = fn;
}

/** Ecouteurs delegues sur le document ; renvoie leur nettoyage. */
export function installAnimeDataWarmer(): () => void {
  let timer: number | null = null;
  let current: Element | null = null;

  const clear = () => {
    if (timer != null) window.clearTimeout(timer);
    timer = null;
    current = null;
  };

  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return; // le tactile passe par pointerdown
    const hit = anchorId(e.target);
    const prof = hit ? null : warmableLink(e.target);
    const el = hit?.el ?? prof?.el;
    if (!el || el === current) return;
    clear();
    current = el;
    timer = window.setTimeout(
      () => (hit ? (animeIntent ?? warmAnimeData)(hit.id) : warmLink(prof!.path)),
      hit && animeIntent ? FICHE_INTENT_MS : HOVER_INTENT_MS,
    );
  };
  const onOut = (e: PointerEvent) => {
    if (!current) return;
    const to = e.relatedTarget as Node | null;
    if (to && current.contains(to)) return;
    clear();
  };
  const onDown = (e: PointerEvent) => {
    const hit = anchorId(e.target);
    if (hit) return (animeIntent ?? warmAnimeData)(hit.id);
    const link = warmableLink(e.target);
    if (link) warmLink(link.path);
  };

  document.addEventListener("pointerover", onOver, { passive: true });
  document.addEventListener("pointerout", onOut, { passive: true });
  document.addEventListener("pointerdown", onDown, { passive: true });
  return () => {
    clear();
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("pointerout", onOut);
    document.removeEventListener("pointerdown", onDown);
  };
}
