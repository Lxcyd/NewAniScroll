import { useEffect } from "react";
import { useRouter } from "next/router";
import { arrivee, marqueLues } from "./boite";
import { ouvreSur } from "./cloche";
import { trace } from "./diagnostic";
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

/**
 * L'ALERTE QUI MANQUE (25/12/2026). App en sommeil, iOS la rouvre la ou elle etait sans rien dire du
 * tout (WebKit 268797, ouvert depuis 2024). Le service worker a note les alertes affichees ; au retour,
 * s'il en manque UNE, c'est elle qu'on a touchee. Balayee, elle manque aussi : iOS ne fait pas la
 * difference. Plusieurs : on les a effacees, rien ne s'ouvre. `ouvre` faux : on met juste a jour.
 */
type Affichee = { cle: string; tag: string; t: number };
const ESSAIS_MS = [0, 350, 900]; // la liste d'iOS suit l'appui de peu
/** Notee juste avant d'etre affichee : trop jeune, elle ne manque pas, elle arrive. */
const JEUNE_MS = 1500;
let enCours = false;
export async function manquante(ouvre: boolean, dis = ouvre): Promise<string | null> {
  if (enCours || !("caches" in window)) return null;
  enCours = true;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg?.getNotifications) return null;
    for (const ms of ouvre ? ESSAIS_MS : [0]) {
      if (ms) await new Promise((ok) => setTimeout(ok, ms));
      const c = await caches.open("aniscroll-appui");
      const l: Affichee[] = (await (await c.match("/__affichees"))?.json()) ?? [];
      if (!l.length) return null;
      const la = new Set((await reg.getNotifications()).map((n) => n.tag));
      const partie = l.filter((x) => !la.has(x.tag) && Date.now() - x.t > JEUNE_MS);
      if (!partie.length) continue;
      await c.put("/__affichees", new Response(JSON.stringify(l.filter((x) => !partie.includes(x)))));
      if (dis || (ouvre && partie.length)) trace(`retour : ${partie.length} alerte(s) partie(s) sur ${l.length}`);
      return ouvre && partie.length === 1 ? partie[0].cle : null;
    }
    if (dis) trace("retour : toutes les alertes sont encore la");
    return null;
  } catch {
    return null;
  } finally {
    enCours = false;
  }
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

export function useAppui() {
  const router = useRouter();
  useEffect(() => {
    const ios = cetAppareil().sorte === "ios";
    /** Partie de l'ecran depuis la derniere fois. */
    let dormait = false;
    let suit = 0;
    /** L'appui est connu : ce qui manque n'est plus a deviner. */
    const connu = () => void (ios && window.setTimeout(() => void manquante(false), 1600));
    const cherche = () => void manquante(true).then((cle) => cle && ouvreSur(cle));
    const va = (lien: string) => {
      const u = new URL(lien, location.origin);
      const cle = u.searchParams.get("notif");
      if (cle) return ouvreSur(cle); // la page en cours ne change pas
      const ou = u.pathname + u.search;
      if (u.origin !== location.origin || sansLangue(ou) === sansLangue(location.pathname + location.search)) return;
      void router.push(ou + u.hash);
    };
    const suis = () => {
      if (document.hidden) return void (dormait = true);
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
          if (!a || Date.now() - a.t > 120_000) return void (ios && reveil && cherche());
          if (ios) trace("note du service worker lue");
          connu();
          if (a.notif) arrivee(a.notif);
          if (a.menu && a.cle) return ouvreSur(a.cle);
          if (a.cle && !a.lien.includes("notif=")) marqueLues([a.cle]);
          va(a.lien);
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
      if (ios) trace("ouverte a l'adresse de la notification");
      ouvreSur(cle);
    }
    // Elle vient de s'ouvrir : ce qui manque date d'avant.
    connu();
    const recu = (e: MessageEvent) => {
      const d = e.data;
      if (d?.type === "ouvre" && typeof d.lien === "string") {
        e.ports[0]?.postMessage(1);
        va(d.lien); // d'abord : la note qui suit dit le meme appui, et s'efface
        suis();
      }
      if (d?.type === "cloche" && typeof d.cle === "string") {
        e.ports[0]?.postMessage(1);
        if (d.notif) arrivee(d.notif as Notif);
        ouvreSur(d.cle);
        suis();
      }
      if (d?.type === "notif") {
        arrivee(d.notif as Notif);
        /* Recue app ouverte : on peut toucher sa banniere sans jamais quitter la page. */
        if (!ios || document.hidden) return;
        window.clearInterval(suit);
        let n = 0;
        window.setTimeout(() => {
          suit = window.setInterval(() => {
            if (n++ > 8) return window.clearInterval(suit);
            if (!document.hidden) void manquante(true, false).then((cle) => cle && ouvreSur(cle));
          }, 1500);
        }, 1200);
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
      window.clearInterval(suit);
      sw?.removeEventListener("message", recu);
      document.removeEventListener("visibilitychange", suis);
      window.removeEventListener("focus", suis);
      window.removeEventListener("pageshow", suis);
    };
    // `router` change d'identite sur une page statique ; se reabonner est sans effet visible.
  }, [router]);
}
