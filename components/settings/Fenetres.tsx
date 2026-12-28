import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Une fenetre ouverte depuis les parametres : au milieu du site, meme depuis le panneau de droite. */
export function Fenetres({ children }: { children: ReactNode }) {
  const id = useId();
  const [la, setLa] = useState(false);
  useEffect(() => setLa(true), []);
  return la ? createPortal(<div data-fenetres="">{children}</div>, document.body, id) : null;
}
