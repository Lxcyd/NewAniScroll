import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_OVERLAY_FICHE, DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import { ESSAI } from "@/lib/notifications/essai";
import { notify } from "@/lib/notifications/noticeStore";
import { cetAppareil, etatPush, PROPOSE_EVENT, reprends, VEUT } from "@/lib/notifications/push";
import { usePanneau } from "@/lib/notifications/panneau";
import { useActivation } from "@/lib/notifications/useActivation";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import CarteNotif from "./CarteNotif";
import GuideNotifs, { type Guide } from "./GuideNotifs";

/**
 * « ACTIVER LES NOTIFICATIONS ? » (25/12/2026, Luc)
 *
 *   PC : UNE FOIS par compte et par appareil, a la premiere ouverture des notifications, la page
 *        floutee derriere. Activer ou « Plus tard », elle ne revient jamais d'elle-meme : ensuite,
 *        tout se passe dans les reglages.
 *   Telephone : des qu'un compte se connecte ou lie AniList ici, une fois pour chacun des deux.
 *
 * Jamais par-dessus une autre fenetre ni pendant un episode : elle attend. La question du
 * navigateur part de l'appui sur « Activer », jamais avant : sans geste, Chrome la range dans une
 * pastille de la barre d'adresse, facile a manquer.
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
  const pc = !useTouchUI();
  const [ouverte, setOuverte] = useState(false);
  const [aInstaller, setAInstaller] = useState(false);
  const [mot, setMot] = useState<string | null>(null);
  const [guide, setGuide] = useState<Guide | null>(null);
  const tk = (k: string) => t(`settings.notif.push.${k}`);
  const { occupe, cachee, bloque, setBloque, active: allume } = useActivation(uid, () => {
    notify.success(String(tk("allume")), { description: String(tk("allumeDesc")) });
    setOuverte(false);
  });
  /* Deja « lue » : sans le trait de couleur des nouvelles. */
  const exemple = useMemo(() => ({ ...ESSAI, creeLe: Date.now(), luLe: 1 }), [ouverte]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ouvre = () => {
      const e = etatPush(uid);
      if (e === "allume" || e === "impossible") return;
      setAInstaller(e === "a-installer");
      setBloque(e === "refuse");
      setMot(null);
      setOuverte(true);
    };
    window.addEventListener(PROPOSE_EVENT, ouvre);
    return () => window.removeEventListener(PROPOSE_EVENT, ouvre);
  }, [uid, setBloque]);

  // Vue, seulement une fois restee a l'ecran.
  useEffect(() => {
    if (!ouverte) return;
    const id = window.setTimeout(() => retiens([uid, ...(anilist ? [`${uid}:anilist`] : []), ...(pc ? [`pc:${uid}`] : [])]), 800);
    return () => window.clearTimeout(id);
  }, [ouverte, uid, anilist, pc]);

  const { ouvert: panneau } = usePanneau();
  useEffect(() => {
    if (!pc || !panneau || (vues() ?? [`pc:${uid}`]).includes(`pc:${uid}`)) return;
    // Le panneau d'abord : il arrive en un tiers de seconde.
    const id = window.setTimeout(() => window.dispatchEvent(new Event(PROPOSE_EVENT)), 450);
    return () => window.clearTimeout(id);
  }, [pc, panneau, uid]);

  useEffect(() => {
    const v = vues();
    if (!v || (!veut() && (pc || (v.includes(uid) && (!anilist || v.includes(`${uid}:anilist`)))))) return;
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
  }, [uid, anilist, pc, router.asPath]);

  const ferme = () => {
    setOuverte(false);
    setBloque(false); // plus rien a guetter
  };
  const sorte = cetAppareil().sorte;
  /* Sur PC, une seule consigne, ici meme. Sur telephone, le blocage se leve dans ses reglages. */
  const versGuide: Guide | null = aInstaller ? "ios" : bloque && sorte !== "pc" ? (sorte === "ios" ? "iosr" : "andr") : null;
  const active = async () => {
    if (versGuide) {
      ferme();
      return setGuide(versGuide);
    }
    setMot(null);
    const e = await allume();
    if (e) setMot(["ignore", "plein", "indisponible"].includes(e) ? e : "erreur");
  };
  const titre = String(tk(bloque ? "refuse" : "popTitre"));
  /* Hors de la page : une fiche ouverte fige celle-ci sous elle. */
  return createPortal(
    <>
      <AdaptiveDialog open={ouverte} onClose={ferme} label={titre} escape overlayClassName={`${DIALOG_OVERLAY_FICHE} as-voile-flou !z-[10070]`} panelClassName={`${DIALOG_PANEL} !max-w-md`}>
        <div data-proposition className="font-karla">
          <h3 className="font-outfit text-xl font-semibold leading-tight [text-wrap:balance]">{titre}</h3>
          <p className="mt-1.5 text-[14px] leading-snug text-white/70">{tk(aInstaller ? "iosInstalleDesc" : bloque ? (sorte === "pc" ? "bloqueDesc" : "refuseDesc") : "popDesc")}</p>
          {bloque && sorte === "pc" && <OuAutoriser texte={String(tk("ouAutoriser"))} />}
          {cachee && <OuAutoriser texte={String(tk("ouRepondre"))} />}
          {mot && <p role="status" className="mt-3 rounded-xl bg-white/[0.07] px-3.5 py-2.5 text-[13.5px] leading-snug">{tk(mot)}</p>}
          <CarteNotif notif={exemple} langue={i18n.language?.startsWith("fr") ? "fr" : "en"} pref="english" phrase={String(tk("exemple"))} className="my-4" />
          <button type="button" onClick={active} disabled={occupe} className="min-h-[46px] w-full rounded-lg bg-action text-[15px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
            {tk(versGuide ? "guide" : occupe ? "activation" : bloque ? "reessayer" : "activer")}
          </button>
          <button type="button" onClick={ferme} className="mt-1.5 min-h-[44px] w-full rounded-lg text-sm font-semibold text-white/60 transition hover:text-white">
            {tk("plusTard")}
          </button>
        </div>
      </AdaptiveDialog>
      <GuideNotifs guide={guide} onClose={() => setGuide(null)} />
    </>,
    document.body,
  );
}

/** Le geste a faire dans la barre d'adresse : un dessin de l'icone, une phrase. */
export function OuAutoriser({ texte }: { texte: string }) {
  return (
    <p role="status" data-consigne="" className="mt-3 flex items-center gap-3 rounded-xl bg-white/[0.08] px-3.5 py-3 text-[14px] font-semibold leading-snug ring-1 ring-white/10">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-action">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
          <path d="M4 7.5h8M18 7.5h2M4 16.5h2M12 16.5h8" />
          <circle cx="15" cy="7.5" r="2.5" />
          <circle cx="9" cy="16.5" r="2.5" />
        </svg>
      </span>
      {texte}
    </p>
  );
}
