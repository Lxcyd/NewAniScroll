import { useEffect, useRef, type ReactNode } from "react";
import { currentOffset, rubber, setOffset, springTo, SPRINGS } from "@/lib/mobile/spring";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { CROIX, X_ICON } from "@/components/fiche/closeButton";

/** Le bord gauche appartient au geste retour du telephone. */
const BORD = 26;

/** Part de la largeur a partir de laquelle lacher enleve. */
const SEUIL = 0.34;
/** A la souris (26/12/2026, Luc : en plein ecran la carte partait seule dans la marge, loin de sa place toute
    rouge) : jamais plus de 220 px pour armer, puis la carte resiste. Elle passe DEVANT la marge, jamais coupee au bord
    de sa place (Luc, le meme jour) ; supprimee, elle s'efface en partant. */
const SEUIL_PC = 220;
const RESTE_PC = 60;

/**
 * Glisser vers la gauche supprime, au doigt et a la souris (docs/mobile/GESTES.md). La carte
 * decouvre un fond rouge ; la corbeille et « Supprimer » grossissent et s'eclaircissent avec le
 * doigt, ensemble (25/12/2026, Luc). Passe le seuil, le fond s'eclaire : lacher suffit.
 * Sur PC, une croix aussi, au survol ou au clavier.
 * `data-no-swipe` : les onglets laissent ce geste.
 *
 * `onEnleve(vrai)` : la carte est deja partie. `part` : la faire partir (croix, tout effacer).
 */
export default function Glisse({ onEnleve, enlever, part, children }: { onEnleve: (partie: boolean) => void; enlever: string; part?: boolean; children: ReactNode }) {
  const doigt = useTouchUI();
  const ref = useRef<HTMLDivElement>(null);
  const fond = useRef<HTMLSpanElement>(null);
  const icone = useRef<HTMLSpanElement>(null);
  const fait = useRef(onEnleve);
  fait.current = onEnleve;

  useEffect(() => {
    const el = ref.current;
    if (!part || !el) return;
    const a = el.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "translate3d(-48px,0,0)" }
      ],
      { duration: 180, easing: "ease-in", fill: "forwards" }
    );
    return () => a.cancel();
  }, [part]);

  useEffect(() => {
    const el = ref.current;
    const f = fond.current;
    const i = icone.current;
    if (!el || !f || !i) return;
    let mode: "rien" | "attend" | "tire" = "rien";
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let dx = 0;
    let l = 1;
    let seuil = 1;
    let arme = false;
    let trace: { t: number; x: number }[] = [];
    const peint = (d: number) => {
      const vu = Math.max(0, -d);
      f.style.opacity = vu > 1 ? "1" : "0";
      const part = Math.min(1, vu / seuil);
      i.style.transform = `translate3d(${-Math.max(vu / 2, 36)}px,0,0) scale(${0.4 + part * 0.6})`;
      i.style.opacity = String(0.25 + part * 0.75);
      if (arme === vu >= seuil) return;
      arme = !arme;
      f.toggleAttribute("data-arme", arme);
      if (arme) navigator.vibrate?.(8);
    };
    const prend = (x: number, y: number, t: number) => {
      mode = "attend";
      x0 = x;
      y0 = y;
      t0 = t;
      dx = 0;
      l = el.offsetWidth || 1;
      seuil = doigt ? l * SEUIL : Math.min(l * SEUIL, SEUIL_PC);
      trace = [{ t, x }];
    };
    /** Vrai : la carte suit, le geste est a nous. */
    const suit = (x: number, y: number, t: number): boolean => {
      if (mode === "rien") return false;
      if (mode === "attend") {
        const ax = Math.abs(x - x0);
        const ay = Math.abs(y - y0);
        if (ax < 8 && ay < 8) return false;
        if (ax < ay * 1.3) {
          mode = "rien";
          return false;
        }
        mode = "tire";
        // Rattrapee en plein retour : elle repart d'ou elle est.
        x0 = x - currentOffset(el, "x");
      }
      dx = x - x0;
      trace = [...trace.filter((q) => t - q.t < 90), { t, x }];
      const ou = dx >= 0 ? rubber(dx, 40) : doigt || -dx < seuil ? dx : -seuil - rubber(-dx - seuil, RESTE_PC);
      setOffset(el, ou, "x");
      peint(ou);
      return true;
    };
    const lache = (va: boolean) => {
      if (mode !== "tire") return void (mode = "rien");
      mode = "rien";
      const a = trace[0];
      const b = trace[trace.length - 1];
      const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
      if (va && dx < 0 && v < 0.1 && -(dx + v * 160) > seuil) {
        if (!arme) f.toggleAttribute("data-arme", (arme = true));
        f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: 60, fill: "forwards" });
        if (!doigt) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" });
        void springTo(el, -l - 40, { axis: "x", velocity: v, preset: SPRINGS.exit, until: -l }).then((arrivee) => arrivee && fait.current(true));
      } else void springTo(el, 0, { axis: "x", velocity: v }).then((arrivee) => arrivee && peint(0));
    };

    if (doigt) {
      const debut = (e: TouchEvent) => {
        const p = e.touches[0];
        if (e.touches.length === 1 && p.clientX > BORD) prend(p.clientX, p.clientY, e.timeStamp);
        else mode = "rien";
      };
      const bouge = (e: TouchEvent) => {
        if (mode === "attend" && e.touches.length > 1) mode = "rien";
        if (suit(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault();
      };
      /* L'appui long ne fait rien (25/12/2026, Luc) : ni ouvrir la fiche au lacher, ni le menu
         de lien d'Android. */
      let long = false;
      const fin = (e: TouchEvent) => {
        long = mode === "attend" && e.timeStamp - t0 > 500;
        if (long) window.setTimeout(() => (long = false), 400);
        lache(e.type === "touchend");
      };
      const clic = (e: MouseEvent) => {
        if (!long) return;
        e.preventDefault();
        e.stopPropagation();
      };
      const menu = (e: Event) => e.preventDefault();
      el.addEventListener("click", clic, true);
      el.addEventListener("contextmenu", menu);
      el.addEventListener("touchstart", debut, { passive: true });
      el.addEventListener("touchmove", bouge, { passive: false });
      el.addEventListener("touchend", fin);
      el.addEventListener("touchcancel", fin);
      return () => {
        el.removeEventListener("touchstart", debut);
        el.removeEventListener("touchmove", bouge);
        el.removeEventListener("touchend", fin);
        el.removeEventListener("touchcancel", fin);
        el.removeEventListener("click", clic, true);
        el.removeEventListener("contextmenu", menu);
      };
    }

    /* A la souris : on attrape la carte et on la tire. Le clic qui suit n'en est pas un. */
    let tiree = false;
    const bouge = (e: PointerEvent) => {
      if (!e.buttons) return fin(e); // lachee hors de la fenetre
      if (suit(e.clientX, e.clientY, e.timeStamp)) {
        tiree = true;
        el.style.cursor = "grabbing";
        e.preventDefault();
      }
    };
    const fin = (e: PointerEvent) => {
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", fin);
      window.removeEventListener("pointercancel", fin);
      el.style.cursor = "";
      lache(e.type === "pointerup");
      window.setTimeout(() => (tiree = false), 0);
    };
    const debut = (e: PointerEvent) => {
      if (e.button || e.pointerType === "touch") return;
      prend(e.clientX, e.clientY, e.timeStamp);
      window.addEventListener("pointermove", bouge);
      window.addEventListener("pointerup", fin);
      window.addEventListener("pointercancel", fin);
    };
    const clic = (e: MouseEvent) => {
      if (!tiree) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const natif = (e: DragEvent) => e.preventDefault(); // le glisser-deposer d'un lien
    el.addEventListener("pointerdown", debut);
    el.addEventListener("click", clic, true);
    el.addEventListener("dragstart", natif);
    return () => {
      el.removeEventListener("pointerdown", debut);
      el.removeEventListener("click", clic, true);
      el.removeEventListener("dragstart", natif);
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", fin);
      window.removeEventListener("pointercancel", fin);
    };
  }, [doigt]);

  return (
    <div className="group/glisse relative" data-no-swipe="">
      {/* Exactement la place de la carte, invisible au repos. */}
      <span ref={fond} aria-hidden data-corbeille="" className="absolute inset-0 overflow-hidden rounded-2xl bg-[#a32632] opacity-0 transition-colors duration-150 data-[arme]:bg-[#e5383b]">
        <span ref={icone} className="absolute -right-10 top-0 flex h-full w-20 flex-col items-center justify-center gap-1.5 text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
            <path d="M3 6h18M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M10 11v6M14 11v6" />
          </svg>
          <span className="text-[12.5px] font-bold">{enlever}</span>
        </span>
      </span>
      <div ref={ref} className="relative">
        {children}
        {!doigt && (
          <button type="button" onClick={() => onEnleve(false)} aria-label={enlever} title={enlever} data-enleve="" className={`${CROIX} absolute right-2.5 top-2.5 z-10 h-8 w-8 opacity-0 focus-visible:opacity-100 group-hover/glisse:opacity-100`}>
            {X_ICON}
          </button>
        )}
      </div>
    </div>
  );
}
