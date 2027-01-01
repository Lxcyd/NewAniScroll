import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import Sheet from "@/components/mobile/Sheet";
import { useTouchUI } from "@/lib/mobile/useTouchUI";

type Props = {
  /** Les mois ou quelque chose sort ; 0, a la fin : pas encore de mois. */
  mois: number[];
  compte: Map<number, number>;
  m: number;
  /** C'est la vue choisie : case rose. */
  actif: boolean;
  nom: (m: number) => string;
  choisit: (m: number) => void;
};

/**
 * LE BOUTON DU MOIS de la page des sorties (docs/COMPOSANTS.md ; Luc, 01/01/2027) : une fleche de chaque cote, et au
 * milieu le mois, qui ouvre tous les autres. Souris : une liste sous le bouton ; doigt : un panneau du bas.
 */
export default function Mois({ mois, compte, m, actif, nom, choisit }: Props) {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const [ouvert, setOuvert] = useState(false);
  const boite = useRef<HTMLDivElement>(null);
  const rang = mois.indexOf(m);

  useEffect(() => {
    if (!ouvert || touch) return;
    const dehors = (e: PointerEvent) => !boite.current?.contains(e.target as Node) && setOuvert(false);
    const echap = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOuvert(false);
    document.addEventListener("pointerdown", dehors);
    window.addEventListener("keydown", echap);
    return () => {
      document.removeEventListener("pointerdown", dehors);
      window.removeEventListener("keydown", echap);
    };
  }, [ouvert, touch]);

  const fleche = (d: 1 | -1) => (
    <button type="button" data-pas={d} disabled={mois[rang + d] === undefined} aria-label={t(d > 0 ? "sorties.apres" : "sorties.avant")} onClick={() => (setOuvert(false), choisit(mois[rang + d]))}>
      {d > 0 ? <ChevronRightIcon className="h-5 w-5" strokeWidth={2.6} /> : <ChevronLeftIcon className="h-5 w-5" strokeWidth={2.6} />}
    </button>
  );
  const clavier = (e: KeyboardEvent) => {
    const x = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!x || ouvert || mois[rang + x] === undefined) return;
    e.preventDefault();
    choisit(mois[rang + x]);
  };
  const liste = (
    <div className="as-so-liste">
      {mois.map((x) => (
        <button key={x} type="button" data-mois={x} aria-pressed={actif && x === m} onClick={() => (setOuvert(false), choisit(x))}>
          {nom(x)}
          <small>{compte.get(x)}</small>
        </button>
      ))}
    </div>
  );
  return (
    <div ref={boite} className="as-so-mois" data-vue="mois" data-actif={actif || undefined} onKeyDown={clavier}>
      {actif && <span className="as-seg-rose" aria-hidden />}
      {fleche(-1)}
      {/* Depuis « Tous » : un premier clic revient au mois ; ensuite, il ouvre la liste. */}
      <button type="button" className="as-so-nom" aria-haspopup={actif ? "dialog" : undefined} aria-expanded={actif ? ouvert : undefined} onClick={() => (actif ? setOuvert((o) => !o) : choisit(m))}>
        <span key={m}>{nom(m)}</span>
        {actif && <ChevronDownIcon className="h-4 w-4" strokeWidth={2.8} />}
      </button>
      {fleche(1)}
      {touch ? (
        <Sheet open={ouvert} onClose={() => setOuvert(false)} title={t("sorties.choisirMois")}>
          {liste}
        </Sheet>
      ) : (
        ouvert && <div className="as-so-menu">{liste}</div>
      )}
    </div>
  );
}
