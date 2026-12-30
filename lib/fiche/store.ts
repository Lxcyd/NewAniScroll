/**
 * LES FICHES PRÉCHARGÉES, CÔTÉ NAVIGATEUR (04/12/2026, docs/PRECHARGEMENT-PLAN.md §2).
 *
 * Une fiche = `/api/v2/fiche/<id>?lang=&v=` (lib/anime/ficheEntries.ts) : les
 * props exactes de la page, le synopsis traduit, l'arbre s'il est petit, le ton
 * de la bannière. Une URL par titre, la même pour toutes les pages : le bord
 * Cloudflare la sert à tout le monde.
 *
 * Ce module :
 *  - charge par la file (lib/fiche/scheduler.ts), dans l'ordre des priorités ;
 *  - amorce ce que la fiche lira au montage (traduction, arbre, ton) ;
 *  - remet chaque fiche au routeur (une vraie navigation en profite aussi) ;
 *  - charge les IMAGES seulement à l'intention (survol, appui, ouverture) :
 *    ~0,5 Mo par titre, jamais pour tout le visible ;
 *  - tient un budget par page (MAX_PER_PAGE) : une liste de 2 000 titres ne
 *    coûte que ce qu'on regarde.
 *
 * Un titre que le serveur ne peut pas servir hors ligne (`missing`) garde
 * l'ancien chemin : `/_next/data` au survol, à l'appui et à l'ouverture.
 */
import { P, type Prio, bump, schedule } from "@/lib/fiche/scheduler";
import { getLang } from "@/lib/i18n/languagePref";
import { FRANCHISE_TREE_V } from "@/lib/anilist/franchiseTreeVersion";
import { versionFiche } from "@/lib/anilist/saisonsFusionnees";
import { primeTranslation } from "@/lib/i18n/useTranslatedText";
import { primeBannerTone } from "@/lib/color/navContrast";
import { primeTree } from "@/lib/anilist/treePrime";
import { fanartSrcNow } from "@/lib/images/fanartFallback";
import { heroBannerChosen } from "@/lib/images/heroBannerSrc";
import { animeDataHref, handFicheToRouter } from "@/lib/navigation/warmAnimeData";

/** La clé du bord : FICHE_V de lib/anime/ficheEntries.ts, puis la version de
    l'arbre des relations que la fiche joint (même règle que sa copie Redis). */
const FICHE_V = `2.${FRANCHISE_TREE_V}`;
/** Une fiche reçue reste prête 30 min (le bord la garde 6 à 24 h). */
const HOLD_MS = 30 * 60_000;
/** Fiches préchargées à la VUE par page (survol, appui, ouverture : hors budget).
    Deux pots depuis le 07/12/2026 (Luc : « surtout quand on scroll à droite
    dans un carrousel ») : ce qui est À PROXIMITÉ (P.NEAR, rangées au-dessus et
    au-dessous) épuisait les 120 avant qu'on fasse défiler un carrousel, et les
    cartes qu'on regardait vraiment n'étaient plus préchargées. */
const MAX_PER_PAGE = 120;
/** Les cartes réellement à l'écran (P.VISIBLE) : leur propre pot. */
const MAX_VISIBLE_PER_PAGE = 240;
/** Fiches gardées prêtes à la fois (07/12/2026, docs/FICHE-POIDS-PLAN.md §B) :
    sans plafond, 360 fiches par page vue s'accumulaient 30 min, d'une page à
    l'autre (15-35 Mo de tas sur l'accueil). La plus anciennement servie part. */
const MAX_READY = 40;
/** Un 429 du serveur : la file de vue se tait un moment. */
const BACKOFF_MS = 15_000;

const MOBILE_UA = /^.*(Android|android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini).*$/;
export const isMobileUA = () => typeof navigator !== "undefined" && MOBILE_UA.test(navigator.userAgent);
export const saveData = () => {
  const c = (navigator as any).connection;
  return !!c?.saveData || /2g/.test(c?.effectiveType || "");
};

const ready = new Map<number, any>();
const missing = new Set<number>();
let pageCount = 0;
let visibleCount = 0;
let quietUntil = 0;

/** Les props prêtes de la fiche `id`, sinon null (lecture synchrone). */
export function readyProps(id: number): any | null {
  const p = ready.get(id);
  if (p === undefined) return null;
  // Servie : elle repasse en queue, la dernière à partir.
  ready.delete(id);
  ready.set(id, p);
  return p;
}
/** Les props d'une fiche déjà connues autrement (la page rendue par le
    serveur, adoptée par la pop-up : components/fiche/FicheSheet). */
export function seedReady(id: number, props: any) {
  if (props?.info) hold(id, props);
}
export function isMissing(id: number) {
  return missing.has(id);
}

/** Une nouvelle page : son budget repart à zéro. */
export function newPage() {
  pageCount = 0;
  visibleCount = 0;
  imgWarmed.clear();
}

function hold(id: number, props: any) {
  ready.delete(id);
  ready.set(id, props);
  while (ready.size > MAX_READY) ready.delete(ready.keys().next().value as number);
}

/** Remises au routeur (une vraie navigation part sans requête). */
const handed = new Set<number>();
/** Seulement à l'intention et à l'ouverture : une fiche simplement VUE n'est
    gardée qu'une fois (dans `ready`), pas trois (objet, texte, copie du
    routeur). La pop-up lit `ready` ; le routeur ne sert qu'à une vraie
    navigation, qui suit presque toujours une intention. */
function handToRouter(id: number, props: any) {
  if (handed.has(id)) return;
  handed.add(id);
  window.setTimeout(() => handed.delete(id), HOLD_MS);
  handFicheToRouter(id, props, HOLD_MS);
}

function keep(id: number, props: any, toRouter: boolean) {
  hold(id, props);
  window.setTimeout(() => ready.get(id) === props && ready.delete(id), HOLD_MS);
  if (toRouter) handToRouter(id, props);
}

/** Le texte exact que traduit Overview (même règle que le serveur). */
async function primeAll(id: number, e: any) {
  const lang = getLang();
  if (e.tr) primeTranslation(e.tr.src, lang, e.tr.text);
  if (e.tree) primeTree(id, e.tree);
  if (typeof e.tone === "number" && e.props?.info?.bannerImage) primeBannerTone(e.props.info.bannerImage, e.tone);
}

/**
 * La fiche `id`, par la file. `fromView` : demandée parce que la carte est à
 * l'écran (compte dans le budget de la page) ; sinon une intention ou une
 * ouverture.
 */
export function loadFiche(
  id: number,
  prio: Prio,
  fromView = false,
  /** "vue" : compte dans le pot des cartes vues même à P.NEAR (les suivantes
      d'un carrousel qu'on fait défiler, lib/fiche/viewport `nextInRow`). */
  pot?: "vue",
  /** Remise au routeur (vraie navigation sans requête). Par défaut pour une
      intention ; non pour ce qu'on charge « au cas où » (lib/fiche/around) :
      la pop-up lit `ready`, le routeur ne servirait qu'à une copie de plus. */
  toRouter = !fromView,
): Promise<any | null> {
  const have = ready.get(id);
  if (have) {
    if (toRouter) handToRouter(id, have);
    return Promise.resolve(have);
  }
  if (missing.has(id)) return Promise.resolve(null);
  const vue = fromView && (prio <= P.VISIBLE || pot === "vue");
  if (fromView) {
    if (saveData() || Date.now() < quietUntil) return Promise.resolve(null);
    if (vue ? visibleCount >= MAX_VISIBLE_PER_PAGE : pageCount >= MAX_PER_PAGE) return Promise.resolve(null);
  }
  const lang = getLang();
  return schedule(`fiche:${id}`, prio, async () => {
    if (ready.has(id)) return ready.get(id);
    if (vue) visibleCount++;
    else if (fromView) pageCount++;
    const r = await fetch(`/api/v2/fiche/${id}?lang=${lang}&v=${FICHE_V}${versionFiche(id)}`);
    if (r.status === 404) {
      missing.add(id); // ancienne forme, encore au bord une minute
      return null;
    }
    if (r.status === 429) {
      quietUntil = Date.now() + BACKOFF_MS;
      return null;
    }
    if (!r.ok) return null;
    const e = await r.json();
    if (e?.missing) {
      missing.add(id);
      return null;
    }
    if (!e?.props?.info) return null;
    const props = { ...e.props, initialUA: isMobileUA() ? "iPhone" : null };
    await primeAll(id, e);
    keep(id, props, false);
    return props;
  }, { bg: fromView })
    .then((props) => {
      // Ici et pas dans la tâche : une intention peut reprendre une tâche
      // lancée à la vue (même clé dans la file).
      if (props && toRouter) handToRouter(id, props);
      return props;
    })
    .catch(() => null);
}

/**
 * La fiche COMPLÈTE quoi qu'il arrive (ouverture, intention) : la fiche
 * préchargée, sinon les données de la page (`/_next/data`, l'ancien chemin,
 * qui peut appeler AniList : jamais à la simple vue).
 */
/** Erreur de `loadFicheOrPage` : le site a été redéployé depuis le chargement de l'onglet. */
export const STALE_BUILD = "stale-build";

export function loadFicheOrPage(id: number, prio: Prio): Promise<any> {
  return loadFiche(id, prio).then((props) => {
    if (props) return props;
    const href = animeDataHref(id);
    if (!href) throw new Error("routeur absent");
    return schedule(`page:${id}`, prio, async () => {
      const r = await fetch(href, { credentials: "same-origin", headers: { "x-nextjs-data": "1" } });
      /* Un 404 en HTML (pas le `{notFound}` JSON de la page) : l'onglet est
         d'un build précédent, ses URL de données n'existent plus (07/12/2026,
         onglet ouvert avant un déploiement). Next recharge dans ce cas ; la
         pop-up fait de même à l'ouverture (FicheSheet). */
      if (r.status === 404 && !(r.headers.get("content-type") || "").includes("json")) throw new Error(STALE_BUILD);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (!j?.pageProps || j.pageProps.__N_REDIRECT || j.notFound) throw new Error("redirection");
      keep(id, j.pageProps, true);
      return j.pageProps;
    });
  });
}

/* ── Images : à l'intention seulement ─────────────────────────────────── */

/** Les images du haut de la fiche, aux URL exactes que le Hero demandera.
    `logo: false` : sans le logo (fanart-proxy compte ses transformations). */
export function heroImages(props: any, { logo: withLogo = true }: { logo?: boolean } = {}): string[] {
  const info = props?.info;
  const t = props?.initialTitleImage;
  const logo = t ? (t.kind === "clearart" && t.queue?.length ? t.queue[0] : t.url) : null;
  return [info?.bannerImage ? heroBannerChosen(info.bannerImage) : null, info?.coverImage?.extraLarge || info?.coverImage?.large, withLogo ? fanartSrcNow(logo) : null].filter(
    (u): u is string => typeof u === "string" && !!u,
  );
}

const decoded = new Map<string, Promise<void>>();
/** Télécharge ET décode `src` (prête à peindre). Abandonnée au premier plan
    sauf pour la fiche ouverte. */
export function decodeImage(src: string, prio: Prio): Promise<void> {
  const have = decoded.get(src);
  if (have) {
    bump(`img:${src}`, prio);
    return have;
  }
  const p = schedule(
    `img:${src}`,
    prio,
    (signal) =>
      new Promise<void>((resolve, reject) => {
        const img = new window.Image();
        (img as any).fetchPriority = prio === P.OPEN ? "high" : "low";
        img.decoding = "async";
        signal.addEventListener("abort", () => {
          img.src = "";
          reject(new DOMException("abandonnée", "AbortError"));
        });
        img.src = src;
        (img.decode ? img.decode() : Promise.resolve()).then(resolve, () => resolve());
      }),
    { abortable: prio !== P.OPEN },
  ).then(
    () => undefined,
    (e) => {
      decoded.delete(src); // abandonnée : redemandable
      throw e;
    },
  );
  decoded.set(src, p);
  p.catch(() => {});
  return p;
}

/** Intention sur une carte (survol de 80 ms, appui) : la fiche et ses images.
    Un titre manquant passe ici par `/_next/data` (l'ancien chemin du survol). */
export function intent(id: number) {
  if (saveData()) return;
  loadFicheOrPage(id, P.VISIBLE).then(
    (props) => heroImages(props).forEach((u) => void decodeImage(u, P.INTENT_IMG).catch(() => {})),
    () => {},
  );
}

/* ── Images à la vue de près (tour 2, 05/12/2026) ──────────────────────── */

/** Titres dont les images partent sans intention, par page vue. */
const MAX_IMG_PER_PAGE = 12;
const imgWarmed = new Set<number>();

/**
 * Bannière et couverture d'une carte qu'on regarde de près sans la survoler
 * (pointeur arrêté à côté, carrousel de recommandations à l'écran) : le clic
 * qui suit trouve le haut de la fiche déjà décodé. Jamais le logo (quota de
 * transformations de fanart-proxy : il reste à l'intention). Bureau seulement,
 * 12 titres par page vue ; abandonné au clic comme toute image (P2).
 */
export function warmImages(id: number) {
  if (saveData() || isMobileUA() || imgWarmed.has(id) || imgWarmed.size >= MAX_IMG_PER_PAGE) return;
  imgWarmed.add(id);
  loadFiche(id, P.NEAR, false, undefined, false).then(
    (props) => props && heroImages(props, { logo: false }).forEach((u) => void decodeImage(u, P.INTENT_IMG).catch(() => {})),
    () => {},
  );
}
