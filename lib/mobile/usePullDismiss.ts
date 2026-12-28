import { RefObject, useEffect, useRef } from "react";
import { setOffset, springTo } from "./spring";
import { useTouchUI } from "./useTouchUI";

type Options = {
  active: boolean;
  /** Le doigt vient de prendre la page : montrer ce qu'il y a dessous.
      Rendre `false` refuse le geste. */
  onStart?: () => boolean | void;
  /** De 0 (en place) a 1 (partie). */
  onProgress?: (p: number) => void;
  /** Relachee trop tot : elle est revenue en place. */
  onCancel?: () => void;
  /** Lachee pour de bon : appele AU LACHER, la sortie joue pendant que l'on revient. */
  onDismiss: () => void;
};

/**
 * Tirer vers le bas depuis le haut de la page la ferme (docs/mobile/GESTES.md).
 * Pour une couche qui defile avec la FENETRE (la fiche) ; un panneau a son propre
 * geste (Sheet).
 */
export function usePullDismiss(ref: RefObject<HTMLElement>, options: Options) {
  const touch = useTouchUI();
  const opt = useRef(options);
  opt.current = options;
  const { active } = options;

  useEffect(() => {
    if (!active || !touch) return;
    let mode: "idle" | "undecided" | "drag" | "leaving" = "idle";
    let x0 = 0;
    let y0 = 0;
    let dy = 0;
    let trail: { t: number; y: number }[] = [];
    let settle = 0;

    /** Une zone interieure deja defilee garde le doigt. */
    const scrolledInside = (el: Element | null) => {
      for (let n = el; n && n !== ref.current; n = n.parentElement) if (n.scrollTop > 0) return true;
      return false;
    };
    const start = (e: TouchEvent) => {
      if (mode === "leaving" || mode === "drag") return;
      const el = ref.current;
      const t = e.target as Element;
      const p = e.touches[0];
      mode =
        el?.contains(t) && e.touches.length === 1 && window.scrollY <= 0 && !scrolledInside(t) && !t.closest("input, textarea, select, iframe")
          ? "undecided"
          : "idle";
      x0 = p.clientX;
      y0 = p.clientY;
      dy = 0;
      trail = [{ t: e.timeStamp, y: y0 }];
    };
    const move = (e: TouchEvent) => {
      const el = ref.current;
      if (!el || (mode !== "undecided" && mode !== "drag")) return;
      const p = e.touches[0];
      if (mode === "undecided") {
        const down = p.clientY - y0;
        const side = Math.abs(p.clientX - x0);
        if (down < 5 && side < 5 && down > -5) return;
        if (down <= side || window.scrollY > 0 || !e.cancelable || opt.current.onStart?.() === false) return void (mode = "idle");
        mode = "drag";
        el.setAttribute("data-pulled", "");
        settle++;
        y0 = p.clientY;
      }
      if (e.cancelable) e.preventDefault();
      // Un peu de poids : la page suit a 85 %.
      dy = Math.max(0, p.clientY - y0) * 0.85;
      trail = [...trail.filter((q) => e.timeStamp - q.t < 90), { t: e.timeStamp, y: p.clientY }];
      setOffset(el, dy);
      opt.current.onProgress?.(Math.min(1, dy / window.innerHeight));
    };
    const end = (e: TouchEvent) => {
      if (mode !== "drag") {
        if (mode === "undecided") mode = "idle";
        return;
      }
      const el = ref.current;
      if (!el) return void (mode = "idle");
      const first = trail[0];
      const last = trail[trail.length - 1];
      const v = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      const h = window.innerHeight;
      el.setAttribute("data-pulled", "lache"); // le CSS rend taille et coins en douceur
      if (e.type === "touchend" && v > -0.2 && dy + v * 200 > h * 0.22) {
        mode = "leaving";
        /* Elle part a la vitesse du doigt, sans ressort a attendre (24/12/2026, Luc :
           « qu'elle disparaisse plus vite »). */
        const duree = Math.min(170, Math.max(90, (h - dy) / Math.max(v, 3.4)));
        setOffset(el, h);
        const fini = () => void (mode = "idle");
        el.animate([{ transform: `translate3d(0,${dy}px,0)` }, { transform: `translate3d(0,${h}px,0)` }], {
          duration: duree,
          easing: "cubic-bezier(0.3,0.2,0.7,1)",
        }).finished.then(fini, fini);
        opt.current.onProgress?.(1);
        opt.current.onDismiss();
      } else {
        mode = "idle";
        const mine = ++settle;
        opt.current.onProgress?.(0);
        void springTo(el, 0, { velocity: v }).then((done) => {
          if (done && mine === settle) opt.current.onCancel?.();
        });
      }
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
    };
  }, [active, touch, ref]);
}
