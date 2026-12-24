import { useEffect, useRef, type ReactNode } from "react";
import { currentOffset, prefersReducedMotion, rubber, setOffset, springTo, SPRINGS } from "@/lib/mobile/spring";
import { useTouchUI } from "@/lib/mobile/useTouchUI";

/** Le bord gauche appartient au geste retour du telephone. */
const BORD = 26;

/** Part de la largeur a partir de laquelle lacher enleve. */
const SEUIL = 0.34;

/**
 * Glisser vers la gauche enleve (docs/mobile/GESTES.md). La carte decouvre un fond rouge et sa
 * corbeille, qui grandit avec le geste ; passe le seuil, elle grossit d'un coup : lacher suffit.
 * Sur PC, une croix au survol ou au clavier. `data-no-swipe` : les onglets laissent ce geste.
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
    const reduit = prefersReducedMotion();
    const a = el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: reduit ? "none" : "translate3d(-48px,0,0)" }], { duration: 180, easing: "ease-in", fill: "forwards" });
    return () => a.cancel();
  }, [part]);

  useEffect(() => {
    const el = ref.current;
    const f = fond.current;
    const i = icone.current;
    if (!el || !f || !i || !doigt) return;
    let mode: "rien" | "attend" | "tire" = "rien";
    let x0 = 0;
    let y0 = 0;
    let dx = 0;
    let l = 1;
    let arme = false;
    let trace: { t: number; x: number }[] = [];
    const peint = (d: number) => {
      const vu = Math.max(0, -d);
      f.style.opacity = vu > 1 ? "1" : "0";
      i.style.transform = `translate3d(${-Math.max(vu / 2, 36)}px,0,0) scale(${Math.min(1, 0.4 + (vu / (l * SEUIL)) * 0.6)})`;
      if (arme === vu > l * SEUIL) return;
      arme = !arme;
      f.toggleAttribute("data-arme", arme);
      if (arme) navigator.vibrate?.(8);
    };
    const debut = (e: TouchEvent) => {
      const p = e.touches[0];
      mode = e.touches.length === 1 && p.clientX > BORD ? "attend" : "rien";
      x0 = p.clientX;
      y0 = p.clientY;
      dx = 0;
      l = el.offsetWidth || 1;
      trace = [{ t: e.timeStamp, x: x0 }];
    };
    const bouge = (e: TouchEvent) => {
      if (mode === "rien") return;
      const p = e.touches[0];
      if (mode === "attend") {
        const ax = Math.abs(p.clientX - x0);
        const ay = Math.abs(p.clientY - y0);
        if (ax < 8 && ay < 8) return;
        if (e.touches.length > 1 || ax < ay * 1.3) return void (mode = "rien");
        mode = "tire";
        // Rattrapee en plein retour : elle repart d'ou elle est.
        x0 = p.clientX - currentOffset(el, "x");
      }
      if (e.cancelable) e.preventDefault();
      dx = p.clientX - x0;
      trace = [...trace.filter((q) => e.timeStamp - q.t < 90), { t: e.timeStamp, x: p.clientX }];
      setOffset(el, dx < 0 ? dx : rubber(dx, 40), "x");
      peint(dx);
    };
    const fin = (e: TouchEvent) => {
      if (mode !== "tire") return void (mode = "rien");
      mode = "rien";
      const a = trace[0];
      const b = trace[trace.length - 1];
      const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
      if (e.type === "touchend" && dx < 0 && v < 0.1 && -(dx + v * 160) > l * SEUIL) {
        if (prefersReducedMotion()) return fait.current(true);
        if (!arme) f.toggleAttribute("data-arme", (arme = true));
        f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: 60, fill: "forwards" });
        void springTo(el, -l - 40, { axis: "x", velocity: v, preset: SPRINGS.exit, until: -l }).then((arrivee) => arrivee && fait.current(true));
      } else void springTo(el, 0, { axis: "x", velocity: v }).then((arrivee) => arrivee && peint(0));
    };
    el.addEventListener("touchstart", debut, { passive: true });
    el.addEventListener("touchmove", bouge, { passive: false });
    el.addEventListener("touchend", fin);
    el.addEventListener("touchcancel", fin);
    return () => {
      el.removeEventListener("touchstart", debut);
      el.removeEventListener("touchmove", bouge);
      el.removeEventListener("touchend", fin);
      el.removeEventListener("touchcancel", fin);
    };
  }, [doigt]);

  return (
    <div className="group/glisse relative" data-no-swipe="">
      {doigt && (
        <span ref={fond} aria-hidden data-corbeille="" className="group/fond absolute inset-px overflow-hidden rounded-2xl bg-[#a32632] opacity-0 transition-colors duration-150 data-[arme]:bg-[#e5383b]">
          <span ref={icone} className="absolute -right-10 top-0 flex h-full w-20 flex-col items-center justify-center gap-1 text-white">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7 transition-transform duration-200 ease-[cubic-bezier(.34,1.8,.5,1)] group-data-[arme]/fond:scale-125">
              <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.3 10.8v5M13.7 10.8v5" />
            </svg>
            <span className="text-[12.5px] font-bold opacity-0 transition-opacity duration-150 group-data-[arme]/fond:opacity-100">{enlever}</span>
          </span>
        </span>
      )}
      <div ref={ref} className="relative">
        {children}
        {!doigt && (
          <button
            type="button"
            onClick={() => onEnleve(false)}
            aria-label={enlever}
            title={enlever}
            data-enleve=""
            className="absolute bottom-3 right-3 z-10 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white/80 opacity-0 transition hover:bg-black/90 hover:text-white focus-visible:opacity-100 group-hover/glisse:opacity-100"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
