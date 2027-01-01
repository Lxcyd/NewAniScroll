import { useEffect, useRef, useState } from "react";

/**
 * LE SOMMAIRE D'UNE LONGUE PAGE : ou l'on est, et un clic pour aller ailleurs (docs/COMPOSANTS.md).
 * Le meme pour les parametres et pour « Toutes les playlists » : une colonne a gauche sur grand
 * ecran (`ColonneSommaire`), une barre de puces ailleurs (`PucesSommaire`).
 */
export type SectionSommaire = { id: string; label: string; Icon: (p: { className?: string }) => React.ReactNode };

/**
 * La section a l'ecran, et de quoi aller a une autre.
 * `trouve` : l'element d'une section. `boite` : ce qui defile, si ce n'est pas la page.
 * `cle` : a changer quand les sections disparaissent ou reviennent.
 */
export function useSommaire(ids: string[], trouve: (id: string) => HTMLElement | null, boite?: React.RefObject<HTMLElement>, cle?: unknown) {
  const [active, setActive] = useState(ids[0]);
  /* La section cliquee reste allumee jusqu'au prochain geste : trop basse, elle ne monterait pas en haut. */
  const cible = useRef<string | null>(null);
  const va = (id: string) => {
    cible.current = id;
    setActive(id);
    trouve(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  /* La derniere section dont le haut a passe un repere, juste sous la barre. Recalcule a chaque
     defilement : un IntersectionObserver ne dit que ce qui CHANGE, et en remontant de deux sections
     l'ancienne restait allumee (26/12/2026, Luc : « AniList alors que j'etais dans Compte »). */
  useEffect(() => {
    const el = boite?.current ?? document.documentElement;
    let raf = 0;
    const calcule = () => {
      raf = 0;
      if (cible.current) return;
      const la = ids.map((id) => ({ id, el: trouve(id) })).filter((s): s is { id: string; el: HTMLElement } => !!s.el);
      if (!la.length) return;
      const haut = boite ? el.getBoundingClientRect().top : 0;
      const hauts = la.map((s) => s.el.getBoundingClientRect().top - haut);
      let repere = (parseFloat(getComputedStyle(la[0].el).scrollMarginTop) || 0) + 48;
      /* Tout en bas, la derniere n'atteint pas le repere : c'est lui qui descend a sa rencontre. */
      const reste = Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop);
      const manque = hauts[hauts.length - 1] - reste - repere;
      if (manque > reste) repere += manque - reste + 2;
      let i = 0;
      while (i + 1 < la.length && hauts[i + 1] <= repere) i++;
      setActive(la[i].id);
    };
    const demande = () => {
      raf ||= requestAnimationFrame(calcule);
    };
    const libere = () => {
      cible.current = null;
    };
    const defile = boite ? el : window;
    defile.addEventListener("scroll", demande, { passive: true });
    window.addEventListener("resize", demande);
    const GESTES = ["wheel", "touchmove", "pointerdown", "keydown"];
    GESTES.forEach((g) => window.addEventListener(g, libere, { passive: true }));
    // Une section qui grandit (compte charge, liste depliee) deplace les suivantes.
    const taille = new ResizeObserver(demande);
    ids.forEach((id) => { const s = trouve(id); if (s) taille.observe(s); });
    demande();
    return () => {
      cancelAnimationFrame(raf);
      taille.disconnect();
      defile.removeEventListener("scroll", demande);
      window.removeEventListener("resize", demande);
      GESTES.forEach((g) => window.removeEventListener(g, libere));
    };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  return { active, va };
}

type Props = { sections: SectionSommaire[]; active: string; va: (id: string) => void };

/** La colonne de gauche, fixe a l'ecran. `className` : sa place (`left`, `top`, largeur) et quand elle se montre.
    Le pied de page la pousse vers le haut, collee a lui au pixel : le `transform` s'ecrit sur l'element, sans rendu React. */
export function ColonneSommaire({ sections, active, va, className, label }: Props & { className: string; label?: string }) {
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const MARGE = 16; // au-dessus du pied
    let raf = 0;
    const mesure = () => {
      raf = 0;
      const nav = navRef.current;
      if (!nav) return;
      const pied = document.querySelector("footer");
      const haut = parseFloat(getComputedStyle(nav).top) || 0;
      const trop = pied ? haut + nav.offsetHeight - (pied.getBoundingClientRect().top - MARGE) : 0;
      nav.style.transform = `translateY(-${Math.max(0, trop)}px)`;
    };
    const demande = () => {
      raf ||= requestAnimationFrame(mesure);
    };
    window.addEventListener("scroll", demande, { passive: true });
    window.addEventListener("resize", demande);
    mesure();
    return () => {
      window.removeEventListener("scroll", demande);
      window.removeEventListener("resize", demande);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <nav ref={navRef} aria-label={label} className={`fixed z-30 flex-col gap-1 overflow-y-auto ${className}`} style={{ maxHeight: "calc(100vh - 12rem)" }}>
      {sections.map(({ id, label: nom, Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={active === id || undefined}
          onClick={() => va(id)}
          className={`flex items-start gap-3 px-3 py-2 rounded-lg text-sm text-left transition-colors ${
            active === id ? "text-action" : "text-white/60 hover:text-white hover:bg-white/5"
          }`}
        >
          <Icon className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{nom}</span>
        </button>
      ))}
    </nav>
  );
}

/** Les memes en barre de puces : l'active se ramene dans la barre quand elle en sort. */
export function PucesSommaire({ sections, active, va, className, debut, barre }: Props & { className: string; debut?: React.ReactNode; barre?: React.RefObject<HTMLDivElement> }) {
  const sienne = useRef<HTMLDivElement>(null);
  const ref = barre ?? sienne;
  useEffect(() => {
    const el = ref.current;
    const puce = el?.querySelector<HTMLElement>(`[data-sec="${active}"]`);
    if (!el?.clientWidth || !puce) return;
    const b = el.getBoundingClientRect(), k = puce.getBoundingClientRect();
    // La barre seule : `scrollIntoView` arreterait le defilement de la page en route vers la section.
    el.scrollTo({ left: el.scrollLeft + k.left - b.left - (b.width - k.width) / 2, behavior: "smooth" });
  }, [active, ref]);
  return (
    <div ref={ref} className={className} data-sections="">
      {debut}
      {sections.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          data-sec={id}
          aria-current={active === id || undefined}
          onClick={() => va(id)}
          // Sur PC, `bg-action/15` ne donne rien et l'anneau vire au bleu (tailwind.config.js).
          style={active === id ? { background: "color-mix(in srgb, var(--brand-primary, #E94560) 15%, transparent)", ["--tw-ring-color" as string]: "color-mix(in srgb, var(--brand-primary, #E94560) 40%, transparent)" } : undefined}
          className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 min-h-[36px] text-[13px] font-medium ring-1 transition-colors ${
            active === id ? "bg-action/15 text-action ring-action/40" : "text-white/70 ring-white/10"
          }`}
        >
          <Icon className="h-4 w-4" />
          {label}
        </button>
      ))}
    </div>
  );
}
