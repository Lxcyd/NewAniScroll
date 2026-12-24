import { useEffect } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { getLang } from "@/lib/i18n/languagePref";
import { dismissNotice, notify } from "@/lib/notifications/noticeStore";
import { siDeconnecte, verifie } from "@/lib/notifications/push";
import { lienDe } from "@/lib/notifications/textes";
import type { Notif } from "@/lib/notifications/types";
import { getTitlePref } from "@/lib/prefs/titlePref";
import CarteNotif from "./CarteNotif";
import PropositionPush from "./PropositionPush";

/** Montre la carte quand le site est ouvert, suit l'appui sur une alerte du systeme, et
    tient l'abonnement en vie. Monte par _app. */
export default function PushRuntime() {
  const router = useRouter();
  const { data, status } = useSession();
  const uid: string | undefined = (data as any)?.user?.uid;

  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const recu = (e: MessageEvent) => {
      const d = e.data;
      if (d?.type === "ouvre" && typeof d.lien === "string") {
        const u = new URL(d.lien, location.origin);
        if (u.origin !== location.origin) return;
        e.ports[0]?.postMessage(1);
        void router.push(u.pathname + u.search);
      }
      if (d?.type === "notif" && d.montre) montre(d.notif as Notif);
    };
    const montre = (n: Notif) => {
      const id = `notif:${n.cle}`;
      const ouvre = () => {
        dismissNotice(id);
        void router.push(lienDe(n));
      };
      notify.message("", {
        id,
        duration: 9000,
        carte: (
          <button type="button" onClick={ouvre} className="block w-full">
            <CarteNotif notif={n} langue={getLang()} pref={getTitlePref() === "en" ? "english" : "romaji"} arrive />
          </button>
        ),
      });
    };
    sw.addEventListener("message", recu);
    sw.startMessages?.();
    return () => sw.removeEventListener("message", recu);
    // `router` change d'identite sur une page statique ; se reabonner est sans effet visible.
  }, [router]);

  useEffect(() => {
    if (status === "loading") return;
    void (uid ? verifie(uid) : siDeconnecte()).catch(() => {});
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
  return uid ? <PropositionPush key={uid} uid={uid} /> : null;
}
