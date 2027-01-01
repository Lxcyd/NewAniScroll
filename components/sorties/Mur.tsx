import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useImages } from "@/components/home/Rangee";
import { SORTIES } from "@/lib/sorties";
import Banniere from "./Banniere";

/** Cinq lignes : les 50 plus attendus se repartissent entre elles. */
const DATES = SORTIES.filter((s) => s.an).sort((a, b) => b.pop - a.pop).slice(0, 50);
const LIGNES = [0, 1, 2, 3, 4].map((k) => DATES.filter((_, i) => i % 5 === k));

/** LE MUR PENCHE (docs/COMPOSANTS.md) : les bannieres de l'annee defilent en lignes, derriere le bandeau de l'accueil
    et en tete du Programme. Son parent est `relative isolate overflow-hidden` et pose le voile par-dessus. */
export default function Mur() {
  const images = useImages();
  const ref = useRef<HTMLSpanElement>(null);
  // `vu` : approche une fois, les bannieres arrivent. `joue` : a l'ecran, elles avancent.
  const [vu, setVu] = useState(false);
  const [joue, setJoue] = useState(false);
  useEffect(() => {
    if (!images) return;
    const o = new IntersectionObserver(([e]) => (setJoue(e.isIntersecting), e.isIntersecting && setVu(true)), { rootMargin: "300px 0px" });
    // Le cadre, pas le mur : penche et coupe, sa hauteur est nulle tant qu'il est vide.
    o.observe(ref.current!.parentElement!);
    return () => o.disconnect();
  }, [images]);
  return (
    <span ref={ref} className="as-so-mur" data-joue={joue || undefined} aria-hidden>
      {vu &&
        LIGNES.map((l, k) => (
          <span key={k} className="as-so-ligne" style={{ "--n": l.length } as CSSProperties}>
            {/* Deux fois la meme suite : la boucle revient au debut sans saut. */}
            {[...l, ...l].map((s, i) => (
              <Banniere key={i} s={s} petite />
            ))}
          </span>
        ))}
    </span>
  );
}
