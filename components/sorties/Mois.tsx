import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import Roulette, { LES_MOIS } from "./Roulette";

type Props = {
  /** Les mois ou rien n'est annonce : on y va aussi, un peu plus pales dans la roulette. */
  vides: number[];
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
export default function Mois({ vides, m, actif, nom, choisit }: Props) {
  const { t } = useTranslation();
  const [ouvert, setOuvert] = useState(false);
  const bloc = useRef<HTMLDivElement>(null);
  /** Le mois ecrit : celui qui passe au milieu de la roulette pendant qu'elle tourne. `sens` : d'ou il arrive. */
  const [vu, setVu] = useState({ x: m, sens: 0 });
  const passe = (x: number) => setVu((v) => (v.x === x ? v : { x, sens: Math.sign(x - v.x) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => passe(m), [m]);

  useEffect(() => {
    if (!actif) return setOuvert(false);
    if (!ouvert) return;
    const echap = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOuvert(false);
    // Elle couvre les bannieres : toucher a cote la referme.
    const dehors = (e: PointerEvent) => !bloc.current?.parentElement?.contains(e.target as Node) && setOuvert(false);
    window.addEventListener("keydown", echap);
    window.addEventListener("pointerdown", dehors);
    return () => {
      window.removeEventListener("keydown", echap);
      window.removeEventListener("pointerdown", dehors);
    };
  }, [ouvert, actif]);

  const fleche = (d: 1 | -1) => (
    <button type="button" data-pas={d} disabled={!LES_MOIS.includes(m + d)} aria-label={t(d > 0 ? "sorties.apres" : "sorties.avant")} onClick={() => choisit(m + d)}>
      {d > 0 ? <ChevronRightIcon className="h-5 w-5" strokeWidth={2.6} /> : <ChevronLeftIcon className="h-5 w-5" strokeWidth={2.6} />}
    </button>
  );
  const clavier = (e: KeyboardEvent) => {
    const x = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!x || !LES_MOIS.includes(m + x)) return;
    e.preventDefault();
    choisit(m + x);
  };
  return (
    <>
      <div ref={bloc} className="as-seg">
        <div className="as-so-mois" data-vue="mois" data-actif={actif || undefined} onKeyDown={clavier}>
              {actif && <span className="as-seg-rose" aria-hidden />}
              {fleche(-1)}
              {/* Depuis « Tous » : un premier clic revient au mois ; ensuite, il ouvre la roulette. */}
              <button type="button" className="as-so-nom" aria-haspopup={actif ? "listbox" : undefined} aria-expanded={actif ? ouvert : undefined} onClick={() => (actif ? setOuvert((o) => !o) : choisit(m))}>
                <span key={vu.x} style={{ "--sens": vu.sens } as CSSProperties}>{nom(vu.x)}</span>
                {actif && <ChevronDownIcon className="h-4 w-4" data-ouvert={ouvert || undefined} strokeWidth={2.8} />}
              </button>
              {fleche(1)}
        </div>
      </div>
      <Roulette ouverte={ouvert && actif} vides={vides} m={m} nom={nom} choisit={choisit} passe={passe} ferme={() => setOuvert(false)} />
    </>
  );
}
