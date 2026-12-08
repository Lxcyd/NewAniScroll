/**
 * « Fiches en pop-up » (04/12/2026, docs/PRECHARGEMENT-PLAN.md §3) : un clic
 * sur un anime ouvre sa fiche par-dessus la page (components/fiche/FicheSheet),
 * au lieu d'une nouvelle page. Activé par défaut ; l'interrupteur des réglages
 * (Navigation) rend l'ancienne navigation, pour comparer.
 *
 * Même modèle que lib/prefs/clickTarget.ts : une clé locale, un événement.
 */
import { useEffect, useState } from "react";

const KEY = "aniscroll:fichePopup";
export const FICHE_POPUP_EVENT = "aniscroll:fichePopup:change";

export function getFichePopup(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setFichePopup(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* au mieux */
  }
  window.dispatchEvent(new CustomEvent(FICHE_POPUP_EVENT));
}

export function useFichePopup(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(getFichePopup());
    read();
    window.addEventListener(FICHE_POPUP_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(FICHE_POPUP_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return on;
}
