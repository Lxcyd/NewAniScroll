import { useEffect, useState } from "react";

/*
 * Garder une fenetre montee le temps de sa SORTIE (docs/FLUIDITE-PLAN.md,
 * phase 3). `if (!open) return null` la faisait disparaitre en un cadre ;
 * avec ce hook :
 *
 *   const p = usePresence(open);
 *   if (!p.mounted) return null;
 *   <div className="as-overlay" data-state={p.state}>
 *     <div className="as-dialog">…</div>
 *   </div>
 *
 * La CSS (`as-overlay`, `as-dialog`, globals.css) joue l'entree au montage et
 * la sortie sur `data-state="out"`. Un minuteur et pas `animationend` : rien ne
 * peut rester bloque si l'animation ne joue pas (onglet cache, element retire).
 */
export const EXIT_MS = 120;

export function usePresence(open: boolean, exitMs = EXIT_MS) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const id = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(id);
  }, [open, mounted, exitMs]);
  return { mounted: open || mounted, state: open ? ("in" as const) : ("out" as const) };
}
