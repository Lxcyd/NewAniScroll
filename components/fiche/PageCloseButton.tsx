import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import { CLOSE_BTN, X_ICON } from "./closeButton";

/* La croix de la fiche AUSSI sur la page complète (06/12/2026, Luc) : ouverte
   dans un nouvel onglet, la fiche n'avait pas de croix. Même place et même
   bouton que la pop-up (FicheSheet). Fermer = la page d'avant si elle est du
   site, sinon l'accueil. */
export default function PageCloseButton() {
  const router = useRouter();
  const { t } = useTranslation();
  const [navH, setNavH] = useState(64);
  useEffect(() => {
    const nav = document.querySelector(".as-navbar") as HTMLElement | null;
    if (nav) setNavH(Math.round(nav.getBoundingClientRect().height));
  }, []);

  const close = () => {
    let fromSite = false;
    try {
      fromSite = !!document.referrer && new URL(document.referrer).origin === location.origin;
    } catch {}
    if (fromSite && window.history.length > 1) router.back();
    else void router.push("/en");
  };

  return (
    <div className="pointer-events-none fixed right-6 z-[60] flex items-center gap-2" style={{ top: navH + 12 }}>
      <button type="button" onClick={close} aria-label={t("anime.popupClose", { defaultValue: "Close" })} className={CLOSE_BTN}>
        {X_ICON}
      </button>
    </div>
  );
}
