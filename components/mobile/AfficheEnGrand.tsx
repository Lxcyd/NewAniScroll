import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { pushLayer } from "@/lib/mobile/backStack";
import { prefersReducedMotion } from "@/lib/mobile/spring";

const DUREE = 340;
const COURBE = "cubic-bezier(.22,1,.36,1)";
/** Coins de l'image en grand. */
const COINS = 16;

/**
 * L'AFFICHE EN GRAND, au doigt (26/12/2026, Luc). Elle grandit depuis sa place et y retourne,
 * ses coins arrondis tout du long. C'etait l'agrandissement de l'iPhone : ses bords blancs et son
 * rectangle au retour ne se reglent pas depuis un site.
 *
 * Un seul element, a sa taille finale ; `transform` et `clip-path` le ramenent sur l'affiche.
 * Se ferme d'un appui, en tirant, ou au geste retour. Rester appuye dessus garde le menu de
 * l'iPhone (enregistrer l'image).
 */
export default function AfficheEnGrand({ source, src, alt, onClose }: { source: RefObject<HTMLImageElement>; src: string; alt: string; onClose: () => void }) {
  const { t } = useTranslation();
  const image = useRef<HTMLImageElement>(null);
  const voile = useRef<HTMLDivElement>(null);
  const fin = useRef(onClose);
  fin.current = onClose;
  const part = useRef<() => void>(() => {});
  /* Les proportions de l'affiche : elle est deja a l'ecran, donc connue. */
  const [ratio] = useState(() => {
    const s = source.current;
    return s?.naturalWidth ? s.naturalWidth / s.naturalHeight : 0.7;
  });

  useEffect(() => {
    const el = image.current!;
    const v = voile.current!;
    const doux = prefersReducedMotion();
    const petite = source.current;
    /** La vue ou l'image recouvre exactement l'affiche. */
    const surAffiche = () => {
      const s = petite?.getBoundingClientRect();
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      if (!s?.width || !w) return null;
      const k = Math.max(s.width / w, s.height / h);
      const [x, y] = [(w - s.width / k) / 2, (h - s.height / k) / 2];
      const rayon = parseFloat(getComputedStyle(petite!.parentElement!).borderTopLeftRadius) || 0;
      return {
        transform: `translate(${s.left + s.width / 2 - innerWidth / 2}px, ${s.top + s.height / 2 - innerHeight / 2}px) scale(${k})`,
        clipPath: `inset(${y}px ${x}px round ${rayon / k}px)`,
      };
    };
    const pleine = { transform: "translate(0px, 0px) scale(1)", clipPath: `inset(0px 0px round ${COINS}px)` };
    const depart = doux ? null : surAffiche();
    el.animate(depart ? [depart, pleine] : [{ opacity: 0 }, { opacity: 1 }], { duration: DUREE, easing: COURBE });
    v.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
    if (petite && depart) petite.style.visibility = "hidden";

    let partie = false;
    const ferme = () => {
      if (partie) return;
      partie = true;
      const arrivee = doux ? null : surAffiche();
      const ici = getComputedStyle(el);
      const de = { transform: ici.transform === "none" ? pleine.transform : ici.transform, clipPath: pleine.clipPath };
      const a = el.animate(arrivee ? [de, arrivee] : [{ opacity: 1 }, { opacity: 0 }], { duration: DUREE - 40, easing: COURBE, fill: "forwards" });
      v.animate([{ opacity: getComputedStyle(v).opacity }, { opacity: 0 }], { duration: 240, easing: "ease-out", fill: "forwards" });
      const fini = () => {
        if (petite) petite.style.visibility = "";
        fin.current();
      };
      // Filet : onglet cache, l'animation ne finit pas.
      const filet = window.setTimeout(fini, DUREE + 200);
      a.finished.then(() => (window.clearTimeout(filet), fini()), () => {});
    };
    part.current = ferme;
    const retire = pushLayer(ferme);

    /* Le doigt : tirer dans n'importe quel sens l'emmene ; relachee loin, elle rentre. */
    const ouverte = performance.now();
    let p0: { x: number; y: number } | null = null;
    let d = { x: 0, y: 0 };
    let bouge = false;
    const start = (e: TouchEvent) => {
      bouge = false;
      d = { x: 0, y: 0 };
      p0 = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      if (!p0 || partie) return;
      d = { x: e.touches[0].clientX - p0.x, y: e.touches[0].clientY - p0.y };
      const loin = Math.hypot(d.x, d.y);
      if (!bouge && loin < 8) return;
      bouge = true;
      el.style.transform = `translate(${d.x}px, ${d.y}px) scale(${Math.max(0.8, 1 - loin / 1600)})`;
      v.style.opacity = String(Math.max(0.35, 1 - loin / 500));
    };
    const end = () => {
      if (!p0 || partie) return;
      p0 = null;
      if (bouge && Math.hypot(d.x, d.y) > 70) return ferme();
      if (!bouge) return;
      el.animate([{ transform: el.style.transform }, { transform: pleine.transform }], { duration: 260, easing: COURBE });
      el.style.transform = "";
      v.style.opacity = "";
    };
    const appui = () => {
      // Le doigt qui vient de l'ouvrir en restant appuye ne la referme pas.
      if (!bouge && performance.now() - ouverte > 400) ferme();
    };
    const touche = (e: KeyboardEvent) => e.key === "Escape" && ferme();
    const cadre = v.parentElement!;
    cadre.addEventListener("touchstart", start, { passive: true });
    cadre.addEventListener("touchmove", move, { passive: false });
    cadre.addEventListener("touchend", end);
    cadre.addEventListener("touchcancel", end);
    cadre.addEventListener("click", appui);
    window.addEventListener("keydown", touche);
    return () => {
      retire();
      if (petite) petite.style.visibility = "";
      cadre.removeEventListener("touchstart", start);
      cadre.removeEventListener("touchmove", move);
      cadre.removeEventListener("touchend", end);
      cadre.removeEventListener("touchcancel", end);
      cadre.removeEventListener("click", appui);
      window.removeEventListener("keydown", touche);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div className="as-affiche" role="dialog" aria-modal="true" aria-label={alt || t("anime.close")}>
      <div ref={voile} className="as-affiche-voile" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={image} src={src} alt={alt} draggable={false} style={{ aspectRatio: String(ratio), width: `min(100vw - 32px, (100dvh - 140px) * ${ratio})` }} />
    </div>,
    document.body,
  );
}
