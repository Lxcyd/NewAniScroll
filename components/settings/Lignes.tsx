import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CaseNombre, Curseur } from "@/components/shared/Curseur";
import Toggle from "@/components/shared/Toggle";

/**
 * TOUTES LES LIGNES DES PARAMETRES (docs/COMPOSANTS.md, 26/12/2026, Luc : « la meme logique partout »).
 * Un interrupteur et ce qui en depend sont UN bloc (`Groupe`). Eteint, ses options restent visibles,
 * grisees et bloquees : rien n'apparait, rien ne disparait.
 */
const Bloque = createContext(false);

const BOUTON = "shrink-0 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40";
export const BTN = `${BOUTON} bg-white/10 text-white ring-1 ring-white/10 hover:bg-white/15`;
export const BTN_PLEIN = `${BOUTON} bg-action text-white hover:brightness-110`;
export const BTN_ROUGE = `${BOUTON} text-red-300 ring-1 ring-red-400/30 hover:bg-red-500/10`;

export function Section({ id, titre, desc, children }: { id: string; titre: string; desc?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 py-9 max-xl:scroll-mt-16">
      <h2 className="text-xl font-semibold">{titre}</h2>
      {desc && <p className="mt-1 text-sm text-white/60">{desc}</p>}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/** Le cadre d'un lot de lignes, avec un petit titre s'il y en a plusieurs dans la section. */
export function Carte({ titre, rouge, children }: { titre?: string; rouge?: boolean; children: ReactNode }) {
  return (
    <div>
      {titre && <h3 className={`mb-2 px-1 text-[13px] font-semibold ${rouge ? "text-red-300/80" : "text-white/55"}`}>{titre}</h3>}
      <div className={`divide-y divide-white/[0.06] rounded-xl bg-white/5 px-4 ring-1 ${rouge ? "ring-red-400/25" : "ring-white/10"}`}>{children}</div>
    </div>
  );
}

function Texte({ titre, desc }: { titre: string; desc?: ReactNode }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="text-sm font-medium">{titre}</div>
      {desc && <div className="mt-0.5 text-xs leading-snug text-white/50">{desc}</div>}
    </div>
  );
}

/** Titre, phrase, et a droite un bouton ou un choix. `large` : le controle passe dessous sur telephone. */
export function Ligne({ titre, desc, large, children }: { titre: string; desc?: ReactNode; large?: boolean; children?: ReactNode }) {
  return (
    <div className={`flex min-h-[52px] items-center gap-x-4 gap-y-2.5 py-3 ${large ? "max-sm:flex-col max-sm:items-stretch" : ""}`}>
      <Texte titre={titre} desc={desc} />
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}

/** Un interrupteur et ses options. */
export function Groupe({ children, ...bascule }: Parameters<typeof Toggle>[0] & { children?: ReactNode }) {
  const bloque = !bascule.checked || !!bascule.disabled;
  return (
    <div data-groupe={bloque ? "eteint" : "allume"}>
      <Toggle {...bascule} />
      {children && (
        <Bloque.Provider value={bloque}>
          <div {...(bloque ? { inert: "" } : {})} aria-disabled={bloque} className={`mb-3 border-l-2 pl-4 transition-[opacity,border-color] duration-200 ${bloque ? "border-white/10 opacity-40" : "border-action"}`}>
            {children}
          </div>
        </Bloque.Provider>
      )}
    </div>
  );
}

/** Un choix parmi deux ou trois. */
export function Choix<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  const bloque = useContext(Bloque) || !!disabled;
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg bg-white/5 p-1 ring-1 ring-white/10 max-sm:w-full">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={bloque}
          onClick={() => onChange(o.value)}
          className={`min-w-[72px] flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${o.value === value ? "bg-action text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Le curseur des filtres du profil : un rail long, et la valeur dans une case a taper. */
export function LigneCurseur({
  titre, desc, value, min, max, step, unite, bornes, rail, zero, decimales, onChange,
}: {
  titre: string;
  desc?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unite: string;
  /** Ce que la case accepte, si c'est plus que le rail. */
  bornes?: [number, number];
  /** Quand le rail ne porte pas la valeur telle quelle (un cran « toujours » au bout). */
  rail?: { value: number; onChange: (v: number) => void };
  /** Ce que montre la case a 0. */
  zero?: string;
  decimales?: number;
  onChange: (v: number) => void;
}) {
  const bloque = useContext(Bloque);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3" data-ligne-curseur="">
      <div className="sm:col-span-2"><Texte titre={titre} desc={desc} /></div>
      {/* Telephone : la case a droite du titre, le rail sur toute la largeur. */}
      <Curseur min={min} max={max} step={step} value={rail?.value ?? value} onChange={rail?.onChange ?? onChange} disabled={bloque} label={titre} texte={`${zero && value === 0 ? zero : value} ${unite}`} className="max-sm:order-last max-sm:col-span-2" />
      <div className="flex items-center gap-2">
        <CaseNombre value={value} bounds={bornes ?? [min, max]} zero={zero} decimales={decimales} disabled={bloque} label={titre} onCommit={onChange} className="h-9 w-14 px-2 text-[14px] max-lg:h-11 max-lg:w-16" />
        <span className="shrink-0 text-sm sm:w-[56px] text-white/60">{unite}</span>
      </div>
    </div>
  );
}

/** Une fenetre ouverte depuis les parametres : au milieu du site, meme depuis le panneau de droite. */
export function Fenetres({ children }: { children: ReactNode }) {
  const id = useId();
  const [la, setLa] = useState(false);
  useEffect(() => setLa(true), []);
  return la ? createPortal(<div data-fenetres="">{children}</div>, document.body, id) : null;
}
