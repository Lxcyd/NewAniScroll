import { BASE_TELE } from "./adresse";
import { ecoute, lisEtat } from "./etat";

/**
 * CHROMECAST PAR L'ORDINATEUR (25/12/2026). Chrome ouvre notre page tele chez lui, sans la
 * montrer, et envoie son image et son son au Chromecast (Presentation API, « 1-UA »). La video
 * est donc demandee par tv.aniscroll.com : les lecteurs que le recepteur de Google ne peut pas
 * lire y marchent, sans compte Google. L'onglet doit rester ouvert.
 */
type Lien = EventTarget & { state: string; terminate: () => void };

export const ordiDispo = () =>
  typeof window !== "undefined" &&
  "PresentationRequest" in window &&
  /Chrome\//.test(navigator.userAgent) &&
  !/Android|Mobile/.test(navigator.userAgent);

let lien: Lien | null = null;

/** Dans le clic : Chrome montre ses appareils. Rend le code de la page tele, ou null si le
    visiteur a referme la liste. */
export async function ouvreOrdi(): Promise<string | null> {
  const Demande = (window as any).PresentationRequest;
  let l: Lien;
  try {
    l = await new Demande([`${BASE_TELE}/?presente=1`]).start();
  } catch (e: any) {
    if (e?.name === "NotAllowedError" || e?.name === "AbortError") return null;
    throw e;
  }
  lien = l;
  return new Promise((ok, non) => {
    const trop = setTimeout(() => {
      ferme();
      non(new Error("delai"));
    }, 25_000);
    l.addEventListener("message", (e: any) => {
      try {
        const { code } = JSON.parse(e.data);
        if (!code) return;
        clearTimeout(trop);
        ok(code);
      } catch {
        /* pas pour nous */
      }
    });
  });
}

const ferme = () => {
  const l = lien;
  lien = null;
  try {
    l?.terminate();
  } catch {
    /* deja partie */
  }
};
export const fermeOrdi = ferme;

/** Chrome a arrete l'envoi : `fini`. La seance s'arrete chez nous : la page tele se ferme. */
export function suisOrdi(fini: () => void): void {
  const l = lien;
  if (!l) return;
  const coupe = () => {
    if (lien !== l) return;
    lien = null;
    stop();
    fini();
  };
  const stop = ecoute(() => {
    if (lisEtat().parOrdi) return;
    stop();
    if (lien === l) ferme();
  });
  l.addEventListener("terminate", coupe);
  l.addEventListener("close", coupe);
}
