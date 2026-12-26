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

function Texte({ titre, desc, large }: { titre: string; desc?: ReactNode; large?: boolean }) {
  return (
    <div className={large ? "min-w-0 flex-[1_1_190px]" : "min-w-0 flex-1"}>
      <div className="text-sm font-medium">{titre}</div>
      {desc && <div className="mt-0.5 text-xs leading-snug text-white/50">{desc}</div>}
    </div>
  );
}

/** Titre, phrase, et a droite un bouton ou un choix. `large` : le choix passe dessous des que la
    place manque, sur telephone comme dans le panneau de droite. */
export function Ligne({ titre, desc, large, children }: { titre: string; desc?: ReactNode; large?: boolean; children?: ReactNode }) {
  return (
    <div className={`flex min-h-[52px] items-center gap-x-4 gap-y-2.5 py-3 ${large ? "flex-wrap" : ""}`}>
      <Texte titre={titre} desc={desc} large={large} />
      {children && <div className={`flex items-center gap-2 ${large ? "min-w-0 max-w-full max-sm:w-full" : "shrink-0"}`}>{children}</div>}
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
            {children}
          </div>
        </Bloque.Provider>
      )}
    </div>
  );
}

/** Un choix parmi deux ou trois. `flex-auto`, pas `flex-1` : a parts egales, le mot le plus long sortait
    de sa case (« Pas encore vus », 26/12/2026). */
export function Choix<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  const bloque = useContext(Bloque) || !!disabled;
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full gap-1 rounded-lg bg-white/5 p-1 ring-1 ring-white/10 max-sm:w-full">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={bloque}
          onClick={() => onChange(o.value)}
          className={`min-w-[64px] flex-auto whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${o.value === value ? "bg-action text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Le curseur des filtres du profil : un rail long, et la valeur dans une case a taper. */
export function LigneCurseur({
  titre, desc, value, min, max, step, unite, bornes, rail, zero, decimales, disabled, onChange,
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
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const bloque = useContext(Bloque) || !!disabled;
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 transition-opacity ${disabled ? "opacity-40" : ""}`} data-ligne-curseur="">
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

/** Une fenetre ouverte depuis les parametres : au milieu du site, meme depuis le panneau de droite. */
export function Fenetres({ children }: { children: ReactNode }) {
  const id = useId();
  const [la, setLa] = useState(false);
  useEffect(() => setLa(true), []);
  return la ? createPortal(<div data-fenetres="">{children}</div>, document.body, id) : null;
}
