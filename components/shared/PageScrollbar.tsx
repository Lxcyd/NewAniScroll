import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/* LA BARRE DE LA PAGE DU PROFIL (27/11/2026, Luc). La barre native du
   navigateur reste cachée (globals.css) : celle-ci est dessinée à la main,
   au bord droit de l'écran, sous la navigation.

   Un rail FIXE et une poignée qui suit la page comme une barre ordinaire.
   Essayés et abandonnés le même jour : la barre collée à droite des widgets
   (Luc l'a voulue finalement au bord), et un rail limité aux widgets
   visibles — la poignée y remplissait tout le rail en haut de page et
   MONTAIT quand on descendait.

   Invisible au repos mais toujours là et cliquable : elle apparaît au survol
   de sa bande et pendant le défilement. Souris seulement : au doigt, rien. */

const TOP = 72; // sous la barre de navigation fixe
const BOTTOM = 16;
const FOOT_GAP = 12; // entre le bas du rail et le haut du pied de page
const MIN_THUMB = 40;
const HIDE_AFTER = 900;

export default function PageScrollbar() {
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);

  useEffect(() => {
    const r = rail.current;
    const th = thumb.current;
    if (!r || !th) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let hideTimer = 0;
    let hovered = false;
    let drag: { y: number; scroll: number } | null = null;
    let frame = 0;

    /* La barre couvre la page JUSQU'AU PIED DE PAGE, pas au-delà (27/11/2026,
       Luc) : la poignée est en butée quand le haut du <footer> atteint le bas
       du rail. Plus bas, toute la barre remonte avec la page, comme si elle en
       faisait partie : jamais par-dessus le pied de page, jamais retaillée. */
    const metrics = () => {
      const doc = document.documentElement;
      const pageMax = doc.scrollHeight - window.innerHeight;
      const full = window.innerHeight - TOP - BOTTOM;
      const foot = document.querySelector("footer");
      const footTop = foot ? foot.getBoundingClientRect().top + window.scrollY : doc.scrollHeight;
      const max = Math.max(0, Math.min(pageMax, footTop - FOOT_GAP - (TOP + full)));
      const h = Math.min(full, Math.max(MIN_THUMB, (full * window.innerHeight) / (max + window.innerHeight)));
      return { max, full, h };
    };

    const place = () => {
      frame = 0;
      const { max, full, h } = metrics();
      /* Peu à faire défiler (un onglet presque vide) : pas de barre. Une
         poignée de plus de 60 % du rail n'apprend rien et encombre (27/11,
         Luc) ; la molette, elle, marche toujours. */
      if (max <= 0 || h > full * 0.6) {
        r.style.display = "none";
        return;
      }
      r.style.display = "";
      const lift = Math.max(0, window.scrollY - max);
      r.style.top = `${TOP - lift}px`;
      /* Ce qui remonte sous la navigation est coupé, pas dessiné par-dessus. */
      r.style.clipPath = lift ? `inset(${lift}px 0 0 0)` : "";
      r.style.height = `${full}px`;
      th.style.height = `${h}px`;
      const p = Math.min(1, Math.max(0, window.scrollY / max));
      th.style.transform = `translateY(${p * (full - h)}px)`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };

    const show = () => {
      r.dataset.on = "1";
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (!hovered && !drag) delete r.dataset.on;
      }, HIDE_AFTER);
    };

    const onScroll = () => {
      schedule();
      show();
    };
    const onEnter = () => {
      hovered = true;
      show();
    };
    const onLeave = () => {
      hovered = false;
      show();
    };

    const onThumbDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      th.setPointerCapture(e.pointerId);
      drag = { y: e.clientY, scroll: window.scrollY };
      r.dataset.drag = "1";
    };
    const onThumbMove = (e: PointerEvent) => {
      if (!drag) return;
      const { max, full, h } = metrics();
      const to = drag.scroll + ((e.clientY - drag.y) * max) / Math.max(1, full - h);
      /* Bloqué au début du pied de page (sauf si on est parti de plus bas). */
      const hi = Math.max(max, drag.scroll);
      window.scrollTo({ top: Math.min(hi, Math.max(0, to)), behavior: "instant" as ScrollBehavior });
    };
    const onThumbUp = () => {
      drag = null;
      delete r.dataset.drag;
      show();
    };
    /* Un clic sur le rail : la poignée vient se centrer sous le pointeur. */
    const onRailDown = (e: PointerEvent) => {
      if (e.target === th) return;
      const { max, full, h } = metrics();
      const y = e.clientY - r.getBoundingClientRect().top - h / 2;
      window.scrollTo({ top: (Math.max(0, Math.min(full - h, y)) / (full - h)) * max, behavior: "smooth" });
    };

    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", schedule);
    r.addEventListener("pointerenter", onEnter);
    r.addEventListener("pointerleave", onLeave);
    r.addEventListener("pointerdown", onRailDown);
    th.addEventListener("pointerdown", onThumbDown);
    th.addEventListener("pointermove", onThumbMove);
    th.addEventListener("pointerup", onThumbUp);
    th.addEventListener("pointercancel", onThumbUp);
    place();

    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(hideTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", schedule);
      r.removeEventListener("pointerenter", onEnter);
      r.removeEventListener("pointerleave", onLeave);
      r.removeEventListener("pointerdown", onRailDown);
      th.removeEventListener("pointerdown", onThumbDown);
      th.removeEventListener("pointermove", onThumbMove);
      th.removeEventListener("pointerup", onThumbUp);
      th.removeEventListener("pointercancel", onThumbUp);
    };
  }, [host]);

  /* Dans <body> : un ancêtre transformé (la scène du studio) ferait de
     `position: fixed` un placement relatif à lui. */
  if (!host) return null;
  return createPortal(
    <div ref={rail} aria-hidden className="as-page-rail" style={{ display: "none", top: TOP }}>
      <div ref={thumb} className="as-page-thumb" />
    </div>,
    host,
  );
}
