import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as PointeurReact, type RefObject } from "react";

/**
 * CLASSER DES LIGNES EN LES TIRANT (docs/COMPOSANTS.md), sorti du gestionnaire de listes du profil.
 * La ligne tenue SUIT le pointeur, bloquee entre la premiere et la derniere ; les autres glissent pour
 * lui faire de la place ; la molette pendant le geste fait defiler la boite et la ligne reste sous le
 * curseur. Rien n'est ecrit avant le lacher. Souris et doigt pareil, ecoutes sur `window`.
 *
 * `boite` : ce qui defile ; chaque ligne y porte `data-item`, dans l'ordre affiche. `fin` recoit l'ancienne
 * et la nouvelle place : poser l'ordre neuf DANS cet appel, sinon les lignes reviennent un instant.
 */
type Tire<G> = { groupe: G; from: number; to: number; dy: number; /** Hauteur de la ligne et l'ecart. */ pas: number };

export function useTri<G extends string = string>(boite: RefObject<HTMLElement>, fin: (from: number, to: number, groupe: G) => void) {
  const [tire, setTire] = useState<Tire<G> | null>(null);
  /* Une image sans transition au lacher : l'ordre change dans le DOM au moment ou les decalages
     tombent a zero, rien ne doit glisser. */
  const [pose, setPose] = useState(false);
  const geo = useRef<{ tops: number[]; bas: number[]; y0: number; defile0: number; y: number } | null>(null);
  const courant = useRef<Tire<G> | null>(null);
  courant.current = tire;
  const finRef = useRef(fin);
  finRef.current = fin;

  const prend = (i: number, groupe: G = "" as G) => (e: PointeurReact) => {
    const box = boite.current;
    if (!box || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    const items = [...box.querySelectorAll<HTMLElement>("[data-item]")];
    const base = box.getBoundingClientRect().top - box.scrollTop;
    const tops = items.map((el) => el.getBoundingClientRect().top - base);
    const bas = items.map((el) => el.getBoundingClientRect().bottom - base);
    geo.current = { tops, bas, y0: e.clientY, defile0: box.scrollTop, y: e.clientY };
    setTire({ groupe, from: i, to: i, dy: 0, pas: bas[i] - tops[i] + (items.length > 1 ? tops[1] - bas[0] : 7) });
  };

  useEffect(() => {
    if (!tire) return;
    const box = boite.current;
    const suit = () => {
      const d = courant.current;
      const g = geo.current;
      if (!d || !g || !box) return;
      const n = g.tops.length;
      let dy = g.y - g.y0 + (box.scrollTop - g.defile0);
      dy = Math.max(g.tops[0] - g.tops[d.from], Math.min(g.bas[n - 1] - g.bas[d.from], dy));
      /* On prend la place d'une voisine des que le BORD de la ligne tenue passe sa moitie. Comparer les
         centres ne permettait jamais d'atteindre la derniere place (08/11, Luc). */
      const haut = g.tops[d.from] + dy;
      const pied = g.bas[d.from] + dy;
      let to = 0;
      for (let i = 0; i < n; i++) {
        if (i === d.from) continue;
        const milieu = (g.tops[i] + g.bas[i]) / 2;
        if (i < d.from ? haut > milieu : pied > milieu) to++;
      }
      courant.current = { ...d, dy, to };
      setTire(courant.current);
    };
    const bouge = (e: PointerEvent) => {
      if (geo.current) geo.current.y = e.clientY;
      suit();
    };
    const lache = () => {
      const d = courant.current;
      setPose(true);
      setTire(null);
      geo.current = null;
      requestAnimationFrame(() => requestAnimationFrame(() => setPose(false)));
      if (d && d.to !== d.from) finRef.current(d.from, d.to, d.groupe);
    };
    window.addEventListener("pointermove", bouge);
    window.addEventListener("pointerup", lache);
    window.addEventListener("pointercancel", lache);
    box?.addEventListener("scroll", suit, { passive: true });
    return () => {
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", lache);
      window.removeEventListener("pointercancel", lache);
      box?.removeEventListener("scroll", suit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tire !== null]);

  /** Le style de la i-eme ligne pendant un geste. */
  const style = (i: number, groupe: G = "" as G): CSSProperties | undefined => {
    if (pose) return { transition: "none" };
    if (!tire || tire.groupe !== groupe) return undefined;
    // Pixel ENTIER : un decalage fractionnaire floutait le texte de la ligne tenue (20/11/2026).
    if (i === tire.from) return { transform: `translate3d(0, ${Math.round(tire.dy)}px, 0)`, transition: "none", zIndex: 2, position: "relative" };
    const { from, to, pas } = tire;
    const decale = from < to && i > from && i <= to ? -pas : to < from && i >= to && i < from ? pas : 0;
    return { transform: `translate3d(0, ${decale}px, 0)` };
  };
  const tenue = (i: number, groupe: G = "" as G) => tire?.groupe === groupe && tire.from === i;
  return { prend, style, tenue, enCours: tire !== null };
}

/** L'ordre une fois la ligne posee. */
export const deplace = <T,>(l: T[], from: number, to: number): T[] => {
  const o = l.slice();
  o.splice(to, 0, o.splice(from, 1)[0]);
  return o;
};
