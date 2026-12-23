import { RefObject, useEffect } from "react";

/** Bas de la croix de la fiche sous l'encoche (12 + 40), plus un souffle. */
const CROIX_PX = 58;

/**
 * Pose `data-colle` sur une barre collante pendant qu'elle est collee sous
 * l'encoche (`top: var(--as-nav-h)`). Le CSS remplit alors l'encoche de sa
 * couleur : sans barre du haut, la page defilerait entre l'heure et la barre.
 * `surBody` : attribut pose sur <body> pour la croix de la fiche, qui vit hors
 * d'elle : `approche` quand la barre arrive a sa hauteur, puis `colle`.
 */
export function useColle(ref: RefObject<HTMLElement>, actif = true, surBody?: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !actif || typeof IntersectionObserver === "undefined") return;
    let io: IntersectionObserver | null = null;
    let proche: IntersectionObserver | null = null;
    let colle = false;
    let approche = false;
    const surCorps = () => {
      if (!surBody) return;
      if (colle) document.body.setAttribute(surBody, "colle");
      else if (approche) document.body.setAttribute(surBody, "approche");
      else document.body.removeAttribute(surBody);
    };
    const pose = () => {
      io?.disconnect();
      proche?.disconnect();
      const haut = Math.round(parseFloat(getComputedStyle(el).top) || 0) + 1;
      io = new IntersectionObserver(
        ([e]) => {
          colle = e.intersectionRatio < 1 && e.boundingClientRect.top <= haut;
          el.toggleAttribute("data-colle", colle);
          surCorps();
        },
        { rootMargin: `-${haut}px 9999px 0px 9999px`, threshold: [1] },
      );
      io.observe(el);
      if (!surBody) return;
      const seuil = haut + CROIX_PX;
      proche = new IntersectionObserver(
        ([e]) => {
          approche = e.intersectionRatio < 1 && e.boundingClientRect.top <= seuil;
          surCorps();
        },
        { rootMargin: `-${seuil}px 9999px 0px 9999px`, threshold: [1] },
      );
      proche.observe(el);
    };
    pose();
    window.addEventListener("resize", pose);
    return () => {
      window.removeEventListener("resize", pose);
      io?.disconnect();
      proche?.disconnect();
      if (surBody) document.body.removeAttribute(surBody);
    };
  }, [ref, actif, surBody]);
}
