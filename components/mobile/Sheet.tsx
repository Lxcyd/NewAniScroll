import { ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { closedByVisualGesture, pushLayer } from "@/lib/mobile/backStack";
import ScrollGrip from "@/components/shared/ScrollGrip";
import { currentOffset, prefersReducedMotion, rubber, setOffset, springTo, SPRINGS } from "@/lib/mobile/spring";

/**
 * LE PANNEAU QUI MONTE DU BAS — la forme tactile de toute fenetre et de tout
 * menu (docs/mobile/KIT.md). Pour une fenetre qui existe aussi sur PC, passer
 * par <AdaptiveDialog> : elle choisit entre ceci et la fenetre centree.
 *
 * Se ferme au fond, en tirant vers le bas (la poignee, le titre, ou le contenu
 * quand il est en haut), au geste retour du telephone et a Echap. Le doigt
 * emmene le panneau en direct ; au relachement un ressort reprend sa vitesse.
 *
 * Rien n'est flou et seuls `transform` et `opacity` bougent : c'est ce qui tient
 * la cadence sur iPhone. Le mouvement est ecrit directement sur les elements,
 * sans rendu React par image.
 */
type Props = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** Nom lu par les lecteurs d'ecran quand il n'y a pas de `title` texte. */
  label?: string;
  /** Hauteur maximale (defaut : l'ecran moins un peu d'air). */
  maxHeight?: string;
  /** Faux : ni le fond ni le doigt ne ferment (action irreversible, envoi en
      cours). Le geste retour appelle quand meme `onClose`, qui peut refuser. */
  dismissible?: boolean;
  /** Barre fixe sous le contenu (boutons d'action). */
  footer?: ReactNode;
  /** Remplace les marges du contenu. */
  contentClassName?: string;
  role?: "dialog" | "alertdialog";
  /** Appele une fois la sortie jouee — pour une fenetre que son parent demonte. */
  onExited?: () => void;
  /** Le contenu dessine son propre en-tete : la poignee se pose par-dessus. Y
      mettre `data-sheet-grip` sur ce qui doit suivre le doigt. */
  bareHeader?: boolean;
  /** Hauteur constante (recherche) : le panneau ne saute pas quand le contenu
      change. */
  fill?: boolean;
  /** Le panneau garde sa hauteur et passe SOUS le clavier ; au contenu de laisser
      `--as-kb` de vide en bas de sa liste (recherche). */
  underKeyboard?: boolean;
  /** Faux : pas de petit trait en haut, quand le panneau commence par une image.
      Il se tire quand meme. */
  handle?: boolean;
  /** Derriere le contenu, libre de depasser du panneau (lumieres). */
  behind?: ReactNode;
  /** Poignee de defilement a tirer, quand le contenu depasse. */
  grip?: boolean;
  /** Il glisse meme si le systeme a coupe les animations (les notifications). */
  anime?: boolean;
  /** Reste dessine, cache, quand il est ferme : l'ouverture ne fait que le glisser. */
  garde?: boolean;
  /** Des cartes grises tenaient sa place, encore `deja` px trop bas : il reprend leur montee. */
  deja?: number | null;
};

/** Au lacher, on regarde ou l'elan aurait porte le panneau (vitesse x ces ms) :
    au-dela de CLOSE_AT de sa hauteur, il se ferme. Un petit geste vif ferme
    donc aussi bien qu'un long geste lent, comme sur iOS. */
const MOMENTUM_MS = 220;
const CLOSE_AT = 0.38;
const NO_DRAG = "input[type=range], [role=slider], textarea, canvas, [data-no-sheet-drag]";

/** Rend le clavier : la saisie du panneau perd le focus. */
function dropKeyboard(panel: Element) {
  const a = document.activeElement as HTMLElement | null;
  if (a && panel.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.blur();
}

function scrollerOf(target: Element | null, stop: Element): HTMLElement | null {
  for (let el = target; el && el !== stop; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el as HTMLElement;
  }
  return null;
}

export default function Sheet({
  open,
  onClose,
  title,
  children,
  label,
  maxHeight,
  dismissible = true,
  footer,
  contentClassName = "px-4 pb-4",
  role = "dialog",
  onExited,
  bareHeader = false,
  fill = false,
  underKeyboard = false,
  grip: showGrip = false,
  handle = true,
  behind,
  anime = false,
  garde = false,
  deja = null,
}: Props) {
  const exitedRef = useRef(onExited);
  exitedRef.current = onExited;
  const [mounted, setMounted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dejaRef = useRef(deja);
  dejaRef.current = deja;
  const canDismiss = useRef(dismissible);
  canDismiss.current = dismissible;
  /** Vitesse du doigt au lacher, reprise par le ressort de sortie. */
  const exitVelocity = useRef(0);
  const instant = useRef(false);

  if (open && !mounted) setMounted(true);

  const requestClose = useCallback(() => {
    instant.current = closedByVisualGesture;
    closeRef.current();
  }, []);

  // Entree et sortie.
  useLayoutEffect(() => {
    const p = panel.current;
    const v = veil.current;
    if (!mounted || !p || !v) return;
    const reduced = !anime && prefersReducedMotion();
    if (open) {
      exitVelocity.current = 0;
      instant.current = false;
      if (dejaRef.current != null && !p.dataset.shown) {
        v.style.opacity = "1";
        p.dataset.shown = "1";
        setOffset(p, 0);
        if (dejaRef.current > 1) p.animate([{ translate: `0 ${dejaRef.current}px` }, { translate: "0 0" }], { duration: 300, easing: "cubic-bezier(.22,1,.36,1)" });
        return;
      }
      v.animate([{ opacity: getComputedStyle(v).opacity }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      v.style.opacity = "1";
      if (reduced) p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
      else springTo(p, 0, { from: p.dataset.shown ? currentOffset(p) : p.offsetHeight, preset: SPRINGS.sheet });
      p.dataset.shown = "1";
      return;
    }
    /* Le clavier part EN MEME TEMPS que le panneau, qui descend jusque sous lui :
       en deux temps, il s'arretait d'abord au bord du clavier. */
    dropKeyboard(p);
    const loin = p.offsetHeight + parseFloat(root.current?.style.getPropertyValue("--as-kb") || "0");
    let alive = true;
    const done = () => {
      if (!alive) return;
      alive = false;
      delete p.dataset.shown; // garde : il repartira du bas
      setMounted(false);
      exitedRef.current?.();
    };
    const from = getComputedStyle(v).opacity;
    v.style.opacity = "0";
    if (instant.current) {
      done();
      return;
    }
    v.animate([{ opacity: from }, { opacity: 0 }], { duration: 200, easing: "ease-in" });
    if (reduced) {
      p.style.opacity = "0";
      p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 }).finished.then(done, done);
    } else {
      springTo(p, loin + 40, { velocity: exitVelocity.current, preset: SPRINGS.exit, until: loin }).then(done);
    }
    // Filet : onglet cache, animation jamais jouee.
    const t = window.setTimeout(done, 700);
    return () => {
      alive = false;
      window.clearTimeout(t);
      p.style.opacity = "";
    };
  }, [open, mounted, anime]);

  // Geste retour, Echap, focus.
  useEffect(() => {
    if (!open) return;
    const leave = pushLayer(requestClose);
    const before = document.activeElement as HTMLElement | null;
    const p = panel.current;
    if (p && !p.contains(document.activeElement)) p.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // Un panneau ouvert par-dessus celui-ci garde le clavier pour lui.
      if (Array.from(document.querySelectorAll(".as-sheet-root[data-open]")).pop() !== root.current) return;
      if (e.key === "Escape" && canDismiss.current) {
        e.stopPropagation();
        requestClose();
      } else if (e.key === "Tab" && p) {
        const f = Array.from(p.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex='0']")).filter((x) => x.offsetParent);
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        const a = document.activeElement;
        if (e.shiftKey && (a === first || a === p)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && a === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      leave();
      before?.isConnected && before.focus?.({ preventScroll: true });
    };
  }, [open, requestClose]);

  /* Le clavier : Safari ne reduit pas la page, il la recouvre. Le panneau se
     pose sur le haut du clavier et se limite a ce qui reste visible. */
  useEffect(() => {
    const vv = window.visualViewport;
    const r = root.current;
    if (!open || !mounted || !vv || !r) return;
    const fit = () => {
      const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const kb = covered > 80 && vv.scale < 1.05 ? covered : 0;
      const avant = parseFloat(r.style.getPropertyValue("--as-kb") || "0");
      r.style.setProperty("--as-kb", `${kb}px`);
      r.toggleAttribute("data-keyboard", kb > 0);
      /* Le clavier s'en va : le panneau l'accompagne au lieu de tomber d'un coup,
         et reste sous le doigt s'il est tenu. */
      const p = panel.current;
      if (p && !underKeyboard && kb < avant) {
        if (heldRef.current) heldRef.current(avant - kb);
        else {
          setOffset(p, currentOffset(p) - (avant - kb));
          springTo(p, 0);
        }
      }
      if (kb && !underKeyboard) (document.activeElement as HTMLElement | null)?.scrollIntoView?.({ block: "nearest" });
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, [open, mounted, underKeyboard]);

  /* Le doigt. Evenements tactiles et non « pointer » : seul un `touchmove` non
     passif peut dire « ce geste est a moi » avant que Safari ne defile. Ce meme
     ecouteur empeche la page dessous de bouger, sans toucher aux styles de
     <body> (qui feraient perdre la position de defilement). */
  useEffect(() => {
    const r = root.current;
    const p = panel.current;
    const v = veil.current;
    if (!open || !mounted || !r || !p || !v) return;
    let mode: "idle" | "undecided" | "drag" | "native" = "idle";
    let x0 = 0;
    let y0 = 0;
    let base = 0;
    let offset = 0;
    let height = 1;
    let scroller: HTMLElement | null = null;
    /** Le contenu defile (ou va defiler) dans le meme geste. */
    let relais = false;
    let grip = false;
    let trail: { t: number; y: number }[] = [];
    let derniere = 0;
    const tire = () => {
      mode = "drag";
      dropKeyboard(p);
      heldRef.current = (d) => {
        base -= d;
        setOffset(p, currentOffset(p) - d);
      };
    };

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (mode === "drag") settle();
        mode = "native";
        return;
      }
      const target = e.target as Element;
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      scroller = scrollerOf(target, p);
      grip = !!target.closest("[data-sheet-grip]");
      height = p.offsetHeight || 1;
      trail = [{ t: e.timeStamp, y: y0 }];
      derniere = y0;
      relais = false;
      offset = 0;
      mode = !p.contains(target) ? "native" : target.closest(NO_DRAG) ? "native" : "undecided";
      if (mode === "undecided") {
        // Rattraper un panneau encore en mouvement.
        base = currentOffset(p);
        if (Math.abs(base) > 1) setOffset(p, base);
      }
    };
    const move = (e: TouchEvent) => {
      const touch = e.touches[0];
      const dx = touch.clientX - x0;
      const dy = touch.clientY - y0;
      const target = e.target as Element;
      if (mode === "undecided") {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        const horizontal = Math.abs(dx) > Math.abs(dy);
        const atTop = !scroller || scroller.scrollTop <= 0;
        relais = !horizontal && !!scroller;
        if (horizontal && !grip) mode = "native";
        else if (grip || (dy > 0 && atTop) || !scroller) {
          tire();
          y0 = touch.clientY;
        } else mode = "native";
      }
      /* UN SEUL GESTE (23/12/2026, Luc : « un fond qui reste statique »). Le doigt
         fait remonter le contenu jusqu'en haut et continue : il emmene alors le
         PANNEAU, fond compris. Safari a deja pris ce geste (`touchmove` non
         annulable), mais le contenu est en butee et ne rebondit pas
         (`overscroll-behavior-y: none`) : seul le panneau bouge. */
      if (mode === "native" && relais && scroller && scroller.scrollTop <= 0 && touch.clientY > derniere) {
        tire();
        base = 0;
        y0 = derniere;
        trail = [];
      }
      derniere = touch.clientY;
      if (mode === "drag" && relais && base + touch.clientY - y0 < 0 && !e.cancelable) {
        // Remonte plus haut que sa place : le contenu reprend son defilement.
        mode = "native";
        setOffset(p, 0);
        v.style.opacity = "1";
        offset = 0;
        return;
      }
      if (mode === "drag") {
        if (e.cancelable) e.preventDefault();
        const raw = base + touch.clientY - y0;
        if (relais && !grip && scroller) {
          if (raw < 0) {
            // Le panneau est repose, le doigt monte encore : le contenu suit.
            if (offset !== 0) {
              offset = 0;
              setOffset(p, 0);
              v.style.opacity = "1";
            }
            scroller.scrollTop = -raw;
            trail = [];
            return;
          }
          if (scroller.scrollTop > 0) scroller.scrollTop = 0;
        }
        offset = raw < 0 ? rubber(raw, 60) : canDismiss.current ? raw : rubber(raw, 90);
        setOffset(p, offset);
        if (canDismiss.current) v.style.opacity = String(Math.max(0, Math.min(1, 1 - (offset / height) * 0.9)));
        trail.push({ t: e.timeStamp, y: touch.clientY });
        if (trail.length > 6) trail.shift();
        return;
      }
      // Hors du panneau, ou contenu qui n'a rien a defiler : la page ne bouge pas.
      if (!p.contains(target) || (!scroller && Math.abs(dy) > Math.abs(dx) && !target.closest(NO_DRAG))) {
        if (e.cancelable) e.preventDefault();
      }
    };
    function settle() {
      springTo(p!, 0, { velocity: speed() });
      v!.style.opacity = "1";
    }
    function speed() {
      const a = trail[0];
      const b = trail[trail.length - 1];
      return a && b && b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0;
    }
    const end = (e: TouchEvent) => {
      heldRef.current = null;
      if (mode === "drag") {
        const last = trail[trail.length - 1];
        // Doigt arrete avant de lacher : ce n'est pas un lancer.
        const vel = last && e.timeStamp - last.t > 80 ? 0 : speed();
        if (canDismiss.current && offset > 0 && vel > -0.1 && offset + vel * MOMENTUM_MS > Math.min(height * CLOSE_AT, 260)) {
          exitVelocity.current = Math.max(vel, 0);
          requestClose();
          // Fermeture refusee par l'appelant : le panneau revient.
          window.setTimeout(() => {
            if (p.isConnected && root.current && openRef.current) settle();
          }, 60);
        } else settle();
      } else if (mode === "undecided" && Math.abs(base) > 1) settle();
      mode = "idle";
    };
    // Une notification passe au-dessus du voile : le doigt pose dessus ferait
    // defiler la page a travers elle.
    const outside = (e: TouchEvent) => {
      if (e.cancelable && !(e.target as Element).closest?.(".as-sheet-root")) e.preventDefault();
    };
    document.addEventListener("touchmove", outside, { passive: false });
    r.addEventListener("touchstart", start, { passive: true });
    r.addEventListener("touchmove", move, { passive: false });
    r.addEventListener("touchend", end);
    r.addEventListener("touchcancel", end);
    return () => {
      document.removeEventListener("touchmove", outside);
      r.removeEventListener("touchstart", start);
      r.removeEventListener("touchmove", move);
      r.removeEventListener("touchend", end);
      r.removeEventListener("touchcancel", end);
    };
  }, [open, mounted, requestClose]);
  /** Pendant que le doigt tient le panneau : le recaler si son bas bouge. */
  const heldRef = useRef<((d: number) => void) | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  if ((!mounted && !garde) || typeof document === "undefined") return null;

  return createPortal(
    <div ref={root} className={mounted ? "as-sheet-root" : "as-sheet-garde"} data-open={open || undefined} data-under={underKeyboard || undefined} role={mounted ? role : undefined} aria-modal={mounted || undefined} aria-label={title ? undefined : label} aria-labelledby={title ? titleId : undefined}
      // Un clic dans un panneau ne doit pas remonter (par React) au bouton qui l'a ouvert.
      onClick={(e) => e.stopPropagation()}
    >
      <div ref={veil} className="as-sheet-veil" onClick={() => dismissible && requestClose()} />
      <div ref={panel} tabIndex={-1} className={`as-sheet${fill ? " as-sheet-fill" : ""}`} style={maxHeight ? ({ "--as-sheet-max": maxHeight } as React.CSSProperties) : undefined}>
        {behind}
        <div data-sheet-grip="" className={bareHeader ? "absolute inset-x-0 top-0 z-20" : "shrink-0"}>
          {handle && <span className="as-sheet-handle" aria-hidden />}
          {title != null && title !== false && (
            <div id={titleId} className="px-5 pb-3 pt-1 font-outfit text-lg font-semibold">
              {title}
            </div>
          )}
        </div>
        {showGrip && <ScrollGrip target={body} />}
        <div ref={body} className={`as-sheet-body ${contentClassName}`}>{children}</div>
        {footer && <div className="as-sheet-footer">{footer}</div>}
      </div>
    </div>,
    // En plein ecran, seul ce qui est DANS l'element plein ecran se voit.
    document.fullscreenElement ?? document.body,
  );
}
