import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { dejaVenu, vue } from "@/lib/home/homeStore";
import { useSheetCovering } from "@/lib/fiche/popupLinks";
import { useAfterLoad } from "@/lib/ui/afterLoad";
import { useEdgeFade } from "@/lib/ui/edgeFade";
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

/** Ce qui defile : au doigt, a la souris (tirer), aux fleches ; retrouve sa place au retour. */
export function Defile({ id, n, className = "", children }: { id: string; n: number; className?: string; children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const onClickCapture = useGlisser(ref);
  const bords = useEdgeFade(ref, n);
  useAvantPeinture(() => {
    if (dejaVenu() && ref.current && vue.rangees[id]) ref.current.scrollLeft = vue.rangees[id];
  }, [id]);
  const va = (sens: 1 | -1) => ref.current?.scrollBy({ left: sens * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="as-rg">
      <div
        ref={ref}
        className={`as-rg-defile as-fade-x scrollbar-hide ${className}`}
        onClickCapture={onClickCapture}
        onScroll={() => {
          vue.rangees[id] = ref.current!.scrollLeft;
          bords();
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
