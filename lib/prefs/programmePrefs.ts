/** « Cacher les formats courts » dans le programme (26/12/2026, Luc) : les episodes de moins de 15 min. */
import { useEffect, useState } from "react";

const KEY = "aniscroll:sansCourts";
export const SANS_COURTS_EVENT = "aniscroll:sansCourts:change";
const COURT_MIN = 15;

/** Duree inconnue : garde, sauf si AniList le classe « TV Short ». */
export const estCourt = (m?: { format?: string | null; duration?: number | null } | null): boolean =>
  m?.duration ? m.duration < COURT_MIN : m?.format === "TV_SHORT";

export function getSansCourts(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setSansCourts(next: boolean): void {
  try {
    window.localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(SANS_COURTS_EVENT));
}

export function useSansCourts(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(getSansCourts());
    read();
    window.addEventListener(SANS_COURTS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(SANS_COURTS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return on;
}
