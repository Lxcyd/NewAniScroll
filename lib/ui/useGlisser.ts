import { useEffect, useRef, type MouseEvent as ClicReact, type RefObject } from "react";

/**
 * TIRER UNE RANGEE A LA SOURIS. Sorti de l'ancien carrousel de l'accueil le 29/12/2026 : toutes les
 * rangees de l'accueil le partagent. Rend le `onClickCapture` de la rangee, qui avale le clic d'un
 * glissement. `fin` : une rangee a crans (`scroll-snap`), lachee apres `dx` pixels, partie de `depart` ;
 * les crans sont coupes tant que la souris la tient.
 */
export function useGlisser(ref: RefObject<HTMLElement>, fin?: (dx: number, depart: number) => void) {
  const finRef = useRef(fin);
  finRef.current = fin;
  // Native drag-to-scroll. We rolled our own (instead of
  // react-use-draggable-scroll, which scrolled in jerky steps and let
  // text/images get selected mid-drag). On mousedown we attach mousemove/
  // mouseup listeners to `document` so the drag keeps tracking even when the
  // cursor leaves the track, and we set scrollLeft directly so the content
  // follows the pointer pixel-for-pixel. The dependency-free approach (no
  // pointer capture, no per-pixel React state) avoids the re-render churn
  // that made the previous version stutter.
  const DRAG_THRESHOLD = 8;
  // True between a real drag and the click it produces, so we can swallow
  // that one click (otherwise the drag would also navigate).
  const dragMovedRef = useRef(false);
  // True while a touch interaction is in flight (and briefly after). Touch
  // scrolling makes the browser synthesize mousedown/mousemove/mouseup, which
  // used to arm dragMovedRef and get the following tap swallowed by
  // onClickCapture — cards became untappable on mobile. We gate the mouse
  // drag logic off whenever a touch is/was just active.
  const touchActiveRef = useRef(false);

  // Attach the drag-to-scroll listeners imperatively in an effect. Doing it
  // on the real DOM node (rather than React synthetic handlers) lets us bind
  // mousemove as a NON-passive listener so preventDefault actually works, and
  // guarantees we operate on the same element we set scrollLeft on.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let isDown = false;
    let startX = 0;
    let startScroll = 0;
    let dernier = 0;
    let touchReleaseTimer: ReturnType<typeof setTimeout> | undefined;

    // Touch is handled by native overflow scrolling; flag it so the mouse
    // drag handlers ignore the synthetic mouse events touch emits.
    const onTouchStart = () => {
      touchActiveRef.current = true;
      if (touchReleaseTimer) clearTimeout(touchReleaseTimer);
    };
    const onTouchEnd = () => {
      // Keep the flag up briefly: the synthetic mouse* + click burst fires
      // just after touchend, and we want all of it ignored.
      if (touchReleaseTimer) clearTimeout(touchReleaseTimer);
      touchReleaseTimer = setTimeout(() => {
        touchActiveRef.current = false;
      }, 500);
    };

    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (touchActiveRef.current) return; // synthetic mouse from touch — ignore
      isDown = true;
      startX = e.pageX;
      dernier = 0;
      startScroll = el.scrollLeft;
      dragMovedRef.current = false;
      // Stop the browser starting a native link/image drag, which would
      // swallow the mousemove stream and make the carousel jump a whole
      // card on release instead of scrolling.
      e.preventDefault();
    };
    const onMove = (e: MouseEvent) => {
      if (!isDown) return;
      e.preventDefault();
      const dx = (dernier = e.pageX - startX);
      if (finRef.current) el.style.scrollSnapType = "none";
      if (Math.abs(dx) > DRAG_THRESHOLD) dragMovedRef.current = true;
      el.scrollLeft = startScroll - dx;
    };
    const onUp = () => {
      if (isDown && dernier) finRef.current?.(dernier, startScroll);
      isDown = false;
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove, { passive: false });
    window.addEventListener("mouseup", onUp);
    return () => {
      if (touchReleaseTimer) clearTimeout(touchReleaseTimer);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const onClickCapture = (e: ClicReact) => {
    // Never swallow a tap: touch scrolling is native and must always navigate.
    if (touchActiveRef.current) return;
    if (dragMovedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      // Reset right after — a follow-up click on the same card should fire.
      dragMovedRef.current = false;
    }
  };

  return onClickCapture;
}
