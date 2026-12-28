/**
 * "Hide spoilers" preference (local, per-device).
 *
 * Same pattern as the other prefs (lib/prefs/syncPrefs.ts): one localStorage
 * key, a CustomEvent for same-tab notification, and a hook returning the live
 * value.
 *
 * When on, episode thumbnails are blurred and episode titles / descriptions are
 * hidden across the app, so browsing a show you're mid-way through doesn't spoil
 * what's coming. Off by default.
 *
 * « Pas encore vus » (26/12/2026, Luc) : un episode deja vu garde son image et son titre.
 */

import { createContext, useContext, useEffect, useState } from "react";

const KEY = "aniscroll:hideSpoilers";
const PORTEE_KEY = "aniscroll:hideSpoilers:portee";
export type PorteeSpoilers = "tous" | "nonvus";
export const HIDE_SPOILERS_EVENT = "aniscroll:hideSpoilers:change";

export function getHideSpoilers(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setHideSpoilers(next: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(HIDE_SPOILERS_EVENT));
}

export function useHideSpoilers(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(getHideSpoilers());
    read();
    window.addEventListener(HIDE_SPOILERS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(HIDE_SPOILERS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return on;
}

export function getPorteeSpoilers(): PorteeSpoilers {
  try {
    return window.localStorage.getItem(PORTEE_KEY) === "nonvus" ? "nonvus" : "tous";
  } catch {
    return "tous";
  }
}

export function setPorteeSpoilers(p: PorteeSpoilers): void {
  try {
    window.localStorage.setItem(PORTEE_KEY, p);
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(HIDE_SPOILERS_EVENT));
}

export function usePorteeSpoilers(): PorteeSpoilers {
  const [p, setP] = useState<PorteeSpoilers>("tous");
  useEffect(() => {
    const read = () => setP(getPorteeSpoilers());
    read();
    window.addEventListener(HIDE_SPOILERS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(HIDE_SPOILERS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return p;
}

/** Les explications des parametres montrent les vraies listes, floutees ou non, sans toucher au reglage. */
export const DemoSpoilers = createContext<{ on: boolean; portee: PorteeSpoilers } | null>(null);

/** Cet episode se cache-t-il ? `vu` : deja regarde. */
export function useCacheSpoiler(): (vu: boolean) => boolean {
  const demo = useContext(DemoSpoilers);
  const vraiOn = useHideSpoilers();
  const vraiePortee = usePorteeSpoilers();
  const { on, portee } = demo ?? { on: vraiOn, portee: vraiePortee };
  return (vu) => on && !(vu && portee === "nonvus");
}
