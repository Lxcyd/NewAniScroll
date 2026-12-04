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
 * STYLE (04/12/2026, Luc : « la 2 et la 7, et garder la nav bar ») :
 *  - la barre de navigation du site reste visible et cliquable au-dessus ;
 *  - la fiche est une feuille qui monte jusque sous elle (style 02), poignée
 *    en haut, ✕ en haut à droite, et on la ferme en la glissant vers le bas ;
 *  - une pilule « Fermer la fiche » flotte en bas au centre (style 07) ;
 *  - Retour du navigateur, Échap et clic à côté ferment aussi.
 *
 * VITESSE, deux étages :
 *  1. LE HAUT DE FICHE (bannière, couverture, logo, titre, genres, synopsis)
 *     de chaque carte vue à l'écran : l'aperçu de survol /api/v2/preview v3
 *     (~1 Ko, caché 24 h au bord, lu dans Turso). Au clic, la feuille le peint
 *     tout de suite aux cotes du Hero (AnimeSkeleton) ;
 *  2. LA FICHE COMPLÈTE (/_next/data, ~70 Ko) : au survol (150 ms) et à
 *     l'appui seulement : une fiche froide coûte des points AniList (voir
 *     onCardSeen).
 *  Rien en économie de données. La fiche est montée quand sa bannière et sa
 *  couverture sont décodées (150 ms d'attente au plus).
 *
 * Un lien de la fiche vers un AUTRE anime (relations, recommandations) ouvre
 * celui-ci dans la même feuille ; Retour revient au précédent. Tout autre lien
 * (lecture, profil…) est une vraie navigation.
 *
 * Le supprimer retire l'essai. Il ne laisse ailleurs que la prop `popup` de la
 * page fiche et `suppressNavBackdrop` (lib/color/navContrast.ts), inertes sans lui.
 */
import Head from "next/head";
import Image from "next/image";
import { useRouter } from "next/router";
import { startTransition, useCallback, useEffect, useRef, useState, type ComponentType } from "react";

import { Navbar } from "@/components/shared/NavBar";
import AnimeSkeleton, { type AnimePeek } from "@/components/shared/route-skeletons/AnimeSkeleton";
import { suppressNavBackdrop } from "@/lib/color/navContrast";
import { coverUrl } from "@/lib/images/cover";
import { fanartSrcNow } from "@/lib/images/fanartFallback";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

const ROUTE = "/en/anime/[...id]";
const MOBILE_UA = /^.*(Android|android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini).*$/;
const ANIME_LINK = /^\/(?:en|fr)\/anime\/(\d+)(?:\/[^/?#]*)?\/?$/;

/** Combien de temps une fiche chargée reste prête dans la pop-up. Le SSR est
    caché 6 h au bord : 10 min ne montrent rien de plus vieux que lui. */
const DATA_HOLD_MS = 10 * 60_000;
const VISIBLE_MS = 300;
const PREVIEW_MAX = 40;
const DECODE_WAIT_MS = 150;
const SWIPE_CLOSE_PX = 120;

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
function loadFicheData(id: number): Promise<any> {
  let p = dataCache.get(id);
  if (!p) {
    p = fetch(dataHref(id), { credentials: "same-origin", headers: { "x-nextjs-data": "1" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => {
        if (!j?.pageProps || j.pageProps.__N_REDIRECT || j.notFound) throw new Error("redirection");
        dataReady.set(id, j.pageProps);
        return j.pageProps;
      });
    p.catch(() => dataCache.delete(id));
    dataCache.set(id, p);
    const mine = p;
    setTimeout(() => {
      if (dataCache.get(id) !== mine) return;
      dataCache.delete(id);
      dataReady.delete(id);
    }, DATA_HOLD_MS);
  }
  return p;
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
function decodeImage(src: string): Promise<void> {
  let p = decoded.get(src);
  if (!p) {
    const img = new window.Image();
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
  fetchPreview(id).then(warmHead).catch(() => {});
  loadFicheData(id)
    .then((props) => heroImages(props).forEach((u) => void decodeImage(u)))
    .catch(() => {});
}

/** Le haut de fiche, peint avant la fiche : aperçu v3, sinon la carte. */
function peekFor(id: number, card: Card | null, pref: any): AnimePeek {
  const p = peekPreview(id) || null;
  const info = dataReady.get(id)?.info;
  const logo = p?.titleImage ? { url: fanartSrcNow(p.titleImage.first) as string, kind: p.titleImage.kind } : null;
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
    description: p?.description ?? null,
  };
}

/* Les cartes vues : l'aperçu seulement (40 au plus). Il lit Turso d'abord,
   donc il ne coûte rien à AniList.
   La fiche complète n'est plus préchargée à la vue (04/12/2026) : une fiche
   froide coûte plusieurs points AniList, sur un budget de 30/min partagé par
   TOUT le serveur. Six fiches par visiteur ont vidé la minute dès le premier
   chargement en local, puis le catalogue lui-même a pris un 429 (page vide).
   Elle part au survol et à l'appui (`warm`), une à la fois. */
const seenPreview = new Set<number>();
function onCardSeen(id: number) {
  if (saveData()) return;
  if (!seenPreview.has(id) && seenPreview.size < PREVIEW_MAX) {
    seenPreview.add(id);
    idle(() => void fetchPreview(id));
  }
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
    loadCards();
  }, []);

  useEffect(() => {
    cardsById.current = new Map((cards || []).map((c) => [c.id, c]));
    // Le code de la fiche, dès que la grille est peinte.
    if (cards) idle(() => loadFichePage().catch(() => {}), 500);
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
            timers.set(e.target, window.setTimeout(() => onCardSeen(id), VISIBLE_MS));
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
      sheet.current?.scrollTo(0, 0);

      // L'aperçu pas encore là (carte jamais vue) : il remplit le haut dès son arrivée.
      if (!head) {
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
          const imgs = heroImages(props).slice(0, 2).map(decodeImage);
          await Promise.race([Promise.all(imgs), new Promise((r) => setTimeout(r, DECODE_WAIT_MS))]);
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
      if (openId == null) {
        returnFocus.current = document.activeElement as HTMLElement | null;
        suppressNavBackdrop(true);
        const nav = document.querySelector(".as-navbar") as HTMLElement | null;
        setNavH(nav ? Math.round(nav.getBoundingClientRect().height) : 64);
        document.documentElement.classList.add("lab-popup-open");
        document.documentElement.style.overflow = "hidden";
      }
      show(id);
    },
    [openId, show],
  );

  const finish = useCallback(() => {
    openSeq.current++;
    depth.current = 0;
    setOpenId(null);
    setLoaded(null);
    setPeek(null);
    suppressNavBackdrop(false);
    document.documentElement.classList.remove("lab-popup-open");
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    returnFocus.current?.focus?.({ preventScroll: true });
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
        if (openId == null) {
          suppressNavBackdrop(true);
          document.documentElement.classList.add("lab-popup-open");
          document.documentElement.style.overflow = "hidden";
        }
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
  }, [router, openId, show, finish]);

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
  useEffect(
    () => () => {
      suppressNavBackdrop(false);
      document.documentElement.classList.remove("lab-popup-open");
      document.documentElement.style.overflow = "";
    },
    [],
  );

  // Entrée de la feuille : elle monte (Web Animations, sans `transform`
  // résiduel qui casserait les éléments `fixed` de la fiche).
  const wasOpen = useRef(false);
  useEffect(() => {
    const isOpen = openId != null;
    if (isOpen && !wasOpen.current) {
      sheet.current?.animate(
        [{ transform: "translateY(60px)", opacity: 0.4 }, { transform: "none", opacity: 1 }],
        { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
      closeBtn.current?.focus({ preventScroll: true });
    }
    wasOpen.current = isOpen;
  }, [openId]);

  /* Glisser la poignée vers le bas ferme la feuille. */
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const onHandleDown = (e: React.PointerEvent) => {
    drag.current = { y: e.clientY, dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e: React.PointerEvent) => {
    if (!drag.current || !sheet.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.y);
    sheet.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onHandleUp = () => {
    const d = drag.current;
    drag.current = null;
    const el = sheet.current;
    if (!d || !el) return;
    if (d.dy > SWIPE_CLOSE_PX) {
      el.style.transform = "";
      close();
      return;
    }
    el.animate([{ transform: `translateY(${d.dy}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
    el.style.transform = "";
  };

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
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-24">
        <h1 className="font-outfit text-2xl font-bold text-white">Essai : la fiche en pop-up</h1>
        <p className="mt-1 font-karla text-sm text-white/60">
          Clique une carte : la vraie fiche monte par-dessus. ✕, « Fermer la fiche », Retour, Échap, clic à côté
          ou glisser la poignée vers le bas pour la fermer. Page de test, non référencée.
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
        <div
          className="lab-fiche fixed inset-0 z-[9990] bg-black/60 backdrop-blur-[2px]"
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <div
            ref={sheet}
            role="dialog"
            aria-modal="true"
            aria-label={peek?.title || "Fiche"}
            onClickCapture={onSheetClickCapture}
            className="lab-fiche-sheet absolute inset-x-0 bottom-0 overflow-y-auto overscroll-contain rounded-t-3xl bg-primary shadow-[0_-24px_70px_rgba(0,0,0,.6)] md:inset-x-6"
            style={{ top: navH + (mobile ? 4 : 10) }}
          >
            {/* Poignée : on peut tirer la feuille vers le bas pour la fermer. */}
            <div
              onPointerDown={onHandleDown}
              onPointerMove={onHandleMove}
              onPointerUp={onHandleUp}
              onPointerCancel={onHandleUp}
              className="sticky top-0 z-[3] -mb-7 flex h-7 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
            >
              <div className="h-[5px] w-14 rounded-full bg-white/60 shadow-[0_1px_6px_rgba(0,0,0,.5)]" />
            </div>
            <button
              ref={closeBtn}
              type="button"
              onClick={close}
              aria-label="Fermer la fiche"
              className="sticky top-3 z-[4] float-right mr-3 mt-3 grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/20 backdrop-blur hover:bg-action"
            >
              {X_ICON}
            </button>
            {timing && (
              <span className="sticky top-5 z-[4] float-right mr-2 mt-5 rounded-full bg-black/60 px-3 py-1 font-karla text-xs text-white/70">
                {timing.head ? "haut préchargé · " : ""}code {fmt(timing.code)} · données {fmt(timing.data)} · fiche en{" "}
                {timing.shown} ms
              </span>
            )}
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
            ) : peek ? (
              <AnimeSkeleton peek={peek} mobile={mobile} />
            ) : null}
          </div>
          {/* Style 07 : la sortie dite en toutes lettres, sous le pouce. */}
          <button
            type="button"
            onClick={close}
            className="absolute bottom-6 left-1/2 z-[5] inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-6 py-3.5 font-outfit text-[15px] font-bold text-[#0c0d10] shadow-[0_14px_40px_rgba(0,0,0,.6)] transition-transform hover:scale-[1.03]"
          >
            {X_ICON}
            Fermer la fiche
          </button>
          <style>{`
            .lab-popup-open .as-navbar { background: #121318 !important; }
          `}</style>
        </div>
      )}
    </>
  );
}
