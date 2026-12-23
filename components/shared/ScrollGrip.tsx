import { useEffect, useRef, type RefObject } from "react";

/**
 * La poignee de defilement d'une liste, AU DOIGT (23/12/2026, Luc : la barre passait
 * sur les boutons et ne s'attrapait pas). iOS ne laisse ni styler ni saisir la
 * sienne : on la cache, et celle-ci se tire. A la souris c'est la vraie barre
 * (globals.css, `*::-webkit-scrollbar`), et ceci reste cache.
 *
 * A rendre juste APRES la liste, qui porte la classe `as-grip-host` : elle y gagne la
 * place reservee a droite. Rien ne passe par React pendant le geste.
 */
export default function ScrollGrip({ target }: { target: RefObject<HTMLElement> }) {
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = target.current;
    const r = rail.current;
    const th = thumb.current;
    if (!el || !r || !th || !window.matchMedia("(pointer: coarse)").matches) return;
    let h = 0; // hauteur du rail
    let t = 0; // hauteur de la poignee
    let max = 0;
    let image = 0; // defilement demande, une fois par image
    let mesurer = 0;
    let vers = 0;
    const tenue = () => r.hasAttribute("data-drag");
    const pose = (y: number) => {
      th.style.transform = `translate3d(0,${y}px,0)`;
    };
    const place = () => {
      if (tenue()) return; // en main, elle suit le doigt
      pose(max > 0 ? (Math.min(max, Math.max(0, el.scrollTop)) / max) * (h - t) : 0);
    };
    const measure = () => {
      mesurer = 0;
      if (tenue()) return;
      h = el.clientHeight - 8;
      max = el.scrollHeight - el.clientHeight;
      const on = max > 24 && h > 80;
      r.style.display = on ? "block" : "none";
      if (!on) return;
      t = Math.max(48, Math.round((h * el.clientHeight) / el.scrollHeight));
      r.style.top = `${el.offsetTop + 4}px`;
      r.style.left = `${el.offsetLeft + el.offsetWidth - 26}px`;
      r.style.height = `${h}px`;
      th.style.height = `${t}px`;
      place();
    };
    let y0 = 0;
    let s0 = 0;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      th.setPointerCapture(e.pointerId);
      y0 = e.clientY;
      s0 = el.scrollTop;
      r.setAttribute("data-drag", "");
    };
    const move = (e: PointerEvent) => {
      if (!tenue()) return;
      vers = Math.min(max, Math.max(0, s0 + ((e.clientY - y0) / Math.max(1, h - t)) * max));
      pose((vers / max) * (h - t));
      if (!image)
        image = requestAnimationFrame(() => {
          image = 0;
          el.scrollTop = vers;
        });
    };
    /* La liste a pu grandir pendant le geste : tout se remesure au lacher. */
    const up = () => {
      r.removeAttribute("data-drag");
      plusTard();
    };
    const plusTard = () => {
      if (!mesurer) mesurer = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(plusTard);
    ro.observe(el);
    /* Le contenu change de hauteur sans que la liste en change. */
    const mo = new MutationObserver(plusTard);
    mo.observe(el, { childList: true, subtree: true });
    el.addEventListener("scroll", place, { passive: true });
    th.addEventListener("pointerdown", down);
    th.addEventListener("pointermove", move);
    th.addEventListener("pointerup", up);
    th.addEventListener("pointercancel", up);
    measure();
    return () => {
      cancelAnimationFrame(image);
      cancelAnimationFrame(mesurer);
      ro.disconnect();
      mo.disconnect();
      el.removeEventListener("scroll", place);
      th.removeEventListener("pointerdown", down);
      th.removeEventListener("pointermove", move);
      th.removeEventListener("pointerup", up);
      th.removeEventListener("pointercancel", up);
    };
  }, [target]);

  return (
    <div ref={rail} className="as-grip" aria-hidden data-no-swipe data-no-sheet-drag>
      <div ref={thumb} />
    </div>
  );
}
