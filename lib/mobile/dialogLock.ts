/**
 * DEUX REGLES POUR TOUT LE SITE, AU DOIGT (23/12/2026, Luc ; docs/mobile/GESTES.md).
 *
 * 1. La page derriere une fenetre ne bouge pas. Un doigt pose dans une fenetre
 *    n'y fait defiler que ce qui peut encore defiler ; sinon Safari passait le
 *    geste a la page (sur un champ, une barre de note, un bord sans contenu).
 *    Bloquer `overflow` sur <body> ne suffit pas : la fiche l'annule pour sa barre
 *    d'onglets collante.
 * 2. La page ne se zoome pas. Safari ignore `user-scalable=no` : le CSS
 *    (`touch-action`, styles/mobile.css) et `gesturestart` s'en chargent. Le graphe
 *    et la visionneuse d'images ont leur propre pincement, en `touchmove`.
 */
const FENETRE = '[role="dialog"]:not(.as-fiche-sheet), [role="alertdialog"], .as-overlay, .as-viewer, .as-affiche, .as-graph-overlay, .as-sheet-root, .as-menu-veil, .vds-menu-items:not([data-submenu]):not(.as-own-menu)';

function defile(el: Element | null, stop: Element, axe: "x" | "y", sens: number) {
  for (let n = el; n; n = n === stop ? null : n.parentElement) {
    const c = getComputedStyle(n);
    if (axe === "y") {
      const reste = sens > 0 ? n.scrollTop : n.scrollHeight - n.clientHeight - n.scrollTop;
      if (reste > 1 && /auto|scroll/.test(c.overflowY)) return true;
    } else if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(c.overflowX)) return true;
  }
  return false;
}

export function installDialogLock(): () => void {
  let x = 0;
  let y = 0;
  /** null : pas encore decide ; vrai : on retient le geste. */
  let retient: boolean | null = null;
  const start = (e: TouchEvent) => {
    x = e.touches[0].clientX;
    y = e.touches[0].clientY;
    retient = null;
  };
  const move = (e: TouchEvent) => {
    if (retient === false || !e.cancelable) return;
    if (retient == null) {
      const cible = e.target as Element;
      const fenetre = cible.closest?.(FENETRE);
      if (!fenetre || cible.closest("input[type=range]")) return void (retient = false);
      const dx = e.touches[0].clientX - x;
      const dy = e.touches[0].clientY - y;
      if (!dx && !dy) return;
      retient = Math.abs(dx) > Math.abs(dy) ? !defile(cible, fenetre, "x", dx) : !defile(cible, fenetre, "y", dy);
    }
    if (retient) e.preventDefault();
  };
  const zoom = (e: Event) => e.preventDefault();
  document.addEventListener("touchstart", start, { passive: true, capture: true });
  document.addEventListener("touchmove", move, { passive: false });
  document.addEventListener("gesturestart", zoom, { passive: false });
  return () => {
    document.removeEventListener("touchstart", start, true);
    document.removeEventListener("touchmove", move);
    document.removeEventListener("gesturestart", zoom);
  };
}
