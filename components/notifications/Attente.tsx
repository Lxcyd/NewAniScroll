import { createPortal } from "react-dom";

/**
 * LE MENU AVANT SON CODE (25/12/2026, Luc : jamais « un panel noir vide »). Reseau lent, page encore en
 * route : des cartes grises, a la taille des vraies, qui les remplacent sans que rien ne bouge.
 * Dans le premier code du site : ne rien importer de lourd ici.
 */
/** Ce qu'il leur reste a glisser, en px : les vraies reprennent de la. `null` = pas de cartes grises. */
export function resteAGlisser(): number | null {
  const el = document.querySelector("[data-attente-panneau]");
  if (!el) return null;
  const m = new DOMMatrix(getComputedStyle(el).transform);
  return Math.round(m.m41 || m.m42);
}

const Cartes = ({ titre }: { titre: string }) => (
  <div data-attente="" aria-busy="true" className="font-karla">
    <h2 className="flex min-h-[44px] items-center font-outfit text-[28px] font-bold leading-tight">{titre}</h2>
    <div className="mt-[90px] space-y-2.5">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="as-attente flex h-[144px] gap-3.5 rounded-2xl bg-white/[0.05] p-3" style={{ animationDelay: `${i * 90}ms` }}>
          <span className="h-[120px] w-[84px] shrink-0 rounded-[10px] bg-white/[0.07]" />
          <span className="flex flex-1 flex-col gap-2.5 pt-1">
            <span className="h-3 w-1/3 rounded-full bg-white/[0.07]" />
            <span className="h-4 w-4/5 rounded-full bg-white/[0.09]" />
            <span className="h-3 w-3/5 rounded-full bg-white/[0.07]" />
          </span>
        </div>
      ))}
    </div>
  </div>
);

export const AttentePC = ({ titre }: { titre: string }) => createPortal(
  <aside className="as-panneau as-panneau-arrive text-white" data-attente-panneau="">
    <div className="as-panneau-boite">
      <div className="px-4 pt-4">
        <Cartes titre={titre} />
      </div>
    </div>
  </aside>,
  document.body,
);

export const AttenteDoigt = ({ titre, onClose }: { titre: string; onClose: () => void }) => createPortal(
  <div className="as-sheet-root" data-open="" style={{ zIndex: 10004 }}>
    <div className="as-sheet-veil" style={{ opacity: 1 }} onClick={onClose} />
    <div className="as-sheet as-sheet-fill as-sheet-arrive" data-attente-panneau="">
      <span className="as-sheet-handle" aria-hidden />
      <div className="overflow-hidden px-4 pt-[13px]">
        <Cartes titre={titre} />
      </div>
    </div>
  </div>,
  document.body,
);
