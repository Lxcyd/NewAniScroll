import { useEffect, useLayoutEffect, useRef } from "react";
import { glisseCase } from "@/lib/home/passage";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;
/** Ou se trouvait la case de chaque groupe quand elle a quitte son bouton. */
const quittee = new WeakMap<Element, DOMRect>();

/**
 * La case rose du choix en cours : elle GLISSE vers le bouton touche (docs/COMPOSANTS.md, « Choix en ligne »).
 * A poser dans le bouton choisi, et la seulement : `{choisi && <CaseRose />}`. Le bouton est `relative` et sans
 * fond rose, son groupe (le parent direct) est `isolate` ; `.as-seg` fait deja les deux.
 */
export default function CaseRose({ className = "" }: { className?: string }) {
  const c = useRef<HTMLSpanElement>(null);
  useAvantPeinture(() => {
    const e = c.current!;
    const groupe = e.parentElement!.parentElement!;
    const avant = quittee.get(groupe);
    quittee.delete(groupe);
    const ici = e.getBoundingClientRect();
    if (avant?.width && Math.abs(avant.left - ici.left) + Math.abs(avant.top - ici.top) > 1) glisseCase(e, avant);
    // React appelle ceci avant d'enlever la case : on la mesure encore, meme au milieu de son glissement.
    // La nouvelle case arrive dans le meme rendu, ou pas du tout : on ne garde pas une vieille place.
    return () => {
      quittee.set(groupe, e.getBoundingClientRect());
      queueMicrotask(() => quittee.delete(groupe));
    };
  }, []);
  return <span ref={c} className={`as-seg-rose ${className}`} aria-hidden />;
}
