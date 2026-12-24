import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_OVERLAY_FICHE, DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import { ESSAI } from "@/lib/notifications/essai";
import { notify } from "@/lib/notifications/noticeStore";
import { allume, cetAppareil, etatPush, PROPOSE_EVENT, reprends, VEUT } from "@/lib/notifications/push";
import { getTitlePref } from "@/lib/prefs/titlePref";
import CarteNotif from "./CarteNotif";
import GuideNotifs, { type Guide } from "./GuideNotifs";

/**
 * « ACTIVER LES NOTIFICATIONS ? », des qu'un compte se connecte ou lie AniList sur CET appareil
 * (24/12/2026, Luc) : une fois pour chacun des deux, tant qu'elles sont eteintes ici. La cloche
 * la rouvre. Jamais par-dessus une autre fenetre ni pendant un episode : elle attend. C'est
 * l'appui sur « Activer » qui declenche la demande du systeme.
 */
const CLE = "aniscroll:ici:proposee";
const vues = (): string[] | null => {
  try {
    return JSON.parse(localStorage.getItem(CLE) || "[]");
  } catch {
    return null; // stockage refuse : on ne harcele pas a chaque page
  }
};
const veut = () => {
  try {
    return Date.now() - Number(localStorage.getItem(VEUT) || 0) < 30 * 60_000;
  } catch {
    return false;
  }
};
const retiens = (cles: string[]) => {
  try {
    localStorage.setItem(CLE, JSON.stringify([...(vues() ?? []).filter((x) => !cles.includes(x)), ...cles].slice(-20)));
    localStorage.removeItem(VEUT);
  } catch {}
};
/** Une fiche n'est pas une fenetre : la proposition s'ouvre par-dessus. */
const FENETRE = '[role="dialog"]:not(.as-fiche-sheet),[role="alertdialog"],[aria-modal="true"]:not(.as-fiche-sheet)';
const fenetreOuverte = () => [...document.querySelectorAll<HTMLElement>(FENETRE)].some((e) => e.getClientRects().length > 0);

export default function PropositionPush({ uid, anilist }: { uid: string; anilist: boolean }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [ouverte, setOuverte] = useState(false);
  const [mode, setMode] = useState<"eteint" | "a-installer" | "refuse">("eteint");
  const [occupe, setOccupe] = useState(false);
  const [guide, setGuide] = useState<Guide | null>(null);
  const tk = (k: string) => t(`settings.notif.push.${k}`);
  const exemple = useMemo(() => ({ ...ESSAI, creeLe: Date.now() }), [ouverte]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ouvre = () => {
      const e = etatPush(uid);
      if (e === "allume" || e === "impossible") return;
      setMode(e);
      setOuverte(true);
    };
    window.addEventListener(PROPOSE_EVENT, ouvre);
    return () => window.removeEventListener(PROPOSE_EVENT, ouvre);
  }, [uid]);

  // Vue, seulement une fois restee a l'ecran.
  useEffect(() => {
    if (!ouverte) return;
    const id = window.setTimeout(() => retiens(anilist ? [uid, `${uid}:anilist`] : [uid]), 800);
    return () => window.clearTimeout(id);
  }, [ouverte, uid, anilist]);

  useEffect(() => {
    const v = vues();
    if (!v || (v.includes(uid) && (!anilist || v.includes(`${uid}:anilist`)) && !veut())) return;
    let calme = 0;
    let la = true;
    let id = 0;
    void reprends().then(() => {
      if (!la) return;
      id = window.setInterval(() => {
        const libre = !document.hidden && !document.fullscreenElement && !router.asPath.includes("/anime/watch/") && !fenetreOuverte();
        calme = libre ? calme + 1 : 0;
        if (calme < 3) return;
        window.clearInterval(id);
        window.dispatchEvent(new Event(PROPOSE_EVENT));
      }, 500);
    });
    return () => {
      la = false;
      window.clearInterval(id);
    };
  }, [uid, anilist, router.asPath]);

  const ferme = () => setOuverte(false);
  const active = async () => {
    if (occupe) return;
    if (mode !== "eteint") {
      ferme();
      setGuide(mode === "a-installer" ? "ios" : ({ ios: "iosr", android: "andr", pc: "pcr" } as const)[cetAppareil().sorte]);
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
  const titre = String(tk(mode === "refuse" ? "refuse" : "popTitre"));
  /* Hors de la page : une fiche ouverte fige celle-ci sous elle. */
  return createPortal(
    <>
      <AdaptiveDialog open={ouverte} onClose={ferme} label={titre} escape overlayClassName={DIALOG_OVERLAY_FICHE} panelClassName={`${DIALOG_PANEL} !max-w-md`}>
        <div data-proposition className="font-karla">
          <h3 className="font-outfit text-xl font-semibold leading-tight [text-wrap:balance]">{titre}</h3>
          <p className="mt-1.5 text-[14px] leading-snug text-white/70">{tk({ "a-installer": "iosInstalleDesc", refuse: "refuseDesc", eteint: "popDesc" }[mode])}</p>
          <CarteNotif notif={exemple} langue={i18n.language?.startsWith("fr") ? "fr" : "en"} pref={getTitlePref() === "en" ? "english" : "romaji"} className="my-4" />
          <button type="button" onClick={active} disabled={occupe} className="min-h-[46px] w-full rounded-lg bg-action text-[15px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
            {tk(mode !== "eteint" ? "guide" : occupe ? "activation" : "activer")}
          </button>
          <button type="button" onClick={ferme} className="mt-1.5 min-h-[44px] w-full rounded-lg text-sm font-semibold text-white/60 transition hover:text-white">
            {tk("plusTard")}
          </button>
          <p className="text-center text-xs text-white/45">{tk("popNote")}</p>
        </div>
      </AdaptiveDialog>
      <GuideNotifs guide={guide} onClose={() => setGuide(null)} />
    </>,
    document.body,
  );
}
