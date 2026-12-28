import { startTransition, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { barreTenue, suitBarre } from "@/lib/mobile/barre";

/**
 * MA LISTE, AU DOIGT : D'ABORD LES LIGNES DE L'ECRAN, PUIS TOUTES LES AUTRES, PEU A PEU
 * (24/12/2026, Luc : « qu'ils soient tous charges au fur et a mesure »). Monter 800 titres
 * d'un bloc gelait l'onglet ; les creer pendant qu'on tire la barre la faisait ramer. La
 * liste ouvre donc sur ce qu'on voit et grandit par tranches interruptibles ; une fois
 * complete, defiler ne cree plus rien. Chaque panneau (`data-rangs`, un par statut en tri
 * « Par liste ») a sa hauteur finale des le debut grace a deux cales. Les lignes ont donc
 * toutes LA MEME hauteur (styles/mobile.css, `[data-rangs]`) : Safari ne rattrape pas,
 * comme Chrome, un contenu qui change de taille au-dessus de l'ecran.
 */
export type Fenetre = [debut: number, fin: number];
export type Pas = { colonnes: number; haut: number; ecart: number };

const AVANT = 30; // lignes d'entree, avant la premiere mesure
const MARGE = 1.6; // ecrans prepares de part et d'autre
const MARGE_TENUE = 0.35; // barre en main sur une liste pas encore complete
const TRANCHE = 48;
const ENTRE_MS = 40;
/** Au-dela, la liste reste en fenetre : trop de memoire pour un telephone. */
const MAX_LIGNES = 2500;

type Etat = { cle: string; f: Record<string, Fenetre>; pas: Pas | null };

export function useFenetres(actif: boolean, hote: RefObject<HTMLElement>, cle: string) {
  const [etat, setEtat] = useState<Etat>({ cle: "", f: {}, pas: null });
  const vu = etat.cle === cle ? etat : null;
  const ref = useRef(vu);
  ref.current = vu;

  useEffect(() => {
    if (!actif) return;
    let image = 0;
    const lis = () => {
      image = 0;
      const tenue = barreTenue();
      const marge = tenue ? MARGE_TENUE : MARGE;
      const reste = tenue ? 0.05 : 0.5; // rien a refaire tant qu'il reste ces lignes pretes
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
        const pres = [borne(ligne(-vh * reste)), borne(ligne(vh * (1 + reste)) + pas.colonnes)];
        if (a && a[0] <= pres[0] && a[1] >= pres[1]) return void (f[nom] = a);
        change = true;
        const n: Fenetre = [borne(ligne(-vh * marge)), borne(ligne(vh * (1 + marge)) + pas.colonnes)];
        // Ce qui touche deja la nouvelle fenetre reste : on ne remonte rien deux fois.
        f[nom] = a && a[0] <= n[1] && a[1] >= n[0] ? [Math.min(a[0], n[0]), Math.max(a[1], n[1])] : n;
      });
      if (change && pas) setEtat({ cle, f, pas });
    };
    const plusTard = () => {
      if (!image && !barreTenue()) image = requestAnimationFrame(lis);
    };
    const lache = suitBarre(() => (barreTenue() ? flushSync(lis) : plusTard()));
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
      lache();
      cancelAnimationFrame(image);
      window.removeEventListener("scroll", plusTard);
    };
  }, [actif, cle, hote]);

  /* La suite, une tranche a la fois, sans jamais passer avant le doigt. */
  useEffect(() => {
    if (!actif || !vu?.pas) return;
    let t = 0;
    const suite = () => {
      const el = hote.current;
      if (!el?.offsetParent || barreTenue() || document.hidden) return void (t = window.setTimeout(suite, 300));
      const panneaux = [...el.querySelectorAll<HTMLElement>("[data-rangs]")].map((p) => ({ nom: p.dataset.rangs!, total: Number(p.dataset.total) }));
      const f = grandit(ref.current?.f ?? {}, panneaux, ref.current?.pas?.colonnes ?? 1);
      if (f) startTransition(() => setEtat((e) => (e.cle === cle && e.pas ? { ...e, f: grandit(e.f, panneaux, e.pas.colonnes) ?? e.f } : e)));
    };
    t = window.setTimeout(suite, ENTRE_MS);
    return () => window.clearTimeout(t);
  }, [actif, cle, hote, vu]);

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

/** Une tranche de plus : d'abord vers le bas, puis vers le haut ; `null` : tout y est. */
function grandit(f: Record<string, Fenetre>, panneaux: { nom: string; total: number }[], colonnes: number): Record<string, Fenetre> | null {
  const n = Math.ceil(TRANCHE / colonnes) * colonnes;
  if (panneaux.reduce((s, p) => s + (f[p.nom] ? f[p.nom][1] - f[p.nom][0] : 0), 0) >= MAX_LIGNES) return null;
  for (const { nom, total } of panneaux) {
    const [a, b] = f[nom] ?? [0, 0];
    if (b < total) return { ...f, [nom]: [a, Math.min(total, b + n)] };
    if (a > 0) return { ...f, [nom]: [Math.max(0, a - n), b] };
  }
  return null;
}

function mesure(panneau: HTMLElement): Pas | null {
  const l = [...panneau.children].filter((x) => !x.hasAttribute("data-cale")).map((x) => (x as HTMLElement).getBoundingClientRect());
  const deuxieme = l.findIndex((r) => r.top > l[0].top + 2);
  if (deuxieme < 1) return l.length ? { colonnes: l.length, haut: l[0].height, ecart: 0 } : null;
  return { colonnes: deuxieme, haut: l[deuxieme].top - l[0].top, ecart: Math.max(0, l[deuxieme].top - l[0].bottom) };
}
