import { SPRINGS, prefersReducedMotion, setOffset, springTo } from "./spring";

/**
 * TIRER POUR RAFRAICHIR, sur l'accueil, le programme et Ma liste.
 *
 * Seulement depuis l'icone de l'ecran d'accueil d'un iPhone
 * (`navigator.standalone`) : dans Safari et Chrome, le navigateur le fait deja,
 * et les deux gestes se marcheraient dessus.
 */
const PAGES = /^\/(en|fr)(\/schedule|\/my-list|\/profile\/[^/]+)?\/?$/;
const SEUIL = 74;
const MAX = 120;

export function installPullRefresh(): () => void {
  if (!(navigator as any).standalone) return () => {};
  const rond = document.createElement("div");
  rond.className = "as-pull";
  rond.setAttribute("aria-hidden", "true");
  rond.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 3v4.4h-4.4"/></svg>';
  document.body.append(rond);
  const icone = rond.firstElementChild as SVGElement;

  let etat: "rien" | "attend" | "tire" | "part" = "rien";
  let x0 = 0;
  let y0 = 0;
  let d = 0;

  const debut = (e: TouchEvent) => {
    if (etat === "part") return;
    etat = "rien";
    const t = e.target as Element;
    if (e.touches.length !== 1 || window.scrollY > 0 || !PAGES.test(location.pathname)) return;
    if (document.querySelector(".as-fiche-sheet, .as-sheet-root[data-open], .as-stage") || t.closest("input, textarea, select, iframe, [data-no-pull]")) return;
    for (let n: Element | null = t; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return;
    etat = "attend";
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
  };
  const bouge = (e: TouchEvent) => {
    if (etat !== "attend" && etat !== "tire") return;
    const p = e.touches[0];
    const dy = p.clientY - y0;
    if (etat === "attend") {
      if (Math.abs(dy) < 5 && Math.abs(p.clientX - x0) < 5) return;
      if (dy <= Math.abs(p.clientX - x0) * 1.3 || window.scrollY > 0 || !e.cancelable) return void (etat = "rien");
      etat = "tire";
      y0 = p.clientY;
    }
    if (e.cancelable) e.preventDefault();
    // De plus en plus dur a tirer.
    d = MAX * (1 - Math.exp(-Math.max(0, p.clientY - y0) / 130));
    setOffset(rond, d);
    rond.style.opacity = String(Math.min(1, d / 40));
    icone.style.transform = `rotate(${d * 3.4}deg)`;
    rond.toggleAttribute("data-pret", d >= SEUIL);
  };
  const fin = () => {
    if (etat !== "tire") return void (etat === "attend" && (etat = "rien"));
    if (d < SEUIL) {
      etat = "rien";
      void springTo(rond, 0, { preset: SPRINGS.exit });
      rond.style.opacity = "0";
      return;
    }
    etat = "part";
    void springTo(rond, 64, { preset: SPRINGS.snappy });
    if (!prefersReducedMotion()) rond.setAttribute("data-tourne", "");
    window.setTimeout(() => location.reload(), 260);
  };
  document.addEventListener("touchstart", debut, { passive: true });
  document.addEventListener("touchmove", bouge, { passive: false });
  document.addEventListener("touchend", fin);
  document.addEventListener("touchcancel", fin);
  return () => {
    rond.remove();
    document.removeEventListener("touchstart", debut);
    document.removeEventListener("touchmove", bouge);
    document.removeEventListener("touchend", fin);
    document.removeEventListener("touchcancel", fin);
  };
}
