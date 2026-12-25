import type { MouseEvent } from "react";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { basculePanneau, preparePanneau } from "./panneau";

/**
 * « Parametres » dans la barre du PC : le panneau de droite, a cote du site qui change en direct
 * (essai demande par Luc le 25/12/2026). Au doigt, dans un nouvel onglet ou depuis la page des
 * reglages, le lien ordinaire. POUR REVENIR EN ARRIERE : retirer `onClick`.
 */
export const LIEN_REGLAGES = {
  href: "/en/settings",
  "data-reglages-pc": "",
  onMouseEnter: () => {
    if (!isTouchUI()) preparePanneau();
    void import("@/components/settings/Reglages");
  },
  onClick: (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button || isTouchUI() || /^(\/\w\w)?\/settings\/?$/.test(location.pathname)) return;
    e.preventDefault();
    basculePanneau("reglages");
  },
};
