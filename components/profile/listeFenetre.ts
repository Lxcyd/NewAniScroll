import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * MA LISTE, AU DOIGT : SEULES LES LIGNES PROCHES DE L'ECRAN EXISTENT (24/12/2026, Luc :
 * la barre « tres buggee » avec beaucoup d'animes). Descendre d'un coup montait toutes
 * les lignes traversees : 800 titres d'un bloc. Chaque panneau (`data-rangs`, un par
 * statut en tri « Par liste ») garde sa hauteur entiere grace a deux cales.
 */
export type Fenetre = [debut: number, fin: number];
export type Pas = { colonnes: number; haut: number; ecart: number };

const AVANT = 30; // lignes d'entree, avant la premiere mesure
const MARGE = 1.6; // ecrans prepares de part et d'autre

export function useFenetres(actif: boolean, hote: RefObject<HTMLElement>, cle: string) {
  const [etat, setEtat] = useState<{ cle: string; f: Record<string, Fenetre>; pas: Pas | null }>({ cle: "", f: {}, pas: null });
  const vu = etat.cle === cle ? etat : null;
  const ref = useRef(vu);
  ref.current = vu;

  useEffect(() => {
    if (!actif) return;
    let image = 0;
    const lis = () => {
      image = 0;
      const el = hote.current;
      if (!el || !el.offsetParent) return;
      const vh = window.innerHeight;
      const connu = ref.current;
      let pas = connu?.pas ?? null;
      const f: Record<string, Fenetre> = {};
      let change = !connu;
      el.querySelectorAll<HTMLElement>("[data-rangs]").forEach((p) => {
        pas ??= mesure(p);
        if (!pas) return;
        const nom = p.dataset.rangs!;
        const total = Number(p.dataset.total);
        const { top } = p.getBoundingClientRect();
        const ligne = (y: number) => Math.floor((y - top) / pas!.haut) * pas!.colonnes;
        const borne = (n: number) => Math.min(total, Math.max(0, n));
        const a = connu?.f[nom];
        // Rien a refaire tant qu'il reste un demi-ecran de lignes pretes.
        const pres = [borne(ligne(-vh * 0.5)), borne(ligne(vh * 1.5) + pas.colonnes)];
        if (a && a[0] <= pres[0] && a[1] >= pres[1]) return void (f[nom] = a);
        change = true;
        f[nom] = [borne(ligne(-vh * MARGE)), borne(ligne(vh * (1 + MARGE)) + pas.colonnes)];
      });
      if (change && pas) setEtat({ cle, f, pas });
    };
    const plusTard = () => {
      if (!image) image = requestAnimationFrame(lis);
    };
    /* Autre largeur (rotation) : les colonnes et les hauteurs changent. */
    let largeur = hote.current?.clientWidth ?? 0;
    const ro = new ResizeObserver(() => {
      const w = hote.current?.clientWidth ?? 0;
      if (w && w !== largeur) {
        largeur = w;
        ref.current = null;
      }
      plusTard();
    });
    if (hote.current) ro.observe(hote.current);
    lis();
    window.addEventListener("scroll", plusTard, { passive: true });
    return () => {
      ro.disconnect();
      cancelAnimationFrame(image);
      window.removeEventListener("scroll", plusTard);
    };
  }, [actif, cle, hote]);

  /** Les lignes a monter de ce panneau, et la hauteur des deux cales. */
  return useCallback((nom: string, total: number) => {
    const pas = vu?.pas;
    if (!actif) return { debut: 0, fin: total, haut: 0, bas: 0, pas: null };
    if (!pas) return { debut: 0, fin: Math.min(total, AVANT), haut: 0, bas: 0, pas: null };
    const [debut, fin] = vu!.f[nom] ?? [0, 0];
    const cale = (n: number) => (n > 0 ? Math.ceil(n / pas.colonnes) * pas.haut - pas.ecart : 0);
    return { debut, fin, haut: cale(debut), bas: cale(total - fin), pas };
  }, [actif, vu]);
}

function mesure(panneau: HTMLElement): Pas | null {
  const l = [...panneau.children].filter((x) => !x.hasAttribute("data-cale")).map((x) => (x as HTMLElement).getBoundingClientRect());
  const deuxieme = l.findIndex((r) => r.top > l[0].top + 2);
  if (deuxieme < 1) return l.length ? { colonnes: l.length, haut: l[0].height, ecart: 0 } : null;
  return { colonnes: deuxieme, haut: l[deuxieme].top - l[0].top, ecart: Math.max(0, l[deuxieme].top - l[0].bottom) };
}
