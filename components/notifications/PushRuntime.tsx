import { useEffect } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { getLang } from "@/lib/i18n/languagePref";
import { ajoute, arrivee, enleve, marqueLues } from "@/lib/notifications/boite";
import { ouvreSur } from "@/lib/notifications/cloche";
import { ESSAI } from "@/lib/notifications/essai";
import { etatPush, PUSH_EVENT, reprends, siDeconnecte, verifie } from "@/lib/notifications/push";
import type { Notif } from "@/lib/notifications/types";
import { toutes } from "@/lib/notifications/boite";
import { afficheDe, fondDe } from "@/lib/notifications/style";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { getDataSaver } from "@/lib/prefs/dataSaver";
import PropositionPush from "./PropositionPush";

export const BIENVENUE = "bienvenue:1";
const ACCUEILLI = "aniscroll:ici:accueilli";
const sansLangue = (u: string) => u.replace(/^\/(en|fr)(?=\/|$)/, "");

/** L'appui sur une alerte du systeme, note par le service worker (sw/index.js). */
async function appuiEnAttente(): Promise<{ lien: string; cle?: string; menu?: boolean } | null> {
  if (!("caches" in window)) return null;
  const c = await caches.open("aniscroll-appui");
  const r = await c.match("/__appui");
  if (!r) return null;
  await c.delete("/__appui");
  const a = await r.json();
  return Date.now() - a.t < 120_000 ? a : null;
}

/** Les alertes arrivees pendant que la page dormait (`garde`, sw/index.js). */
async function recuesEndormie(): Promise<Notif[]> {
  if (!("caches" in window)) return [];
  const c = await caches.open("aniscroll-appui");
  const r = await c.match("/__recues");
  if (!r) return [];
  await c.delete("/__recues");
  return r.json();
}

/** Range dans la cloche une alerte recue site ouvert, suit l'appui sur une alerte du systeme,
    accueille une premiere visite et tient l'abonnement en vie. Monte par _app. */
export default function PushRuntime() {
  const router = useRouter();
  const { data, status } = useSession();
  const uid: string | undefined = (data as any)?.user?.uid;
  const anilist = !!(data as any)?.user?.anilistId;

  useEffect(() => {
    const va = (lien: string) => {
      const u = new URL(lien, location.origin);
      const ou = u.pathname + u.search;
      if (u.origin !== location.origin || sansLangue(ou) === sansLangue(location.pathname + location.search)) return;
      void router.push(ou + u.hash);
    };
    const suis = () => {
      if (document.hidden) return;
      void recuesEndormie()
        .then((l) => l.forEach(arrivee))
        .catch(() => {})
        .then(appuiEnAttente)
        .then((a) => {
          if (!a) return;
          if (a.menu && a.cle) return ouvreSur(a.cle);
          if (a.cle) marqueLues([a.cle]);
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
      ouvreSur(cle);
    }
    const recu = (e: MessageEvent) => {
      const d = e.data;
      if (d?.type === "ouvre" && typeof d.lien === "string") {
        e.ports[0]?.postMessage(1);
        suis(); // efface la note, sinon elle rejouerait l'appui au prochain retour
        va(d.lien);
      }
      if (d?.type === "cloche" && typeof d.cle === "string") {
        e.ports[0]?.postMessage(1);
        ouvreSur(d.cle); // d'abord : la note qui suit dit le meme appui
        suis();
      }
      if (d?.type === "notif") arrivee(d.notif as Notif);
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

  useEffect(() => {
    if (status === "loading") return;
    void (uid ? verifie(uid) : siDeconnecte()).catch(() => {});
  }, [uid, status]);

  /* PREMIERE VISITE SUR CET APPAREIL (24/12/2026, Luc) : un « 1 » sur la cloche, et dedans
     l'accueil avec le bouton. Il s'en va seul une fois les notifications allumees. */
  useEffect(() => {
    if (status === "loading") return;
    let la = true;
    const fait = () => etatPush(uid) === "allume" && enleve([BIENVENUE]);
    void reprends().then(() => {
      if (!la) return;
      try {
        if (!localStorage.getItem(ACCUEILLI) && ["eteint", "a-installer"].includes(etatPush(uid))) {
          localStorage.setItem(ACCUEILLI, "1");
          const titre = getLang() === "fr" ? "Bienvenue sur AniScroll" : "Welcome to AniScroll";
          ajoute([{ cle: BIENVENUE, genre: "bienvenue", creeLe: Date.now(), oeuvre: { id: 0, titre: { english: titre, romaji: titre }, affiche: "/icon-192.png", banniere: ESSAI.oeuvre!.banniere } }]);
        }
      } catch {
        /* stockage refuse : pas d'accueil a chaque page */
      }
      fait();
    });
    window.addEventListener(PUSH_EVENT, fait);
    return () => {
      la = false;
      window.removeEventListener(PUSH_EVENT, fait);
    };
  }, [uid, status]);

  /* La cloche prete avant l'appui, au telephone : son code et les images du premier ecran. Sur PC,
     le panneau est deja monte (PanneauPC). */
  useEffect(() => {
    if (!isTouchUI() || getDataSaver()) return;
    const id = window.setTimeout(() => {
      void import("./Cloche");
      for (const { n } of toutes().filter((l) => !l.retire).slice(0, 4))
        for (const { src, srcSet } of [afficheDe(n.oeuvre?.affiche, 84, 120), { src: fondDe(n.oeuvre?.banniere) }] as { src?: string; srcSet?: string }[]) {
          if (!src) continue;
          const i = new Image();
          if (srcSet) i.srcset = srcSet;
          i.src = src;
        }
    }, 2500);
    return () => window.clearTimeout(id);
  }, []);

  // Le site est sous les yeux : la pastille de l'icone n'a plus lieu d'etre.
  useEffect(() => {
    const vide = () => {
      if (!document.hidden) void (navigator as any).clearAppBadge?.()?.catch?.(() => {});
    };
    vide();
    document.addEventListener("visibilitychange", vide);
    return () => document.removeEventListener("visibilitychange", vide);
  }, []);
  return uid ? <PropositionPush key={uid} uid={uid} anilist={anilist} /> : null;
}
