import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { getLang } from "@/lib/i18n/languagePref";
import { ajoute, enleve } from "@/lib/notifications/boite";
import { ESSAI } from "@/lib/notifications/essai";
import { etatPush, PUSH_EVENT, reprends, siDeconnecte, verifie } from "@/lib/notifications/push";
import PropositionPush from "./PropositionPush";

export const BIENVENUE = "bienvenue:1";
const ACCUEILLI = "aniscroll:ici:accueilli";

/** Accueille une premiere visite et tient l'abonnement en vie. Monte par _app ; l'appui sur une
    alerte est a part, plus tot (lib/notifications/appui.ts). */
export default function PushRuntime() {
  const { data, status } = useSession();
  const uid: string | undefined = (data as any)?.user?.uid;
  const anilist = !!(data as any)?.user?.anilistId;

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
