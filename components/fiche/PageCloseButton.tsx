import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import { CLOSE_BTN, X_ICON } from "./closeButton";
import { warmMenuPage } from "@/lib/navigation/warmAnimeData";

/*
 * LA FICHE OUVERTE DIRECTEMENT = LA POP-UP SUR L'ACCUEIL (06/12/2026, Luc).
 *
 * Ouverte dans un nouvel onglet (ou depuis un lien extérieur), la fiche est la
 * vraie page /en/anime/<id> : ni croix, ni page dessous. Elle se comporte
 * maintenant comme si on était venu de l'accueil et qu'on avait cliqué sur
 * l'anime :
 *  - l'accueil est glissé SOUS la fiche dans l'historique : la croix et Retour
 *    y mènent ; Avant, depuis l'accueil, rouvre la fiche en pop-up
 *    (`fichePopup` + `under`, l'état que pose components/fiche/FicheSheet) ;
 *  - l'accueil est préchargé, code et données remises au routeur
 *    (warmMenuPage → router.sdc), au repos puis au survol de la croix (la
 *    copie expire après 60 s) : il s'affiche sans aller-retour ;
 *  - la croix est celle de la pop-up, même place, même fondu de 120 ms.
 * Arrivé par le site (navigation dans l'onglet), la croix revient en arrière.
 */

const HOME = "/en";
let injected = false; // l'accueil a été glissé sous la fiche, dans cet onglet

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

/** Première page de l'onglet, chargée par le serveur (pas un rechargement,
    pas Retour/Avant, pas une navigation dans le site). */
function isDirectLanding(): boolean {
  if (nextRouter()?.isSsr !== true) return false;
  const nav = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
  if (nav && nav.type !== "navigate") return false;
  // Venu du site dans le même onglet (rechargement complet d'un lien) : la
  // page d'avant est déjà là, dans l'historique.
  return !(sameOriginReferrer() && window.history.length > 1);
}

/** Glisse l'accueil sous la fiche : l'entrée actuelle devient l'accueil, la
    fiche est repoussée par-dessus, avec l'état d'une fiche en pop-up. */
function slipHomeUnder(id: number): boolean {
  const st = window.history.state;
  if (!st?.__N) return false;
  const here = location.pathname + location.search + location.hash;
  const prefix = /^\/fr(\/|$)/.test(location.pathname) ? "/fr" : "/en";
  window.history.replaceState(
    { __N: true, url: HOME, as: HOME, options: {}, key: Math.random().toString(36).slice(2, 10) },
    "",
    prefix,
  );
  window.history.pushState({ ...st, fichePopup: id, under: HOME }, "", here);
  return true;
}

function idle(f: () => void, timeout = 3000) {
  const ric = (window as any).requestIdleCallback;
  if (ric) ric(f, { timeout });
  else window.setTimeout(f, 1500);
}

export default function PageCloseButton({ animeId }: { animeId?: number }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [navH, setNavH] = useState(64);

  useEffect(() => {
    const nav = document.querySelector(".as-navbar") as HTMLElement | null;
    if (nav) setNavH(Math.round(nav.getBoundingClientRect().height));
    if (!injected && animeId && isDirectLanding()) injected = slipHomeUnder(animeId);
    if (injected) {
      idle(() => {
        try {
          void router.prefetch(HOME);
        } catch {}
        warmMenuPage(HOME);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const warm = () => {
    if (injected) warmMenuPage(HOME);
  };

  const close = () => {
    const back = injected || (sameOriginReferrer() && window.history.length > 1);
    const go = () => (back ? window.history.back() : void router.push(HOME));
    const root = document.getElementById("__next");
    if (!root?.animate) return go();
    // Le fondu de la pop-up ; rendu visible dès que la page suivante est là.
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

  return (
    <div className="pointer-events-none fixed right-6 z-[60] flex items-center gap-2" style={{ top: navH + 12 }}>
      <button
        type="button"
        onClick={close}
        onPointerEnter={warm}
        onPointerDown={warm}
        onFocus={warm}
        aria-label={t("anime.popupClose", { defaultValue: "Close" })}
        className={CLOSE_BTN}
      >
        {X_ICON}
      </button>
    </div>
  );
}
