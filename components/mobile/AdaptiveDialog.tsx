import { useScrollLock } from "@/lib/ui/scrollLock";
import { ReactNode, useEffect } from "react";
import { usePresence } from "@/lib/hooks/usePresence";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import Sheet from "./Sheet";

/**
 * UNE FENETRE, DEUX FORMES (docs/mobile/KIT.md) : centree sur PC, panneau qui
 * monte du bas au doigt. Toute nouvelle fenetre du site passe par ici.
 *
 *   <AdaptiveDialog open={open} onClose={close} label="Noter">…</AdaptiveDialog>
 *
 * Le contenu est ecrit une fois. `panelClassName` n'habille que la fenetre du PC
 * (largeur, marges) ; au doigt, c'est le panneau qui fournit fond et marges.
 */
type Props = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  label?: string;
  /** Titre dans la poignee du panneau. Le PC ne l'affiche pas. */
  sheetTitle?: ReactNode;
  sheetFooter?: ReactNode;
  sheetClassName?: string;
  /** Faux : pas de petit trait, le panneau commence par une image. */
  sheetHandle?: boolean;
  panelClassName?: string;
  overlayClassName?: string;
  /** Faux : seuls les boutons de la fenetre repondent. */
  dismissible?: boolean;
  /** Echap ferme aussi sur PC. */
  escape?: boolean;
  role?: "dialog" | "alertdialog";
};

export const DIALOG_OVERLAY =
  "as-overlay fixed inset-0 z-[100] max-lg:z-[10000] flex items-center justify-center bg-black/70 px-4";
/** Par-dessus une fiche ouverte (z 9991), pour une fenetre qui s'ouvre toute seule. */
export const DIALOG_OVERLAY_FICHE = DIALOG_OVERLAY.replace("z-[100] ", "z-[10000] ");
export const DIALOG_PANEL = "as-dialog w-full max-w-sm rounded-xl bg-secondary ring-1 ring-white/10 p-6";

export default function AdaptiveDialog({
  open,
  onClose,
  children,
  label,
  sheetTitle,
  sheetFooter,
  sheetClassName = "px-5 pb-5 pt-1",
  sheetHandle,
  panelClassName = DIALOG_PANEL,
  overlayClassName = DIALOG_OVERLAY,
  dismissible = true,
  escape = false,
  role = "dialog",
}: Props) {
  const touch = useTouchUI();
  const presence = usePresence(open);
  useScrollLock(open && !touch);

  useEffect(() => {
    if (!open || touch || !escape || !dismissible) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, touch, escape, dismissible, onClose]);

  if (touch) {
    return (
      <Sheet open={open} onClose={onClose} title={sheetTitle} label={label} footer={sheetFooter} contentClassName={sheetClassName} handle={sheetHandle} dismissible={dismissible} role={role}>
        {children}
      </Sheet>
    );
  }
  if (!presence.mounted) return null;
  return (
    <div role={role} aria-modal="true" aria-label={label} data-state={presence.state} className={overlayClassName} onClick={dismissible ? onClose : undefined}>
      <div className={panelClassName} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
