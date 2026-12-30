import type { ReactNode } from "react";

/** LA roue du lecteur, une seule dans toute la page de lecture. */
export function Roue() {
  return (
    <div
      className="animate-spin rounded-full"
      style={{ width: 44, height: 44, border: "3px solid rgba(255,255,255,0.18)", borderTopColor: "#E94560" }}
    />
  );
}

/**
 * Le cadre du lecteur quand il n'y a pas (encore) de video : noir, coins ronds, et la roue
 * ou un message. Tout ecran d'attente ou d'erreur du lecteur passe par lui.
 */
export default function Attente({ children, dessus }: { children?: ReactNode; dessus?: ReactNode }) {
  return (
    <div
      className="relative grid aspect-video h-full w-full place-items-center overflow-hidden bg-black font-karla text-white/60"
      style={{ borderRadius: "var(--video-border-radius, 12px)" }}
      role="status"
    >
      {children ?? <Roue />}
      {dessus}
    </div>
  );
}
