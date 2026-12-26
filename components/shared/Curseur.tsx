import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * LES CURSEURS DU SITE (docs/COMPOSANTS.md) : une poignée (`Curseur`), deux (`Plage`), et la
 * case à taper. Aucun `<input type="range">` ailleurs (tools/checks/check-composants.mjs).
 */

/* `--p` : la taille de la poignée (globals.css). Le remplissage s'arrête en son centre. */
const place = (f: number) => `calc(var(--p) / 2 + (100% - var(--p)) * ${f})`;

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
      <span className="as-range-rail" />
      <span className="as-range-plein" style={{ width: place((shown - min) / (max - min)) }} />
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
export function Plage({ min, max, step, from, to, label, onChange }: { min: number; max: number; step: number; from: number; to: number; label?: string; onChange: (from: number, to: number) => void }) {
  const f = (v: number) => (v - min) / (max - min || 1);
  /* Un clic sur le rail amène la poignée la plus proche. */
  const vise = (e: React.MouseEvent<HTMLElement>) => {
    if (!e.currentTarget.dataset.rail) return;
    const r = e.currentTarget.getBoundingClientRect();
    const p = parseFloat(getComputedStyle(e.currentTarget).getPropertyValue("--p")) || 13;
    const g = Math.min(1, Math.max(0, (e.clientX - r.left - p / 2) / (r.width - p)));
    const v = Math.min(max, min + Math.round((g * (max - min)) / step) * step);
    if (v > (from + to) / 2) onChange(from, Math.max(v, from));
    else onChange(Math.min(v, to), to);
  };
  return (
    <span
      className="as-range relative h-4 min-w-0 flex-1 cursor-pointer"
      // Un glissé de poignée relâché sur le rail finit aussi en clic ici : on l'écarte.
      onPointerDown={(e) => { e.currentTarget.dataset.rail = e.target instanceof HTMLInputElement ? "" : "1"; }}
      onClick={vise}
    >
      <span className="as-range-rail" />
      <span className="as-range-plein" style={{ left: place(f(from)), right: place(1 - f(to)) }} />
      <input type="range" min={min} max={max} step={step} value={from} aria-label={label && `${label} min`} onChange={(e) => onChange(Math.min(Number(e.target.value), to), to)} />
      <input type="range" min={min} max={max} step={step} value={to} aria-label={label && `${label} max`} onChange={(e) => onChange(from, Math.max(Number(e.target.value), from))} />
    </span>
  );
}

/**
 * La valeur d'un curseur, TAPÉE (03/11/2026, Luc : « un slider avec une input
 * box »). Elle suit le curseur ; ce qu'on tape s'applique à Entrée ou en
 * quittant la case, ramené dans ses bornes. Une saisie vide ou invalide
 * revient à la valeur d'avant. `decimales` : « 0,5 ».
 */
export function CaseNombre({
  value,
  bounds,
  label,
  onCommit,
  zero,
  decimales = 0,
  disabled,
  unite,
  className = "w-16 px-1.5 py-0.5 text-[12px]",
}: {
  /** Ce que montre la case quand la valeur est 0 (« ∞ »). */
  zero?: string;
  /** Ecrite dans la case, apres le nombre (« 30 jours »). */
  unite?: string;
  className?: string;
  decimales?: number;
  disabled?: boolean;
  value: number;
  bounds: [number, number];
  label: string;
  onCommit: (v: number) => void;
}) {
  const { i18n } = useTranslation();
  const dit = zero && value === 0 ? "" : decimales ? value.toFixed(decimales).replace(".", i18n.language?.startsWith("fr") ? "," : ".") : String(value);
  const [text, setText] = useState(dit);
  useEffect(() => setText(dit), [dit]);
  const commit = () => {
    const n = Number(Number(text.replace(",", ".")).toFixed(decimales));
    if (!text.trim() || !Number.isFinite(n)) return setText(dit);
    const v = Math.min(bounds[1], Math.max(bounds[0], n));
    if (v !== value) onCommit(v);
    else setText(dit);
  };
  const cadre = `${className} shrink-0 rounded-md border border-white/10 bg-white/[0.07] font-karla font-bold text-white transition-colors`;
  const champ = (
    <input
      type="text"
      inputMode={decimales ? "decimal" : "numeric"}
      disabled={disabled}
      value={text}
      placeholder={zero}
      aria-label={label}
      onChange={(e) => setText(e.target.value.replace(decimales ? /[^0-9.,]/g : /[^0-9]/g, "").slice(0, 5))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      className={unite ? "h-full w-0 min-w-0 flex-1 bg-transparent text-right outline-none placeholder:text-white" : `${cadre} text-right outline-none placeholder:text-white focus:border-action`}
    />
  );
  if (!unite) return champ;
  return (
    <label data-case="" className={`${cadre} flex cursor-text items-center gap-1 focus-within:border-action`}>
      {champ}
      <span aria-hidden="true" className="shrink-0 text-[13px] font-medium text-white/60">{unite}</span>
    </label>
  );
}
