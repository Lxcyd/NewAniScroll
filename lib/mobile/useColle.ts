import { RefObject, useEffect } from "react";

/**
 * Pose `data-colle` sur une barre collante pendant qu'elle est collee sous
 * l'encoche (`top: var(--as-nav-h)`). Le CSS remplit alors l'encoche de sa
 * couleur : sans barre du haut, la page defilerait entre l'heure et la barre.
 */
export function useColle(ref: RefObject<HTMLElement>, actif = true) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !actif || typeof IntersectionObserver === "undefined") return;
    let io: IntersectionObserver | null = null;
    const pose = () => {
      io?.disconnect();
      const haut = Math.round(parseFloat(getComputedStyle(el).top) || 0) + 1;
      io = new IntersectionObserver(
        ([e]) => el.toggleAttribute("data-colle", e.intersectionRatio < 1 && e.boundingClientRect.top <= haut),
        { rootMargin: `-${haut}px 9999px 0px 9999px`, threshold: [1] },
      );
      io.observe(el);
    };
    pose();
    window.addEventListener("resize", pose);
    return () => {
      window.removeEventListener("resize", pose);
      io?.disconnect();
    };
  }, [ref, actif]);
}
