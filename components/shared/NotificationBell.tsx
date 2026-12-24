import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import ClocheSheet, { useCloche } from "@/components/notifications/Cloche";
import { usePresence } from "@/lib/hooks/usePresence";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { useNotifications } from "@/lib/notifications/useNotifications";

/**
 * La cloche de la barre du haut (docs/NOTIFICATIONS.md) ; son menu est dans
 * components/notifications/Cloche. Closes on outside click / Escape.
 *
 * The panel is rendered through a portal to <body> because the navbar has a
 * `transform` (translateZ for the blur fix) — a transformed ancestor makes
 * `position: fixed` resolve against THAT ancestor, not the viewport.
 */
export default function NotificationBell({ onAuth }: { onAuth?: () => void }) {
  const { t } = useTranslation();
  const { nonLues: unreadCount } = useNotifications();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const presence = usePresence(open, 100);
  const touch = useTouchUI();
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const toggle = () => setOpen(!open);
  const ferme = () => setOpen(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open || touch) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // Ignore clicks on the bell wrapper AND the portaled panel.
      if (ref.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, touch]);

  return (
    <div className="relative flex items-center" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        aria-label={t("notifications.title")}
        title={t("notifications.title")}
        /* nav-chrome: recoloured when the navbar sits on light artwork
           (styles/globals.css + lib/color/navContrast). */
        className="nav-chrome relative w-6 h-6 text-white/80 hover:text-white transition-colors"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
          <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
        </svg>
        {unreadCount > 0 && (
          <span className="as-bell-n absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-action text-[10px] font-bold leading-4 text-white text-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {touch ? (
        <ClocheSheet open={open} onClose={ferme} onAuth={onAuth} />
      ) : (
        presence.mounted &&
        mounted &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={t("notifications.title")}
            data-state={presence.state}
            /* Hauteur fixe : passer a l'historique ne fait rien sauter. */
            className="as-menu fixed left-2 right-2 top-[var(--as-nav-h)] z-[10000] flex h-[min(85vh,calc(100vh-var(--as-nav-h)-16px))] origin-top-right flex-col overflow-hidden rounded-2xl bg-secondary text-white shadow-2xl ring-1 ring-white/10 sm:left-auto sm:right-4 sm:w-[480px]"
          >
            <Volet open={open} onClose={ferme} onAuth={onAuth} />
          </div>,
          document.body,
        )
      )}
    </div>
  );
}

function Volet(props: { open: boolean; onClose: () => void; onAuth?: () => void }) {
  const { entete, corps } = useCloche(props);
  return (
    <>
      <div className="shrink-0 px-4 pb-3 pt-3.5">{entete}</div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain">{corps}</div>
    </>
  );
}
