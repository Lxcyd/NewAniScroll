import { useEffect, useLayoutEffect, useState } from "react";

/**
 * LE BOUTON DE DENSITE (docs/COMPOSANTS.md) : combien d'images par rangee. Un bouton, trois crans ; l'icone montre la
 * grille affichee MAINTENANT et tourne en changeant. Ne au studio du profil (Image, Badges), le meme pour les
 * playlists et les sorties (Luc, 01/01/2027).
 */
export type Densite = 1 | 2 | 3;

/** L'icone d'une densite : la grille qu'elle produit, en d x d carres. */
export function DensiteIcon({ d, className }: { d: Densite; className?: string }) {
  const gap = 1.6;
  const c = (16 - gap * (d - 1)) / d;
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden>
      {Array.from({ length: d * d }, (_, i) => (
        <rect key={i} x={(i % d) * (c + gap)} y={Math.floor(i / d) * (c + gap)} width={c} height={c} rx={d === 1 ? 2.5 : 1.2} />
      ))}
    </svg>
  );
}

/** `max` : le dernier cran (2 quand trois par rangee ne se liraient plus). */
export default function BoutonDensite({ d, onChange, label, max = 3, tabIndex, className = "h-[2.35rem] w-[2.35rem]" }: { d: Densite; onChange: (d: Densite) => void; label: string; max?: Densite; tabIndex?: number; className?: string }) {
  return (
    <button
      type="button"
      data-densite-bouton={d}
      tabIndex={tabIndex}
      onClick={() => onChange((d >= max ? 1 : d + 1) as Densite)}
      title={label}
      aria-label={label}
      className={`group grid shrink-0 place-items-center rounded-xl bg-white/[0.04] text-white/60 ring-1 ring-white/[0.06] transition-colors hover:bg-white/[0.08] hover:text-white ${className}`}
    >
      {/* Ce qui bouge au clic est DEDANS : un bouton qui retrecit sous le pointeur perd le clic relache sur son bord. */}
      <span className="grid place-items-center transition-transform duration-150 group-active:scale-90">
        <span className="grid place-items-center transition-transform duration-300 ease-[cubic-bezier(.3,.7,.2,1)]" style={{ transform: `rotate(${(d - 1) * 90}deg)` }}>
          <DensiteIcon d={d} className="h-4 w-4" />
        </span>
      </span>
    </button>
  );
}

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;
/** Lue une fois par onglet : en revenant sur la page, la grille est la bonne des le premier rendu. */
const lues = new Map<string, Densite>();

/** La densite d'une page, retenue sur CET appareil (`aniscroll:ici:` ne part pas au compte : un telephone n'a pas la
    place d'un ordinateur). `null` : rien de choisi, la feuille de style decide. */
export function useDensite(page: string): [Densite | null, (d: Densite) => void] {
  const cle = `aniscroll:ici:densite:${page}`;
  const [d, setD] = useState<Densite | null>(lues.get(page) ?? null);
  useAvantPeinture(() => {
    try {
      const v = Number(localStorage.getItem(cle));
      if (v === 1 || v === 2 || v === 3) lues.set(page, v), setD(v);
    } catch {
      /* stockage refuse : le defaut */
    }
  }, [cle, page]);
  return [
    d,
    (v) => {
      lues.set(page, v);
      setD(v);
      try {
        localStorage.setItem(cle, String(v));
      } catch {
        /* stockage refuse : rien a retenir */
      }
    },
  ];
}
