import { useEffect, useState } from "react";

/** Le curseur et la case a taper, communs aux widgets du profil et aux reglages. */

/**
 * Le curseur à UNE poignée (« Titres par ligne », 25/10/2026). Même rail, même
 * pouce et même pastille de valeur que la plage à deux poignées (`.as-range`) :
 * un seul `<input type="range">` dans la même boîte.
 */
export function Curseur({
  min,
  max,
  value,
  zeroLabel,
  step = 1,
  onChange,
  label,
}: {
  min: number;
  max: number;
  value: number;
  zeroLabel?: string;
  step?: number;
  input?: [number, number];
  onChange: (v: number) => void;
  label: string;
}) {
  /* La case peut dépasser le rail (« 2500 ») : le rail reste alors plein. */
  const shown = Math.min(max, Math.max(min, value));
  /* LE CURSEUR DU « FLOU » DU STUDIO, À L'IDENTIQUE (25/10/2026, Luc) : rail
     fin, remplissage d'accent, une poignée, et le rail entier cliquable
     (`pointerEvents: auto` en ligne, `.as-range` coupant les clics sinon). La
     valeur s'affiche dans la pastille à droite du titre (cf. plus bas). */
  return (
    <span className="as-range relative mt-2.5 block h-4 w-full min-w-0">
      <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/[0.14]" />
      <span
        className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-action"
        style={{ width: `${((shown - min) / (max - min)) * 100}%` }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={shown}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ pointerEvents: "auto" }}
        aria-label={label}
        aria-valuetext={value === 0 && zeroLabel ? zeroLabel : String(value)}
      />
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
