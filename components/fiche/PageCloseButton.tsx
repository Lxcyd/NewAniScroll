import { useEffect, useMemo, useState, type RefObject } from "react";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import { CLOSE_BTN, X_ICON } from "./closeButton";
import { SPRINGS, setOffset, springTo } from "@/lib/mobile/spring";
import { usePullDismiss } from "@/lib/mobile/usePullDismiss";
import { adoptFiche } from "@/lib/fiche/popupLinks";
import { basePile } from "@/lib/mobile/pile";
import { oublieDepart } from "@/lib/mobile/backStack";
import { isTouchUI } from "@/lib/mobile/useTouchUI";

/*
 * LA FICHE OUVERTE DIRECTEMENT = LA POP-UP SUR L'ACCUEIL (06/12/2026, Luc).
 *
 * Ouverte dans un nouvel onglet, depuis un lien extérieur ou rechargée, la
 * fiche est la vraie page /en/anime/<id>. Elle se confie aussitôt à la pop-up
 * (adoptFiche → components/fiche/FicheSheet), qui la reprend telle quelle et
 * charge l'accueil dessous : ensuite tout est comme après un clic depuis
 * l'accueil (barre de défilement, croix, Retour, préchargement).
 *
 * Cette croix-ci ne sert que tant que la pop-up n'a pas pris le relais, ou
 * quand elle ne le prend pas (pop-up coupée dans les préférences, arrivée
 * depuis une autre page du site par un chargement complet) : elle revient à la
 * page d'avant si elle est du site, sinon à l'accueil.
 */

const HOME = "/en";

function nextRouter(): any {
  return (window as any).next?.router;
}

function sameOriginReferrer(): boolean {
  try {
    return !!document.referrer && new URL(document.referrer).origin === location.origin;
  } catch {
    return false;
  }
}

/** La page a été chargée par le serveur, et pas en venant d'une autre page du
    site dans cet onglet (celle-là doit rester la page d'avant). */
function directLanding(): boolean {
  if (nextRouter()?.isSsr !== true) return false;
  const nav = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
  const fromSite = sameOriginReferrer() && window.history.length > 1;
  return !(nav?.type === "navigate" && fromSite);
}

export default function PageCloseButton({
  animeId,
  fallbackHref = HOME,
  className = "",
}: {
  animeId?: number;
  /** Sans page d'avant sur le site : ou aller (l'accueil par defaut ; la fiche
      de l'anime depuis la page de lecture). */
  fallbackHref?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const [navH, setNavH] = useState(64);

  useEffect(() => {
    const nav = document.querySelector(".as-navbar") as HTMLElement | null;
    if (nav) setNavH(Math.round(nav.getBoundingClientRect().height));
    const props = (window as any).__NEXT_DATA__?.props?.pageProps;
    if (animeId && directLanding() && Number(props?.info?.id) === animeId) adoptFiche(animeId, props);
    /* Au doigt, atteinte depuis la lecture : la page principale se prepare dessous, pour
       que la croix et le tirage la montrent (24/12/2026, Luc). */
    else if (animeId && isTouchUI() && nextRouter()?.isSsr === false) {
      const r = nextRouter();
      const siens = r.components?.[r.state?.route]?.props?.pageProps;
      if (Number(siens?.info?.id) === animeId) adoptFiche(animeId, siens, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = usePageBack(fallbackHref, true);

  /* Au doigt, tirer la page vers le bas revient aussi en arriere, comme dans la
     pop-up (23/12/2026, Luc) : ouverte depuis la page de lecture, la fiche est une
     vraie page. Dessous, le fond uni : la page d'avant n'est plus montee. */
  const page = useMemo(() => ({ get current() { return document.querySelector<HTMLElement>("[data-fiche-page]"); } }) as RefObject<HTMLElement>, []);
  usePullDismiss(page, {
    active: !!animeId,
    onStart: () => {
      page.current?.setAttribute("data-pulled", "");
    },
    onProgress: (p) => tire(page.current, p),
    onCancel: () => {
      page.current?.removeAttribute("data-pulled");
      tire(page.current, null);
    },
    onDismiss: () => {
      close();
      // Rien a quoi revenir, ou la fiche d'un autre anime dans la meme page : en place.
      const el = page.current;
      window.setTimeout(() => {
        if (!el?.isConnected) return;
        void springTo(el, 0, { preset: SPRINGS.sheet }).then(() => {
          setOffset(el, 0);
          el.removeAttribute("data-pulled");
          tire(el, null);
        });
      }, 900);
    },
  });

  return (
    <div className={`as-fiche-chrome pointer-events-none fixed right-6 lg:right-10 z-[60] flex items-center gap-2 ${className}`} style={{ top: `calc(${navH + 20}px + ${navH ? 0 : 1} * var(--as-nav-h))` }}>
      <button type="button" onClick={close} aria-label={t("anime.popupClose", { defaultValue: "Close" })} className={CLOSE_BTN}>
        {X_ICON}
      </button>
    </div>
  );
}

/** Ce que le tirage retrecit et arrondit (styles/mobile.css, `[data-pulled]`) :
    tout est joue au tiers de l'ecran. `null` : la feuille est revenue en place. */
export function tire(el: HTMLElement | null, p: number | null) {
  if (!el) return;
  if (p === null) return el.style.removeProperty("--as-tire") as unknown as void;
  el.style.setProperty("--as-tire", String(Math.min(1, p * 3)));
}

/** Revenir a la page d'avant du site (pas a pas dans l'historique), sinon a
    `fallbackHref` ; fondu court. `tout` : au doigt, vider la pile et rendre la
    page principale (lib/mobile/pile.ts). Partage par la croix de la fiche et le bouton
    retour de la page de lecture. */
export function usePageBack(fallbackHref: string = HOME, tout = false) {
  const router = useRouter();
  return () => {
    // Une navigation dans le site a déjà eu lieu dans cet onglet (profil →
    // recherche → fiche) : la page d'avant est la nôtre.
    const back = nextRouter()?.isSsr === false || (sameOriginReferrer() && window.history.length > 1);
    const base = tout && isTouchUI() ? basePile() : null;
    const go = () => {
      if (tout && isTouchUI()) {
        oublieDepart();
        return base ? window.history.go(-base.pas) : void router.replace(fallbackHref);
      }
      return back ? window.history.back() : void router.push(fallbackHref);
    };
    const root = document.getElementById("__next");
    if (!root?.animate) return go();
    const anim = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" });
    const done = () => {
      anim.cancel();
      router.events.off("routeChangeComplete", done);
      router.events.off("routeChangeError", done);
    };
    router.events.on("routeChangeComplete", done);
    router.events.on("routeChangeError", done);
    anim.finished.then(go, go);
  };
}

/** Le bouton retour de la page de lecture (11/12/2026, Luc) : la fleche, a
    gauche de la boite de saison du panneau des episodes. */
export function PageBackButton({ fallbackHref = HOME, className = "" }: { fallbackHref?: string; className?: string }) {
  const { t } = useTranslation();
  const back = usePageBack(fallbackHref);
  return (
    <button
      type="button"
      onClick={back}
      aria-label={t("anime.popupClose", { defaultValue: "Close" })}
      title={t("anime.popupClose", { defaultValue: "Close" })}
      className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg bg-white/[0.04] text-[#e3e3e3] outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:bg-white/[0.1] ${className}`}
    >
      {/* Centrage OPTIQUE (Luc, 12/12) : un « < » pese du cote ouvert, a droite ;
          c'est le centre de gravite de son triangle qu'on met au milieu du
          bouton, donc 1 px vers la POINTE — jamais vers la droite, essaye deux
          fois a tort. Cotes paires (8x14 dans 26) : avec 7x13 le navigateur
          arrondissait la marge et la posait deja 0,5 px trop a droite et trop
          bas. */}
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.4 0.7 12.9 22.6" width="8" height="14" fill="currentColor" aria-hidden="true" style={{ transform: "translateX(-1px)" }}>
        <path d="M3.55,12l7.35,7.35q0.38,0.38 0.36,0.88T10.88,21.1T10,21.48T9.13,21.1l-7.7-7.68q-0.3-0.3-0.45-0.67T0.83,12t0.15-0.75t0.45-0.68l7.7-7.7Q9.5,2.5 10.01,2.51T10.9,2.9t0.38,0.88T10.9,4.65L3.55,12Z" />
      </svg>
    </button>
  );
}
