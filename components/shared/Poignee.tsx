import type { KeyboardEvent, PointerEvent } from "react";

/** Les six points qu'on tire pour classer une ligne (lib/hooks/useTri). `onMonte` : aux fleches du clavier. */
export default function Poignee({ label, onPointerDown, onMonte }: { label: string; onPointerDown: (e: PointerEvent) => void; onMonte?: (d: -1 | 1) => void }) {
  const clavier = onMonte && {
    role: "button",
    tabIndex: 0,
    "aria-label": label,
    onKeyDown: (e: KeyboardEvent) => {
      const d = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      onMonte(d);
    },
  };
  return (
    <span className="as-lm-grip" data-no-sheet-drag="" data-poignee="" title={label} onPointerDown={onPointerDown} {...clavier}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        {[6, 12, 18].map((y) => (
          <g key={y}><circle cx="9" cy={y} r="1.5" /><circle cx="15" cy={y} r="1.5" /></g>
        ))}
      </svg>
    </span>
  );
}
