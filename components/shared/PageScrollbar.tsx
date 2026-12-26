import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { barreBouge, CLE_RELEVE } from "@/lib/mobile/barre";
import { suitDoigt } from "@/lib/mobile/doigt";
import { useGel } from "@/lib/mobile/gel";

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
  const [host, setHost] = useState<HTMLElement | null>(null);
  /* Posee dans <body>, elle restait affichee quand la lecture passait devant la page
     (PagesGardees, 24/12/2026, Luc). */
  const dort = useGel();
  useEffect(() => setHost(dort ? null : document.body), [dort]);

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
    let drag: { y: number; scroll: number; dans: number; full: number; h: number; doigt: number } | null = null;
    let frame = 0;
    let suit = 0;
    let doigt: ReturnType<typeof suitDoigt> | null = null;
    let part = 0; // au doigt : ou en est la poignee sur sa course, de 0 a 1

    /* La barre couvre la page JUSQU'AU PIED DE PAGE, pas au-delà (27/11/2026,
       Luc) : la poignée est en butée quand le haut du <footer> atteint le bas
       du rail. Plus bas, toute la barre remonte avec la page, comme si elle en
       faisait partie : jamais par-dessus le pied de page, jamais retaillée. */
    const measure = () => {
      const doc = document.documentElement;
      const pageMax = doc.scrollHeight - window.innerHeight;
      const full = window.innerHeight - TOP - BOTTOM;
      // Pas celui de la page figee sous une fiche en pop-up.
      const foot = [...document.querySelectorAll("footer")].find((f) => f.getClientRects().length && !f.closest('[data-fige],[data-gardee],[aria-hidden="true"]'));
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
      if (drag && coarse) return; // en main, la poignee suit le doigt (onThumbMove)
      const { max, full, h } = metrics();
      /* Peu à faire défiler (un onglet presque vide) : pas de barre. Une
         poignée de plus de 60 % du rail n'apprend rien et encombre (27/11,
         Luc) ; la molette, elle, marche toujours. */
      /* Une fiche en pop-up sur un profil : deux barres, celle du dessus seulement. */
      const dessous = [...document.querySelectorAll("body > .as-page-rail")].at(-1) !== r;
      if (dessous || max <= 0 || h > full * 0.6) {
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

    /* Au doigt (24/12/2026, Luc) : la poignee dit une PART de la page, et la page y va sur
       sa hauteur du moment. Calcule sur la hauteur prise au depart, un bloc arrive en
       chemin decalait tout, et la page sautait au lacher. Revu a chaque image tant que le
       doigt tient : si la page glissait encore, son elan ne l'emporte plus. */
    const mene = () => {
      suit = 0;
      if (!drag) return;
      const cible = part * metrics().max;
      if (Math.abs(window.scrollY - cible) > 0.7) {
        window.scrollTo({ top: cible, behavior: "instant" as ScrollBehavior });
        doigt?.defile(window.scrollY);
        barreBouge(true); // la liste pose ses lignes dans cette image
      }
      suit = requestAnimationFrame(mene);
    };
    const retient = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };

    const onThumbDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      th.setPointerCapture(e.pointerId);
      const m = metrics();
      const haut = Math.min(1, Math.max(0, window.scrollY / m.max)) * (m.full - m.h);
      drag = { y: e.clientY, scroll: window.scrollY, dans: coarse ? Math.min(m.h, Math.max(0, e.clientY - TOP - haut)) : 0, full: m.full, h: m.h, doigt: e.clientY };
      r.dataset.drag = "1";
      if (!coarse) return;
      document.documentElement.setAttribute("data-tire-barre", "");
      navigator.vibrate?.(8);
      part = Math.min(1, window.scrollY / m.max);
      doigt = suitDoigt(e.clientY, e.timeStamp, window.scrollY, m.max / Math.max(1, m.full - m.h));
      barreBouge(true);
      cancelAnimationFrame(suit);
      suit = requestAnimationFrame(mene);
    };
    const suisDoigt = () => {
      if (!drag) return;
      const course = Math.max(1, drag.full - drag.h);
      const y = Math.min(course, Math.max(0, drag.doigt - TOP - drag.dans));
      th.style.transform = `translateY(${y}px)`;
      part = y / course;
    };
    const onThumbMove = (e: PointerEvent) => {
      if (!drag) return;
      if (coarse) {
        /* `clientY`, JAMAIS `screenY` : sur iOS, `screenY` part du haut de la PAGE, pas de
           l'ecran (WebKit, PointerEventIOS.cpp). La page qu'on deplace le fait grandir, la
           barre croit que le doigt descend encore, et 10 px menaient tout en bas (26/12/2026,
           Luc). `clientY` saute encore par moments : lib/mobile/doigt.ts. Et `TOP`, pas une mesure du rail : rien
           ne se relit pendant que la page bouge. */
        // `timeStamp` : l'heure du doigt. Une page en retard traite ses mouvements en rafale.
        drag.doigt = doigt!.lis(e.clientY, e.timeStamp, window.scrollY);
        return suisDoigt();
      }
      const { max, full, h } = metrics();
      const to = drag.scroll + ((e.clientY - drag.y) * max) / Math.max(1, full - h);
      /* Bloqué au début du pied de page (sauf si on est parti de plus bas). */
      const hi = Math.max(max, drag.scroll);
      window.scrollTo({ top: Math.min(hi, Math.max(0, to)), behavior: "instant" as ScrollBehavior });
    };
    const onThumbUp = () => {
      if (!drag) return;
      if (coarse) {
        // Le dernier mouvement du doigt compte : la page finit ou il s'est arrete.
        cancelAnimationFrame(suit);
        mene();
        cancelAnimationFrame(suit);
        suit = 0;
      }
      drag = null;
      if (coarse) barreBouge(false);
      document.documentElement.removeAttribute("data-tire-barre");
      delete r.dataset.drag;
      show();
      if (coarse) remeasure();
    };
    /* Un clic sur le rail : la poignée vient se centrer sous le pointeur. */
    const onRailDown = (e: PointerEvent) => {
      if (e.target === th) return;
      const { max, full, h } = metrics();
      const y = e.clientY - r.getBoundingClientRect().top - h / 2;
      window.scrollTo({ top: (Math.max(0, Math.min(full - h, y)) / (full - h)) * max, behavior: "smooth" });
    };

    const remeasure = () => {
      if (coarse) {
        known = null;
        if (drag) {
          /* La barre d'adresse d'Opera ou de Safari se replie en chemin : la course grandit
             sous le doigt, sinon la poignee sautait au lacher. */
          const { full } = metrics();
          if (full !== drag.full) {
            drag.full = full;
            r.style.height = `${full}px`;
            suisDoigt();
          }
          return; // la hauteur neuve de la page sert des l'image suivante (mene)
        }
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
    let finReleve: (() => void) | null = null;
    let parti = false;
    try {
      if (coarse && localStorage.getItem(CLE_RELEVE)) void import("@/lib/mobile/releveBarre").then((m) => !parti && (finReleve = m.poseReleve()));
    } catch {
      /* stockage refuse : pas de releve */
    }

    return () => {
      parti = true;
      finReleve?.();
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
    </div>,
    host,
  );
}
