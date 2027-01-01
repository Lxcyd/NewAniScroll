import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import { usePresence } from "@/lib/hooks/usePresence";
import { useScrollLock } from "@/lib/ui/scrollLock";

/**
 * L'AFFICHE EN GRAND, sur PC (01/01/2027, Luc) : au milieu, la page floue et sombre autour,
 * la croix du site en haut a droite, comme dans Illustrations. Un clic n'importe ou ou Echap
 * ferme. Au doigt : components/mobile/AfficheEnGrand.
 *
 * Posee dans <body> : la fiche ouverte par-dessus une page a ses propres calques. Elle passe
 * au-dessus de la barre du site (9999) et de la croix de la fiche (9991).
 */
export default function AfficheEnGrandPC({ open, src, alt, onClose }: { open: boolean; src: string; alt: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { mounted, state } = usePresence(open);
  const croix = useRef<HTMLButtonElement>(null);
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const avant = document.activeElement as HTMLElement | null;
    croix.current?.focus({ preventScroll: true });
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // La croix est le seul bouton : le clavier ne part pas dans la page cachee.
      else if (e.key === "Tab") e.preventDefault();
    };
    window.addEventListener("keydown", touche);
    return () => {
      window.removeEventListener("keydown", touche);
      avant?.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!mounted) return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      data-state={state}
      onClick={onClose}
      className="as-overlay fixed inset-y-0 left-0 right-[var(--as-dock,0px)] z-[10000] flex cursor-zoom-out items-center justify-center bg-black/75 p-8 backdrop-blur-md"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="as-dialog block h-[min(100vh_-_64px,860px)] w-auto max-w-full rounded-2xl object-contain shadow-[0_24px_60px_rgba(0,0,0,0.7)]"
      />
      <button ref={croix} type="button" onClick={onClose} aria-label={t("anime.close")} className={`${CLOSE_BTN} absolute right-6 top-6`}>
        {X_ICON}
      </button>
    </div>,
    document.body,
  );
}
