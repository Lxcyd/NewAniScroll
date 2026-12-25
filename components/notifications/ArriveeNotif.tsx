import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import { CROIX, X_ICON } from "@/components/fiche/closeButton";
import { Impact, line, OPEN_MS, sparks, TEXT_OUT_MS, useDeroule } from "@/components/shared/arrivee";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { poseScene, suivante, type Arrivee } from "@/lib/notifications/arrivees";
import { enleve, marqueLues } from "@/lib/notifications/boite";
import { ouvreCloche } from "@/lib/notifications/cloche";
import { ouvrePanneau } from "@/lib/notifications/panneau";
import { couleurDe, fondDe } from "@/lib/notifications/style";
import { gestes, gros, lienDe, mots, titreDe } from "@/lib/notifications/textes";
import type { Langue, Notif } from "@/lib/notifications/types";
import { useTitlePref } from "@/lib/prefs/titlePref";
import BoutonsNotif from "./BoutonsNotif";
import { Photo, Visuel } from "./CarteNotif";

/**
 * UNE NOTIFICATION ARRIVE (25/12/2026, Luc : comme les badges) : l'affiche surgit en haut au
 * centre, sa carte s'ouvre a cote, puis tout repart. Meme deroule et meme eclat que les badges
 * (components/shared/arrivee). Plusieurs a la fois : une carte, leurs affiches en eventail, et
 * l'appui ouvre le menu. La file : lib/notifications/arrivees.
 */
const L = 84;
const H = 120;
const CARTE = `min(390px, calc(100vw - ${L + 26}px - var(--as-dock, 0px)))`;

export default function ArriveeNotif({ a, muet }: { a: Arrivee; muet: boolean }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const langue: Langue = i18n.language?.startsWith("fr") ? "fr" : "en";
  const pref = useTitlePref() === "en" ? "english" : "romaji";
  const { phase, held, tiens, abrege, inMs, outMs } = useDeroule(a.cle, { muet, fin: suivante });
  const bits = useMemo(() => sparks(a.cle * 2654435761), [a.cle]);
  // Un badge ne passe pas par-dessus.
  useEffect(() => {
    if (!muet) poseScene(true);
  }, [muet, a.cle]);

  const seule = a.notifs.length === 1 ? a.notifs[0] : null;
  const n: Notif = useMemo(() => {
    if (seule) return seule;
    const oeuvres = a.notifs.flatMap((x) => (x.oeuvre ? [x.oeuvre] : []));
    return { ...a.notifs[0], ami: oeuvres.length ? undefined : a.notifs[0].ami, oeuvre: oeuvres[0], autres: oeuvres.slice(1, 3) };
  }, [a, seule]);
  /* Repondu depuis la carte (demande d'ami) : elle la quitte. */
  const repondue = useRef(false);
  if (muet) return null;

  const m = mots(n, langue, pref);
  const c = couleurDe(n.genre);
  const opened = phase === "open" || phase === "hold";
  const closing = phase === "out";
  const fond = n.ami && !n.oeuvre ? n.ami.fond : n.oeuvre?.banniere ?? a.notifs.find((x) => x.oeuvre?.banniere)?.oeuvre?.banniere;
  const va = () => {
    abrege();
    if (!seule) return isTouchUI() ? ouvreCloche() : ouvrePanneau("notifs");
    if (!repondue.current) marqueLues([n.cle]);
    void router.push(lienDe(n));
  };
  const etiquette = seule ? m.etiquette : String(t("notifications.nouveautes"));
  const titre = seule ? gros(n, langue, pref) : String(t("notifications.nouveautesNb", { count: a.notifs.length }));
  const phrase = seule ? m.phrase : [...new Set(a.notifs.map((x) => (x.oeuvre ? titreDe(x.oeuvre, pref) : x.ami?.nom ?? "")))].filter(Boolean).join(", ");
  const repond = !!seule && !!gestes(n, langue).principal;

  return createPortal(
    <div
      key={a.cle}
      role="status"
      aria-live="polite"
      data-arrivee={a.notifs.length}
      data-phase={phase}
      // Un vrai mouvement : elle apparait souvent sous une souris immobile (cf. AchievementToast).
      onMouseMove={() => tiens(true)}
      onMouseLeave={() => tiens(false)}
      onFocusCapture={() => tiens(true)}
      onBlurCapture={() => tiens(false)}
      className="pointer-events-none fixed flex -translate-x-1/2 items-center font-karla text-white"
      style={{ left: "calc(50% - var(--as-dock, 0px) / 2)", top: "calc(88px + var(--as-nav-extra, 0px))", zIndex: 999999999 }}
    >
      <div
        onClick={opened ? va : undefined}
        className="relative z-[2] shrink-0 cursor-pointer"
        style={{ pointerEvents: opened ? "auto" : "none", animation: closing ? `asAchOut ${outMs}ms cubic-bezier(.5,-0.2,.75,.2) forwards` : `asAchIn ${inMs}ms cubic-bezier(.3,.8,.3,1) both` }}
      >
        <Impact couleur={c} etoiles={[c, "#fff", "#FFBE5C"]} bits={bits} taille={H} inMs={inMs} />
        <div style={{ animation: phase === "hold" ? "asAchBreathe 2.6s ease-in-out infinite" : "none" }}>
          <div className="relative transition-transform duration-200" style={{ transform: held ? "scale(1.05)" : "none" }}>
            <Visuel n={n} vite />
          </div>
        </div>
      </div>
      <div
        className="relative -ml-3 cursor-pointer overflow-hidden rounded-r-2xl"
        onClick={va}
        style={{
          ["--as-ach-w" as string]: CARTE,
          width: opened ? CARTE : 0,
          pointerEvents: opened ? "auto" : "none",
          animation: phase === "textOut" || closing ? `asAchClose ${TEXT_OUT_MS}ms cubic-bezier(.4,0,.6,1) forwards` : phase === "in" ? "none" : `asAchOpen ${OPEN_MS}ms cubic-bezier(.22,1,.36,1) both`,
        }}
      >
        {/* Largeur fixe : le texte ne se replie pas pendant que la carte s'ouvre. */}
        <div className="relative isolate flex min-h-[108px] flex-col justify-center overflow-hidden rounded-r-2xl bg-[#0c0d12] py-3 pl-7 pr-11 [text-shadow:0_1px_3px_rgba(0,0,0,.85)]" style={{ width: CARTE }}>
          {fond && <Photo src={fondDe(fond)} source={fond} vite className="absolute inset-0 -z-10 h-full w-full object-cover [mask-image:linear-gradient(90deg,rgba(0,0,0,.08),rgba(0,0,0,.2)_50%,rgba(0,0,0,.5))]" />}
          <span className="flex items-center gap-2 text-[13px] font-bold" style={{ color: c, animation: line(phase, 0) }}>
            <span className="truncate">{etiquette}</span>
            {n.test && <span className="shrink-0 rounded bg-white/20 px-1.5 text-[10.5px] leading-[16px] text-white/90">Test</span>}
          </span>
          <button type="button" tabIndex={opened ? 0 : -1} className="mt-0.5 line-clamp-2 text-left font-outfit text-[19px] font-semibold leading-[1.2] outline-none focus-visible:underline" style={{ animation: line(phase, 60) }}>
            {titre}
          </button>
          <span className="mt-1 line-clamp-2 text-[13.5px] leading-[1.35] text-white/85" style={{ animation: line(phase, 120) }}>{phrase}</span>
          {repond && (
            <span className="flex flex-wrap gap-2 pt-2.5" onClick={(e) => e.stopPropagation()}>
              <BoutonsNotif
                n={n}
                langue={langue}
                onSuivie={abrege}
                onFini={() => {
                  repondue.current = true;
                  enleve([n.cle]);
                  abrege();
                }}
              />
            </span>
          )}
          <span className="pointer-events-none absolute inset-0 rounded-r-2xl" style={{ boxShadow: `inset 0 0 0 1px ${c}73` }} />
          <button
            type="button"
            tabIndex={opened ? 0 : -1}
            aria-label={String(t("notifications.fermer"))}
            onClick={(e) => {
              e.stopPropagation();
              abrege();
            }}
            className={`${CROIX} absolute right-2 top-2 h-8 w-8`}
          >
            {X_ICON}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
