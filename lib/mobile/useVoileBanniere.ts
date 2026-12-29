import { useEffect, type RefObject } from "react";

/**
 * L'OMBRE QUI MONTE SUR UNE BANNIERE FIXE, au doigt (la fiche, une playlist ouverte). `pas` : le
 * defilement, en pixels, ou l'image est presque eteinte (0,88).
 *
 * Toujours calculee, jamais laissee au CSS (24/12/2026, Luc : « il ne doit pas se casser ») :
 * `animation-timeline` se perdait quand la page changeait de hauteur (une autre section) ou de
 * defilement sans geste. Au retour d'une page gardee, la fiche envoie elle-meme un `scroll`
 * (components/fiche/FicheSheet).
 */
export function useVoileBanniere(voile: RefObject<HTMLElement>, pas = 190) {
  useEffect(() => {
    const el = voile.current;
    if (!el) return;
    let image = 0;
    let vu = -1;
    const suit = () => {
      image = 0;
      // Une page gardee ou figee sous une autre garde son ombre.
      if (el.closest("[data-gardee], [data-pulled], [data-fige]")) return;
      // Sur PC, la feuille de style s'en charge deja (`as-hero-voile`, globals.css).
      if (el.getAnimations().length) return;
      const y = Math.max(0, window.scrollY);
      const o = Math.round((y < pas ? (y / pas) * 0.88 : Math.min(1, 0.88 + (y - pas) / 1080)) * 1000) / 1000;
      if (o !== vu) el.style.opacity = String((vu = o));
    };
    const demande = () => (image ||= requestAnimationFrame(suit));
    suit();
    // La page change de hauteur : le navigateur peut ramener le defilement sans le dire.
    const taille = new ResizeObserver(demande);
    taille.observe(document.body);
    const evts = ["scroll", "resize", "pageshow", "touchend", "hashchange"];
    evts.forEach((n) => window.addEventListener(n, demande, { passive: true }));
    return () => {
      taille.disconnect();
      evts.forEach((n) => window.removeEventListener(n, demande));
      cancelAnimationFrame(image);
    };
  }, [voile, pas]);
}
