import { RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { SPRINGS, currentOffset, prefersReducedMotion, rubber, setOffset, springTo } from "./spring";
import { useTouchUI } from "./useTouchUI";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
/** Le bord gauche appartient au geste retour de Safari. */
const EDGE = 26;

/** Un element sous le doigt qui a lui-meme besoin du geste horizontal. */
function ownsHorizontal(el: Element | null, stop: Element): boolean {
  for (let n = el; n && n !== stop; n = n.parentElement) {
    if (n.matches("[data-no-swipe], input, textarea, select, video, iframe")) return true;
    if (n.scrollWidth > n.clientWidth + 4) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
  }
  return false;
}

/**
 * Glisser a gauche ou a droite change d'onglet (docs/mobile/GESTES.md).
 *
 * Le contenu suit le doigt, resiste en bout de liste, et l'onglet suivant arrive
 * du cote ou l'on allait. `body` porte le contenu des onglets.
 */
export function useSwipeTabs<T extends string>(
  body: RefObject<HTMLElement>,
  tabs: readonly T[],
  tab: T,
  setTab: (t: T) => void,
  /** Coupe le geste (le studio de profil ouvert, par exemple). */
  enabled = true,
) {
  const touch = useTouchUI() && enabled;
  const state = useRef({ tabs, tab, setTab });
  state.current = { tabs, tab, setTab };
  /** Sens d'arrivee du prochain onglet : 1 = depuis la droite, 0 = sans glisser. */
  const from = useRef(0);

  useIsoLayoutEffect(() => {
    const el = body.current;
    const side = from.current;
    from.current = 0;
    if (!el || !side) return;
    if (prefersReducedMotion()) return setOffset(el, 0, "x");
    void springTo(el, 0, { axis: "x", from: side * Math.min(140, el.clientWidth * 0.3), preset: SPRINGS.sheet });
    el.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  }, [tab, body]);

  useEffect(() => {
    const el = body.current;
    if (!el || !touch) return;
    let mode: "idle" | "undecided" | "drag" = "idle";
    let x0 = 0;
    let y0 = 0;
    let dx = 0;
    let trail: { t: number; x: number }[] = [];
    const neighbour = (d: number): T | undefined => {
      const s = state.current;
      return s.tabs[s.tabs.indexOf(s.tab) + (d < 0 ? 1 : -1)];
    };
    const start = (e: TouchEvent) => {
      if (mode === "drag") return;
      const p = e.touches[0];
      mode = e.touches.length === 1 && p.clientX > EDGE && !ownsHorizontal(e.target as Element, el) ? "undecided" : "idle";
      x0 = p.clientX;
      y0 = p.clientY;
      dx = 0;
      trail = [{ t: e.timeStamp, x: x0 }];
    };
    const move = (e: TouchEvent) => {
      if (mode === "idle") return;
      const p = e.touches[0];
      if (mode === "undecided") {
        const ax = Math.abs(p.clientX - x0);
        const ay = Math.abs(p.clientY - y0);
        if (ax < 8 && ay < 8) return;
        // Franchement horizontal, sinon la page defile.
        if (e.touches.length > 1 || ax < ay * 1.4) return void (mode = "idle");
        mode = "drag";
        x0 = p.clientX;
      }
      if (e.cancelable) e.preventDefault();
      dx = p.clientX - x0;
      trail = [...trail.filter((q) => e.timeStamp - q.t < 90), { t: e.timeStamp, x: p.clientX }];
      setOffset(el, neighbour(dx) ? dx : Math.sign(dx) * rubber(Math.abs(dx), 80), "x");
    };
    const end = (e: TouchEvent) => {
      if (mode !== "drag") return void (mode = "idle");
      mode = "idle";
      const first = trail[0];
      const last = trail[trail.length - 1];
      const v = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
      const next = neighbour(dx);
      const far = Math.abs(dx + v * 180) > el.clientWidth * 0.36 && Math.sign(dx) === Math.sign(dx + v * 180);
      if (e.type === "touchend" && next && far) {
        from.current = dx < 0 ? 1 : -1;
        state.current.setTab(next);
      } else if (Math.abs(currentOffset(el, "x")) > 0.5) void springTo(el, 0, { axis: "x", velocity: v });
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [body, touch]);
}
