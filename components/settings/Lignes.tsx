import CaseRose from "@/components/shared/CaseRose";
import TitreAide from "@/components/shared/TitreAide";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { CaseNombre, Curseur } from "@/components/shared/Curseur";
import Toggle from "@/components/shared/Toggle";

/**
 * TOUTES LES LIGNES DES PARAMETRES (docs/COMPOSANTS.md, 26/12/2026, Luc : « la meme logique partout »).
 * Un interrupteur et ce qui en depend sont UN bloc (`Groupe`). Eteint, ses options restent visibles,
 * grisees et bloquees : rien n'apparait, rien ne disparait.
 */
const Bloque = createContext(false);
/** Dans un `Groupe` : une option, pas un reglage. Son texte est plus petit. */
const Option = createContext(false);

export { Fenetres } from "./Fenetres";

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
export function Carte({ titre, aide, rouge, children }: { titre?: string; aide?: ReactNode; rouge?: boolean; children: ReactNode }) {
  return (
    <div>
      {titre && <h3 className={`mb-2 px-1 text-[13px] font-semibold ${rouge ? "text-red-300/80" : "text-white/55"}`}><TitreAide titre={titre} aide={aide} /></h3>}
      <div className={`divide-y divide-white/[0.06] rounded-xl bg-white/5 px-4 ring-1 ${rouge ? "ring-red-400/25" : "ring-white/10"}`}>{children}</div>
    </div>
  );
}

function Texte({ titre, desc, aide, large }: { titre: string; desc?: ReactNode; aide?: ReactNode; large?: boolean }) {
  const option = useContext(Option);
  return (
    <div className={large ? "min-w-0 flex-[1_1_190px]" : "min-w-0 flex-1"}>
      <div className={option ? "text-[13px] text-white/65" : "text-sm font-medium"}><TitreAide titre={titre} aide={aide} /></div>
      {desc && <div className="mt-0.5 text-xs leading-snug text-white/50">{desc}</div>}
    </div>
  );
}

/** Titre, phrase, et a droite un bouton ou un choix. `large` : le choix passe dessous des que la
    place manque, sur telephone comme dans le panneau de droite. */
export function Ligne({ titre, desc, aide, large, children }: { titre: string; desc?: ReactNode; aide?: ReactNode; large?: boolean; children?: ReactNode }) {
  return (
    <div className="as-ligne">
      <div className={`flex min-h-[52px] items-center gap-x-4 gap-y-2.5 py-3 ${large ? "flex-wrap" : ""}`}>
        <Texte titre={titre} desc={desc} aide={aide} large={large} />
        {children && <div className={`flex items-center gap-2 ${large ? "as-ligne-choix min-w-0 max-w-full" : "shrink-0"}`}>{children}</div>}
      </div>
    </div>
  );
}

/** Un interrupteur et ses options, dans la meme case, sans trait ni retrait (26/12/2026, Luc). */
export function Groupe({ children, ...bascule }: Parameters<typeof Toggle>[0] & { children?: ReactNode }) {
  const bloque = !bascule.checked || !!bascule.disabled;
  return (
    <div data-groupe={bloque ? "eteint" : "allume"}>
      <Toggle {...bascule} />
      {children && (
        <Bloque.Provider value={bloque}>
          <div {...(bloque ? { inert: "" } : {})} aria-disabled={bloque} className={`-mt-1 pb-1 transition-opacity duration-200 ${bloque ? "opacity-40" : ""}`}>
            <Option.Provider value>{children}</Option.Provider>
          </div>
        </Bloque.Provider>
      )}
    </div>
  );
}

/** Un choix parmi deux ou trois. Cases egales, et la meme largeur pour TOUS les choix (`.as-choix`,
    26/12/2026, Luc) : un mot doit tenir dans 114 px, a trois dans 69. */
export function Choix<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  const bloque = useContext(Bloque) || !!disabled;
  return (
    <div role="radiogroup" aria-label={label} className="as-choix isolate grid max-w-full auto-cols-fr grid-flow-col gap-1 rounded-lg bg-white/5 p-1 ring-1 ring-white/10">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={bloque}
          onClick={() => onChange(o.value)}
          className={`relative whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${o.value === value ? "text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}
        >
          {o.value === value && <CaseRose />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Texte, rail et case sur UNE ligne ; l'unite est DANS la case, dont le bord droit tombe sous celui de
    l'interrupteur (26/12/2026, Luc). Trop etroit : le rail passe dessous (`.as-ligne-curseur`). */
export function LigneCurseur({
  titre, desc, aide, value, min, max, step, unite, bornes, rail, zero, decimales, disabled, onChange,
}: {
  titre: string;
  desc?: string;
  aide?: ReactNode;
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
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const bloque = useContext(Bloque) || !!disabled;
  return (
    <div className={`as-ligne transition-opacity ${disabled ? "opacity-40" : ""}`} data-ligne-curseur="">
      <div className="as-ligne-curseur">
        <Texte titre={titre} desc={desc} aide={aide} />
        <Curseur min={min} max={max} step={step} value={rail?.value ?? value} onChange={rail?.onChange ?? onChange} disabled={bloque} label={titre} texte={`${zero && value === 0 ? zero : value} ${unite}`} className="as-ligne-rail" />
        <CaseNombre value={value} bounds={bornes ?? [min, max]} zero={zero} decimales={decimales} disabled={bloque} label={titre} unite={unite} onCommit={onChange} className="h-9 w-[100px] px-2 text-[14px] max-lg:h-11" />
      </div>
    </div>
  );
}

/** Une liste repliee : titre, resume, et une fleche pour tout voir. */
export function Deroulant({ titre, resume, children }: { titre: string; resume?: ReactNode; children: ReactNode }) {
  const id = useId();
  const [ouvert, setOuvert] = useState(false);
  return (
    <div data-deroulant={ouvert ? "ouvert" : "ferme"}>
      <button type="button" aria-expanded={ouvert} aria-controls={id} onClick={() => setOuvert((o) => !o)} className="flex min-h-[52px] w-full items-center gap-3 py-3 text-left">
        <Texte titre={titre} desc={resume} />
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`h-5 w-5 shrink-0 text-white/60 transition-transform duration-200 ${ouvert ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {/* 0fr -> 1fr : la hauteur suit le contenu sans le mesurer. */}
      <div id={id} {...(ouvert ? {} : { inert: "" })} className={`grid transition-[grid-template-rows] duration-200 ${ouvert ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
