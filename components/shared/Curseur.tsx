import { useEffect, useState } from "react";

/**
 * LES CURSEURS DU SITE (docs/COMPOSANTS.md) : une poignée (`Curseur`), deux (`Plage`), et la
 * case à taper. Aucun `<input type="range">` ailleurs (tools/checks/check-composants.mjs).
 */

const RAIL = "absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/[0.14]";
const PLEIN = "absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-action";

/** Rail fin, remplissage d'accent, une poignée, et le rail entier cliquable (le « Flou » du
    studio, 25/10/2026). `className` : sa largeur et ses marges, « w-32 » dans une ligne. */
export function Curseur({
  min,
  max,
  value,
  zeroLabel,
  step = 1,
  onChange,
  onReset,
  label,
  texte,
  disabled,
  id,
  className = "mt-2.5 w-full",
}: {
  min: number;
  max: number;
  value: number;
  zeroLabel?: string;
  step?: number;
  onChange: (v: number) => void;
  /** Double-clic : la valeur d'origine. */
  onReset?: () => void;
  label: string;
  /** La valeur dite aux lecteurs d'écran (« 80 % »). */
  texte?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  /* La case peut dépasser le rail (« 2500 ») : le rail reste alors plein. */
  const shown = Math.min(max, Math.max(min, value));
  return (
    <span className={`as-range relative block h-4 min-w-0 ${disabled ? "opacity-45" : ""} ${className}`}>
      <span className={RAIL} />
      <span className={`${PLEIN} left-0`} style={{ width: `${((shown - min) / (max - min)) * 100}%` }} />
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={shown}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={onReset}
        // `.as-range` coupe les clics sur le rail, pour la plage a deux poignees.
        style={{ pointerEvents: disabled ? "none" : "auto" }}
        aria-label={label}
        aria-valuetext={texte ?? (value === 0 && zeroLabel ? zeroLabel : String(value))}
      />
    </span>
  );
}

/** Deux poignées, bornes comprises. Elles ne se croisent pas. */
export function Plage({ min, max, step, from, to, onChange }: { min: number; max: number; step: number; from: number; to: number; onChange: (from: number, to: number) => void }) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  return (
    <span className="as-range relative h-4 flex-1">
      <span className={RAIL} />
      <span className={PLEIN} style={{ left: `${pct(from)}%`, right: `${100 - pct(to)}%` }} />
      <input type="range" min={min} max={max} step={step} value={from} onChange={(e) => onChange(Math.min(Number(e.target.value), to), to)} />
      <input type="range" min={min} max={max} step={step} value={to} onChange={(e) => onChange(from, Math.max(Number(e.target.value), from))} />
    </span>
  );
}

/**
 * La valeur d'un curseur, TAPÉE (03/11/2026, Luc : « un slider avec une input
 * box »). Elle suit le curseur ; ce qu'on tape s'applique à Entrée ou en
 * quittant la case, ramené dans ses bornes. Une saisie vide ou invalide
 * revient à la valeur d'avant.
 */
export function CaseNombre({
  value,
  bounds,
  label,
  onCommit,
  zero,
  className = "w-16 px-1.5 py-0.5 text-[12px]",
}: {
  /** Ce que montre la case quand la valeur est 0 (« ∞ »). */
  zero?: string;
  className?: string;
  value: number;
  bounds: [number, number];
  label: string;
  onCommit: (v: number) => void;
}) {
  const dit = zero && value === 0 ? "" : String(value);
  const [text, setText] = useState(dit);
  useEffect(() => setText(dit), [dit]);
  const commit = () => {
    const n = Math.round(Number(text));
    if (!text.trim() || !Number.isFinite(n)) return setText(dit);
    const v = Math.min(bounds[1], Math.max(bounds[0], n));
    setText(String(v));
    if (v !== value) onCommit(v);
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      placeholder={zero}
      aria-label={label}
      onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      className={`${className} shrink-0 rounded-md border border-white/10 bg-white/[0.07] text-right font-karla font-bold placeholder:text-white text-white outline-none transition-colors focus:border-action`}
    />
  );
}
