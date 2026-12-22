import { useEffect } from "react";

/**
 * Observe tous les éléments `.as-blur-h2` dans le scope (défaut : document)
 * et pose `data-revealed` quand ils entrent dans le viewport.
 * Appelé au mount de chaque tab / section qui contient des .as-blur-h2.
 */
export function useBlurReveal(root?: Element | null) {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    const targets = (root ?? document).querySelectorAll<HTMLElement>(".as-blur-h2:not([data-revealed])");
    if (!targets.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            (e.target as HTMLElement).dataset.revealed = "1";
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -60px 0px" },
    );

    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // root change réobserve — utile si appelé dans un tab qui se remonte
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);
}
