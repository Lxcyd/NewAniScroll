import { useRef } from "react";

/**
 * Noter de 0,5 a 10 en glissant le doigt sur les etoiles. Le PC a deux zones de
 * 12 px par etoile ; au doigt c'est la rangee entiere qui repond, par demi-point
 * (comme AniList, POINT_10_DECIMAL). Clavier : fleches, un demi-point.
 */
type Props = { value: number; onChange: (v: number) => void; label: string; valueText?: string };

const STAR = "M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z";

export default function StarSlider({ value, onChange, label, valueText }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const at = (x: number) => {
    const r = row.current!.getBoundingClientRect();
    const v = Math.ceil(((x - r.left) / r.width) * 20) / 2;
    onChange(Math.max(0.5, Math.min(10, v)));
  };
  return (
    <div
      ref={row}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={10}
      aria-valuenow={value}
      aria-valuetext={valueText}
      data-no-sheet-drag=""
      className="flex touch-none select-none py-2.5 outline-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e.clientX);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && at(e.clientX)}
      onKeyDown={(e) => {
        const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.5 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.5 : 0;
        if (!d) return;
        e.preventDefault();
        onChange(Math.max(0.5, Math.min(10, value + d)));
      }}
    >
      {Array.from({ length: 10 }, (_, i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative aspect-square min-w-0 flex-1 p-[2px]">
            <svg viewBox="0 0 24 24" className="h-full w-full text-white/20" fill="currentColor" aria-hidden>
              <path d={STAR} />
            </svg>
            {fill > 0 && (
              <svg viewBox="0 0 24 24" className="absolute inset-[2px] h-[calc(100%-4px)] w-[calc(100%-4px)] text-action" fill="currentColor" aria-hidden style={{ clipPath: `inset(0 ${(1 - fill) * 100}% 0 0)` }}>
                <path d={STAR} />
              </svg>
            )}
          </span>
        );
      })}
    </div>
  );
}
