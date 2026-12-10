import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import { CLOSE_BTN, X_ICON } from "./closeButton";
import { adoptFiche } from "@/lib/fiche/popupLinks";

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
  const router = useRouter();
  const { t } = useTranslation();
  const [navH, setNavH] = useState(64);

  useEffect(() => {
    const nav = document.querySelector(".as-navbar") as HTMLElement | null;
    if (nav) setNavH(Math.round(nav.getBoundingClientRect().height));
    const props = (window as any).__NEXT_DATA__?.props?.pageProps;
    if (animeId && directLanding() && Number(props?.info?.id) === animeId) adoptFiche(animeId, props);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    // Une navigation dans le site a déjà eu lieu dans cet onglet (profil →
    // recherche → fiche) : la page d'avant est la nôtre.
    const back = nextRouter()?.isSsr === false || (sameOriginReferrer() && window.history.length > 1);
    const go = () => (back ? window.history.back() : void router.push(fallbackHref));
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

  return (
    <div className={`pointer-events-none fixed right-6 lg:right-10 z-[60] flex items-center gap-2 ${className}`} style={{ top: navH + 20 }}>
      <button type="button" onClick={close} aria-label={t("anime.popupClose", { defaultValue: "Close" })} className={CLOSE_BTN}>
        {X_ICON}
      </button>
    </div>
  );
}
