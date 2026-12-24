import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import { ESSAI } from "@/lib/notifications/essai";
import { notify } from "@/lib/notifications/noticeStore";
import { allume, etatPush, PROPOSE_EVENT } from "@/lib/notifications/push";
import { getTitlePref } from "@/lib/prefs/titlePref";
import CarteNotif from "./CarteNotif";
import GuideNotifs, { type Guide } from "./GuideNotifs";

/**
 * « ACTIVER LES NOTIFICATIONS ? », a la premiere connexion sur l'appareil (24/12/2026, Luc),
 * une seule fois par compte ; la cloche la rouvre. Jamais par-dessus une autre fenetre ni
 * pendant un episode. C'est l'appui sur « Activer » qui declenche la demande du systeme.
 */
const CLE = "aniscroll:pushProposee";
const dejaVue = (uid: string) => {
  try {
    return (JSON.parse(localStorage.getItem(CLE) || "[]") as string[]).includes(uid);
  } catch {
    return true; // stockage refuse : on ne harcele pas a chaque page
  }
};
const retiens = (uid: string) => {
  try {
    const l = JSON.parse(localStorage.getItem(CLE) || "[]") as string[];
    localStorage.setItem(CLE, JSON.stringify([...l.filter((x) => x !== uid), uid].slice(-10)));
  } catch {}
};
const FENETRE = '[role="dialog"],[role="alertdialog"],[aria-modal="true"]';

export default function PropositionPush({ uid }: { uid: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [ouverte, setOuverte] = useState(false);
  const [ios, setIos] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [guide, setGuide] = useState<Guide | null>(null);
  const tk = (k: string) => t(`settings.notif.push.${k}`);
  const exemple = useMemo(() => ({ ...ESSAI, creeLe: Date.now() }), [ouverte]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ouvre = () => {
      const e = etatPush(uid);
      if (e !== "eteint" && e !== "a-installer") return false;
      setIos(e === "a-installer");
      retiens(uid);
      setOuverte(true);
      return true;
    };
    window.addEventListener(PROPOSE_EVENT, ouvre);
    return () => window.removeEventListener(PROPOSE_EVENT, ouvre);
  }, [uid]);

  useEffect(() => {
    if (dejaVue(uid)) return;
    let calme = 0;
    const id = window.setInterval(() => {
      const libre = !document.hidden && !document.fullscreenElement && !router.asPath.includes("/anime/watch/") && !document.querySelector(FENETRE);
      calme = libre ? calme + 1 : 0;
      if (calme < 3) return;
      window.clearInterval(id);
      if (!dejaVue(uid)) window.dispatchEvent(new Event(PROPOSE_EVENT));
    }, 700);
    return () => window.clearInterval(id);
  }, [uid, router.asPath]);

  const ferme = () => setOuverte(false);
  const active = async () => {
    if (occupe) return;
    if (ios) {
      ferme();
      setGuide("ios");
      return;
    }
    setOccupe(true);
    try {
      await allume(uid);
      notify.success(String(tk("allume")), { description: String(tk("allumeDesc")) });
    } catch (e: any) {
      notify.error(String(tk(["refuse", "ignore", "plein", "indisponible"].includes(e?.message) ? e.message : "erreur")));
    } finally {
      setOccupe(false);
      ferme();
    }
  };
  const titre = String(tk("popTitre"));
  return (
    <>
      <AdaptiveDialog open={ouverte} onClose={ferme} label={titre} escape panelClassName={`${DIALOG_PANEL} !max-w-md`}>
        <div data-proposition>
          <h3 className="font-outfit text-xl font-semibold leading-tight [text-wrap:balance]">{titre}</h3>
          <p className="mt-1.5 text-[14px] leading-snug text-white/70">{tk(ios ? "iosInstalleDesc" : "popDesc")}</p>
          <CarteNotif notif={exemple} langue={i18n.language?.startsWith("fr") ? "fr" : "en"} pref={getTitlePref() === "en" ? "english" : "romaji"} className="my-4" />
          <button type="button" onClick={active} disabled={occupe} className="min-h-[46px] w-full rounded-lg bg-action text-[15px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
            {tk(ios ? "guide" : occupe ? "activation" : "activer")}
          </button>
          <button type="button" onClick={ferme} className="mt-1.5 min-h-[44px] w-full rounded-lg text-sm font-semibold text-white/60 transition hover:text-white">
            {tk("plusTard")}
          </button>
          <p className="text-center text-xs text-white/45">{tk("popNote")}</p>
        </div>
      </AdaptiveDialog>
      <GuideNotifs guide={guide} onClose={() => setGuide(null)} />
    </>
  );
}
