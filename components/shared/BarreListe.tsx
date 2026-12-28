import { useEffect, useRef } from "react";

/**
 * LA BARRE DU PROFIL, DANS UN PANNEAU (25/12/2026, Luc : « surtout celle des notifications ») :
 * meme dessin et memes regles que `PageScrollbar`, pour un element qui defile. A poser juste
 * apres lui ; leur parent est `relative`. Souris seulement ; au doigt, ScrollGrip.
 * L'element porte `scrollbar-hide` : la barre du navigateur ferait double.
 */
const HAUT = 4;
const MIN = 40;
const CACHE_MS = 900;

export default function BarreListe() {
  const rail = useRef<HTMLDivElement>(null);
  const pouce = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = rail.current;
    const p = pouce.current;
    const el = r?.previousElementSibling as HTMLElement | null;
    if (!r || !p || !el || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let image = 0;
    let minuteur = 0;
    let dessus = false;
    let tire: { y: number; haut: number } | null = null;
    const mesure = () => {
      const max = el.scrollHeight - el.clientHeight;
      const long = el.clientHeight - 2 * HAUT;
      return { max, long, h: Math.max(MIN, (long * el.clientHeight) / Math.max(1, el.scrollHeight)) };
    };
    const place = () => {
      image = 0;
      const { max, long, h } = mesure();
      r.style.display = max > 1 ? "" : "none";
      if (max <= 1) return;
      r.style.top = `${el.offsetTop + HAUT}px`;
      r.style.height = `${long}px`;
      p.style.height = `${h}px`;
      p.style.transform = `translateY(${(Math.min(el.scrollTop, max) / max) * (long - h)}px)`;
    };
    const bientot = () => void (image ||= requestAnimationFrame(place));
    const montre = () => {
      r.dataset.on = "1";
      window.clearTimeout(minuteur);
      minuteur = window.setTimeout(() => dessus || tire || delete r.dataset.on, CACHE_MS);
    };
    const defile = () => (bientot(), montre());
    const entre = () => ((dessus = true), montre());
    const sort = () => ((dessus = false), montre());
    /** Sur le rail : la poignee vient sous le pointeur, puis le suit. */
    const prend = (e: PointerEvent) => {
      if (e.button) return;
      e.preventDefault();
      const { max, long, h } = mesure();
      if (e.target !== p) el.scrollTop = ((e.clientY - r.getBoundingClientRect().top - h / 2) / Math.max(1, long - h)) * max;
      r.setPointerCapture(e.pointerId);
      tire = { y: e.clientY, haut: el.scrollTop };
      r.dataset.drag = "1";
    };
    const bouge = (e: PointerEvent) => {
      if (!tire) return;
      const { max, long, h } = mesure();
      el.scrollTop = tire.haut + ((e.clientY - tire.y) * max) / Math.max(1, long - h);
    };
    const lache = () => {
      tire = null;
      delete r.dataset.drag;
      montre();
    };
    const taille = new ResizeObserver(bientot);
    const suisEnfants = () => {
      taille.disconnect();
      [el, ...el.children].forEach((x) => taille.observe(x));
      bientot();
    };
    const enfants = new MutationObserver(suisEnfants);
    enfants.observe(el, { childList: true });
    suisEnfants();
    el.addEventListener("scroll", defile, { passive: true });
    r.addEventListener("pointerenter", entre);
    r.addEventListener("pointerleave", sort);
    r.addEventListener("pointerdown", prend);
    r.addEventListener("pointermove", bouge);
    r.addEventListener("pointerup", lache);
    r.addEventListener("pointercancel", lache);
    return () => {
      taille.disconnect();
      enfants.disconnect();
      cancelAnimationFrame(image);
      window.clearTimeout(minuteur);
      el.removeEventListener("scroll", defile); // les autres partent avec le rail
    };
  }, []);
  return (
    <div ref={rail} aria-hidden data-barre-liste="" className="as-page-rail as-rail-liste" style={{ display: "none" }}>
      <div ref={pouce} className="as-page-thumb" />
    </div>
  );
}
