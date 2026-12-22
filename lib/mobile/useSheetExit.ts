import { useCallback, useState } from "react";

/**
 * Pour une fenetre que son parent DEMONTE en la fermant : on joue d'abord la
 * sortie du panneau, puis on previent le parent.
 *
 *   const exit = useSheetExit(onClose);
 *   <Sheet {...exit}>…</Sheet>      // et `exit.onClose` pour les boutons
 */
export function useSheetExit(onClose: () => void) {
  const [open, setOpen] = useState(true);
  const leave = useCallback(() => setOpen(false), []);
  return { open, onClose: leave, onExited: onClose };
}
