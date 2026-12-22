import { SPRINGS, prefersReducedMotion, springFrames } from "./spring";

/**
 * L'appui « mou » des boutons, pour TOUT le site : un seul ecouteur, aucun
 * composant a envelopper (docs/mobile/GESTES.md).
 *
 * Le bouton s'enfonce sous le doigt et revient sur un ressort. On anime la
 * propriete `scale`, distincte de `transform` : les transformations et les
 * transitions propres au bouton ne sont pas touchees.
 *
 * Rien ne bouge si le doigt fait defiler (`pointercancel`), ni sur une grande
 * surface — une carte entiere qui retrecit distrait. `data-no-press` exclut.
 */
const PRESSABLE = "button, [role=button], [role=tab], [role=switch], label:has(input[type=checkbox]), .as-press";
/** Un defilement commence par un appui : on attend de savoir. */
const HOLD_MS = 45;
const MAX_HEIGHT = 120;

export function installPressFeedback(): () => void {
  let el: HTMLElement | null = null;
  let timer = 0;
  let down: Animation | null = null;
  let depth = 1;

  const sink = () => {
    timer = 0;
    if (!el?.isConnected || el.matches("[disabled], [aria-disabled=true]")) return;
    // Meme enfoncement en pixels pour tous : 4 % d'un bouton pleine largeur
    // feraient 15 px, 4 % d'une croix ne se verraient pas.
    depth = 1 - Math.min(0.1, 8 / Math.max(el.offsetWidth, 1));
    down = el.animate([{ scale: 1 }, { scale: depth }], { duration: 110, easing: "ease-out", fill: "forwards" });
  };
  const release = () => {
    const target = el;
    el = null;
    if (!target) return;
    if (timer) {
      // Appui tres bref : on montre quand meme l'aller-retour.
      clearTimeout(timer);
      el = target;
      sink();
      el = null;
    }
    const held = down;
    down = null;
    if (!held) return;
    const frames = springFrames(depth * 1000, 1000, 0, SPRINGS.snappy).map((v) => ({ scale: v / 1000 }));
    target.animate(frames, { duration: (frames.length - 1) * (1000 / 60), easing: "linear" });
    held.cancel();
  };
  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
      el = null;
    } else release();
  };
  const press = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || !e.isPrimary || prefersReducedMotion()) return;
    cancel();
    const hit = (e.target as Element | null)?.closest?.<HTMLElement>(PRESSABLE);
    if (!hit || hit.closest("[data-no-press]") || hit.offsetHeight > MAX_HEIGHT) return;
    el = hit;
    timer = window.setTimeout(sink, HOLD_MS);
  };
  const o = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", press, o);
  document.addEventListener("pointerup", release, o);
  document.addEventListener("pointercancel", cancel, o);
  return () => {
    cancel();
    document.removeEventListener("pointerdown", press, o);
    document.removeEventListener("pointerup", release, o);
    document.removeEventListener("pointercancel", cancel, o);
  };
}
