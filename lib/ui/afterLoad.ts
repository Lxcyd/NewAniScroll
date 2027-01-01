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
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { quandLibre } from "./priorite";

const MOBILE_UA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;

let ready = false;
let waiting: Promise<void> | null = null;

function slowDevice(): boolean {
  const c = (navigator as any).connection;
  return MOBILE_UA.test(navigator.userAgent) || !!c?.saveData || /(^|-)(2g|3g)$/.test(c?.effectiveType || "");
}

export function whenLoaded(): Promise<void> {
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

/** `maxMs` : `load` attend tout, lecteur video compris. Sur iPhone il pouvait ne jamais venir, et
    les vignettes d'episodes avec lui (26/12/2026, Luc). */
export function useAfterLoad(maxMs?: number): boolean {
  // `ready` est faux à l'hydratation (rendu identique au serveur), vrai pour
  // une page ouverte ensuite dans le site : pas d'image qui clignote.
  const [ok, setOk] = useState(() => ready);
  useEffect(() => {
    if (ready) return setOk(true);
    let live = true;
    whenLoaded().then(() => live && setOk(true));
    const t = maxMs ? window.setTimeout(() => setOk(true), maxMs) : 0;
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [maxMs]);
  return ok;
}

/* ── Tous appareils (07/12/2026) ──────────────────────────────────────────
   Pour les modules de _app qui n'ont rien à montrer au chargement (journal des
   nouveautés, bannière de panne AniList, squelettes de navigation) : leur code
   et leurs appels réseau partaient à l'hydratation, en même temps que l'image
   principale, sur ordinateur aussi. Ils attendent `load` + un temps de repos. */
let readyAll = false;
let waitingAll: Promise<void> | null = null;

function whenLoadedAll(): Promise<void> {
  if (readyAll) return Promise.resolve();
  if (!waitingAll) {
    waitingAll = new Promise<void>((resolve) => {
      const done = () => {
        readyAll = true;
        resolve();
      };
      const idle = () => {
        const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: any) => number) | undefined;
        if (ric) ric(done, { timeout: 2000 });
        else window.setTimeout(done, 300);
      };
      if (document.readyState === "complete") idle();
      else window.addEventListener("load", idle, { once: true });
    });
  }
  return waitingAll;
}

/**
 * Le travail de fond de _app (badges, synchro, code de la fiche et de l'apercu) :
 * apres `load` + repos, 10 s au plus. Mesure le 19/12/2026 en 4G lente : ses ~30
 * fichiers partaient a l'hydratation, pendant l'image principale de l'accueil,
 * demandee a 0,35 s et arrivee a 4,4 s.
 */
export function apresChargement(): Promise<void> {
  return Promise.race([whenLoadedAll(), new Promise<void>((r) => window.setTimeout(r, 10_000))]).then(quandLibre);
}

export function useAfterLoadAll(): boolean {
  const [ok, setOk] = useState(() => readyAll);
  useEffect(() => {
    if (readyAll) return setOk(true);
    let live = true;
    whenLoadedAll().then(quandLibre).then(() => live && setOk(true));
    return () => {
      live = false;
    };
  }, []);
  return ok;
}

/** Rend ses enfants seulement après `load` + repos, sur tout appareil. */
export function AfterLoad({ children }: { children: ReactNode }) {
  return (useAfterLoadAll() ? children : null) as ReactElement | null;
}
