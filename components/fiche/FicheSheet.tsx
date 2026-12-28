/**
 * LA FICHE EN POP-UP, SUR TOUT LE SITE (04/12/2026, docs/PRECHARGEMENT-PLAN.md §3).
 *
 * Reprise de l'essai /lab/fiche-popup, validé par Luc : un clic sur un anime
 * (lib/fiche/popupLinks.ts) ouvre la VRAIE fiche (le composant de
 * /en/anime/<id>, les mêmes props) par-dessus la page, qui reste en place,
 * figée à son défilement. L'URL devient celle de la fiche : partageable, et
 * un rechargement donne la vraie page (SEO inchangé).
 *
 *  - fondu 160 ms à l'ouverture, 120 ms à la fermeture ; ✕, Retour, Échap ;
 *  - un lien vers un autre anime, dans la fiche, la remplace (Retour revient) ;
 *    tout autre lien (lecture, profil…) est une vraie navigation : la feuille
 *    se ferme d'elle-même ;
 *  - le haut de la fiche est peint d'abord (vrai Hero si la fiche est prête,
 *    sinon le squelette), la fiche complète après le fondu ;
 *  - au clic, la file de préchargement passe au premier plan (lib/fiche) ;
 *  - les vues sont comptées (événement `aniscroll:virtual-page`, _app) ; le
 *    <Head> est celui de la fiche (elle le pose elle-même, comme sa page).
 *
 * Monté par _app au repos (son code n'est pas dans le chunk commun).
 */
import { readFavouriteIds } from "@/lib/anilist/favouritesCache";
import { useRouter } from "next/router";
import { createPortal } from "react-dom";
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { useSession } from "next-auth/react";
import { CLOSE_BTN, X_ICON } from "./closeButton";
import { useTranslation } from "react-i18next";

import { Navbar } from "@/components/shared/NavBar";
import { skipNextPageTransition } from "@/lib/ui/pageTransition";
import AnimeSkeleton, { type AnimePeek } from "@/components/shared/route-skeletons/AnimeSkeleton";
import { TabBar, tabList } from "@/components/anime/v2/Tabs";
import { OverviewHead } from "@/components/anime/v2/Overview";
import Hero from "@/components/anime/v2/Hero";
import heroStyles from "@/components/anime/v2/styles.module.css";
import { parseDescription, slugifyTitle } from "@/components/anime/v2/helpers";
import { recharge } from "@/lib/ui/recharge";
import { getLang } from "@/lib/i18n/languagePref";
import { peekTranslation } from "@/lib/i18n/useTranslatedText";
import { seedListStatus, resumeWatchUrl } from "@/lib/list/seedStatus";
import { DEFAULT_SERVER_ID } from "@/lib/servers";
import { fanartSrcNow } from "@/lib/images/fanartFallback";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { P, background, dropWaiting, foreground } from "@/lib/fiche/scheduler";
import { PREVIEW_ATTR } from "@/lib/preview/anchor";
import { decodeImage, heroImages, intent, isMissing, isMobileUA, loadFiche, loadFicheOrPage, newPage, readyProps, seedReady, STALE_BUILD } from "@/lib/fiche/store";
import { startPagePrefetch, watchFiche } from "@/lib/fiche/pages";
import { warmAround } from "@/lib/fiche/around";
import { handWatchToRouter, setAnimeIntent } from "@/lib/navigation/warmAnimeData";
import { usePullDismiss } from "@/lib/mobile/usePullDismiss";
import { basePile, indexPile } from "@/lib/mobile/pile";
import { deConfort, demandes, enRoute } from "@/lib/mobile/enRoute";
import { baseGardee, LECTURE, lectureGardee, memePage, racinePage, revient, surLecture } from "@/lib/mobile/gardees";
import { Gel } from "@/components/mobile/PagesGardees";
import { oublieDepart } from "@/lib/mobile/backStack";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { tire } from "./PageCloseButton";
import { setOffset } from "@/lib/mobile/spring";
import { registerAdopter, registerOpener, setSheetCovering, setUnderAsleep } from "@/lib/fiche/popupLinks";

const ROUTE = "/en/anime/[...id]";
const HOME = "/en";
const DECODE_WAIT_MS = 150;

type Loaded = { Page: ComponentType<any>; props: any };
/** Au doigt, une fiche recouverte par une autre reste montee, cachee : y revenir est
    immediat (24/12/2026, Luc). Une seule : Safari ferme une page trop lourde. */
type Gardee = { id: number; loaded: Loaded; peek: AnimePeek | null; y: number };
const GARDEES_MAX = 1;

/** Une fiche gardee ne se redessine pas quand sa voisine change. */
const Contenu = memo(function Contenu({ loaded }: { loaded: Loaded }) {
  const { Page, props } = loaded;
  return <Page {...props} popup />;
});

/* ── La page dessous dort (07/12/2026, docs/FICHE-POIDS-PLAN.md §A) ───── */

/** Vidéos de décor (muettes) arrêtées sous la feuille, relancées au réveil.
    Une vidéo qui fait du son (musique d'un profil) continue. */
const sleptVideos = new Set<HTMLVideoElement>();

/** Une fois le fondu d'ouverture fini : le navigateur ne met plus en page ni
    ne peint la page dessous (`content-visibility: hidden` garde son état de
    rendu : elle reparaît sans tout recalculer), ses vidéos de décor s'arrêtent. */
function sleepUnder(root: HTMLElement) {
  if (root.style.position !== "fixed") return;
  root.style.setProperty("content-visibility", "hidden");
  root.querySelectorAll("video").forEach((v) => {
    if (!v.paused && (v.muted || v.volume === 0)) {
      v.pause();
      sleptVideos.add(v);
    }
  });
}

/** La page dessous se redessine, ses vidéos restent arrêtées. */
function reveille(root: HTMLElement | null) {
  root?.style.removeProperty("content-visibility");
}

/** Avant tout ce qui doit revoir la page : le fondu de fermeture, le retour
    au défilement (sans hauteur, la page reviendrait en haut). */
function wakeUnder(root: HTMLElement | null) {
  reveille(root);
  sleptVideos.forEach((v) => v.isConnected && v.play().catch(() => {}));
  sleptVideos.clear();
}

/** Ce que coûte chaque ouverture, jalon par jalon (ms depuis le clic), pour
    les mesures (docs/PRECHARGEMENT-PLAN.md, tour 2) : `window.__ficheTrace`,
    les 20 dernières. `src` : ready (déjà là), fetch (bord), page (rendu serveur). */
type Trace = { id: number; t0: number; head?: number; src?: string; data?: number; imgs?: number; imgsOk?: boolean; mount?: number; paint?: number };
function pushTrace(t: Trace) {
  const w = window as any;
  (w.__ficheTrace ||= []).push(t);
  if (w.__ficheTrace.length > 20) w.__ficheTrace.shift();
}

/* ── Le code de la fiche ─────────────────────────────────────────────── */

function nextRouter(): any {
  return (window as any).next?.router;
}

/** Le code de la fiche, et ses feuilles de style (en production, Next ne les
    pose qu'au changement de page : on les pose nous-mêmes, au même format). */
let pagePromise: Promise<ComponentType<any>> | null = null;
let pageReady: ComponentType<any> | null = null;
export function loadFichePage(): Promise<ComponentType<any>> {
  if (!pagePromise) {
    const p: Promise<ComponentType<any>> = nextRouter()
      .pageLoader.loadPage(ROUTE)
      .then((r: any) => {
        /* NOT `data-n-href` (05/12/2026) : Next switches every
           `style[data-n-href]` that is not the current page's off on each
           route change (`media="x"`). Reusing its tag — or naming ours like
           it — left the sheet without its CSS « parfois » (Luc : the Details,
           Tags and External sites boxes gone) : after a real fiche page was
           left, or after any navigation once ours was in. Our own copy,
           under our own attribute, stays on. */
        for (const s of r.styleSheets || []) {
          if (document.querySelector(`style[data-fiche-css="${s.href}"]`)) continue;
          const el = document.createElement("style");
          el.setAttribute("data-fiche-css", s.href);
          el.appendChild(document.createTextNode(s.text));
          document.head.appendChild(el);
        }
        pageReady = r.page as ComponentType<any>;
        return pageReady;
      });
    p.catch(() => (pagePromise = null));
    pagePromise = p;
    // Chunks à part de la fiche (`dynamic`) : sans ça ils ne partiraient qu'au
    // rendu, ~1 s après.
    if (isMobileUA()) import("@/components/anime/v2/mobile/InfoPageMobile").catch(() => {});
    import("@/components/anime/v2/RelationsGraph").catch(() => {});
  }
  return pagePromise;
}

const idle = (f: () => void, timeout = 2000) => {
  const ric = (window as any).requestIdleCallback;
  if (ric) ric(f, { timeout });
  else setTimeout(f, 300);
};

/* ── Le haut de fiche, avant la fiche ────────────────────────────────── */

function synopsisOf(info: any): string {
  const t = parseDescription(info?.description).text || info?.malMeta?.synopsis || "";
  return String(t).trim();
}

function warmHead(p: PreviewData | null) {
  if (!p) return;
  for (const u of [p.bannerImage, p.coverImage?.extraLarge, p.titleImage ? fanartSrcNow(p.titleImage.first) : null]) {
    if (u) void decodeImage(u, P.OPEN).catch(() => {});
  }
}

function peekFor(id: number, pref: any, fallbackTitle: string | null): AnimePeek {
  const p = peekPreview(id) || null;
  const full = readyProps(id);
  const info = full?.info;
  const t = full?.initialTitleImage;
  const fullLogo = t ? (t.kind === "clearart" && t.queue?.length ? t.queue[0] : t.url) : null;
  const logo = fullLogo
    ? { url: fanartSrcNow(fullLogo) as string, kind: t.kind }
    : p?.titleImage
      ? { url: fanartSrcNow(p.titleImage.first) as string, kind: p.titleImage.kind }
      : null;
  const src = info ? synopsisOf(info) : "";
  const description = src ? (peekTranslation(src, getLang()) ?? src) : p?.description ?? null;
  const titleObj = p?.title ?? info?.title ?? null;
  return {
    title: titleObj ? pickTitle(titleObj, pref) : fallbackTitle,
    banner: info?.bannerImage ?? p?.bannerImage ?? null,
    cover: info?.coverImage?.extraLarge ?? p?.coverImage?.extraLarge ?? null,
    genres: info?.genres ?? p?.genres ?? [],
    color: p?.coverImage?.color ?? info?.coverImage?.color ?? null,
    logo,
    description,
  };
}

const noop = () => {};

/** Le vrai Hero de la fiche avec ses props (bureau), avant la fiche entière :
    elle peint ensuite exactement la même chose. */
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
          fav={!!props.initialFav || (!!userName && !!readFavouriteIds()?.has(Number(info.id)))}
          onOpenListEditor={noop}
          onToggleFav={noop}
          ratingRank={ratingRank}
          favRank={null}
        />
        <div style={{ position: "relative", maxWidth: 1380, margin: "0 auto", padding: "0 28px 48px", display: "flex", flexDirection: "column", gap: 32 }}>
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

/* ── La feuille ──────────────────────────────────────────────────────── */

/** La preparation de la lecture, hors du paquet commun (lib/watch/lanceLecture). */
const chargeLanceur = () => import("@/lib/watch/lanceLecture");

export default function FicheSheet() {
  const router = useRouter();
  const pref = useTitlePref();
  const { t } = useTranslation();
  const { data: session, status: sessionStatus }: any = useSession();
  const compte = useRef<{ pseudo: string | null; invite: boolean }>({ pseudo: null, invite: false });
  const survolRef = useRef<number | undefined>(undefined);
  compte.current = { pseudo: session?.user?.name ?? null, invite: sessionStatus === "unauthenticated" };
  const [openId, setOpenId] = useState<number | null>(null);
  const [peek, setPeek] = useState<AnimePeek | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [navH, setNavH] = useState(64);
  const [gardees, setGardees] = useState<Gardee[]>([]);
  /** La lecture est ouverte par-dessus : la fiche dort, montee. */
  const [dort, setDort] = useState(false);
  const dortRef = useRef(false);
  dortRef.current = dort;
  /** Defilement de la fiche endormie, et celui a remettre a la prochaine peinture. */
  const yFiche = useRef(0);
  const yVoulu = useRef<number | null>(null);
  /** Ou l'on en etait dans une fiche qui n'est plus montee. */
  const positions = useRef(new Map<number, number>());
  const depth = useRef(0); // entrées d'historique poussées par la feuille
  const sheet = useRef<HTMLDivElement>(null);
  const chrome = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const openSeq = useRef(0);
  const openIdRef = useRef<number | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const openAnim = useRef<Promise<void> | null>(null);
  const openDone = useRef<(() => void) | null>(null);
  const savedY = useRef(0);
  /** Le fondu de fermeture est parti (la page dessous ne doit plus s'endormir). */
  const closing = useRef(false);
  /** La page dessous : son asPath, et la clé de son entrée d'historique (Next). */
  const under = useRef<string>("");
  const underKey = useRef<string | null>(null);
  /** Son numero dans la pile (lib/mobile/pile.ts). */
  const underIdx = useRef<number | null>(null);
  openIdRef.current = openId;
  const etatRef = useRef({ loaded, peek, gardees });
  etatRef.current = { loaded, peek, gardees };
  const trace = useRef<Trace | null>(null);
  /* La fiche peinte est une page ouverte (lib/fiche/pages) : ses
     recommandations et son graphe se préchargent à la vue. */
  useEffect(() => {
    if (!loaded || !sheet.current) return;
    return watchFiche(sheet.current);
  }, [loaded]);
  // La fiche complète est montée : sa première image peinte clôt la trace.
  useEffect(() => {
    const tr = trace.current;
    if (!loaded || !tr || tr.paint != null) return;
    requestAnimationFrame(() => requestAnimationFrame(() => (tr.paint = Math.round(performance.now() - tr.t0))));
  }, [loaded]);

  useEffect(() => {
    setMobile(isMobileUA());
    // Le code de la fiche et les graisses d'Inter, au repos : la première
    // fiche ouverte n'attend ni l'un ni les autres.
    // Après l'événement `load` (07/12/2026, mesuré en 4G lente : ces ~300 Ko
    // partaient avant la grande image de la page).
    const warm = () => {
      idle(() => loadFichePage().catch(() => {}), 1500);
      if (document.fonts?.load) {
        idle(() => ["400", "500", "600", "800"].forEach((w) => document.fonts.load(`${w} 16px Inter`).catch(() => {})), 2500);
      }
    };
    if (document.readyState === "complete") warm();
    else {
      window.addEventListener("load", warm, { once: true });
      return () => window.removeEventListener("load", warm);
    }
  }, []);

  /* Le préchargement : l'intention partout, la vue sur les pages ouvertes
     (lib/fiche/pages.ts), relancé à chaque page. */
  useEffect(() => {
    /* L'intention charge aussi le CODE de la fiche (07/12/2026,
       docs/AFFICHAGE-DIAGNOSTIC.md) : un clic arrivé avant le préchargement
       au repos (1,5 s après `load`) montait la fiche en 375-560 ms au lieu
       de ~185. Un survol précède le clic de 200-500 ms. */
    setAnimeIntent((id) => {
      intent(id);
      if (!pageReady) loadFichePage().catch(() => {});
      chargeLanceur()
        .then((m) => {
          /* Toujours dessus apres SURVOL_MS : la source aussi (80 ms deja
             ecoulees). Un balayage de carrousel n'en demande aucune. */
          window.clearTimeout(survolRef.current);
          survolRef.current = window.setTimeout(() => {
            if (!document.querySelector(`[${PREVIEW_ATTR}="${id}"]:hover, a[href$="/anime/${id}"]:hover, a[href*="/anime/${id}/"]:hover`)) return;
            loadFiche(id, P.VISIBLE, false, undefined, false)
              .then((p) => m.devineLecture(p?.info, compte.current.pseudo, compte.current.invite))
              .catch(() => {});
          }, m.SURVOL_MS - 80);
        })
        .catch(() => {});
    });
    let stop = startPagePrefetch(window.location.pathname);
    const onRoute = () => {
      stop();
      stop = startPagePrefetch(window.location.pathname);
    };
    router.events.on("routeChangeComplete", onRoute);
    return () => {
      router.events.off("routeChangeComplete", onRoute);
      stop();
      setAnimeIntent(null);
    };
  }, [router]);

  /* La page dessous est figée à sa position ; la feuille, dans le flux du
     document, défile avec la fenêtre (barre de navigation et barre de
     défilement gardent leur logique). */
  const freeze = useCallback((y?: number) => {
    const root = racinePage();
    returnFocus.current = document.activeElement as HTMLElement | null;
    const nav = document.querySelector(".as-navbar") as HTMLElement | null;
    setNavH(nav ? Math.round(nav.getBoundingClientRect().height) : 64);
    savedY.current = y ?? window.scrollY;
    openAnim.current = new Promise<void>((r) => (openDone.current = r));
    if (root) {
      /* `z-index: 0` : la page figée devient un plan à elle seule, sous la
         feuille. La feuille n'a donc pas besoin de z-index (en avoir un en
         ferait un plan à part, et l'aperçu au survol — z-80, dans body —
         passait dessous) : ses couches gardent celles d'une vraie page. */
      Object.assign(root.style, { position: "fixed", top: `${-savedY.current}px`, left: "0", right: "var(--as-dock, 0px)", zIndex: "0" });
      // L'image du carrousel de l'accueil reste ou ce defilement l'a laissee (globals.css).
      root.style.setProperty("--as-fige-y", String(savedY.current));
      root.setAttribute("data-fige", "");
      root.setAttribute("aria-hidden", "true");
      const anim = openAnim.current;
      anim?.then(() => {
        if (anim === openAnim.current && !closing.current) sleepUnder(root);
      });
    }
    setUnderAsleep(true);
  }, []);
  const unfreeze = useCallback((restore: boolean) => {
    const root = racinePage();
    setUnderAsleep(false);
    if (!root || root.style.position !== "fixed") return;
    wakeUnder(root);
    Object.assign(root.style, { position: "", top: "", left: "", right: "", zIndex: "" });
    root.style.removeProperty("--as-fige-y");
    root.removeAttribute("data-fige");
    root.removeAttribute("aria-hidden");
    if (restore) window.scrollTo({ top: savedY.current, behavior: "instant" as ScrollBehavior });
  }, []);

  /** Affiche la fiche `id` (sans toucher à l'historique). */
  const show = useCallback(
    (id: number, fallbackTitle: string | null = null, retour = false) => {
      const avant = openIdRef.current;
      const doigt = isTouchUI();
      if (doigt) {
        const e = etatRef.current;
        const g = retour ? e.gardees.find((x) => x.id === id) : null;
        if (g) {
          /* Retour a la fiche d'avant : elle est la, a sa place. */
          openSeq.current++;
          yVoulu.current = g.y;
          setOpenId(id);
          setPeek(g.peek);
          setLoaded(g.loaded);
          setError(null);
          setGardees([]);
          background();
          window.dispatchEvent(new CustomEvent("aniscroll:virtual-page", { detail: window.location.pathname }));
          return;
        }
        if (avant != null && avant !== id) {
          const y = dortRef.current ? yFiche.current : window.scrollY;
          positions.current.set(avant, y);
          setGardees(!retour && e.loaded ? [{ id: avant, loaded: e.loaded, peek: e.peek, y }, ...e.gardees.filter((x) => x.id !== id)].slice(0, GARDEES_MAX) : []);
        }
        yVoulu.current = retour ? positions.current.get(id) ?? 0 : 0;
      }
      const seq = ++openSeq.current;
      const tr: Trace = { id, t0: performance.now() };
      const at = () => Math.round(performance.now() - tr.t0);
      pushTrace(tr);
      trace.current = tr;
      // Seule cette fiche avance jusqu'à ce qu'elle soit peinte. Ses images
      // déjà en route (survol) passent en P0 AVANT, sinon le premier plan les
      // abandonnerait.
      const pre = readyProps(id);
      if (pre) heroImages(pre).forEach((u) => void decodeImage(u, P.OPEN).catch(() => {}));
      foreground();
      // Ce qui attendait pour la page dessous (ou la fiche d'avant) n'est plus
      // ce qu'on regarde : les onglets et liens de CETTE fiche passeront avant.
      dropWaiting("fiche:", P.VISIBLE);
      dropWaiting("tab:", P.VISIBLE);
      dropWaiting("img:", P.VISIBLE);
      newPage(); // une fiche ouverte est une page : son budget repart à zéro
      setOpenId(id);
      setPeek(peekFor(id, pref, fallbackTitle));
      setLoaded(null);
      setError(null);
      if (sheet.current && !doigt) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      window.dispatchEvent(new CustomEvent("aniscroll:virtual-page", { detail: window.location.pathname }));

      if (!peekPreview(id) && !pre) {
        fetchPreview(id)
          .then((p) => {
            warmHead(p);
            if (seq === openSeq.current) setPeek(peekFor(id, pref, fallbackTitle));
          })
          .catch(() => {});
      }

      /* LA VIDEO DES LE CLIC (12/12/2026, Luc : « Regarder » 1 s apres). Elle
         attendait que la fiche soit affichee, puis 0,5 a 1,3 s de delais. */
      const ficheP = loadFicheOrPage(id, P.OPEN);
      if (!pre) chargeLanceur().then((m) => m.devanceLecture(id, compte.current.pseudo, compte.current.invite)).catch(() => {});
      Promise.all([pre ?? ficheP, chargeLanceur()])
        .then(([p, m]) => {
          if (seq === openSeq.current) m.ouvreLecture(p?.info, compte.current.pseudo, compte.current.invite);
        })
        .catch(() => {});

      Promise.all([loadFichePage(), ficheP])
        .then(async ([Page, props]) => {
          tr.data = at();
          tr.src = pre ? "ready" : isMissing(id) ? "page" : "fetch";
          const imgs = heroImages(props)
            .slice(0, 2)
            .map((u) => decodeImage(u, P.OPEN).catch(() => {}));
          heroImages(props).slice(2).forEach((u) => void decodeImage(u, P.OPEN).catch(() => {}));
          if (seq === openSeq.current) setPeek(peekFor(id, pref, fallbackTitle));
          tr.imgsOk = await Promise.race([
            Promise.all(imgs).then(() => true),
            new Promise<boolean>((r) => setTimeout(() => r(false), DECODE_WAIT_MS)),
          ]);
          tr.imgs = at();
          // Pas de montage de la fiche complète PENDANT le fondu (mesuré : gel
          // de 180 ms en pleine animation).
          await openAnim.current?.catch(() => {});
          if (seq !== openSeq.current) return;
          tr.mount = at();
          startTransition(() => setLoaded({ Page, props }));
          requestAnimationFrame(() => {
            if (seq !== openSeq.current) return;
            background();
            warmAround(props);
          });
        })
        .catch((e) => {
          if (seq !== openSeq.current) return;
          /* Site redéployé depuis l'ouverture de l'onglet : l'URL est déjà
             celle de la fiche, la recharger ouvre la page complète à jour. */
          if (e?.message === STALE_BUILD || e?.name === "ChunkLoadError" || /Loading (CSS )?chunk/.test(String(e?.message)))
            return recharge("nouvelle version du site");
          setError(String(e?.message || e));
          background();
        });
    },
    [pref],
  );

  /** Ouvre (ou remplace) la fiche et pousse son URL. */
  const open = useCallback(
    (id: number, from?: HTMLAnchorElement | null) => {
      if (id === openIdRef.current && !dortRef.current) return;
      // Fiche adoptée dont l'accueil n'est pas encore dessous : on le charge
      // d'abord, la nouvelle fiche s'empile ensuite (comme depuis l'accueil).
      if (adopting.current) {
        afterAdopt.current.push(() => open(id, from));
        adoptNow.current?.();
        return;
      }
      const prefix = /^\/fr(\/|$)/.test(window.location.pathname) ? "/fr" : "/en";
      /* Depuis la lecture, au doigt : la page principale revient dessous et la fiche
         se pose dessus, comme depuis elle. */
      const b = surLecture() ? baseGardee() : null;
      if (b) revient(false);
      if (openIdRef.current == null) {
        under.current = b?.as ?? nextRouter()?.asPath ?? window.location.pathname;
        underKey.current = b ? b.cle : window.history.state?.key ?? null;
        underIdx.current = b?.idx ?? indexPile();
      }
      /* Un état que le routeur de Next comprend : Retour depuis une AUTRE page
         y ramène la vraie fiche. `fichePopup` et `under` disent qu'elle est à
         nous, et au-dessus de quelle page. */
      window.history.pushState(
        {
          __N: true,
          url: `${ROUTE}?id=${id}`,
          as: `/en/anime/${id}`,
          options: {},
          key: Math.random().toString(36).slice(2, 10),
          fichePopup: id,
          under: under.current,
        },
        "",
        `${prefix}/anime/${id}`,
      );
      depth.current++;
      if (openIdRef.current == null) freeze(b?.y);
      if (dortRef.current) {
        setDort(false);
        if (id === openIdRef.current) return void (yVoulu.current = 0);
      }
      const title = from?.getAttribute("aria-label") || from?.getAttribute("title") || from?.textContent?.trim().split("\n")[0] || null;
      show(id, title && title.length < 120 ? title : null);
    },
    [show, freeze],
  );

  useEffect(() => {
    registerOpener(open);
    return () => registerOpener(null);
  }, [open]);

  /* LA FICHE OUVERTE DIRECTEMENT (06/12/2026, Luc) : nouvel onglet, lien
     extérieur, rechargement. La page rendue par le serveur est reprise TELLE
     QUELLE par la feuille (mêmes props, pas de fondu, même défilement), puis
     l'accueil se charge dessous et l'entrée de la fiche est reposée par-dessus :
     tout est alors comme après un clic depuis l'accueil (barre de défilement,
     croix, Retour, préchargement). */
  const adopting = useRef(false);
  /** L'accueil n'est pas encore demandé : on attend que la page se repose. */
  const adoptWait = useRef(false);
  /** Le demander tout de suite (croix, autre fiche ouverte entre-temps). */
  const adoptNow = useRef<(() => void) | null>(null);
  /** Ce qui attend que l'accueil soit dessous. */
  const afterAdopt = useRef<(() => void)[]>([]);
  const adoptY = useRef(0);
  const adopt = useCallback(
    async (id: number, props: any, surPlace = false) => {
      if (openIdRef.current != null || adopting.current) return;
      let Page: ComponentType<any>;
      /* Une autre page est deja demandee, ou arrivee (alerte touchee, lien) : notre accueil l'annulerait. */
      const ici = new RegExp(`/anime/${id}(?:[/?#]|$)`);
      if (!ici.test(enRoute() ?? window.location.pathname)) return;
      const avant = demandes().n;
      const partie = () => demandes().n !== avant;
      try {
        Page = await loadFichePage();
      } catch {
        return;
      }
      if (openIdRef.current != null || partie()) return;
      const href = window.location.pathname + window.location.search + window.location.hash;
      seedReady(id, props);
      adopting.current = true;
      setSheetCovering(true);
      adoptY.current = window.scrollY;
      const dessous = (surPlace && basePile()?.adresse) || HOME;
      under.current = dessous;
      newPage();
      setPeek(peekFor(id, pref, null));
      setLoaded({ Page, props });
      setError(null);
      setOpenId(id);

      const r = nextRouter();
      const off = () => {
        r.events.off("routeChangeComplete", done);
        r.events.off("routeChangeError", fail);
      };
      const done = (url: string) => {
        // Une autre page est arrivee a la place de l'accueil : ne pas y poser l'adresse de la fiche.
        if (!memePage(url, dessous) || partie()) {
          unfreeze(false);
          return fail();
        }
        off();
        const sous = nextRouter()?.asPath ?? dessous;
        under.current = sous;
        underKey.current = surPlace ? null : window.history.state?.key ?? null;
        underIdx.current = surPlace ? null : indexPile();
        window.history[surPlace ? "replaceState" : "pushState"](
          {
            __N: true,
            url: `${ROUTE}?id=${id}`,
            as: `/en/anime/${id}`,
            options: {},
            key: Math.random().toString(36).slice(2, 10),
            fichePopup: id,
            under: sous,
          },
          "",
          href,
        );
        depth.current = 1;
        // L'accueil se montre depuis son haut à la fermeture.
        savedY.current = 0;
        const root = racinePage();
        if (root?.style.position === "fixed") {
          root.style.top = "0px";
          root.style.setProperty("--as-fige-y", "0");
        }
        adopting.current = false;
        const q = afterAdopt.current;
        afterAdopt.current = [];
        q.forEach((f) => f());
      };
      const fail = () => {
        off();
        adopting.current = false;
        adoptWait.current = false;
        adoptNow.current = null;
        afterAdopt.current = [];
        // Pas d'accueil : la feuille s'efface d'un coup, la page est intacte.
        openSeq.current++;
        reset();
      };
      /* L'accueil dessous ATTEND que la fiche ait fini de charger et que la page
         se repose (07/12/2026, mesure en 4G lente : ses 1,4 Mo d'images
         partaient en même temps que celles de la fiche). La croix ou une autre
         fiche ouverte avant le demandent tout de suite (adoptNow). */
      let started = false;
      const go = () => {
        if (started || !adopting.current) return;
        started = true;
        adoptWait.current = false;
        adoptNow.current = null;
        window.removeEventListener("load", onLoad);
        /* Demandee pendant que la feuille se posait : `onStart` la croyait encore fermee, et n'a rien arrete. */
        if (partie()) {
          unfreeze(false);
          return fail();
        }
        r.events.on("routeChangeComplete", done);
        r.events.on("routeChangeError", fail);
        // L'accueil se charge SOUS la feuille : aucun fondu de page a jouer.
        skipNextPageTransition();
        deConfort(() => r.replace(dessous, undefined, { scroll: false })).then(() => {
          // Demandee pendant ce temps, et l'accueil est arrive apres elle : on la rouvre.
          const { url } = demandes();
          if (!partie() || !url || memePage(url, dessous)) return;
          if (memePage(window.location.pathname + window.location.search, dessous)) void r.push(url);
        }, fail);
      };
      const idle = () => {
        const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: any) => number) | undefined;
        if (ric) ric(go, { timeout: 4000 });
        else window.setTimeout(go, 1500);
      };
      const onLoad = () => window.setTimeout(surPlace ? go : idle, surPlace ? 250 : 800);
      adoptWait.current = true;
      afterAdopt.current = [];
      adoptNow.current = go;
      // Après la peinture de la feuille.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (document.readyState === "complete") onLoad();
          else window.addEventListener("load", onLoad, { once: true });
        }),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pref],
  );
  useEffect(() => {
    registerAdopter(adopt);
    return () => registerAdopter(null);
  }, [adopt]);

  /* Fermer : la fiche s'efface, la page reparaît à son défilement. */
  const reset = useCallback(() => {
    closing.current = false;
    setSheetCovering(false);
    const ferme = openIdRef.current;
    if (ferme != null) chargeLanceur().then((m) => m.fermeLecture(ferme), () => {});
    setOpenId(null);
    setLoaded(null);
    setPeek(null);
    setGardees([]);
    setDort(false);
    positions.current.clear();
    background();
  }, []);
  const finish = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    openSeq.current++;
    depth.current = 0;
    wakeUnder(racinePage());
    const el = sheet.current;
    if (!el) return reset();
    // Tiree : elle est deja en train de sortir de l'ecran.
    if (el.getAttribute("data-pulled") === "lache") {
      return void Promise.all(el.getAnimations().filter((a) => !(a instanceof CSSTransition)).map((a) => a.finished)).then(reset, reset);
    }
    const opts = { duration: 120, easing: "ease-in", fill: "forwards" as const };
    chrome.current?.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    el.animate([{ opacity: 1 }, { opacity: 0 }], opts).finished.then(reset, reset);
  }, [reset]);

  /** Au doigt, fermer = TOUT fermer (24/12/2026, Luc) : retour d'un coup a la
      page principale, le bord gauche recule d'une fiche. Au PC, fermer = revenir
      d'UN cran (06/12/2026, Luc) : une fiche ouverte depuis une autre ramène à
      celle-ci (Retour la remontre, cf. beforePopState) ; la première ramène à la
      page dessous. */
  const close = useCallback(() => {
    if (adopting.current) {
      // Fiche adoptée, accueil pas encore dessous : on le charge, puis on ferme.
      afterAdopt.current.push(() => closeRef.current());
      adoptNow.current?.();
      return;
    }
    if (isTouchUI()) {
      const dessous = underIdx.current != null ? indexPile() - underIdx.current : 0;
      const pas = basePile()?.pas ?? dessous;
      if (pas > 0) {
        oublieDepart();
        window.history.go(-pas);
        return;
      }
      // Aucune page principale dans l'historique (lecture ouverte par un lien) : celle
      // que l'on a preparee dessous prend la place de la fiche.
      const e = nextRouter()?.state;
      if (e && memePage(e.asPath, under.current)) {
        const q = new URLSearchParams(e.query as any).toString();
        underKey.current = Math.random().toString(36).slice(2, 10);
        window.history.replaceState({ __N: true, url: e.pathname + (q ? `?${q}` : ""), as: e.asPath, options: {}, key: underKey.current }, "", e.asPath);
        return finish();
      }
    }
    if (depth.current > 1) window.history.back();
    else if (depth.current > 0) window.history.go(-depth.current);
    else finish();
  }, [finish]);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const ferme = () => openIdRef.current != null && !dortRef.current && closeRef.current();
    window.addEventListener("aniscroll:ferme-fiche", ferme);
    return () => window.removeEventListener("aniscroll:ferme-fiche", ferme);
  }, []);

  /* Au doigt : tirer la fiche vers le bas la ferme (docs/mobile/GESTES.md). La
     page dessous se reveille des que le doigt la decouvre. */
  usePullDismiss(sheet, {
    active: openId != null && !dort,
    onStart: () => {
      // Rien a montrer dessous tant que l'accueil n'y est pas, ni pendant un fondu.
      if (adopting.current || closing.current) return false;
      const el = sheet.current;
      if (!el || el.getAnimations().some((a) => a.playState === "running")) return false;
      reveille(racinePage());
      el.setAttribute("data-pulled", "");
    },
    onProgress: (p) => {
      tire(sheet.current, p);
      if (chrome.current) chrome.current.style.opacity = p ? String(Math.max(0, 1 - p * 6)) : "";
    },
    onCancel: () => {
      sheet.current?.removeAttribute("data-pulled");
      tire(sheet.current, null);
    },
    onDismiss: () => closeRef.current(),
  });
  /* La page dessous est redessinee AVANT le geste (24/12/2026, Luc : la sortie
     « lag un peu » — tout l'accueil se redessinait sous le doigt au premier
     pixel). Seulement quand la fiche est posee en haut, d'ou elle se tire ; plus
     bas elle se rendort, le telephone a besoin de cette memoire. */
  useEffect(() => {
    if (!loaded || dort || !isTouchUI()) return;
    let timer = 0;
    const regarde = () => {
      const root = racinePage();
      if (!root || adopting.current || closing.current || sheet.current?.hasAttribute("data-pulled")) return;
      if (window.scrollY < window.innerHeight * 0.5) reveille(root);
      else if (window.scrollY > window.innerHeight * 1.5) sleepUnder(root);
    };
    const plusTard = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => idle(regarde, 600), 180);
    };
    timer = window.setTimeout(() => idle(regarde), 900);
    window.addEventListener("scroll", plusTard, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", plusTard);
    };
  }, [loaded, dort]);
  /* Au doigt, chaque fiche a sa position : la remettre avant la peinture. */
  useLayoutEffect(() => {
    if (openId == null || dort || yVoulu.current == null) return;
    window.scrollTo({ top: yVoulu.current, behavior: "instant" as ScrollBehavior });
    if (loaded) yVoulu.current = null;
    // Ce qui depend du defilement (assombrissement, barre) se recalcule.
    window.dispatchEvent(new Event("scroll"));
  }, [openId, loaded, dort]);
  // Tiree depuis une fiche ouverte par une autre : celle d'avant revient en place.
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el?.hasAttribute("data-pulled")) return;
    setOffset(el, 0);
    el.removeAttribute("data-pulled");
    tire(el, null);
    if (chrome.current) chrome.current.style.opacity = "";
  }, [openId]);

  /* Retour / Avant. Une seule place chez Next (`beforePopState`) : reposée à
     chaque changement de page (l'essai /lab la prend et la rend). */
  useEffect(() => {
    const handler = () => {
      const st = window.history.state;
      const here = router.asPath;
      const doigt = isTouchUI();
      const b = doigt && surLecture() ? baseGardee() : null;
      if (b) {
        if (st?.fichePopup && memePage(st.under, b.as)) {
          // De la lecture a la fiche qu'elle couvrait.
          revient(false);
          const id = Number(st.fichePopup);
          if (openIdRef.current == null) {
            under.current = b.as;
            underKey.current = b.cle;
            underIdx.current = b.idx;
            freeze(b.y);
          }
          depth.current = Math.max(1, indexPile() - (underIdx.current ?? indexPile() - 1));
          setDort(false);
          if (id === openIdRef.current) yVoulu.current = yFiche.current;
          else show(id, null, true);
          return false;
        }
        if (st && !st.fichePopup && memePage(st.as, b.as)) {
          // De la lecture a la page principale.
          revient(true);
          if (openIdRef.current != null) {
            openSeq.current++;
            depth.current = 0;
            reset();
          } else window.scrollTo({ top: b.y, behavior: "instant" as ScrollBehavior });
          return false;
        }
      }
      if (doigt && LECTURE.test(st?.as ?? "")) {
        // Vers la lecture : la fiche s'endormira (`onStart`), et ses donnees sont la.
        const l = lectureGardee();
        if (l && memePage(l.as, st.as)) handWatchToRouter(l.as, l.props, 10_000);
        return true;
      }
      // Une fiche à nous, au-dessus de la page qui est là : on la montre ici.
      if (st?.fichePopup && (doigt ? memePage(st.under, here) : st.under === here)) {
        if (openIdRef.current == null) {
          under.current = st.under;
          freeze();
        }
        depth.current = Math.max(1, depth.current - 1);
        show(Number(st.fichePopup), null, true);
        return false;
      }
      if (openIdRef.current != null) {
        // Revenu sur la page dessous : on ferme, sans navigation.
        if ((st?.key && st.key === underKey.current) || (doigt && memePage(st?.as, under.current))) {
          finish();
          return false;
        }
        // Plus loin en arrière (ou ailleurs) : vraie navigation, la feuille part.
        openSeq.current++;
        depth.current = 0;
        unfreeze(false);
        reset();
      }
      return true;
    };
    const install = () => {
      router.beforePopState(handler as any);
    };
    install();
    router.events.on("routeChangeComplete", install);
    return () => router.events.off("routeChangeComplete", install);
  }, [router, show, finish, freeze, unfreeze, reset]);

  /* Filet : Next ne consulte pas `beforePopState` en revenant sur la page
     rendue par le serveur tant qu'aucune navigation client n'a eu lieu
     (`isSsr`), ni pour une entrée sans état Next. Revenu sur la page dessous :
     on ferme. */
  useEffect(() => {
    const onPop = () => {
      if (openIdRef.current == null || dortRef.current || surLecture() || window.history.state?.fichePopup) return;
      const st = window.history.state;
      if (!st?.key || st.key === underKey.current) finish();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [finish]);

  /* Une vraie navigation (lecture, profil…) : la feuille s'en va tout de suite. */
  useEffect(() => {
    const onStart = (url: string, o?: { shallow?: boolean }) => {
      if (openIdRef.current == null) return;
      if (isTouchUI() && LECTURE.test(url) && !adopting.current) {
        /* La lecture passe devant : la fiche et la page principale restent, endormies. */
        if (dortRef.current || o?.shallow) return;
        yFiche.current = window.scrollY;
        const endort = () => {
          router.events.off("beforeHistoryChange", endort);
          router.events.off("routeChangeError", rate);
          setDort(true);
        };
        const rate = () => {
          router.events.off("beforeHistoryChange", endort);
          router.events.off("routeChangeError", rate);
        };
        router.events.on("beforeHistoryChange", endort);
        router.events.on("routeChangeError", rate);
        return;
      }
      if (adopting.current) {
        // Notre propre `replace` vers l'accueil.
        if (!adoptWait.current) return;
        // Une vraie navigation avant que l'accueil soit demandé : l'adoption
        // s'arrête, la page part comme d'habitude.
        adopting.current = false;
        adoptWait.current = false;
        adoptNow.current = null;
        afterAdopt.current = [];
      }
      const seq = ++openSeq.current;
      depth.current = 0;
      const partir = () => {
        router.events.off("beforeHistoryChange", partir);
        if (seq !== openSeq.current || openIdRef.current == null) return;
        unfreeze(false);
        reset();
      };
      /* Au doigt : demonter la fiche fige un telephone 300 ms. Le squelette de la
         page suivante, pose par-dessus (RouteSkeleton), est peint d'abord :
         le routeur l'attend, `beforeHistoryChange` vient donc apres. */
      if (!window.matchMedia("(pointer: coarse)").matches) return partir();
      router.events.on("beforeHistoryChange", partir);
      window.setTimeout(partir, 150);
      returnFocus.current = null; // on quitte la page : rien ou revenir
    };
    router.events.on("routeChangeStart", onStart);
    return () => router.events.off("routeChangeStart", onStart);
  }, [router, unfreeze, reset]);

  useEffect(() => {
    if (openId == null || dort) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog]:not(.as-fiche-sheet)")) close();
    };
    /* Le focus reste dans la feuille (la page dessous est figée et cachée aux
       lecteurs d'écran) ; les fenêtres ouvertes par la fiche sont ailleurs
       dans le document et gardent le leur. */
    const onFocus = (e: FocusEvent) => {
      const el = e.target as Element | null;
      if (!el || sheet.current?.contains(el) || chrome.current?.contains(el) || el.closest?.("[role=dialog]")) return;
      if (racinePage()?.contains(el)) closeBtn.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
    };
  }, [openId, dort, close]);

  useEffect(() => () => unfreeze(true), [unfreeze]);

  /* Ouverture et fermeture, avant la peinture. */
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    const isOpen = openId != null;
    if (isOpen && !wasOpen.current && adopting.current) {
      /* Adoption : la page est déjà à l'écran, la feuille la remplace à
         l'identique dans la même image — ni fondu, ni retour en haut. */
      freeze();
      window.scrollTo({ top: adoptY.current, behavior: "instant" as ScrollBehavior });
      openDone.current?.();
    } else if (isOpen && !wasOpen.current) {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      /* Un fondu court, rien d'autre (Luc, 04/12). La 1re image coûte ~130 ms :
         elle est peinte invisible et le fondu part à l'image d'après. */
      const els = [sheet.current, chrome.current];
      const release = openDone.current;
      els.forEach((e) => e && (e.style.opacity = "0"));
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (trace.current && trace.current.head == null) trace.current.head = Math.round(performance.now() - trace.current.t0);
          els.forEach((e) => e && (e.style.opacity = ""));
          const anims = els.map((e) => e?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" }));
          if (anims[0]) anims[0].finished.then(release, release);
          else release?.();
        }),
      );
      closeBtn.current?.focus({ preventScroll: true });
    } else if (!isOpen && wasOpen.current) {
      unfreeze(true);
      returnFocus.current?.focus?.({ preventScroll: true });
    }
    wasOpen.current = isOpen;
  }, [openId, unfreeze, freeze]);

  if (openId == null) return null;
  const Page = loaded?.Page;
  const ready = readyProps(openId);
  const title = loaded?.props?.info?.title ? pickTitle(loaded.props.info.title, pref) : peek?.title;

  const doigt = isTouchUI();
  const etat = Page && loaded ? "page" : error ? "error" : peek && !mobile && ready?.info ? "head" : "skeleton";
  const CLASSE = `${heroStyles.page} as-fiche-sheet relative min-h-screen`;

  return createPortal(
    <>
      <div
        // Au doigt, une boite par fiche : celle que l'on quitte garde la sienne.
        key={doigt ? openId : "feuille"}
        ref={sheet}
        role={dort ? undefined : "dialog"}
        aria-modal={dort ? undefined : "true"}
        aria-label={title || "Fiche"}
        className={CLASSE}
        data-state={etat}
        data-gardee={dort ? "" : undefined}
        style={dort ? { top: -yFiche.current } : undefined}
      >
        <Gel actif={dort}>
        <Navbar info={loaded?.props?.info ?? ready?.info} />
        {Page && loaded ? (
          <Contenu key={openId} loaded={loaded} />
        ) : error ? (
          <div className="grid min-h-screen place-items-center p-10 text-center font-karla text-white/70">
            <div>
              <p>{t("anime.popupError", { defaultValue: "This page could not open here." })}</p>
              <a className="mt-3 inline-block text-action underline" href={`/en/anime/${openId}`} data-no-popup="">
                {t("anime.popupOpenPage", { defaultValue: "Open the full page" })}
              </a>
            </div>
          </div>
        ) : peek && !mobile && ready?.info && !ready.info.isAdult ? (
          <HeroHead key={openId} props={ready} userName={session?.user?.name} guest={sessionStatus === "unauthenticated"} />
        ) : peek ? (
          <AnimeSkeleton peek={peek} mobile={mobile} />
        ) : null}
        </Gel>
      </div>
      {gardees.map((g) => (
        <div key={g.id} className={CLASSE} data-state="page" data-gardee="" aria-hidden style={{ top: -g.y }}>
          <Gel actif>
            <Navbar info={g.loaded.props?.info} />
            <Contenu key={g.id} loaded={g.loaded} />
          </Gel>
        </div>
      ))}
      <div ref={chrome} data-dort={dort || undefined} className="as-fiche-chrome pointer-events-none fixed right-6 lg:right-10 z-[9991] flex items-center gap-2" style={{ top: `calc(${navH + 20}px + ${navH ? 0 : 1} * var(--as-nav-h))` }}>
        <button
          ref={closeBtn}
          type="button"
          onClick={close}
          aria-label={t("anime.popupClose", { defaultValue: "Close" })}
          className={CLOSE_BTN}
        >
          {X_ICON}
        </button>
      </div>
    </>,
    document.body,
  );
}
