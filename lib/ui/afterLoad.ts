/**
 * LES IMAGES SECONDAIRES APRÈS L'ESSENTIEL, SUR TÉLÉPHONE (07/12/2026).
 *
 * Mesuré en 4G lente (tools/browser-check/perf-measure.mjs) : les affiches des
 * carrousels de l'accueil (~900 Ko) et les vignettes d'épisodes de la lecture
 * (~500 Ko) partaient en même temps que la grande image du haut et le code du
 * lecteur, et les retardaient de plusieurs secondes. Le chargement paresseux du
 * navigateur n'y suffit pas : sur réseau lent il charge tout ce qui est à moins
 * de ~2 500 px de l'écran.
 *
 * `useAfterLoad()` : faux au rendu serveur et au premier rendu ; vrai juste
 * après l'hydratation sur ordinateur (rien ne change là-bas), et seulement
 * après l'événement `load` + un temps de repos sur téléphone.
 */
import { useEffect, useState } from "react";

const MOBILE_UA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;

let ready = false;
let waiting: Promise<void> | null = null;

function slowDevice(): boolean {
  const c = (navigator as any).connection;
  return MOBILE_UA.test(navigator.userAgent) || !!c?.saveData || /(^|-)(2g|3g)$/.test(c?.effectiveType || "");
}

function whenLoaded(): Promise<void> {
  if (ready) return Promise.resolve();
  if (!waiting) {
    waiting = new Promise<void>((resolve) => {
      const done = () => {
        ready = true;
        resolve();
      };
      if (!slowDevice()) return done();
      const idle = () => {
        const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: any) => number) | undefined;
        if (ric) ric(done, { timeout: 1500 });
        else window.setTimeout(done, 300);
      };
      if (document.readyState === "complete") idle();
      else window.addEventListener("load", idle, { once: true });
    });
  }
  return waiting;
}

export function useAfterLoad(): boolean {
  // `ready` est faux à l'hydratation (rendu identique au serveur), vrai pour
  // une page ouverte ensuite dans le site : pas d'image qui clignote.
  const [ok, setOk] = useState(() => ready);
  useEffect(() => {
    if (ready) return setOk(true);
    let live = true;
    whenLoaded().then(() => live && setOk(true));
    return () => {
      live = false;
    };
  }, []);
  return ok;
}
