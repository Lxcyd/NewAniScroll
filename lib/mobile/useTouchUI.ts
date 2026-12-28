import { useSyncExternalStore } from "react";

/**
 * « Faut-il l'INTERACTION tactile ici ? » (panneaux du bas, gestes).
 *
 * A ne pas confondre avec `useIsMobile`, qui choisit la MISE EN PAGE : un iPad
 * couche garde la mise en page large du PC, mais ses fenetres montent du bas.
 * Un PC a souris n'est concerne que si sa fenetre est aussi etroite qu'un
 * telephone. Faux au rendu serveur : a n'utiliser que pour ce qui s'ouvre apres
 * coup, sinon la page changerait de forme a l'hydratation.
 */
export const TOUCH_UI_QUERY = "(max-width: 767px), (pointer: coarse)";

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(TOUCH_UI_QUERY);
  mq.addEventListener?.("change", cb);
  return () => mq.removeEventListener?.("change", cb);
};

export function isTouchUI(): boolean {
  return typeof window !== "undefined" && window.matchMedia(TOUCH_UI_QUERY).matches;
}

export function useTouchUI(): boolean {
  return useSyncExternalStore(subscribe, isTouchUI, () => false);
}
