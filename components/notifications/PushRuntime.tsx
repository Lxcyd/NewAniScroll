import { useEffect } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { getLang } from "@/lib/i18n/languagePref";
import { ajoute, arrivee, enleve, marqueLues } from "@/lib/notifications/boite";
import { ESSAI } from "@/lib/notifications/essai";
import { dismissNotice, notify } from "@/lib/notifications/noticeStore";
import { etatPush, PUSH_EVENT, reprends, siDeconnecte, verifie } from "@/lib/notifications/push";
import { pageDe } from "@/lib/notifications/textes";
import type { Notif } from "@/lib/notifications/types";
import { toutes } from "@/lib/notifications/boite";
import { aTaille, fondDe } from "@/lib/notifications/style";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { getDataSaver } from "@/lib/prefs/dataSaver";
import { getTitlePref } from "@/lib/prefs/titlePref";
import BoutonsNotif from "./BoutonsNotif";
import CarteNotif from "./CarteNotif";
import PropositionPush from "./PropositionPush";

export const BIENVENUE = "bienvenue:1";
const ACCUEILLI = "aniscroll:ici:accueilli";
const sansLangue = (u: string) => u.replace(/^\/(en|fr)(?=\/|$)/, "");

/** L'appui sur une alerte du systeme, note par le service worker (sw/index.js). */
async function appuiEnAttente(): Promise<{ lien: string; cle?: string } | null> {
  if (!("caches" in window)) return null;
  const c = await caches.open("aniscroll-appui");
  const r = await c.match("/__appui");
  if (!r) return null;
  await c.delete("/__appui");
  const a = await r.json();
  return Date.now() - a.t < 120_000 ? a : null;
}

/** Montre la carte quand le site est ouvert, suit l'appui sur une alerte du systeme,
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
      void appuiEnAttente()
        .then((a) => {
          if (!a) return;
          if (a.cle) marqueLues([a.cle]);
          va(a.lien);
        })
        .catch(() => {});
    };
    const montre = (n: Notif) => {
      const id = `notif:${n.cle}`;
      const suivie = () => {
        dismissNotice(id);
        marqueLues([n.cle]);
      };
      const finie = () => {
        dismissNotice(id);
        enleve([n.cle]);
      };
      notify.message("", {
        id,
        duration: 9000,
        carte: (
          <CarteNotif
            notif={n}
            langue={getLang()}
            pref={getTitlePref() === "en" ? "english" : "romaji"}
            arrive
            lien={pageDe(n)}
            onAppui={suivie}
            actions={<BoutonsNotif n={n} langue={getLang()} onSuivie={suivie} onFini={finie} />}
          />
        ),
      });
    };
    const recu = (e: MessageEvent) => {
      const d = e.data;
      if (d?.type === "ouvre" && typeof d.lien === "string") {
        e.ports[0]?.postMessage(1);
        suis(); // efface la note, sinon elle rejouerait l'appui au prochain retour
        va(d.lien);
      }
      if (d?.type === "notif") {
        arrivee(d.notif as Notif);
        if (d.montre) montre(d.notif as Notif);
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
        for (const src of [aTaille(n.oeuvre?.affiche, 252, 360), fondDe(n.oeuvre?.banniere)]) if (src) new Image().src = src;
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
