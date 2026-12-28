import { useEffect } from "react";
import { lisEtat } from "@/lib/tele/etat";

/**
 * L'APP ROUVERTE APRES UNE MISE A JOUR. iOS garde l'app installee en memoire pendant des jours : on la
 * rouvre, et c'est toujours l'ancien code (27/12/2026, Luc : pas de telecommande sur son iPhone). Le
 * service worker neuf prend la main tout seul ; la page, elle, se recharge ici, au retour dans l'app et
 * jamais sous les yeux : ni pendant une lecture, ni pendant une saisie.
 */
const ABSENCE_MS = 60_000;
/** Le neuf arrive juste apres la reouverture : on recharge encore si personne n'a touche l'ecran. */
const REVEIL_MS = 4000;

function libre(): boolean {
  const e = document.activeElement as HTMLElement | null;
  if (e && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName))) return false;
  if (/\/(watch|watch2gether|studio)(\/|$)/.test(location.pathname) || document.querySelector("[role=dialog]")) return false;
  return !lisEtat().via && ![...document.querySelectorAll("video,audio")].some((m) => !(m as HTMLMediaElement).paused && !(m as HTMLMediaElement).muted);
}

export function useVersionNeuve() {
  useEffect(() => {
    const sw = navigator.serviceWorker;
    // Premiere visite : le service worker qui arrive n'en remplace aucun.
    if (!sw?.controller) return;
    let neuve = false;
    let partie = 0;
    let reveil = -REVEIL_MS;
    const recharge = () => neuve && libre() && location.reload();
    const change = () => {
      neuve = true;
      if (!document.hidden && Date.now() - reveil < REVEIL_MS) recharge();
    };
    const vue = () => {
      if (document.hidden) return void (partie = Date.now());
      if (!partie || Date.now() - partie < ABSENCE_MS) return;
      reveil = Date.now();
      recharge();
    };
    const doigt = () => void (reveil = 0);
    sw.addEventListener("controllerchange", change);
    document.addEventListener("visibilitychange", vue);
    window.addEventListener("pointerdown", doigt, true);
    return () => {
      sw.removeEventListener("controllerchange", change);
      document.removeEventListener("visibilitychange", vue);
      window.removeEventListener("pointerdown", doigt, true);
    };
  }, []);
}
