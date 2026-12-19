/**
 * Les affiches grises de l'admin (19/12/2026), locales a l'appareil. Meme motif
 * que lib/prefs/adultPrefs.ts. ALLUMEES par defaut ; seul un admin les voit.
 */
import { useEffect, useState } from "react";

const KEY = "aniscroll:affichesGrises";
const EVENT = "aniscroll:affichesGrises:change";

function lis(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setAffichesGrises(next: boolean): void {
  try {
    window.localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function useAffichesGrises(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const relis = () => setOn(lis());
    relis();
    window.addEventListener(EVENT, relis);
    window.addEventListener("storage", relis);
    return () => {
      window.removeEventListener(EVENT, relis);
      window.removeEventListener("storage", relis);
    };
  }, []);
  return on;
}
