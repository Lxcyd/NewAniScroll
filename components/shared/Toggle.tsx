import TitreAide from "@/components/shared/TitreAide";
import type { ReactNode } from "react";

/** L'interrupteur du site : titre, phrase, bascule (docs/COMPOSANTS.md). `disabled` le grise sans changer
    ce qu'il montre. */
export default function Toggle({
  checked,
  onChange,
  label,
  desc,
  aide,
  disabled = false,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  desc?: string;
  /** Le petit « i » (components/settings/Aide). */
  aide?: ReactNode;
  disabled?: boolean;
  /** Ancre `?focus=<id>` : la page y defile et la met en evidence. */
  id?: string;
}) {
  return (
    <div
      id={id ? `setting-${id}` : undefined}
      className={`flex min-h-[52px] items-center justify-between gap-4 py-3 ${
        disabled ? "opacity-40" : ""
      }`}
    >
      <div className="min-w-0">
        <div className="text-sm font-medium"><TitreAide titre={label} aide={aide} /></div>
        {desc && <div className="text-white/50 text-xs mt-0.5">{desc}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${
          checked ? "bg-action" : "bg-white/15"
        } ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}
