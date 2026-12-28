import { useEffect, useRef } from "react";

let ferme: (() => void) | null = null;

/** UNE SEULE FENETRE DE REGLAGES A LA FOIS (27/12/2026, Luc). Sur PC le panneau de droite reste cliquable
    pendant qu'une fenetre est ouverte : en ouvrir une autre ferme la precedente. */
export function useUneSeule(open: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!open) return;
    const moi = () => ref.current();
    const avant = ferme;
    ferme = moi;
    avant?.();
    return () => {
      if (ferme === moi) ferme = null;
    };
  }, [open]);
}
