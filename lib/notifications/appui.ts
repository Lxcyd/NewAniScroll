import { useEffect } from "react";
import { useRouter } from "next/router";
import { cherche, quitte } from "./arbitre";
import { arrivee, marqueLues } from "./boite";
import { ouvreSur } from "./cloche";
import { cetAppareil } from "./push";
import type { Notif } from "./types";

/**
 * L'APPUI SUR UNE ALERTE (docs/NOTIFICATIONS.md), monte par _app des l'hydratation : la cloche s'ouvre
 * sans attendre le reste de la page. Trois chemins, car iOS gele l'app : le message du service worker,
 * sa note, l'adresse `?notif=`. L'alerte apporte sa carte : elle est rangee avant que le menu s'ouvre.
 */
type Appui = { lien: string; cle?: string; menu?: boolean; notif?: Notif };
const sansLangue = (u: string) => u.replace(/^\/(en|fr)(?=\/|$)/, "");

/** Ce que le service worker a note (sw/index.js), lu une fois. */
async function prends<T>(quoi: string): Promise<T | null> {
  if (!("caches" in window)) return null;
  const c = await caches.open("aniscroll-appui");
  const r = await c.match(quoi);
  if (!r) return null;
  await c.delete(quoi);
  return r.json();
}

/* L'iPhone ne regarde s'il existe un service worker plus recent qu'au vrai chargement d'une page ;
   une app qu'on ne fait que rouvrir gardait l'ancien pendant des jours (25/12/2026 : l'appui menait
   encore a l'episode). La page vient de l'inscrire : prochaine fois dans une heure. */
const HEURE = 3_600_000;
let verifie = typeof window === "undefined" ? 0 : Date.now();
function metsAJour() {
  if (Date.now() - verifie < HEURE) return;
  verifie = Date.now();
  void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
}

/** Le routeur change d'identite : l'ouverture, elle, n'arrive qu'une fois. */
let ouverte = false;

export function useAppui() {
  const router = useRouter();
  useEffect(() => {
    const ios = cetAppareil().sorte === "ios";
    /** Partie de l'ecran depuis la derniere fois. */
    let dormait = false;
    /** Android et PC disent toujours l'appui, et le bon ; l'iPhone passe par l'arbitre. */
    const dit = (cle: string, par: "adresse" | "note" | "message", devine = false) => (ios ? void cherche({ signal: { cle, par }, devine }) : ouvreSur(cle));
    const va = (lien: string, par: "note" | "message", devine = false) => {
      const u = new URL(lien, location.origin);
      const cle = u.searchParams.get("notif");
      if (cle) return dit(cle, par, devine); // la page en cours ne change pas
      const ou = u.pathname + u.search;
      if (u.origin !== location.origin || sansLangue(ou) === sansLangue(location.pathname + location.search)) return;
      void router.push(ou + u.hash);
    };
    const suis = () => {
      if (document.hidden) {
        dormait = true;
        return void (ios && quitte());
      }
      metsAJour();
      const reveil = dormait;
      dormait = false;
      /* Les alertes arrivees pendant que la page dormait, puis celle qu'on a touchee. */
      void prends<Notif[]>("/__recues")
        .then((l) => l?.forEach(arrivee))
        .catch(() => {})
        .then(() => prends<Appui & { t: number }>("/__appui"))
        .then((a) => {
          // Rien n'a dit l'appui : l'alerte qui manque le dit.
          if (!a || Date.now() - a.t > 120_000) return void (ios && reveil && cherche({ devine: true }));
          if (a.notif) arrivee(a.notif);
          if (a.menu && a.cle) return dit(a.cle, "note", reveil);
          if (a.cle && !a.lien.includes("notif=")) marqueLues([a.cle]);
          va(a.lien, "note", reveil);
        })
        .catch(() => {});
    };
    /* L'app fermee s'ouvre a cette adresse (`menuDe`, textes.ts). */
    const adresse = new URL(location.href);
    const cle = adresse.searchParams.get("notif");
    if (cle) {
      adresse.searchParams.delete("notif");
      const propre = adresse.pathname + adresse.search + adresse.hash;
      window.history.replaceState({ ...window.history.state, as: propre, url: propre }, "", propre);
      dit(cle, "adresse");
    }
    // Elle vient de s'ouvrir : ce qui manque date d'avant.
    else if (ios && !ouverte) void cherche();
    ouverte = true;
    const recu = (e: MessageEvent) => {
      const d = e.data;
      if (d?.type === "ouvre" && typeof d.lien === "string") {
        e.ports[0]?.postMessage(1);
        va(d.lien, "message"); // d'abord : la note qui suit dit le meme appui, et s'efface
        suis();
      }
      if (d?.type === "cloche" && typeof d.cle === "string") {
        e.ports[0]?.postMessage(1);
        if (d.notif) arrivee(d.notif as Notif);
        dit(d.cle, "message");
        suis();
      }
      if (d?.type === "notif") {
        arrivee(d.notif as Notif);
        /* Recue app ouverte : on peut toucher sa banniere sans jamais quitter la page. */
        if (!ios || document.hidden) return;
        window.setTimeout(() => void cherche({ devine: true, libre: true, duree: 14_000 }), 1200);
      }
    };
    suis();
    const sw = navigator.serviceWorker;
    sw?.addEventListener("message", recu);
    sw?.startMessages?.();
    document.addEventListener("visibilitychange", suis);
    window.addEventListener("focus", suis);
    window.addEventListener("pageshow", suis);
    return () => {
      sw?.removeEventListener("message", recu);
      document.removeEventListener("visibilitychange", suis);
      window.removeEventListener("focus", suis);
      window.removeEventListener("pageshow", suis);
    };
    // `router` change d'identite sur une page statique ; se reabonner est sans effet visible.
  }, [router]);
}
