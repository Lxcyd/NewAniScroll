/**
 * ESSAI (25/11/2026, Luc) : LA FICHE ANIME EN POP-UP, comme free.cine-track.
 *
 *   /fr/lab/fiche-popup        — plan complet : docs/FICHE-POPUP-PLAN.md
 *
 * Un clic sur une carte n'ouvre pas une nouvelle page : la VRAIE fiche (le même
 * composant que /fr/anime/<id>, les mêmes données) monte dans une feuille
 * par-dessus la grille, qui reste en place. L'URL devient celle de la fiche
 * (partageable, rechargeable).
 *
 * STYLE (04/12/2026, Luc) :
 *  - la fiche s'ouvre en plein écran et devient la page : la barre de
 *    navigation garde sa logique (transparente sur la bannière, fond plein
 *    dès qu'on défile, sombre sur une bannière claire) et la barre de
 *    défilement est celle du profil (voir `enter`) ;
 *  - ✕ en haut à droite ; Retour du navigateur et Échap ferment aussi ;
 *  - un fondu court à l'ouverture (160 ms) et à la fermeture (120 ms).
 *
 * VITESSE (04/12/2026, Luc : « tout doit être chargé avant même d'avoir
 * cliqué, en une grosse requête ») :
 *  1. LE PAQUET DE FICHES (/api/v2/fiche-bundle) : dès que la grille est là,
 *     ses lots de 12 partent l'un après l'autre (une carte vue fait passer le
 *     sien devant), chacun en UNE requête : les props
 *     complètes de la fiche, le synopsis traduit, l'arbre des relations et le
 *     ton de la bannière. Zéro appel AniList : Redis et Turso seulement. Puis
 *     bannière, couverture et logo sont préchargés au repos. Au clic, la fiche
 *     monte sans aucune requête ;
 *  2. les titres que le paquet n'a pas pu servir sans AniList (`missing`)
 *     reçoivent l'aperçu /api/v2/preview tout de suite, puis leur fiche
 *     (/_next/data) en arrière-plan, une à la fois (`warmMissing`).
 *  Rien en économie de données. La fiche est montée quand sa bannière et sa
 *  couverture sont décodées (150 ms d'attente au plus).
 *
 * Un lien de la fiche vers un AUTRE anime (relations, recommandations) ouvre
 * celui-ci dans la même feuille ; Retour revient au précédent. Tout autre lien
 * (lecture, profil…) est une vraie navigation.
 *
 * Le supprimer retire l'essai. Il ne laisse ailleurs que la prop `popup` de la
 * page fiche, inerte sans lui.
 */
import Head from "next/head";
import Image from "next/image";
import { useRouter } from "next/router";
import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";

import { Navbar } from "@/components/shared/NavBar";
import AnimeSkeleton, { type AnimePeek } from "@/components/shared/route-skeletons/AnimeSkeleton";
import { TabBar, tabList } from "@/components/anime/v2/Tabs";
import { OverviewHead } from "@/components/anime/v2/Overview";
import Hero from "@/components/anime/v2/Hero";
import heroStyles from "@/components/anime/v2/styles.module.css";
import { slugifyTitle } from "@/components/anime/v2/helpers";
import { getLang } from "@/lib/i18n/languagePref";
import { seedListStatus, resumeWatchUrl } from "@/lib/list/seedStatus";
import { DEFAULT_SERVER_ID } from "@/lib/servers";
import { useSession } from "next-auth/react";
import PageScrollbar from "@/components/shared/PageScrollbar";
import { coverUrl } from "@/lib/images/cover";
import { fanartSrcNow } from "@/lib/images/fanartFallback";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { useTranslation } from "react-i18next";
import { peekTranslation, primeTranslation } from "@/lib/i18n/useTranslatedText";
import { primeBannerTone } from "@/lib/color/navContrast";
import { primeTree } from "@/lib/anilist/treePrime";
import { parseDescription } from "@/components/anime/v2/helpers";

const ROUTE = "/en/anime/[...id]";
const MOBILE_UA = /^.*(Android|android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini).*$/;
const ANIME_LINK = /^\/(?:en|fr)\/anime\/(\d+)(?:\/[^/?#]*)?\/?$/;

/** Combien de temps une fiche chargée reste prête dans la pop-up. Le SSR et le
    paquet sont cachés 6 h au bord : 30 min ne montrent rien de plus vieux. */
const DATA_HOLD_MS = 30 * 60_000;
/** Taille d'un lot du paquet de fiches (le plafond du serveur). */
const BUNDLE_SIZE = 12;
/** Images du haut de fiche préchargées en même temps. */
const IMG_CONCURRENCY = 6;
const VISIBLE_MS = 300;
const PREVIEW_MAX = 40;
const DECODE_WAIT_MS = 150;
/** Les ids de la grille à la dernière visite (lots lancés avant le catalogue). */
const GRID_IDS_KEY = "lab-fiche-grid-ids";

type Card = { id: number; title: any; coverImage: any; status?: string };
type Loaded = { Page: ComponentType<any>; props: any };
type Timing = { code: number; data: number; shown: number; head: boolean };

const isMobile = () => MOBILE_UA.test(navigator.userAgent);
const saveData = () => {
  const c = (navigator as any).connection;
  return !!c?.saveData || /2g/.test(c?.effectiveType || "");
};
const idle = (f: () => void, timeout = 2000) => {
  const ric = (window as any).requestIdleCallback;
  if (ric) ric(f, { timeout });
  else setTimeout(f, 300);
};

/* ── Chargement ─────────────────────────────────────────────────────── */

function nextRouter(): any {
  return (window as any).next?.router;
}

/** Le code de la fiche, et ses feuilles de style (en production, Next ne les
    pose qu'au changement de page : on les pose nous-mêmes, au même format). */
let pagePromise: Promise<ComponentType<any>> | null = null;
let pageReady: ComponentType<any> | null = null;
function loadFichePage(): Promise<ComponentType<any>> {
  if (!pagePromise) {
    const p: Promise<ComponentType<any>> = nextRouter()
      .pageLoader.loadPage(ROUTE)
      .then((r: any) => {
        for (const s of r.styleSheets || []) {
          if (document.querySelector(`style[data-n-href="${s.href}"], link[href="${s.href}"]`)) continue;
          const el = document.createElement("style");
          el.setAttribute("data-n-href", s.href);
          el.appendChild(document.createTextNode(s.text));
          document.head.appendChild(el);
        }
        pageReady = r.page as ComponentType<any>;
        return pageReady;
      });
    p.catch(() => (pagePromise = null));
    pagePromise = p;
    // La mise en page téléphone est un chunk à part (`dynamic` de la page) :
    // sans ça il ne partirait qu'au rendu de la fiche.
    if (isMobile()) import("@/components/anime/v2/mobile/InfoPageMobile").catch(() => {});
    // Le graphe des relations aussi (`dynamic` de Overview) : à la première
    // fiche ouverte, son chunk partait au montage et arrivait ~1 s après.
    import("@/components/anime/v2/RelationsGraph").catch(() => {});
  }
  return pagePromise;
}

/** Même URL de données que la navigation normale (cf. lib/navigation/warmAnimeData.ts). */
function dataHref(id: number): string {
  const q = isMobile() ? `__m=1&id=${id}` : `id=${id}`;
  const loader = nextRouter()?.pageLoader;
  try {
    return loader.getDataHref({ href: `${ROUTE}?${q}`, asPath: `/en/anime/${id}`, skipInterpolation: true });
  } catch {
    return `/_next/data/${(window as any).__NEXT_DATA__.buildId}/en/anime/${id}.json?${q}`;
  }
}

const dataCache = new Map<number, Promise<any>>();
const dataReady = new Map<number, any>();
function holdData(id: number, p: Promise<any>) {
  dataCache.set(id, p);
  setTimeout(() => {
    if (dataCache.get(id) !== p) return;
    dataCache.delete(id);
    dataReady.delete(id);
  }, DATA_HOLD_MS);
}
function loadFicheData(id: number): Promise<any> {
  let p = dataCache.get(id);
  if (!p) {
    // Son lot est en route : l'attendre plutôt que de demander la fiche seule.
    const bundle = bundleOf.get(id);
    p = (bundle ? bundle.catch(() => {}) : Promise.resolve()).then(() => {
      if (dataReady.has(id)) return dataReady.get(id);
      return fetch(dataHref(id), { credentials: "same-origin", headers: { "x-nextjs-data": "1" } })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((j) => {
          if (!j?.pageProps || j.pageProps.__N_REDIRECT || j.notFound) throw new Error("redirection");
          dataReady.set(id, j.pageProps);
          return j.pageProps;
        });
    });
    p.catch(() => dataCache.get(id) === p && dataCache.delete(id));
    holdData(id, p);
  }
  return p;
}

/* ── Le paquet de fiches ─────────────────────────────────────────────── */

/** La langue de l'interface (celle que lit useTranslatedText). */
let uiLang = "en";
/** Lot en route pour chaque titre. */
const bundleOf = new Map<number, Promise<void>>();
const bundleAsked = new Set<string>();

/** Le texte exact qu'Overview traduit (même règle que le serveur). */
function synopsisOf(info: any): string {
  const t = parseDescription(info?.description).text || info?.malMeta?.synopsis || "";
  return String(t).trim();
}

/** Un lot de cartes en UNE requête : fiche, traduction, relations, ton. */
function loadBundle(ids: number[]): Promise<void> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  const key = `${uiLang}:${sorted.join(",")}`;
  if (!sorted.length || bundleAsked.has(key)) return bundleOf.get(sorted[0]) ?? Promise.resolve();
  bundleAsked.add(key);
  const p = fetch(`/api/v2/fiche-bundle?ids=${sorted.join(",")}&lang=${encodeURIComponent(uiLang)}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((j: { entries: Record<string, any>; missing: number[] }) => {
      const ua = isMobile() ? "iPhone" : null;
      for (const [k, e] of Object.entries(j.entries || {})) {
        const id = Number(k);
        if (!e?.props?.info) continue;
        const props = { ...e.props, initialUA: ua };
        dataReady.set(id, props);
        if (!dataCache.has(id)) holdData(id, Promise.resolve(props));
        if (e.tr) primeTranslation(e.tr.src, uiLang, e.tr.text);
        if (e.tree) primeTree(id, e.tree);
        if (typeof e.tone === "number" && props.info.bannerImage) primeBannerTone(props.info.bannerImage, e.tone);
        for (const u of heroImages(props)) queueImage(u);
      }
      // Les titres que le paquet n'a pas pu servir : l'aperçu tout de suite,
      // puis la fiche entière en arrière-plan.
      for (const id of j.missing || []) idle(() => fetchPreviewCapped(id));
      warmMissing(j.missing || []);
    })
    .catch(() => {
      bundleAsked.delete(key);
      for (const id of sorted) idle(() => fetchPreviewCapped(id));
    })
    .finally(() => sorted.forEach((id) => bundleOf.get(id) === p && bundleOf.delete(id)));
  sorted.forEach((id) => bundleOf.set(id, p));
  return p;
}

/* LES MANQUANTS DU PAQUET (04/12/2026, Luc : « après plusieurs minutes des
   pages n'ont pas été préchargées »). Un titre absent des copies (nouveau dans
   les tendances, jamais ouvert) revenait `missing` à chaque lot, et rien ne le
   bâtissait avant le clic : 3,7 s de fiche froide (AniList, saisons), 0,23 s
   une fois bâtie. Sa fiche est maintenant demandée en arrière-plan, UNE à la
   fois (minute AniList), MISSING_MAX par visite. La page écrit ses copies
   (Redis, Turso) : les lots suivants le servent pour tout le monde. */
const MISSING_MAX = 8;
const missingQueue: number[] = [];
let missingStarted = 0;
let missingBusy = false;
function warmMissing(ids: number[]) {
  if (saveData()) return;
  for (const id of ids) if (!dataReady.has(id) && !missingQueue.includes(id)) missingQueue.push(id);
  pumpMissing();
}
function pumpMissing() {
  if (missingBusy || missingStarted >= MISSING_MAX) return;
  const id = missingQueue.shift();
  if (id == null) return;
  if (dataReady.has(id)) return pumpMissing();
  missingBusy = true;
  missingStarted++;
  idle(() => {
    loadFicheData(id)
      .then((props) => heroImages(props).forEach(queueImage))
      .catch(() => {})
      .finally(() => {
        missingBusy = false;
        pumpMissing();
      });
  });
}

/* TOUTE LA GRILLE, pas seulement ce qui est à l'écran (04/12/2026, Luc : une
   fiche du bas attendait encore son lot au clic, 3,4 s). Les lots partent l'un
   après l'autre, dans l'ordre de la grille ; une carte vue fait passer le sien
   devant (`onCardSeen`). */
async function prefetchGrid(ids: number[]) {
  if (saveData()) return;
  /* En parallèle : une page de catalogue fait 2 lots, le second n'a pas à
     attendre le premier (une fiche du 2e lot ouverte tôt attendait les deux). */
  const all: Promise<unknown>[] = [];
  for (let from = 0; from < ids.length; from += BUNDLE_SIZE) {
    all.push(loadBundle(ids.slice(from, from + BUNDLE_SIZE)).catch(() => {}));
  }
  await Promise.all(all);
}

/* Les images du haut de fiche, au repos et peu à la fois : elles ne doivent pas
   passer devant les couvertures de la grille. */
const imgQueue: string[] = [];
let imgActive = 0;
function queueImage(src: string) {
  if (decoded.has(src)) return;
  imgQueue.push(src);
  pumpImages();
}
function pumpImages() {
  while (imgActive < IMG_CONCURRENCY && imgQueue.length) {
    const src = imgQueue.shift()!;
    if (decoded.has(src)) continue;
    imgActive++;
    decodeImage(src, "low").finally(() => {
      imgActive--;
      idle(pumpImages, 1000);
    });
  }
}

/** Les images du haut de la fiche, aux URL exactes que le Hero demandera. */
function heroImages(props: any): string[] {
  const info = props?.info;
  const t = props?.initialTitleImage;
  const logo = t ? (t.kind === "clearart" && t.queue?.length ? t.queue[0] : t.url) : null;
  return [info?.bannerImage, info?.coverImage?.extraLarge || info?.coverImage?.large, fanartSrcNow(logo)].filter(
    (u): u is string => typeof u === "string" && !!u,
  );
}

const decoded = new Map<string, Promise<void>>();
function decodeImage(src: string, priority: "low" | "auto" = "auto"): Promise<void> {
  let p = decoded.get(src);
  if (!p) {
    const img = new window.Image();
    (img as any).fetchPriority = priority;
    img.src = src;
    p = (img.decode ? img.decode() : Promise.resolve()).catch(() => {});
    decoded.set(src, p);
  }
  return p;
}

/** Les images du haut de fiche connues par l'aperçu (survol, appui). */
function warmHead(p: PreviewData | null) {
  if (!p) return;
  for (const u of [p.bannerImage, p.coverImage?.extraLarge, p.titleImage ? fanartSrcNow(p.titleImage.first) : null]) {
    if (u) void decodeImage(u);
  }
}

/** Intention sur une carte (survol, appui) : les deux étages et leurs images. */
function warm(id: number) {
  loadFichePage().catch(() => {});
  const ready = dataReady.get(id);
  if (ready) {
    heroImages(ready).forEach((u) => void decodeImage(u));
    return;
  }
  if (!bundleOf.has(id)) fetchPreview(id).then(warmHead).catch(() => {});
  loadFicheData(id)
    .then((props) => heroImages(props).forEach((u) => void decodeImage(u)))
    .catch(() => {});
}

/** Le haut de fiche, peint avant la fiche : aperçu v3, sinon la carte. */
function peekFor(id: number, card: Card | null, pref: any): AnimePeek {
  const p = peekPreview(id) || null;
  const full = dataReady.get(id);
  const info = full?.info;
  const t = full?.initialTitleImage;
  const fullLogo = t ? (t.kind === "clearart" && t.queue?.length ? t.queue[0] : t.url) : null;
  const logo = fullLogo
    ? { url: fanartSrcNow(fullLogo) as string, kind: t.kind }
    : p?.titleImage
      ? { url: fanartSrcNow(p.titleImage.first) as string, kind: p.titleImage.kind }
      : null;
  const src = info ? synopsisOf(info) : "";
  const description = src ? (peekTranslation(src, uiLang) ?? src) : p?.description ?? null;
  const titleObj = p?.title ?? info?.title ?? card?.title ?? null;
  return {
    title: titleObj ? pickTitle(titleObj, pref) : null,
    banner: info?.bannerImage ?? p?.bannerImage ?? null,
    cover:
      info?.coverImage?.extraLarge ??
      p?.coverImage?.extraLarge ??
      (card ? coverUrl(card.coverImage, "full") : null) ??
      null,
    genres: info?.genres ?? p?.genres ?? [],
    color: p?.coverImage?.color ?? card?.coverImage?.color ?? info?.coverImage?.color ?? null,
    logo,
    description,
  };
}

const noop = () => {};

/* LE VRAI HAUT DE FICHE, avant la fiche (04/12/2026, Luc : « les boutons
   Regarder et Ajouter à la liste mettent trop de temps »). Les données
   déjà là (paquet), la fiche entière attend quand même la fin du fondu et son
   propre rendu (~350 ms) : le squelette montrait des boutons gris pendant ce
   temps, un logo et une couverture placés à peu près. Ici c'est le Hero de la
   fiche, avec les mêmes props et l'état de liste lu dans les copies : la
   fiche qui le remplace peint exactement la même chose. Bureau seulement
   (le mobile a son propre haut, MHero). */
function HeroHead({ props, userName, guest }: { props: any; userName?: string | null; guest: boolean }) {
  const info = props.info;
  const { t } = useTranslation();
  const [seed] = useState(() => seedListStatus(Number(info.id), userName, guest));
  const watchUrl = resumeWatchUrl(info, seed?.progress ?? 0, slugifyTitle(info.title), DEFAULT_SERVER_ID);
  const ratingRank = info.rankings?.find((r: any) => r.type === "RATED" && r.allTime)?.rank ?? null;
  return (
    <main>
      <div className={heroStyles.root}>
        <Hero
          info={info}
          titleImage={props.initialTitleImage ?? null}
          seasonInfo={props.seasonInfo}
          watchUrl={watchUrl}
          statusLabel={seed?.statusLabel ?? null}
          statusResolved={!!seed}
          fav={!!props.initialFav}
          onOpenListEditor={noop}
          onToggleFav={noop}
          ratingRank={ratingRank}
          favRank={null}
        />
        {/* Le bas de InfoPage : les vrais onglets (nombres compris), le
            synopsis, les détails, et la place exacte du graphe. */}
        <div style={{ maxWidth: 1380, margin: "0 auto", padding: "0 28px 48px", display: "flex", flexDirection: "column", gap: 32 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <TabBar tabs={tabList(info, props.fanartsMeta ?? null, null, t)} active="overview" />
            <div>
              <OverviewHead info={info} />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

/* Les cartes vues : leur LOT entier part dans le paquet de fiches, une
   requête pour 12 cartes. Le paquet ne touche jamais AniList (Redis et Turso
   seulement) : ce n'est pas le préchargement de fiches qui avait vidé la
   minute AniList le 04/12 (six /_next/data froids par visiteur). Les titres
   qu'il n'a pas pu servir reçoivent l'aperçu (40 au plus). */
function onCardSeen(ids: number[]) {
  if (saveData()) return;
  idle(() => loadBundle(ids));
}
const seenPreview = new Set<number>();
function fetchPreviewCapped(id: number) {
  if (seenPreview.has(id) || seenPreview.size >= PREVIEW_MAX) return;
  seenPreview.add(id);
  void fetchPreview(id);
}

/* ── La page ────────────────────────────────────────────────────────── */

const X_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
  </svg>
);

export default function FichePopupLab() {
  const router = useRouter();
  const pref = useTitlePref();
  const { i18n } = useTranslation();
  // La langue voulue (choix rangé), pas celle d'i18next : il ne passe au
  // français qu'après la première image, et les lots lancés au montage
  // partaient en anglais, pour rien.
  uiLang = typeof window === "undefined" ? i18n.language || "en" : getLang();
  const { data: session, status: sessionStatus }: any = useSession();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [peek, setPeek] = useState<AnimePeek | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timing, setTiming] = useState<Timing | null>(null);
  const [mobile, setMobile] = useState(false);
  const [navH, setNavH] = useState(64);
  const depth = useRef(0); // entrées d'historique poussées par la pop-up
  const sheet = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const hover = useRef<number | null>(null);
  const openSeq = useRef(0);
  const returnFocus = useRef<HTMLElement | null>(null);
  const cardsById = useRef(new Map<number, Card>());
  const mainRef = useRef<HTMLElement>(null);
  const chrome = useRef<HTMLDivElement>(null);
  /* Le fondu d'ouverture en cours : posée dès `enter` (avant le rendu), libérée à la fin
     de l'animation. */
  const openAnim = useRef<Promise<void> | null>(null);
  const openDone = useRef<(() => void) | null>(null);

  const loadCards = (retry = false) => {
    setCards(null);
    // Un catalogue « dégradé » (AniList en 429) est gardé un peu par le
    // navigateur : le bouton Réessayer passe outre.
    fetch("/api/v2/catalog/trending?page=1", retry ? { cache: "reload" } : undefined)
      .then((r) => r.json())
      .then((j) => setCards(j?.media || []))
      .catch(() => setCards([]));
  };

  useEffect(() => {
    setMobile(isMobile());
    // Les lots de la dernière visite partent tout de suite, sans attendre le
    // catalogue (qui ne change presque pas) : la première fiche ouverte tôt
    // attendait catalogue PUIS paquet, ~2 s. Mêmes découpes, mêmes clés : si
    // la grille est la même, `prefetchGrid` ne redemande rien.
    try {
      const last = JSON.parse(localStorage.getItem(GRID_IDS_KEY) || "null");
      if (Array.isArray(last) && last.length) void prefetchGrid(last.filter((n) => Number.isInteger(n)));
    } catch {}
    loadCards();
  }, []);

  useEffect(() => {
    cardsById.current = new Map((cards || []).map((c) => [c.id, c]));
    // Le code de la fiche, dès que la grille est peinte.
    if (cards) idle(() => loadFichePage().catch(() => {}), 500);
    /* Les graisses d'Inter de la fiche (04/12/2026, Luc : « les données se
       déplacent au chargement ») : la grille n'emploie que le 700, les autres
       ne partaient qu'au premier texte de la fiche. Elle peignait en police de
       secours puis tout se recalait ~70 ms après (onglets, genres, colonne des
       Détails : 2 à 30 px). */
    if (cards && document.fonts?.load) {
      idle(() => ["400", "500", "600", "800"].forEach((w) => document.fonts.load(`${w} 16px Inter`).catch(() => {})), 500);
    }
    if (cards?.length) {
      void prefetchGrid(cards.map((c) => c.id));
      try {
        localStorage.setItem(GRID_IDS_KEY, JSON.stringify(cards.map((c) => c.id)));
      } catch {}
    }
  }, [cards]);

  // Les cartes vues à l'écran (300 ms au moins).
  useEffect(() => {
    if (!cards?.length || !grid.current || typeof IntersectionObserver === "undefined") return;
    const timers = new Map<Element, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = Number((e.target as HTMLElement).dataset.id);
          if (e.isIntersecting) {
            timers.set(
              e.target,
              window.setTimeout(() => {
                // Le lot de 12 de la carte, dans l'ordre de la grille : le même
                // pour tous les visiteurs, donc gardé par le CDN.
                const i = cards.findIndex((c) => c.id === id);
                const from = i - (i % BUNDLE_SIZE);
                onCardSeen(cards.slice(from, from + BUNDLE_SIZE).map((c) => c.id));
              }, VISIBLE_MS),
            );
          } else {
            const t = timers.get(e.target);
            if (t != null) clearTimeout(t);
            timers.delete(e.target);
          }
        }
      },
      { threshold: 0.6 },
    );
    grid.current.querySelectorAll("[data-id]").forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      timers.forEach((t) => clearTimeout(t));
    };
  }, [cards]);

  /* LA FICHE EST LA PAGE (04/12/2026, Luc : « la nav doit avoir la même
     logique qu'avant », « la même scrollbar que sur le profil »). Les deux
     suivent le défilement de la FENÊTRE : la fiche défile donc avec elle,
     depuis le haut, sous la barre transparente, exactement comme la vraie
     page. La grille, elle, est figée en `fixed` à sa position du moment, sous
     la fiche ; elle reprend sa place et son défilement à la fermeture. */
  const savedY = useRef(0);
  const enter = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    const nav = document.querySelector(".as-navbar") as HTMLElement | null;
    setNavH(nav ? Math.round(nav.getBoundingClientRect().height) : 64);
    savedY.current = window.scrollY;
    openAnim.current = new Promise<void>((r) => (openDone.current = r));
    const m = mainRef.current;
    if (m) Object.assign(m.style, { position: "fixed", top: `${-savedY.current}px`, left: "0", right: "0" });
  }, []);
  const unfreeze = useCallback(() => {
    const m = mainRef.current;
    if (!m || m.style.position !== "fixed") return;
    Object.assign(m.style, { position: "", top: "", left: "", right: "" });
    window.scrollTo({ top: savedY.current, behavior: "instant" as ScrollBehavior });
  }, []);

  /** Affiche la fiche `id` dans la feuille (sans toucher à l'historique). */
  const show = useCallback(
    (id: number) => {
      const seq = ++openSeq.current;
      const t0 = performance.now();
      const since = () => Math.round(performance.now() - t0);
      const card = cardsById.current.get(id) ?? null;
      const head = !!peekPreview(id);
      setOpenId(id);
      setPeek(peekFor(id, card, pref));
      setLoaded(null);
      setError(null);
      setTiming(null);
      // Une fiche ouverte depuis une autre (relations) : on repart du haut.
      if (sheet.current) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });

      // L'aperçu pas encore là (carte jamais vue, ni dans un paquet) : il
      // remplit le haut dès son arrivée.
      if (!head && !dataReady.has(id)) {
        fetchPreview(id)
          .then((p) => {
            warmHead(p);
            if (seq === openSeq.current) setPeek(peekFor(id, card, pref));
          })
          .catch(() => {});
      }

      let code = pageReady ? 0 : -1;
      let data = dataReady.has(id) ? 0 : -1;
      const codeP = loadFichePage().then((P) => ((code = code < 0 ? since() : code), P));
      const dataP = loadFicheData(id).then((d) => ((data = data < 0 ? since() : data), d));
      Promise.all([codeP, dataP])
        .then(async ([Page, props]) => {
          const imgs = heroImages(props).slice(0, 2).map((u) => decodeImage(u));
          await Promise.race([Promise.all(imgs), new Promise((r) => setTimeout(r, DECODE_WAIT_MS))]);
          /* Pas de montage de la fiche complète PENDANT le fondu : mesuré,
             il gelait la page 180 ms en pleine animation.
             Le haut de fiche (léger) apparaît seul, la fiche le remplace à
             l'arrivée. */
          await openAnim.current?.catch(() => {});
          if (seq !== openSeq.current) return;
          startTransition(() => setLoaded({ Page, props }));
          requestAnimationFrame(() => seq === openSeq.current && setTiming({ code, data, shown: since(), head }));
        })
        .catch((e) => seq === openSeq.current && setError(String(e?.message || e)));
    },
    [pref],
  );

  /** Ouvre (ou remplace) la fiche et pousse son URL dans l'historique. */
  const open = useCallback(
    (id: number) => {
      const prefix = window.location.pathname.startsWith("/fr/") ? "/fr" : "/en";
      /* Un état que le routeur de Next comprend : un Retour plus tard depuis une
         AUTRE page y ramène la vraie fiche. `labPopup` dit que c'est à nous. */
      window.history.pushState(
        {
          __N: true,
          url: `${ROUTE}?id=${id}`,
          as: `/en/anime/${id}`,
          options: {},
          key: Math.random().toString(36).slice(2, 10),
          labPopup: id,
        },
        "",
        `${prefix}/anime/${id}`,
      );
      depth.current++;
      if (openId == null) enter();
      show(id);
    },
    [openId, show, enter],
  );

  /* Fermer : la fiche descend et s'efface, la grille réapparaît dessous à
     l'endroit où on l'avait laissée. Pas de garde reduced-motion : le Chrome
     de Luc répond `reduce` et ne verrait jamais l'animation demandée. */
  const closing = useRef(false);
  const finish = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    openSeq.current++;
    depth.current = 0;
    const done = () => {
      closing.current = false;
      setOpenId(null);
      setLoaded(null);
      setPeek(null);
    };
    const el = sheet.current;
    if (!el) return done();
    // Le même fondu court, à l'envers.
    const opts = { duration: 120, easing: "ease-in", fill: "forwards" as const };
    chrome.current?.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    el.animate([{ opacity: 1 }, { opacity: 0 }], opts).finished.then(done, done);
  }, []);

  /** Fermer = revenir à la grille, en défaisant TOUTES les fiches empilées. */
  const close = useCallback(() => {
    if (depth.current > 0) window.history.go(-depth.current);
    else finish();
  }, [finish]);

  /* Retour / Avant : la pop-up gère elle-même ses entrées, Next ne doit pas
     naviguer vers la vraie fiche tant que la grille est là. */
  useEffect(() => {
    router.beforePopState(({ as }) => {
      const m = as.split(/[?#]/)[0].match(/^\/(?:en|fr)\/anime\/(\d+)/);
      const st = window.history.state;
      if (m && st?.labPopup) {
        // Avant (ou retour vers une fiche précédente) : on la montre ici.
        if (openId == null) enter();
        depth.current = Math.max(1, depth.current - 1);
        show(Number(m[1]));
        return false;
      }
      if (as.includes("/lab/fiche-popup")) {
        if (openId != null) finish();
        return false;
      }
      return true;
    });
    return () => router.beforePopState(() => true);
  }, [router, openId, show, finish, enter]);

  /* Filet : une entrée d'historique sans état Next (le routeur ne consulte
     alors pas beforePopState) qui ramène à la grille ferme quand même. */
  useEffect(() => {
    const onPop = () => {
      if (openId != null && window.location.pathname.includes("/lab/fiche-popup")) finish();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openId, finish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openId != null && !document.querySelector("[role=dialog]:not(.lab-fiche-sheet)")) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, close]);

  /* En quittant la page fiche ouverte (un lien de la fiche) : rien ne doit
     rester bloqué. */
  useEffect(() => () => unfreeze(), [unfreeze]);

  /* Ouverture et fermeture, avant la peinture (pas d'image à la mauvaise
     hauteur de défilement). */
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    const isOpen = openId != null;
    if (isOpen && !wasOpen.current) {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      /* Un fondu court, rien d'autre (04/12, Luc : le glissement et le fondu
         long avec léger déplacement ont été jugés moches ; « plus simple »).
         La 1re image coûte ~130 ms (feuille + grille figée) : elle est peinte
         invisible et le fondu part à l'image d'après, sinon il serait mangé. */
      const els = [sheet.current, chrome.current];
      const release = openDone.current;
      els.forEach((e) => e && (e.style.opacity = "0"));
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          els.forEach((e) => e && (e.style.opacity = ""));
          const anims = els.map((e) => e?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" }));
          if (anims[0]) anims[0].finished.then(release, release);
          else release?.();
        }),
      );
      closeBtn.current?.focus({ preventScroll: true });
    } else if (!isOpen && wasOpen.current) {
      unfreeze();
      returnFocus.current?.focus?.({ preventScroll: true });
    }
    wasOpen.current = isOpen;
  }, [openId, unfreeze]);

  /* Un lien vers un AUTRE anime, dans la fiche : on reste dans la feuille. */
  const onSheetClickCapture = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.target === "_blank") return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const m = url.pathname.match(ANIME_LINK);
    if (!m) return;
    e.preventDefault();
    e.stopPropagation();
    const id = Number(m[1]);
    if (id !== openId) open(id);
  };

  const Page = loaded?.Page;
  const fmt = (n: number) => (n <= 0 ? "prêt" : `${n} ms`);

  return (
    <>
      <Head>
        <title>Essai — fiche en pop-up • AniScroll</title>
        <meta name="robots" content="noindex" />
      </Head>
      <Navbar />
      <main ref={mainRef} className="mx-auto max-w-6xl px-4 pb-16 pt-24">
        <h1 className="font-outfit text-2xl font-bold text-white">Essai : la fiche en pop-up</h1>
        <p className="mt-1 font-karla text-sm text-white/60">
          Clique une carte : la vraie fiche s'ouvre par-dessus. ✕, Retour ou Échap pour la
          fermer. Page de test, non référencée.
        </p>
        {cards?.length === 0 && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl bg-white/5 px-4 py-3 font-karla text-sm text-white/70">
            AniList ne répond pas pour l'instant (trop de requêtes en une minute) : aucune carte à afficher.
            <button
              type="button"
              onClick={() => loadCards(true)}
              className="rounded-lg bg-white px-3 py-1.5 font-semibold text-black"
            >
              Réessayer
            </button>
          </div>
        )}
        <div ref={grid} className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {(cards ?? Array.from({ length: 12 }, () => null)).map((c, i) =>
            c ? (
              <a
                key={c.id}
                data-id={c.id}
                href={`/en/anime/${c.id}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  open(c.id);
                }}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "mouse") return;
                  hover.current = window.setTimeout(() => warm(c.id), 150);
                }}
                onPointerLeave={() => hover.current != null && clearTimeout(hover.current)}
                onPointerDown={() => warm(c.id)}
                className="group block"
              >
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-white/5">
                  <Image
                    src={coverUrl(c.coverImage, "card") || ""}
                    alt=""
                    fill
                    sizes="200px"
                    className="object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                </div>
                <p className="mt-2 line-clamp-2 font-karla text-sm font-bold text-white">{pickTitle(c.title, pref)}</p>
              </a>
            ) : (
              <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-white/5" />
            ),
          )}
        </div>
      </main>

      {openId != null && (
        <>
          <div
            ref={sheet}
            role="dialog"
            aria-modal="true"
            aria-label={peek?.title || "Fiche"}
            onClickCapture={onSheetClickCapture}
            className="lab-fiche-sheet relative z-[9990] min-h-screen bg-primary"
          >
            {Page && loaded ? (
              <Page key={openId} {...loaded.props} popup />
            ) : error ? (
              <div className="grid h-full place-items-center p-10 text-center font-karla text-white/70">
                <div>
                  <p>La fiche n&apos;a pas pu s&apos;ouvrir ici ({error}).</p>
                  <a className="mt-3 inline-block text-action underline" href={`/en/anime/${openId}`}>
                    Ouvrir la page normale
                  </a>
                </div>
              </div>
            ) : peek && !mobile && dataReady.get(openId)?.info && !dataReady.get(openId).info.isAdult ? (
              <HeroHead
                key={openId}
                props={dataReady.get(openId)}
                userName={session?.user?.name}
                guest={sessionStatus === "unauthenticated"}
              />
            ) : peek ? (
              <AnimeSkeleton peek={peek} mobile={mobile} />
            ) : null}
          </div>
          {/* Hors de la feuille : flottants dedans, ils repoussaient le haut de
              la fiche (bande vide de ~60 px au-dessus de la bannière). */}
          <div ref={chrome} className="pointer-events-none fixed right-6 z-[9991] flex items-center gap-2" style={{ top: navH + 12 }}>
            {timing && (
              <span className="rounded-full bg-black/60 px-3 py-1 font-karla text-xs text-white/70">
                {timing.head ? "haut préchargé · " : ""}code {fmt(timing.code)} · données {fmt(timing.data)} · fiche en{" "}
                {timing.shown} ms
              </span>
            )}
            <button
              ref={closeBtn}
              type="button"
              onClick={close}
              aria-label="Fermer la fiche"
              className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/20 backdrop-blur hover:bg-action"
            >
              {X_ICON}
            </button>
          </div>
          {/* La barre de défilement du profil, sur la fenêtre. */}
          <PageScrollbar />
        </>
      )}
    </>
  );
}
