import { useCallback, useEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion, rubber, springFrames, SPRINGS } from "./spring";

/**
 * UN MENU POSE EN BAS QU'ON ETIRE AU DOIGT, entre deux hauteurs (studio du profil, 26/12/2026,
 * Luc : « un vrai menu »). Il suit le doigt par sa poignee ou son en-tete, puis un ressort
 * l'emmene a la hauteur la plus proche. C'est son bord haut qui bouge, pas un `transform` : son
 * contenu doit toujours finir au-dessus de la barre du bas.
 *
 * `bas` et `haut` : les variables CSS qui donnent ces deux bords. `data-tall`, pose par
 * l'appelant, garde la place une fois le mouvement fini.
 */
const VUE = "aniscroll:ici:tiroirVu";
const ELAN_MS = 200;

export function useTiroir(
  ref: RefObject<HTMLElement>,
  { ouvert, grand, setGrand, bas, haut, prise }: { ouvert: boolean; grand: boolean; setGrand: (v: boolean) => void; bas: string; haut: string; prise: string },
): () => void {
  const grandRef = useRef(grand);
  grandRef.current = grand;
  const setRef = useRef(setGrand);
  setRef.current = setGrand;
  const anime = useRef(0);

  const bord = useCallback((v: string) => parseFloat(getComputedStyle(ref.current!).getPropertyValue(v)) || 0, [ref]);
  const pose = useCallback((y: number | null) => {
    const el = ref.current;
    if (!el) return;
    if (y == null) el.style.removeProperty("top");
    else el.style.setProperty("top", `${y}px`, "important");
  }, [ref]);
  const va = useCallback((versHaut: boolean, vitesse = 0) => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(anime.current);
    const de = parseFloat(getComputedStyle(el).top);
    const a = bord(versHaut ? haut : bas);
    pose(de);
    setRef.current(versHaut);
    if (prefersReducedMotion()) return pose(null);
    const f = springFrames(de, a, vitesse, SPRINGS.sheet);
    const t0 = performance.now();
    const image = (t: number) => {
      const i = Math.max(0, Math.round(((t - t0) / 1000) * 60));
      if (i >= f.length - 1) return pose(null);
      pose(f[i]);
      anime.current = requestAnimationFrame(image);
    };
    anime.current = requestAnimationFrame(image);
  }, [ref, bord, pose, bas, haut]);

  useEffect(() => {
    const el = ref.current;
    if (!ouvert || !el) return;
    let mode: "rien" | "attend" | "tire" = "rien";
    let x0 = 0, y0 = 0, base = 0;
    let trace: { t: number; y: number }[] = [];
    const start = (e: TouchEvent) => {
      const c = e.target as Element;
      // Champ en cours de saisie : le doigt y place le curseur. La poignee, elle, garde le focus apres un appui.
      const saisie = c === document.activeElement && c.matches("input, textarea");
      mode = e.touches.length === 1 && c.closest(prise) && !el.hasAttribute("data-kb") && !saisie ? "attend" : "rien";
      if (mode === "rien") return;
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      trace = [{ t: e.timeStamp, y: y0 }];
    };
    const move = (e: TouchEvent) => {
      if (mode === "rien") return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (mode === "attend") {
        if (Math.abs(x - x0) < 6 && Math.abs(y - y0) < 6) return;
        if (Math.abs(x - x0) > Math.abs(y - y0)) return void (mode = "rien");
        mode = "tire";
        cancelAnimationFrame(anime.current);
        base = parseFloat(getComputedStyle(el).top);
        y0 = y;
        el.setAttribute("data-tire", "");
      }
      if (e.cancelable) e.preventDefault();
      trace = [...trace.filter((q) => e.timeStamp - q.t < 90), { t: e.timeStamp, y }];
      const [h, b] = [bord(haut), bord(bas)];
      const v = base + y - y0;
      pose(v < h ? h + rubber(v - h, 24) : v > b ? b + rubber(v - b, 60) : v);
    };
    const end = () => {
      if (mode === "tire") {
        el.removeAttribute("data-tire");
        const [a, z] = [trace[0], trace[trace.length - 1]];
        const v = z.t > a.t ? (z.y - a.y) / (z.t - a.t) : 0;
        va(parseFloat(getComputedStyle(el).top) + v * ELAN_MS < (bord(haut) + bord(bas)) / 2, v);
      }
      mode = "rien";
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    /* La toute premiere fois, il se souleve un peu : on voit qu'il se tire. */
    let signe = 0;
    try {
      if (!localStorage.getItem(VUE) && !grandRef.current && !prefersReducedMotion())
        signe = window.setTimeout(() => {
          if (mode !== "rien" || grandRef.current || !bord(bas)) return;
          localStorage.setItem(VUE, "1");
          pose(bord(bas));
          va(false, -1.1);
        }, 900);
    } catch {
      /* stockage refuse : pas de signe */
    }
    return () => {
      window.clearTimeout(signe);
      cancelAnimationFrame(anime.current);
      pose(null);
      el.removeAttribute("data-tire");
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [ref, ouvert, prise, bas, haut, bord, pose, va]);

  return useCallback(() => va(!grandRef.current), [va]);
}
