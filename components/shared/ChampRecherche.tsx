import { forwardRef, useRef } from "react";
import { useTranslation } from "react-i18next";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";

type Props = { value: string; onChange: (v: string) => void; label: string; placeholder?: string; className?: string };

/** LA PETITE BARRE DE RECHERCHE d'une page (docs/COMPOSANTS.md) : playlists et sorties. Elle filtre en tapant, la croix efface. */
const ChampRecherche = forwardRef<HTMLInputElement, Props>(function ChampRecherche({ value, onChange, label, placeholder = label, className = "" }, ref) {
  const { t } = useTranslation();
  const boite = useRef<HTMLDivElement>(null);
  return (
    <div ref={boite} className={`as-pl-cherche ${className}`} role="search">
      <MagnifyingGlassIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
      <input ref={ref} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} autoComplete="off" spellCheck={false} enterKeyHint="search" />
      {value && (
        <button type="button" aria-label={t("playlists.effacer")} onClick={() => (onChange(""), boite.current?.querySelector("input")?.focus())}>
          <XMarkIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
        </button>
      )}
    </div>
  );
});
export default ChampRecherche;
