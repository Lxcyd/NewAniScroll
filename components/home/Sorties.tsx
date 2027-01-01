import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import Banniere from "@/components/sorties/Banniere";
import { ANNEE, SORTIES } from "@/lib/sorties";
import { useImages } from "./Rangee";

/** Cinq lignes : les 50 plus attendus se repartissent entre elles. */
const DATES = SORTIES.filter((s) => s.an).sort((a, b) => b.pop - a.pop).slice(0, 50);
const LIGNES = [0, 1, 2, 3, 4].map((k) => DATES.filter((_, i) => i % 5 === k));

/**
 * LE BANDEAU DES SORTIES (docs/COMPOSANTS.md ; Luc, 01/01/2027, n° 18 sur 20) : les bannieres de la page
 * des sorties defilent en lignes penchees derriere l'annee. Tout le bandeau mene a la page.
 */
export default function Sorties() {
  const { t } = useTranslation();
  const images = useImages();
  const ref = useRef<HTMLElement>(null);
  // `vu` : approche une fois, les bannieres arrivent. `joue` : a l'ecran, elles avancent.
  const [vu, setVu] = useState(false);
  const [joue, setJoue] = useState(false);
  useEffect(() => {
    if (!images) return;
    const o = new IntersectionObserver(([e]) => (setJoue(e.isIntersecting), e.isIntersecting && setVu(true)), { rootMargin: "300px 0px" });
    o.observe(ref.current!);
    return () => o.disconnect();
  }, [images]);
  return (
    <section ref={ref} className="as-section as-so-bandeau" data-rangee="sorties" data-joue={joue || undefined}>
      <Link href="/en/releases" draggable={false}>
        <span className="as-so-mur" aria-hidden>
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
        <b>{ANNEE}</b>
        <span className="as-so-texte">
          <h2>{t("sorties.bandeau")}</h2>
          <span>{t("sorties.bandeauSous")}</span>
        </span>
        <span className="as-bouton">
          {t("sorties.voir")}
          <ChevronRightIcon className="h-6 w-6" strokeWidth={2.4} />
        </span>
      </Link>
    </section>
  );
}
