import { useEffect, useRef, type ReactNode } from "react";
import { currentOffset, prefersReducedMotion, rubber, setOffset, springTo, SPRINGS } from "@/lib/mobile/spring";
import { useTouchUI } from "@/lib/mobile/useTouchUI";

/** Le bord gauche appartient au geste retour du telephone. */
const BORD = 26;

/**
 * Glisser vers la gauche enleve, comme sur l'ecran verrouille (docs/mobile/GESTES.md). Sur PC,
 * une croix au survol ou au clavier. `data-no-swipe` : les onglets de la page laissent ce geste.
 */
export default function Glisse({ onEnleve, enlever, children }: { onEnleve: () => void; enlever: string; children: ReactNode }) {
  const doigt = useTouchUI();
  const ref = useRef<HTMLDivElement>(null);
  const fait = useRef(onEnleve);
  fait.current = onEnleve;

  useEffect(() => {
    const el = ref.current;
    if (!el || !doigt) return;
    let mode: "rien" | "attend" | "tire" = "rien";
    let x0 = 0;
    let y0 = 0;
    let dx = 0;
    let trace: { t: number; x: number }[] = [];
    const debut = (e: TouchEvent) => {
      const p = e.touches[0];
      mode = e.touches.length === 1 && p.clientX > BORD ? "attend" : "rien";
      x0 = p.clientX;
      y0 = p.clientY;
      dx = 0;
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
        x0 = p.clientX;
      }
      if (e.cancelable) e.preventDefault();
      dx = p.clientX - x0;
      trace = [...trace.filter((q) => e.timeStamp - q.t < 90), { t: e.timeStamp, x: p.clientX }];
      setOffset(el, dx < 0 ? dx : rubber(dx, 40), "x");
    };
    const fin = (e: TouchEvent) => {
      if (mode !== "tire") return void (mode = "rien");
      mode = "rien";
      const a = trace[0];
      const b = trace[trace.length - 1];
      const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
      const l = el.offsetWidth;
      if (e.type === "touchend" && dx < 0 && v < 0.1 && -(dx + v * 200) > l * 0.38) {
        if (prefersReducedMotion()) return fait.current();
        void springTo(el, -l - 40, { axis: "x", velocity: v, preset: SPRINGS.exit, until: -l }).then(() => fait.current());
      } else if (Math.abs(currentOffset(el, "x")) > 0.5) void springTo(el, 0, { axis: "x", velocity: v });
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
        <span aria-hidden className="absolute inset-0 flex items-center justify-end rounded-2xl bg-white/[0.06] pr-5 text-[13px] font-semibold text-white/60">
          {enlever}
        </span>
      )}
      <div ref={ref} className="relative">
        {children}
        {!doigt && (
          <button
            type="button"
            onClick={onEnleve}
            aria-label={enlever}
            title={enlever}
            data-enleve=""
            className="absolute bottom-2.5 right-2.5 z-10 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white/80 opacity-0 transition hover:bg-black/90 hover:text-white focus-visible:opacity-100 group-hover/glisse:opacity-100"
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
