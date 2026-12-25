import { useEffect, useRef } from "react";
import { toutes } from "./boite";

const nonLues = () => toutes().filter((l) => !l.retire && !l.n.luLe).length;

/**
 * UNE NOTIFICATION ARRIVE, SITE OUVERT (25/12/2026, Luc : pas de pop-up, « juste une petite
 * animation quand le nombre augmente ») : la cloche se balance, sa pastille rebondit. Sur
 * l'element (`animate`) et pas en CSS : elle joue aussi la ou l'appareil coupe les animations.
 */
export function useSonne<C extends Element = SVGSVGElement>(n: number) {
  const cloche = useRef<C>(null);
  const pastille = useRef<HTMLSpanElement>(null);
  const avant = useRef<number | null>(null);
  useEffect(() => {
    // Premier rendu : le site s'ouvre, rien n'arrive.
    const plus = avant.current !== null && n > avant.current;
    avant.current = avant.current === null ? Math.max(n, nonLues()) : n;
    if (!plus) return;
    const joue = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", joue);
      cloche.current?.animate(
        [0, 18, -15, 11, -7, 3, 0].map((d) => ({ transform: `rotate(${d}deg)`, transformOrigin: "50% 12%" })),
        { duration: 900, easing: "ease-in-out" },
      );
      pastille.current?.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.55)", offset: 0.25 }, { transform: "scale(.88)", offset: 0.55 }, { transform: "scale(1.1)", offset: 0.78 }, { transform: "scale(1)" }],
        { duration: 620, easing: "ease-out" },
      );
    };
    // Onglet cache : au retour.
    document.addEventListener("visibilitychange", joue);
    joue();
    return () => document.removeEventListener("visibilitychange", joue);
  }, [n]);
  return { cloche, pastille };
}
