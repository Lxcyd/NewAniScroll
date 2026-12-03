/**
 * ESSAI (25/11/2026, Luc) : LA FICHE ANIME EN POP-UP, comme free.cine-track.
 *
 *   /fr/lab/fiche-popup
 *
 * Un clic sur une carte n'ouvre pas une nouvelle page : la VRAIE fiche (le même
 * composant que /fr/anime/<id>, les mêmes données) s'affiche par-dessus la
 * grille, qui reste en place. L'URL devient celle de la fiche (partageable,
 * rechargeable), et Retour / Échap / clic à côté la referment.
 *
 * Le supprimer retire l'essai. Il ne laisse ailleurs que la prop `popup` de la
 * page fiche (pages/en/anime/[...id].tsx), inerte sans lui.
 *
 * Comment : le code de la fiche est demandé au chargeur de pages de Next
 * (`pageLoader.loadPage`, le même morceau que la navigation normale : rien
 * n'est téléchargé deux fois) ; ses données, à la même URL que la navigation
 * normale (`/_next/data/...`), donc au même cache Cloudflare.
 *
 * VITESSE (03/12/2026) :
 *  - le code part dès que la grille est peinte (et, sur téléphone, la mise en
 *    page mobile qui est un chunk à part) ;
 *  - les données des cartes VUES à l'écran (300 ms) partent au repos du
 *    navigateur, 2 à la fois, 12 par visite, rien en économie de données ; au
 *    survol (150 ms) ou à l'appui, celles de la carte ET ses images du haut ;
 *  - au clic, la feuille montre tout de suite l'aperçu rempli de la fiche
 *    (AnimeSkeleton : couverture et titre de la carte, aux cotes du Hero) ;
 *  - la fiche est montée quand bannière et couverture sont décodées (150 ms
 *    d'attente au plus), dans une transition.
 */
import Head from "next/head";
import Image from "next/image";
import { startTransition, useCallback, useEffect, useRef, useState, type ComponentType } from "react";

import { Navbar } from "@/components/shared/NavBar";
import AnimeSkeleton, { type AnimePeek } from "@/components/shared/route-skeletons/AnimeSkeleton";
import { coverUrl } from "@/lib/images/cover";
import { fanartSrcNow } from "@/lib/images/fanartFallback";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

const ROUTE = "/en/anime/[...id]";
const MOBILE_UA = /^.*(Android|android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini).*$/;

/** Combien de temps une fiche chargée reste prête dans la pop-up. Le SSR est
    caché 6 h au bord : 10 min ne montrent rien de plus vieux que lui. */
const DATA_HOLD_MS = 10 * 60_000;
const VISIBLE_MS = 300;
const VISIBLE_MAX = 12;
const VISIBLE_PARALLEL = 2;
const DECODE_WAIT_MS = 150;

type Card = { id: number; title: any; coverImage: any; status?: string };
type Loaded = { Page: ComponentType<any>; props: any };
type Timing = { code: number; data: number; shown: number };

const isMobile = () => MOBILE_UA.test(navigator.userAgent);
const saveData = () => !!(navigator as any).connection?.saveData;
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

/** Intention sur une carte (survol, appui) : code, données, puis images. */
function warm(id: number) {
  loadFichePage().catch(() => {});
  loadFicheData(id)
    .then((props) => heroImages(props).forEach((u) => void decodeImage(u)))
    .catch(() => {});
}

/** Les cartes vues : données seulement, au repos, en file bornée. */
const visibleQueue: number[] = [];
const visibleSeen = new Set<number>();
let visibleRunning = 0;
function queueVisible(id: number) {
  if (saveData() || visibleSeen.has(id) || visibleSeen.size >= VISIBLE_MAX) return;
  visibleSeen.add(id);
  visibleQueue.push(id);
  pumpVisible();
}
function pumpVisible() {
  while (visibleRunning < VISIBLE_PARALLEL && visibleQueue.length) {
    const id = visibleQueue.shift()!;
    visibleRunning++;
    idle(() => {
      loadFicheData(id)
        .catch(() => {})
        .finally(() => {
          visibleRunning--;
          pumpVisible();
        });
    });
  }
}

/* ── La page ────────────────────────────────────────────────────────── */

export default function FichePopupLab() {
  const pref = useTitlePref();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [peek, setPeek] = useState<AnimePeek | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timing, setTiming] = useState<Timing | null>(null);
  const [mobile, setMobile] = useState(false);
  const pushed = useRef(false);
  const sheet = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const hover = useRef<number | null>(null);
  const openSeq = useRef(0);

  useEffect(() => {
    setMobile(isMobile());
    fetch("/api/v2/catalog/trending?page=1")
      .then((r) => r.json())
      .then((j) => setCards(j?.media || []))
      .catch(() => setCards([]));
  }, []);

  // Le code de la fiche, dès que la grille est peinte.
  useEffect(() => {
    if (cards) idle(() => loadFichePage().catch(() => {}), 500);
  }, [cards]);

  // Les cartes vues à l'écran (300 ms au moins) : leurs données au repos.
  useEffect(() => {
    if (!cards?.length || !grid.current || typeof IntersectionObserver === "undefined") return;
    const timers = new Map<Element, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = Number((e.target as HTMLElement).dataset.id);
          if (e.isIntersecting) {
            timers.set(e.target, window.setTimeout(() => queueVisible(id), VISIBLE_MS));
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

  const open = useCallback(
    (c: Card) => {
      const id = c.id;
      const seq = ++openSeq.current;
      const t0 = performance.now();
      const since = () => Math.round(performance.now() - t0);
      const known = dataReady.get(id);
      setOpenId(id);
      setPeek({
        title: pickTitle(c.title, pref),
        banner: known?.info?.bannerImage ?? null,
        cover: coverUrl(c.coverImage, "full") || null,
        genres: known?.info?.genres ?? [],
      });
      setLoaded(null);
      setError(null);
      setTiming(null);
      /* L'URL de la fiche, avec un état que le routeur de Next comprend : un
         Retour plus tard depuis une AUTRE page y ramène la vraie fiche. */
      const prefix = window.location.pathname.startsWith("/fr/") ? "/fr" : "/en";
      window.history.pushState(
        { __N: true, url: `${ROUTE}?id=${id}`, as: `/en/anime/${id}`, options: {}, key: Math.random().toString(36).slice(2, 10) },
        "",
        `${prefix}/anime/${id}`,
      );
      pushed.current = true;
      document.documentElement.style.overflow = "hidden";

      let code = pageReady ? 0 : -1;
      let data = known ? 0 : -1;
      const codeP = loadFichePage().then((P) => ((code = code < 0 ? since() : code), P));
      const dataP = loadFicheData(id).then((d) => ((data = data < 0 ? since() : data), d));
      dataP
        .then((props) => {
          // La bannière servie (résolue au serveur) remplit l'aperçu dès qu'elle est connue.
          setPeek((p) => (p && !p.banner ? { ...p, banner: props?.info?.bannerImage ?? null, genres: props?.info?.genres ?? [] } : p));
          heroImages(props).forEach((u) => void decodeImage(u));
        })
        .catch(() => {});
      Promise.all([codeP, dataP])
        .then(async ([Page, props]) => {
          const imgs = heroImages(props).slice(0, 2).map(decodeImage);
          await Promise.race([Promise.all(imgs), new Promise((r) => setTimeout(r, DECODE_WAIT_MS))]);
          if (seq !== openSeq.current) return;
          startTransition(() => setLoaded({ Page, props }));
          requestAnimationFrame(() => seq === openSeq.current && setTiming({ code, data, shown: since() }));
        })
        .catch((e) => seq === openSeq.current && setError(String(e?.message || e)));
    },
    [pref],
  );

  const finish = useCallback(() => {
    openSeq.current++;
    setOpenId(null);
    setLoaded(null);
    setPeek(null);
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  }, []);

  /** Fermer = revenir dans l'historique : l'URL redevient celle de la grille. */
  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else finish();
  }, [finish]);

  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname.includes("/lab/fiche-popup")) {
        pushed.current = false;
        finish();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openId != null && !document.querySelector("[role=dialog]:not(.lab-fiche-sheet)")) close();
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, [openId, close, finish]);

  /* En quittant la page de test fiche ouverte (un lien de la fiche) : rien ne
     doit rester bloqué. */
  useEffect(() => () => {
    document.documentElement.style.overflow = "";
  }, []);

  // Entrée de la feuille : Web Animations, sans `transform` résiduel (il
  // casserait les éléments `fixed` de la fiche : lightbox, menus).
  useEffect(() => {
    if (openId == null) return;
    sheet.current?.animate(
      [
        { opacity: 0, transform: "translateY(24px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
    sheet.current?.scrollTo(0, 0);
  }, [openId]);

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
          Clique une carte : la vraie fiche s&apos;ouvre par-dessus. Retour, Échap ou clic à côté pour la fermer.
          Page de test, non référencée.
        </p>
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
                  open(c);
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
          className="lab-fiche fixed inset-0 z-[10000] bg-black/70 backdrop-blur-sm"
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <div
            ref={sheet}
            role="dialog"
            aria-modal="true"
            className="lab-fiche-sheet absolute inset-0 overflow-y-auto overscroll-contain bg-primary md:inset-x-[4vw] md:bottom-0 md:top-6 md:rounded-t-3xl md:shadow-[0_-20px_60px_rgba(0,0,0,.6)]"
          >
            <button
              type="button"
              onClick={close}
              aria-label="Fermer"
              className="sticky top-3 z-[10001] float-right mr-3 mt-3 grid h-10 w-10 place-items-center rounded-full bg-black/60 text-xl text-white ring-1 ring-white/20 backdrop-blur hover:bg-action"
            >
              ✕
            </button>
            {timing && (
              <span className="sticky top-4 z-[10001] float-right mr-2 mt-4 rounded-full bg-black/60 px-3 py-1 font-karla text-xs text-white/70">
                code {fmt(timing.code)} · données {fmt(timing.data)} · affichée en {timing.shown} ms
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
        </div>
      )}
    </>
  );
}
