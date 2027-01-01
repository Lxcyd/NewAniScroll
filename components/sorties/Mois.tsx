import { useEffect, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import Roulette from "./Roulette";

type Props = {
  /** Les mois ou quelque chose sort. */
  mois: number[];
  m: number;
  /** C'est la vue choisie : case rose. */
  actif: boolean;
  nom: (m: number) => string;
  choisit: (m: number) => void;
};

/**
 * LE BOUTON DU MOIS de la page des sorties (docs/COMPOSANTS.md ; Luc, 01/01/2027) : une fleche de chaque cote, et au
 * milieu le mois, qui ouvre la roulette des autres.
 */
export default function Mois({ mois, m, actif, nom, choisit }: Props) {
  const { t } = useTranslation();
  const [ouvert, setOuvert] = useState(false);
  const rang = mois.indexOf(m);

  useEffect(() => {
    if (!actif) return setOuvert(false);
    if (!ouvert) return;
    const echap = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOuvert(false);
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [ouvert, actif]);

  const fleche = (d: 1 | -1) => (
    <button type="button" data-pas={d} disabled={mois[rang + d] === undefined} aria-label={t(d > 0 ? "sorties.apres" : "sorties.avant")} onClick={() => choisit(mois[rang + d])}>
      {d > 0 ? <ChevronRightIcon className="h-5 w-5" strokeWidth={2.6} /> : <ChevronLeftIcon className="h-5 w-5" strokeWidth={2.6} />}
    </button>
  );
  const clavier = (e: KeyboardEvent) => {
    const x = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!x || mois[rang + x] === undefined) return;
    e.preventDefault();
    choisit(mois[rang + x]);
  };
  return (
    <>
      <div className="as-seg">
        <div className="as-so-mois" data-vue="mois" data-actif={actif || undefined} onKeyDown={clavier}>
              {actif && <span className="as-seg-rose" aria-hidden />}
              {fleche(-1)}
              {/* Depuis « Tous » : un premier clic revient au mois ; ensuite, il ouvre la roulette. */}
              <button type="button" className="as-so-nom" aria-haspopup={actif ? "listbox" : undefined} aria-expanded={actif ? ouvert : undefined} onClick={() => (actif ? setOuvert((o) => !o) : choisit(m))}>
                <span key={m}>{nom(m)}</span>
                {actif && <ChevronDownIcon className="h-4 w-4" data-ouvert={ouvert || undefined} strokeWidth={2.8} />}
              </button>
              {fleche(1)}
        </div>
      </div>
      <Roulette ouverte={ouvert && actif} mois={mois} m={m} nom={nom} choisit={choisit} ferme={() => setOuvert(false)} />
    </>
  );
}
