/**
 * Lumieres d'ambiance : la MEME cle que la page de lecture (`ambient_lights`,
 * cf. lib/context/watchPageProvider.js), pour qu'un seul reglage les gouverne
 * toutes. Ici pour la bande-annonce de la fiche, qui vit hors du
 * WatchPageProvider. Un evenement previent les autres lecteurs de l'onglet.
 */
import { useEffect, useState } from "react";

const KEY = "ambient_lights";
const EVENT = "aniscroll:ambientLights:change";

export function getAmbientLights(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(KEY) !== "false";
  } catch {
    return true;
  }
}

export function setAmbientLights(on: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, String(on));
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function useAmbientLights(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(getAmbientLights());
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return on;
}
