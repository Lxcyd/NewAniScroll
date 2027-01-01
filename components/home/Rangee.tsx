import Link from "next/link";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { dejaVenu, vue } from "@/lib/home/homeStore";
import { useSheetCovering } from "@/lib/fiche/popupLinks";
import { useAfterLoad } from "@/lib/ui/afterLoad";
import { useEdgeFade } from "@/lib/ui/edgeFade";
import { glideScrollBy } from "@/lib/ui/glideScroll";
import { useGlisser } from "@/lib/ui/useGlisser";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Les images attendent la grande image du haut, et la fermeture d'une fiche ouverte directement. */
const Images = createContext(true);
export const useImages = () => useContext(Images);
export function ImagesApres({ children }: { children: ReactNode }) {
  const libre = useAfterLoad();
  const couvert = useSheetCovering();
  return <Images.Provider value={libre && !couvert}>{children}</Images.Provider>;
}

/** L'heure qu'il est, `null` au serveur (il n'a pas l'heure du visiteur), relue chaque minute. Connue des
    le premier rendu quand on revient : une rangee arrivee apres coup decalerait la page. */
export function useMaintenant(): number | null {
  const [m, setM] = useState<number | null>(() => (dejaVenu() ? Date.now() : null));
  useEffect(() => {
    setM(Date.now());
    const id = window.setInterval(() => setM(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return m;
}

/** Vrai des la tablette ; faux au serveur. */
const TABLETTE = "(min-width: 640px)";
const ecoute = (f: () => void) => {
  const q = matchMedia(TABLETTE);
  q.addEventListener("change", f);
  return () => q.removeEventListener("change", f);
};
export const useDesTablette = () => useSyncExternalStore(ecoute, () => matchMedia(TABLETTE).matches, () => false);

export function Tete({ titre, action, sous, lien, texteLien }: { titre: ReactNode; /** Un bouton, a cote du titre. */ action?: ReactNode; sous?: ReactNode; lien?: string; texteLien?: string }) {
  return (
    <div className="as-rg-tete">
      <h2 className="as-rg-titre">{titre}</h2>
      {action}
      {sous && <p>{sous}</p>}
      {lien && (
        <Link href={lien} className="as-lien-tout">
          {texteLien}
          <ChevronRightIcon className="h-4 w-4" strokeWidth={2.4} />
        </Link>
      )}
    </div>
  );
}

type Defilant = { id: string; n: number; className?: string; /** Une carte a la fois (`.as-rg-une`) : appele avec celle qu'on voit. */ cran?: (i: number) => void; children: ReactNode };

/** D'une carte a la suivante, en pixels. */
const pas = (el: HTMLElement) => (el.children.length > 1 ? (el.children[1] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft : el.clientWidth);

/** Ce qui defile : au doigt, a la souris (tirer), aux fleches ; retrouve sa place au retour. */
export function Defile({ id, n, className = "", cran, children }: Defilant) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  // Tiree a la souris : lachee, elle se pose sur la carte d'a cote, une seule a la fois.
  const onClickCapture = useGlisser(
    ref,
    cran &&
      ((dx, depart) => {
        const el = ref.current!;
        const vers = Math.round(depart / pas(el)) - (Math.abs(dx) > 50 ? Math.sign(dx) : 0);
        glideScrollBy(el, Math.max(0, vers) * pas(el) - el.scrollLeft);
      }),
  );
  const bords = useEdgeFade(ref, n);
  useAvantPeinture(() => {
    if (!dejaVenu() || !ref.current || !vue.rangees[id]) return;
    ref.current.scrollLeft = vue.rangees[id];
    cran?.(Math.round(ref.current.scrollLeft / pas(ref.current)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const va = (sens: 1 | -1) => {
    const el = ref.current!;
    if (cran) glideScrollBy(el, sens * pas(el));
    else el.scrollBy({ left: sens * el.clientWidth * 0.8, behavior: "smooth" });
  };
  return (
    <div className="as-rg">
      <div
        ref={ref}
        className={`as-rg-defile scrollbar-hide ${cran ? "" : "as-fade-x"} ${className}`}
        onClickCapture={onClickCapture}
        onScroll={() => {
          vue.rangees[id] = ref.current!.scrollLeft;
          bords();
          cran?.(Math.round(ref.current!.scrollLeft / pas(ref.current!)));
        }}
      >
        {children}
      </div>
      <button type="button" className="as-rg-fleche" data-sens="g" aria-label={t("home.precedent")} onClick={() => va(-1)}>
        <ChevronLeftIcon className="h-7 w-7" strokeWidth={2.2} />
      </button>
      <button type="button" className="as-rg-fleche" data-sens="d" aria-label={t("home.suivant")} onClick={() => va(1)}>
        <ChevronRightIcon className="h-7 w-7" strokeWidth={2.2} />
      </button>
    </div>
  );
}

type Props = { id: string; titre: ReactNode; action?: ReactNode; sous?: ReactNode; lien?: string; texteLien?: string; n: number; /** Sur ce qui defile. */ className?: string; children: ReactNode };

/** UNE RANGEE DE L'ACCUEIL, sans onglet (docs/COMPOSANTS.md) : titre, cartes. `n` = nombre de cartes ; 0 : rien. */
export default function Rangee({ id, n, className, children, ...tete }: Props) {
  if (!n) return null;
  return (
    <section className="as-section" data-rangee={id}>
      <Tete {...tete} />
      <Defile id={id} n={n} className={className}>
        {children}
      </Defile>
    </section>
  );
}
