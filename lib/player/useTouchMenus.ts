import { useEffect } from "react";
import { pushLayer } from "@/lib/mobile/backStack";

const MENU = ".vds-menu-items:not([data-submenu]):not(.as-own-menu)";

/**
 * Les menus de Vidstack (parametres, chapitres) en panneau du bas au doigt.
 *
 * Vidstack les cree et les detruit lui-meme : on ne peut pas les mettre dans un
 * <Sheet>. L'apparence vient donc de styles/mobile.css (« Lecteur au doigt »), et
 * ceci ajoute ce que le CSS ne sait pas faire : le voile, le geste retour et
 * tirer vers le bas pour fermer.
 */
export function useTouchMenus(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let menu: HTMLElement | null = null;
    let veil: HTMLElement | null = null;
    let leave: (() => void) | null = null;
    let raised: Element[] = [];

    const close = () => {
      const m = menu;
      if (!m) return;
      const esc = (t: EventTarget) =>
        t.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      // Vidstack ecoute Echap sur le menu ou sur son bouton, selon la version.
      esc(m);
      const button = m.id && document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(m.id)}"][aria-expanded="true"]`);
      if (button) esc(button);
    };

    let y0 = 0;
    let x0 = 0;
    let t0 = 0;
    let dy = 0;
    let mode: "idle" | "undecided" | "drag" = "idle";
    const start = (e: TouchEvent) => {
      const t = e.target as Element;
      mode = e.touches.length === 1 && menu && menu.scrollTop <= 0 && !t.closest("[role=slider], input") ? "undecided" : "idle";
      y0 = e.touches[0].clientY;
      x0 = e.touches[0].clientX;
      t0 = e.timeStamp;
      dy = 0;
    };
    const move = (e: TouchEvent) => {
      if (mode === "idle" || !menu) return;
      const y = e.touches[0].clientY - y0;
      if (mode === "undecided") {
        const x = Math.abs(e.touches[0].clientX - x0);
        if (Math.abs(y) < 8 && x < 8) return;
        if (y <= x) return void (mode = "idle"); // defiler, ou un curseur
        mode = "drag";
        menu.setAttribute("data-dragged", "");
      }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, y);
      menu.style.setProperty("--as-drag", `${dy}px`);
      if (veil) veil.style.opacity = String(1 - Math.min(1, dy / menu.offsetHeight) * 0.8);
    };
    const end = (e: TouchEvent) => {
      if (mode !== "drag" || !menu) return void (mode = "idle");
      mode = "idle";
      const v = dy / Math.max(1, e.timeStamp - t0);
      menu.removeAttribute("data-dragged");
      if (e.type === "touchend" && (dy > menu.offsetHeight * 0.33 || (v > 0.5 && dy > 30))) return close();
      menu.style.setProperty("--as-drag", "0px");
      if (veil) veil.style.opacity = "";
    };

    /* Une ligne qui AGIT (sous-titres, capture…) referme le menu, sinon ce
       qu'elle ouvre arrive dessous. En `capture` : React ecoute sur le conteneur
       du portail, plus bas que le menu, et y arrete le clic. Et APRES lui :
       fermer d'abord demonte la ligne, dont l'action ne partait plus. */
    const act = (e: MouseEvent) => {
      if ((e.target as Element).closest("[data-menu-action]")) window.setTimeout(close, 0);
    };

    const opened = (m: HTMLElement) => {
      if (menu === m) return;
      if (menu) closed();
      menu = m;
      m.style.setProperty("--as-drag", "0px");
      veil = document.createElement("div");
      veil.className = "as-menu-veil";
      // Le voile mange l'appui : il ne doit pas aussi lancer ce qu'il couvre.
      veil.addEventListener("click", (e) => {
        e.stopPropagation();
        close();
      });
      m.parentElement?.insertBefore(veil, m);
      /* Sur tablette Vidstack laisse le menu dans le lecteur, dont la couche passe
         sous le reste de la page : on la hisse le temps du menu. */
      for (let p = m.parentElement; p && p !== document.body; p = p.parentElement) {
        const c = getComputedStyle(p);
        if (c.zIndex === "auto" && c.isolation !== "isolate") continue;
        // Sans position, un `z-index` ne vaut rien.
        p.setAttribute("data-menu-up", c.position === "static" ? "static" : "");
        raised.push(p);
      }
      m.addEventListener("click", act, true);
      m.addEventListener("touchstart", start, { passive: true });
      m.addEventListener("touchmove", move, { passive: false });
      m.addEventListener("touchend", end);
      m.addEventListener("touchcancel", end);
      leave = pushLayer(close);
    };
    const closed = () => {
      const m = menu;
      if (!m) return;
      menu = null;
      mode = "idle";
      /* Un sous-menu (vitesse, qualite) resterait ouvert : le menu se rouvrirait
         dessus au lieu de sa premiere page. */
      m.querySelectorAll<HTMLElement>('.vds-menu-items[data-submenu][aria-hidden="false"]').forEach((x) =>
        x.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: false })),
      );
      m.removeEventListener("click", act, true);
      m.removeEventListener("touchstart", start);
      m.removeEventListener("touchmove", move);
      m.removeEventListener("touchend", end);
      m.removeEventListener("touchcancel", end);
      const v = veil;
      veil = null;
      if (v) {
        v.style.pointerEvents = "none";
        v.animate([{ opacity: getComputedStyle(v).opacity }, { opacity: 0 }], { duration: 180, fill: "forwards" }).finished.finally(() => v.remove());
      }
      raised.forEach((p) => p.removeAttribute("data-menu-up"));
      raised = [];
      leave?.();
      leave = null;
    };
    const look = () => {
      const now = document.querySelector<HTMLElement>(`${MENU}[aria-hidden="false"]`);
      if (now) opened(now);
      else if (menu) closed();
    };
    /* `aria-hidden` ne bouge qu'a l'ouverture et a la fermeture d'une couche. Un
       menu demonte ouvert (changement d'episode) passe par `childList` du corps
       ou par le nettoyage. */
    const obs = new MutationObserver(look);
    obs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-hidden"] });
    return () => {
      obs.disconnect();
      closed();
    };
  }, [enabled]);
}
