import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Row, progressText } from "@/components/profile/ProfileList";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { LIST_COLORS, STATUS_TO_LIST } from "@/components/anime/v2/helpers";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import type { ProfileEntry } from "@/lib/profile/types";

/**
 * LES SCENES DES EXPLICATIONS (docs/COMPOSANTS.md, 27/12/2026, Luc : « des vrais trucs du site »).
 * Une scene montre les VRAIS composants, dessines a une largeur normale puis reduits d'un bloc.
 * Elle part toute seule et tourne en boucle, meme si l'appareil demande moins de mouvement (Luc).
 * Rien ne s'y clique (`inert`), rien n'y est ecrit.
 */

/** La boucle : `n`, l'etape en cours. Elle part quand les images de la scene sont la (2,5 s au plus). */
export function useEtapes(durees: number[]) {
  const boite = useRef<HTMLDivElement>(null);
  const [pret, setPret] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    const debut = Date.now();
    const id = window.setInterval(() => {
      const images = [...(boite.current?.querySelectorAll("img") ?? [])];
      /* 0,3 s : les listes chargees a part ont le temps de poser leurs images. */
      const passe = Date.now() - debut;
      if ((passe > 300 && images.every((i) => i.complete)) || passe > 2500) {
        window.clearInterval(id);
        setPret(true);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (!pret) return;
    const id = window.setTimeout(() => setN((x) => (x + 1) % durees.length), durees[n]);
    return () => window.clearTimeout(id);
  }, [pret, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { n, pret, boite };
}

/** Le cadre. `large` : la largeur a laquelle le contenu est dessine, [PC, telephone]. */
export function Scene({ boite, pret, etiquette, allume, large = [560, 400], children }: {
  boite: RefObject<HTMLDivElement>;
  pret: boolean;
  /** Ce qu'on regarde. `allume` : la pastille prend la couleur du site. */
  etiquette?: ReactNode;
  allume?: boolean;
  large?: [number, number];
  children: ReactNode;
}) {
  const touch = useTouchUI();
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = boite.current;
    if (!el) return;
    const mesure = () => setW(el.clientWidth);
    mesure();
    const ro = new ResizeObserver(mesure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [boite]);
  const l = large[touch ? 1 : 0];
  return (
    <div ref={boite} data-scene="" aria-hidden="true" {...{ inert: "" }} className={`relative isolate mb-4 w-full select-none overflow-hidden rounded-xl bg-[#0c0d10] ${touch ? "aspect-[4/3]" : "aspect-video"}`}>
      {!pret && <div className="as-epskel absolute inset-0" />}
      <div className={`absolute left-0 top-0 origin-top-left transition-opacity duration-300 ${pret && w ? "" : "opacity-0"}`} style={{ width: l, height: touch ? (l * 3) / 4 : (l * 9) / 16, transform: `scale(${w / l || 1})` }}>
        {children}
      </div>
      {etiquette && (
        <span data-etiquette="" className={`absolute left-2 top-2 z-30 rounded-full px-2.5 py-1 text-xs font-bold text-white shadow-[0_2px_10px_rgba(0,0,0,.6)] transition-colors duration-300 ${allume ? "bg-action" : "bg-[#3a3c48]"}`}>{etiquette}</span>
      )}
      <span className="pointer-events-none absolute inset-0 z-30 rounded-xl ring-1 ring-inset ring-white/10" />
    </div>
  );
}

/** Un ecran parmi plusieurs : ils se succedent en fondu. */
export const Plan = ({ vu, className = "", style, children }: { vu: boolean; className?: string; style?: CSSProperties; children: ReactNode }) => (
  <div className={`absolute inset-0 transition-[opacity,transform] duration-500 ${vu ? "" : "scale-[.97] opacity-0"} ${className}`} style={style}>{children}</div>
);

/** La souris, ou le doigt sur un telephone, a `x`,`y` du contenu. */
export function Souris({ x, y, appuie, cache }: { x: number; y: number; appuie?: boolean; cache?: boolean }) {
  const touch = useTouchUI();
  return (
    <span className={`absolute left-0 top-0 z-20 transition-[transform,opacity] duration-700 ease-in-out ${cache ? "opacity-0" : ""}`} style={{ transform: `translate(${x}px, ${y}px)` }}>
      {touch ? (
        <span className={`-ml-5 -mt-5 block h-10 w-10 rounded-full border-2 border-white/80 bg-white/35 shadow-lg transition-transform duration-150 ${appuie ? "scale-75" : ""}`} />
      ) : (
        <svg viewBox="0 0 24 24" className={`block h-7 w-7 origin-top-left drop-shadow-[0_2px_4px_rgba(0,0,0,.7)] transition-transform duration-150 ${appuie ? "scale-75" : ""}`}>
          <path fill="#fff" stroke="#111" strokeWidth="1.2" d="M5 3l14 8-6.2 1.6L9.6 19z" />
        </svg>
      )}
    </span>
  );
}

const STATUT: Record<string, string> = { CURRENT: "settings.aide.pause.enCours", PAUSED: "settings.aide.pause.enPause", COMPLETED: "settings.aide.scene.termine", PLANNING: "settings.aide.scene.aVoir" };
/** La vraie ligne de « Ma liste ». */
export function LigneListe({ entree, progres }: { entree: ProfileEntry; progres?: ReactNode }) {
  const { t } = useTranslation();
  const pref = useTitlePref();
  const touch = useTouchUI();
  return (
    <Row entry={entree} color={LIST_COLORS[STATUS_TO_LIST[entree.status!]]} statusName={t(STATUT[entree.status!])} href="#" title={pickTitle(entree.title, pref)} progress={progres ?? progressText(entree, t)} touch={touch} eco={false} />
  );
}
