import { useEffect } from "react";
import { replaceUrlPreservingState } from "@/lib/navigation/replaceUrl";
import { lisAdresse, prendsAdresse, sansAdresse } from "./adresseAppui";
import { cherche, quitte, ronde } from "./arbitre";
import { arrivee } from "./boite";
import { ouvreSur } from "./cloche";
import { mene } from "./mene";
import { cetAppareil } from "./push";
import type { Notif } from "./types";

/**
 * L'APPUI SUR UNE ALERTE (docs/NOTIFICATIONS.md), monte par _app des l'hydratation. Il mene a la page
 * dont l'alerte parle (mene.ts). Trois chemins : l'adresse (`#n=`), le message du service worker, sa
 * note. L'iPhone n'en donne parfois aucun : arbitre.ts.
 */
type Appui = { lien: string; notif?: Notif };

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
   encore a l'episode). La page vient de l'inscrire : prochaine fois dans dix minutes. */
const SUIVANTE_MS = 600_000;
let verifie = typeof window === "undefined" ? 0 : Date.now();
function metsAJour() {
  if (Date.now() - verifie < SUIVANTE_MS) return;
  verifie = Date.now();
  void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
}

/** Monte une fois, meme si _app se redessine. */
let ouverte = false;

export function useAppui() {
  useEffect(() => {
    const ios = cetAppareil().sorte === "ios";
    /** Partie de l'ecran depuis la derniere fois. */
    let dormait = false;
    /** Android et PC disent toujours l'appui, et le bon ; l'iPhone passe par l'arbitre. */
    const dit = (cle: string, par: "adresse" | "note" | "message", lien?: string, devine = false) =>
      ios ? void cherche({ signal: { cle, par, lien }, devine }) : void mene(cle, lien);
    const va = (lien: string, par: "note" | "message", devine = false) => {
      const u = new URL(lien, location.origin);
      if (u.origin !== location.origin) return;
      const menu = u.searchParams.get("notif");
      if (menu && u.searchParams.has("groupe")) return ouvreSur(menu); // la page en cours ne change pas
      const cle = menu ?? lisAdresse(u)?.cle;
      // Sans cle : une alerte d'avant le 26/12, qui dit deja la page.
      dit(cle ?? u.pathname + u.search, par, menu ? undefined : lien, devine);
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
        .then((l) => l?.forEach((n) => arrivee(n)))
        .catch(() => {})
        .then(() => prends<Appui & { t: number }>("/__appui"))
        .catch(() => null)
        .then((a) => {
          // Rien n'a dit l'appui : l'alerte qui manque le dit.
          if (!a || Date.now() - a.t > 120_000) return void (ios && reveil && cherche({ devine: true }));
          if (a.notif) arrivee(a.notif);
          va(a.lien, "note", reveil);
        });
    };
    /** iOS a ouvert l'adresse d'une alerte : page neuve, ou celle-ci avec un autre `#`. */
    const adresse = () => {
      const u = new URL(location.href);
      const a = prendsAdresse() ?? lisAdresse(u);
      const menu = u.searchParams.get("notif");
      if (!a && !menu) return false;
      const groupe = u.searchParams.has("groupe");
      u.searchParams.delete("notif");
      u.searchParams.delete("groupe");
      const ici = u.pathname + u.search;
      const propre = ici + sansAdresse(u.hash);
      if (menu) window.history.replaceState({ ...window.history.state, as: propre, url: propre }, "", propre);
      else if (propre !== location.pathname + location.search + location.hash) replaceUrlPreservingState(propre);
      if (menu && groupe) ouvreSur(menu);
      else if (menu) dit(menu, "adresse");
      else dit(a!.cle, "adresse", `${ici}#n=${encodeURIComponent(a!.cle)}${a!.vf ? "&l=vf" : ""}`);
      return true;
    };
    // Sans adresse, elle vient de s'ouvrir par son icone : ce qui manque date d'avant.
    if (!adresse() && ios && !ouverte) void cherche();
    ouverte = true;
    const recu = (e: MessageEvent) => {
      const d = e.data;
      if (d?.type === "ouvre" && typeof d.lien === "string") {
        e.ports[0]?.postMessage(1);
        if (d.notif) arrivee(d.notif as Notif);
        va(d.lien, "message"); // d'abord : la note qui suit dit le meme appui, et s'efface
        suis();
      }
      // Un service worker du 25/12 : « ouvre la cloche sur cette carte ».
      if (d?.type === "cloche" && typeof d.cle === "string") {
        e.ports[0]?.postMessage(1);
        if (d.notif) arrivee(d.notif as Notif);
        dit(d.cle, "message");
        suis();
      }
      if (d?.type === "notif") arrivee(d.notif as Notif);
    };
    suis();
    const finRonde = ios ? ronde() : () => {};
    const sw = navigator.serviceWorker;
    sw?.addEventListener("message", recu);
    sw?.startMessages?.();
    document.addEventListener("visibilitychange", suis);
    window.addEventListener("focus", suis);
    window.addEventListener("pageshow", suis);
    window.addEventListener("hashchange", adresse);
    return () => {
      finRonde();
      sw?.removeEventListener("message", recu);
      document.removeEventListener("visibilitychange", suis);
      window.removeEventListener("focus", suis);
      window.removeEventListener("pageshow", suis);
      window.removeEventListener("hashchange", adresse);
    };
  }, []);
}
