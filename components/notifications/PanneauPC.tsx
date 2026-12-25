import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { connecte, fermePanneau, LARGEUR, quittePlein, regleLargeur, surveille, usePanneau } from "@/lib/notifications/panneau";
import BarreListe from "@/components/shared/BarreListe";
import { ReglagesGris, resteAGlisser } from "./Attente";
import { useCloche } from "./Cloche";

const Reglages = dynamic(() => import("@/components/settings/Reglages"), { ssr: false, loading: () => <ReglagesAttendus /> });
function ReglagesAttendus() {
  const { t } = useTranslation();
  return <ReglagesGris titre={String(t("settings.title"))} />;
}

const MODALE = '[role="dialog"][aria-modal="true"],[role="alertdialog"],[role="menu"]';
const modaleOuverte = () => [...document.querySelectorAll<HTMLElement>(MODALE)].some((e) => !e.matches(".as-fiche-sheet") && e.getClientRects().length > 0);

/**
 * LE CONTOUR NOIR DE LA PAGE, ANIME (26/12/2026, Luc) : il rentre des bords de l'ecran avec le panneau et y
 * repart avec lui, pour les notifications comme pour les reglages. `transform` seul : la page se remet en
 * forme au meme moment. `net` (video en plein ecran, studio) : il disparait d'un coup.
 */
const DEHORS = 6; // au-dela de l'ecran, sinon les coins arrondis s'y voient encore
function Bord({ la, net }: { la: boolean; net: boolean }) {
  const [monte, setMonte] = useState(la);
  if (la && !monte) setMonte(true);
  const cadre = useRef<HTMLDivElement>(null);
  const anim = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = cadre.current;
    if (!el) return;
    const enRoute = anim.current?.playState === "running" ? getComputedStyle(el).transform : null;
    anim.current?.cancel();
    anim.current = null;
    if (!la && net) return setMonte(false);
    const { offsetWidth: w, offsetHeight: h, offsetLeft: x, offsetTop: y } = el;
    const large = `translate(${-x - DEHORS}px, ${-y - DEHORS}px) scale(${(w + x + 2 * DEHORS) / w}, ${(h + 2 * (y + DEHORS)) / h})`;
    const a = el.animate(
      [{ transform: enRoute ?? (la ? large : "none") }, { transform: la ? "none" : large }],
      la ? { duration: 440, easing: "cubic-bezier(.32,.72,0,1)" } : { duration: 320, easing: "cubic-bezier(.4,0,.8,.6)", fill: "forwards" },
    );
    if (!la) a.onfinish = () => setMonte(false);
    anim.current = a;
  }, [la, net]);
  return monte ? (
    <div className="as-dock-bord" aria-hidden>
      <div ref={cadre} className="as-dock-cadre" />
    </div>
  ) : null;
}

/** Le panneau de droite sur PC (lib/notifications/panneau) : notifications ou reglages. Toujours
    monte, hors de l'ecran quand il est ferme : les cartes et leurs images sont pretes au clic. */
export default function PanneauPC() {
  const { t } = useTranslation();
  const { ouvert, quoi, largeur, flotte, cache, plein, voulu } = usePanneau();
  const reglages = quoi === "reglages";
  /* Arrive apres le clic : il entre en glissant, d'ou en etaient les cartes grises. */
  const [arrive] = useState(() => (document.documentElement.hasAttribute("data-panneau-la") ? `${resteAGlisser() ?? largeur}px` : ""));
  /* Les reglages restent dessines pendant qu'ils s'en vont, avec le panneau ou devant les
     notifications, puis se demontent (ce qui lance ce qu'ils gardent pour la sortie, comme la
     mise en pause automatique). */
  const voit = ouvert && reglages;
  const [reste, setReste] = useState(false);
  useEffect(() => {
    if (voit) return setReste(true);
    const id = window.setTimeout(() => setReste(false), 400);
    return () => window.clearTimeout(id);
  }, [voit]);
  const { events } = useRouter();
  useEffect(() => {
    events.on("routeChangeStart", quittePlein);
    return () => events.off("routeChangeStart", quittePlein);
  }, [events]);
  const doigt = useTouchUI();
  const eco = useDataSaver();
  const ref = useRef<HTMLElement>(null);
  useEffect(surveille, []);

  /* Echap ferme d'abord la fenetre du dessus. En capture : avant que celle-ci disparaisse. */
  useEffect(() => {
    if (!ouvert || cache) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || modaleOuverte()) return;
      const dedans = plein || ref.current?.contains(document.activeElement);
      // Une fiche ouverte a gauche prend Echap pour elle, sauf si on est dans le panneau.
      if (!dedans && document.querySelector(".as-fiche-sheet:not([data-gardee])")) return;
      if (dedans) e.stopPropagation();
      if (plein) quittePlein();
      else fermePanneau();
    };
    /* Par-dessus la page, un clic a cote le ferme ; a cote d'elle, jamais. */
    const dehors = (e: MouseEvent) => {
      const c = e.target as Element;
      if (!flotte || ref.current?.contains(c) || c.closest?.("[data-cloche-pc],[data-reglages-pc]") || c.closest?.(MODALE)) return;
      fermePanneau();
    };
    document.addEventListener("keydown", touche, true);
    document.addEventListener("mousedown", dehors);
    return () => {
      document.removeEventListener("keydown", touche, true);
      document.removeEventListener("mousedown", dehors);
    };
  }, [ouvert, cache, flotte, plein]);

  /* Le curseur est dans le panneau : son contenu defile, meme depuis une marge, l'en-tete ou la barre
     (26/12/2026, Luc : rien ne bougeait sur les cotes des reglages), et la page jamais. `overscroll-behavior` ne suffit pas
     quand la liste tient sans defiler (peu de notifications) ; React ecoute la molette en passif. */
  useEffect(() => {
    const el = ref.current;
    if (!el || !ouvert) return;
    let cible = 0;
    let dernier = -1e4;
    const molette = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // zoom, geste de cote
      for (let c = e.target as Element | null; c && c !== el; c = c.parentElement) {
        const reste = e.deltaY > 0 ? c.scrollHeight - c.clientHeight - c.scrollTop : c.scrollTop;
        if (reste > 1 && /auto|scroll/.test(getComputedStyle(c).overflowY)) return void (dernier = -1e4);
      }
      e.preventDefault();
      const zone = el.querySelector<HTMLElement>(".as-volet[data-la] [data-defile]");
      if (!zone) return;
      const dy = e.deltaY * (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? zone.clientHeight : 1);
      if (!e.deltaMode && Math.abs(dy) < 50) return void (zone.scrollTop += dy); // pave tactile
      /* Un cran de souris : en douceur, et les crans rapides s'additionnent. */
      const de = e.timeStamp - dernier < 500 ? cible : zone.scrollTop;
      dernier = e.timeStamp;
      cible = Math.max(0, Math.min(de + dy, zone.scrollHeight - zone.clientHeight));
      zone.scrollTo({ top: cible, behavior: "smooth" });
    };
    el.addEventListener("wheel", molette, { passive: false });
    return () => el.removeEventListener("wheel", molette);
  }, [ouvert, doigt]);

  if (doigt && !ouvert) return null;

  const tire = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    let l = largeur;
    let image = 0;
    const racine = document.documentElement;
    racine.classList.add("as-dock-tire");
    const bouge = (p: PointerEvent) => {
      l = largeur + x0 - p.clientX;
      image ||= requestAnimationFrame(() => {
        image = 0;
        regleLargeur(l);
      });
    };
    const fin = () => {
      cancelAnimationFrame(image);
      racine.classList.remove("as-dock-tire");
      el.removeEventListener("pointermove", bouge);
      el.removeEventListener("pointerup", fin);
      el.removeEventListener("pointercancel", fin);
      regleLargeur(l, true);
    };
    el.addEventListener("pointermove", bouge);
    el.addEventListener("pointerup", fin);
    el.addEventListener("pointercancel", fin);
  };

  return createPortal(
    <>
      <Bord la={ouvert && !flotte && !cache} net={cache} />
      <aside ref={ref} className={`as-panneau text-white${arrive ? " as-panneau-arrive" : ""}`} style={{ "--as-cartes": `${Math.max(880, (largeur - 52) * 1.5)}px`, ...(arrive && { "--as-depart": arrive }) } as CSSProperties} data-panneau="" data-ouvert={ouvert || undefined} data-flotte={flotte || undefined} hidden={cache} aria-label={t(reglages ? "nav.settings" : "notifications.title")}>
        {!flotte && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={t("notifications.largeur")}
            aria-valuemin={LARGEUR.min}
            aria-valuemax={LARGEUR.max}
            aria-valuenow={largeur}
            title={t("notifications.largeur")}
            className="as-dock-poignee"
            onPointerDown={tire}
            onDoubleClick={() => regleLargeur(LARGEUR.office, true)}
            onKeyDown={(e) => {
              const d = e.key === "ArrowLeft" ? 20 : e.key === "ArrowRight" ? -20 : 0;
              if (d) regleLargeur(largeur + d, true);
            }}
          />
        )}
        <div className="as-panneau-boite">
          {/* Deux volets : l'un glisse a la place de l'autre (`.as-volet`). */}
          <div className="as-volet" data-volet="notifs" data-la={!reglages || undefined}>
            {(ouvert || voulu || !eco) && <Contenu visible={ouvert && !cache && !reglages} flotte={flotte} />}
          </div>
          <div className="as-volet" data-volet="reglages" data-la={reglages || undefined}>
            {(voit || reste) && <Reglages panneau onClose={fermePanneau} />}
          </div>
        </div>
      </aside>
    </>,
    document.body,
  );
}

function Contenu({ visible, flotte }: { visible: boolean; flotte: boolean }) {
  const { entete, corps } = useCloche({ open: visible, pc: true, onClose: fermePanneau, onSuivie: flotte ? fermePanneau : undefined, onAuth: connecte });
  return (
    <>
      <div className="as-plein-large shrink-0 px-4 pb-3 pt-4">{entete}</div>
      <div data-defile="" className="scrollbar-hide flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain">{corps}</div>
      <BarreListe />
    </>
  );
}
