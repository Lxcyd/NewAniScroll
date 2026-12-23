import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { barreBouge, lisRepere, type Repere } from "@/lib/mobile/barre";

/* LA BARRE DE LA PAGE DU PROFIL (27/11/2026, Luc). La barre native du
   navigateur reste cachée (globals.css) : celle-ci est dessinée à la main,
   au bord droit de l'écran, sous la navigation.

   Un rail FIXE et une poignée qui suit la page comme une barre ordinaire.
   Essayés et abandonnés le même jour : la barre collée à droite des widgets
   (Luc l'a voulue finalement au bord), et un rail limité aux widgets
   visibles — la poignée y remplissait tout le rail en haut de page et
   MONTAIT quand on descendait.

   Invisible au repos mais toujours là et cliquable : elle apparaît au survol
   de sa bande et pendant le défilement.

   Au doigt (`touch`, 23/12/2026, Luc : « il manque la scroll bar dans le
   profil ») : poignée toujours visible, 24 px de prise, entre l'encoche et la
   barre d'onglets (styles/mobile.css). Elle s'efface devant le pied de page. */

const NAV_TOP = 72; // sous la barre de navigation fixe
const NAV_BOTTOM = 16;
const FOOT_GAP = 12; // entre le bas du rail et le haut du pied de page
const MIN_THUMB = 40;
const HIDE_AFTER = 900;

export default function PageScrollbar({ touch = false }: { touch?: boolean }) {
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const bulle = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);

  useEffect(() => {
    const r = rail.current;
    const th = thumb.current;
    if (!r || !th) return;
    const coarse = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    if (coarse ? !touch : !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let TOP = NAV_TOP;
    let BOTTOM = NAV_BOTTOM;
    /* Les bords viennent du CSS : lui seul connaît l'encoche et la barre d'onglets. */
    const edges = () => {
      if (!coarse) return;
      r.style.cssText = "";
      const c = getComputedStyle(r);
      TOP = parseFloat(c.top) || 0;
      BOTTOM = parseFloat(c.bottom) || 0;
      r.style.bottom = "auto";
    };
    edges();

    let hideTimer = 0;
    let hovered = false;
    let drag: { y: number; scroll: number } | null = null;
    let frame = 0;
    let suit = 0;
    let vers = 0;

    /* La barre couvre la page JUSQU'AU PIED DE PAGE, pas au-delà (27/11/2026,
       Luc) : la poignée est en butée quand le haut du <footer> atteint le bas
       du rail. Plus bas, toute la barre remonte avec la page, comme si elle en
       faisait partie : jamais par-dessus le pied de page, jamais retaillée. */
    const measure = () => {
      const doc = document.documentElement;
      const pageMax = doc.scrollHeight - window.innerHeight;
      const full = window.innerHeight - TOP - BOTTOM;
      const foot = document.querySelector("footer");
      const footTop = foot ? foot.getBoundingClientRect().top + window.scrollY : doc.scrollHeight;
      const max = Math.max(0, Math.min(pageMax, footTop - FOOT_GAP - (TOP + full)));
      const h = Math.min(full, Math.max(MIN_THUMB, (full * window.innerHeight) / (max + window.innerHeight)));
      return { max, full, h };
    };
    /* Au doigt, rien n'est remesuré pendant le défilement. */
    let known: ReturnType<typeof measure> | null = null;
    const metrics = () => (coarse ? (known ??= measure()) : measure());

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
      if (coarse) {
        r.toggleAttribute("data-foot", lift > 4);
        r.toggleAttribute("data-haut", window.scrollY < 80);
      } else {
        r.style.top = `${TOP - lift}px`;
        /* Ce qui remonte sous la navigation est coupé, pas dessiné par-dessus. */
        r.style.clipPath = lift ? `inset(${lift}px 0 0 0)` : "";
      }
      r.style.height = `${full}px`;
      th.style.height = `${h}px`;
      // En main, la poignee suit le doigt (onThumbMove), pas la page.
      if (drag && coarse) return;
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

    /* LA BULLE : sans elle, rien ne disait ou menait le doigt. Le titre de la liste, ou
       le bloc du profil, au milieu de l'ecran. */
    let blocs: { haut: number; titre: string }[] = [];
    const releveBlocs = () => {
      blocs = [...document.querySelectorAll<HTMLElement>("[data-widget]")]
        .map((w) => ({ haut: w.getBoundingClientRect().top + window.scrollY, titre: w.querySelector("h1,h2,h3,h4")?.textContent?.trim() ?? "" }))
        .filter((b) => b.titre && b.haut > 0)
        .sort((a, b) => a.haut - b.haut);
    };
    const dit = (y: number) => {
      const b = bulle.current;
      if (!b) return;
      const milieu = window.scrollY + window.innerHeight * 0.45;
      const rep: Repere = lisRepere() ?? (blocs.length ? { titre: [...blocs].reverse().find((x) => x.haut <= milieu)?.titre ?? blocs[0].titre } : null);
      b.toggleAttribute("data-on", !!rep);
      if (!rep) return;
      b.children[0].textContent = rep.titre;
      b.children[1].textContent = rep.detail ?? "";
      b.style.transform = `translate3d(0, ${y}px, 0) translateY(-50%)`;
    };
    const retient = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };

    const onThumbDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      th.setPointerCapture(e.pointerId);
      drag = { y: e.clientY, scroll: window.scrollY };
      r.dataset.drag = "1";
      if (!coarse) return;
      document.documentElement.setAttribute("data-tire-barre", "");
      navigator.vibrate?.(8);
      releveBlocs();
      barreBouge(true);
      const m = metrics();
      dit((Math.min(m.max, window.scrollY) / m.max) * (m.full - m.h) + m.h / 2);
    };
    const onThumbMove = (e: PointerEvent) => {
      if (!drag) return;
      const { max, full, h } = metrics();
      const to = drag.scroll + ((e.clientY - drag.y) * max) / Math.max(1, full - h);
      /* Bloqué au début du pied de page (sauf si on est parti de plus bas). */
      const hi = Math.max(max, drag.scroll);
      const cible = Math.min(hi, Math.max(0, to));
      if (!coarse) return window.scrollTo({ top: cible, behavior: "instant" as ScrollBehavior });
      /* Au doigt (24/12/2026, Luc : « pas fluide ») : la poignee colle au doigt tout de
         suite, la page suit au plus une fois par image. */
      const y = (Math.min(max, cible) / max) * (full - h);
      th.style.transform = `translateY(${y}px)`;
      vers = cible;
      if (!suit)
        suit = requestAnimationFrame(() => {
          suit = 0;
          if (!drag) return;
          window.scrollTo({ top: vers, behavior: "instant" as ScrollBehavior });
          barreBouge(true); // la liste pose ses lignes dans cette image
          dit((Math.min(max, vers) / max) * (full - h) + h / 2);
        });
    };
    const onThumbUp = () => {
      if (!drag) return;
      if (coarse && suit) {
        // Le dernier mouvement du doigt compte : la page finit ou il s'est arrete.
        cancelAnimationFrame(suit);
        suit = 0;
        window.scrollTo({ top: vers, behavior: "instant" as ScrollBehavior });
      }
      drag = null;
      bulle.current?.removeAttribute("data-on");
      if (coarse) barreBouge(false);
      document.documentElement.removeAttribute("data-tire-barre");
      delete r.dataset.drag;
      show();
      if (aRefaire) {
        aRefaire = false;
        remeasure();
      }
    };
    /* Un clic sur le rail : la poignée vient se centrer sous le pointeur. */
    const onRailDown = (e: PointerEvent) => {
      if (e.target === th) return;
      const { max, full, h } = metrics();
      const y = e.clientY - r.getBoundingClientRect().top - h / 2;
      window.scrollTo({ top: (Math.max(0, Math.min(full - h, y)) / (full - h)) * max, behavior: "smooth" });
    };

    /* Barre en main : la page charge des blocs en defilant et change de hauteur ;
       remesurer alors faisait sauter la poignee sous le doigt (24/12/2026). */
    let aRefaire = false;
    const remeasure = () => {
      if (drag) return void (aRefaire = true);
      if (coarse) {
        known = null;
        edges();
      }
      schedule();
    };
    const ro = new ResizeObserver(remeasure);
    ro.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", remeasure);
    r.addEventListener("pointerenter", onEnter);
    r.addEventListener("pointerleave", onLeave);
    r.addEventListener("pointerdown", onRailDown);
    /* Le bord droit est aussi le geste « page suivante » de Safari : il prenait le doigt. */
    if (coarse) {
      th.addEventListener("touchstart", retient, { passive: false });
      th.addEventListener("touchmove", retient, { passive: false });
    }
    th.addEventListener("pointerdown", onThumbDown);
    th.addEventListener("pointermove", onThumbMove);
    th.addEventListener("pointerup", onThumbUp);
    th.addEventListener("pointercancel", onThumbUp);
    place();

    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(suit);
      if (drag) barreBouge(false);
      th.removeEventListener("touchstart", retient);
      th.removeEventListener("touchmove", retient);
      document.documentElement.removeAttribute("data-tire-barre");
      window.clearTimeout(hideTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", remeasure);
      r.removeEventListener("pointerenter", onEnter);
      r.removeEventListener("pointerleave", onLeave);
      r.removeEventListener("pointerdown", onRailDown);
      th.removeEventListener("pointerdown", onThumbDown);
      th.removeEventListener("pointermove", onThumbMove);
      th.removeEventListener("pointerup", onThumbUp);
      th.removeEventListener("pointercancel", onThumbUp);
    };
  }, [host, touch]);

  /* Dans <body> : un ancêtre transformé (la scène du studio) ferait de
     `position: fixed` un placement relatif à lui. */
  if (!host) return null;
  return createPortal(
    <div ref={rail} aria-hidden className="as-page-rail" data-no-swipe="" style={{ display: "none", top: touch ? undefined : NAV_TOP }}>
      <div ref={thumb} className="as-page-thumb" />
      {touch && (
        <div ref={bulle} className="as-page-bulle">
          <b />
          <span />
        </div>
      )}
    </div>,
    host,
  );
}
