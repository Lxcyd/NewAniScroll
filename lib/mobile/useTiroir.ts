import { useCallback, useEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion, rubber, springFrames, SPRINGS } from "./spring";

/**
 * UN MENU POSE EN BAS QU'ON TIRE AU DOIGT, entre trois positions (studio du profil, 26/12/2026,
 * Luc) : grand, moyen, range (seul son en-tete depasse). Il suit le doigt par sa poignee ou son
 * en-tete, puis un ressort l'emmene a la position la plus proche.
 *
 * PENDANT LE GESTE IL NE CHANGE PAS DE TAILLE. Il prend d'un coup sa grande hauteur, et un
 * `transform` le glisse, coupe au bas de sa zone (`data-tire`). Changer `top` a chaque image
 * refaisait tout le menu 60 fois par seconde, grilles d'images comprises. A l'arrivee, il prend
 * sa vraie hauteur, une seule fois.
 *
 * `moyen` et `grand` : les variables CSS de ces deux bords hauts. `data-tall` / `data-range`,
 * poses aussi par l'appelant, gardent la place.
 */
export type Position = "grand" | "moyen" | "range";
const VUE = "aniscroll:ici:tiroirVu";
const ELAN_MS = 200;

export function useTiroir(
  ref: RefObject<HTMLElement>,
  { ouvert, position, setPosition, moyen, grand, prise, tete }: { ouvert: boolean; position: Position; setPosition: (p: Position) => void; moyen: string; grand: string; prise: string; tete: string },
): () => void {
  const posRef = useRef(position);
  posRef.current = position;
  const setRef = useRef(setPosition);
  setRef.current = setPosition;
  const anime = useRef(0);
  /** Le bord haut affiche, tant que le menu bouge. */
  const y = useRef<number | null>(null);

  const bords = useCallback(() => {
    const el = ref.current!;
    const s = getComputedStyle(el);
    const t = el.querySelector<HTMLElement>(tete);
    const h = t ? t.offsetTop + t.offsetHeight : 74;
    el.style.setProperty("--as-tiroir-tete", `${h}px`);
    return { grand: parseFloat(s.getPropertyValue(grand)) || 0, moyen: parseFloat(s.getPropertyValue(moyen)) || 0, range: el.getBoundingClientRect().bottom - h };
  }, [ref, grand, moyen, tete]);

  const pose = useCallback((v: number, b: Record<Position, number>) => {
    const el = ref.current;
    if (!el) return;
    if (y.current == null) el.setAttribute("data-tire", "");
    y.current = v;
    (el.firstElementChild as HTMLElement).style.transform = `translate3d(0,${v - b.grand}px,0)`;
    // Le profil s'allonge derriere, une seule fois, des qu'on le decouvre.
    if (v > b.moyen + 2) document.documentElement.setAttribute("data-studio-range", "");
  }, [ref]);

  const arrive = useCallback((p: Position) => {
    const el = ref.current;
    if (el) {
      el.toggleAttribute("data-tall", p === "grand");
      el.toggleAttribute("data-range", p === "range");
      el.removeAttribute("data-tire");
      (el.firstElementChild as HTMLElement).style.transform = "";
    }
    y.current = null;
    document.documentElement.toggleAttribute("data-studio-range", p === "range");
    setRef.current(p);
  }, [ref]);

  const va = useCallback((p: Position, vitesse = 0) => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(anime.current);
    if (prefersReducedMotion()) return arrive(p);
    const b = bords();
    const de = y.current ?? el.getBoundingClientRect().top;
    pose(de, b);
    const f = springFrames(de, b[p], vitesse, SPRINGS.sheet);
    const t0 = performance.now();
    const image = (t: number) => {
      const i = Math.max(0, Math.round(((t - t0) / 1000) * 60));
      if (i >= f.length - 1) return arrive(p);
      pose(f[i], b);
      anime.current = requestAnimationFrame(image);
    };
    anime.current = requestAnimationFrame(image);
  }, [ref, bords, pose, arrive]);

  useEffect(() => {
    const el = ref.current;
    if (!ouvert || !el) return;
    let mode: "rien" | "attend" | "tire" = "rien";
    let x0 = 0, y0 = 0, base = 0;
    let b = bords();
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
      const { clientX: x, clientY: cy } = e.touches[0];
      if (mode === "attend") {
        if (Math.abs(x - x0) < 6 && Math.abs(cy - y0) < 6) return;
        if (Math.abs(x - x0) > Math.abs(cy - y0)) return void (mode = "rien");
        mode = "tire";
        cancelAnimationFrame(anime.current);
        b = bords();
        base = y.current ?? el.getBoundingClientRect().top;
        y0 = cy;
      }
      if (e.cancelable) e.preventDefault();
      trace = [...trace.filter((q) => e.timeStamp - q.t < 90), { t: e.timeStamp, y: cy }];
      const v = base + cy - y0;
      pose(v < b.grand ? b.grand + rubber(v - b.grand, 24) : v > b.range ? b.range + rubber(v - b.range, 24) : v, b);
    };
    const end = () => {
      if (mode === "tire") {
        const [a, z] = [trace[0], trace[trace.length - 1]];
        const v = z.t > a.t ? (z.y - a.y) / (z.t - a.t) : 0;
        const vise = (y.current ?? b.moyen) + v * ELAN_MS;
        va((["grand", "moyen", "range"] as const).reduce((m, p) => (Math.abs(b[p] - vise) < Math.abs(b[m] - vise) ? p : m)), v);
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
      if (!localStorage.getItem(VUE) && posRef.current === "moyen" && !prefersReducedMotion())
        signe = window.setTimeout(() => {
          if (mode !== "rien" || y.current != null || posRef.current !== "moyen") return;
          localStorage.setItem(VUE, "1");
          va("moyen", -1.1);
        }, 900);
    } catch {
      /* stockage refuse : pas de signe */
    }
    return () => {
      window.clearTimeout(signe);
      cancelAnimationFrame(anime.current);
      y.current = null;
      el.removeAttribute("data-tire");
      if (el.firstElementChild) (el.firstElementChild as HTMLElement).style.transform = "";
      document.documentElement.removeAttribute("data-studio-range");
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [ref, ouvert, prise, bords, pose, va]);

  /* Reouvert range, ou remonte par l'appelant (un autre menu choisi) : le profil suit. */
  useEffect(() => {
    if (ouvert && y.current == null) document.documentElement.toggleAttribute("data-studio-range", position === "range");
  }, [ouvert, position]);

  return useCallback(() => va(posRef.current === "moyen" ? "grand" : "moyen"), [va]);
}
