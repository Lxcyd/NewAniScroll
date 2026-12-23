import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { useTranslation } from "react-i18next";
import { useNotifications } from "@/lib/notifications/useNotifications";
import { usePresence } from "@/lib/hooks/usePresence";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import Sheet from "@/components/mobile/Sheet";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";

/**
 * NavBar bell — in-app notifications (new episodes + resume reminders).
 * Computed client-side from the local list + AniList airing schedule; no push.
 * The dropdown closes on outside click / Escape, and opening it marks all
 * current notifications as read (clears the unread badge).
 *
 * The panel is rendered through a portal to <body> because the navbar has a
 * `transform` (translateZ for the blur fix) — a transformed ancestor makes
 * `position: fixed` resolve against THAT ancestor, not the viewport, which
 * pushed the panel off-screen on mobile. The portal escapes that.
 */
type Props = {
  /** Remplace la cloche (tuile du menu de profil) ; toujours en panneau. */
  trigger?: (open: () => void, unread: number) => ReactNode;
  /** Une notification suivie : le menu qui la porte se ferme aussi. */
  onNavigate?: () => void;
};

export default function NotificationBell({ trigger, onNavigate }: Props = {}) {
  const { t } = useTranslation();
  const { notifications, unreadCount, markAllRead } = useNotifications();
  const clickTarget = useClickTarget();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const presence = usePresence(open, 100);
  const doigt = useTouchUI();
  const touch = doigt || !!trigger;
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open || touch) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // Ignore clicks on the bell wrapper AND the portaled panel.
      if (ref.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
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

  const toggle = () => {
    setOpen((o) => {
      const next = !o;
      // Opening clears the badge — the user has now seen them.
      if (next && unreadCount > 0) markAllRead();
      return next;
    });
  };

  const bodyFor = (n: (typeof notifications)[number]): string => {
    if (n.kind === "new-episode") {
      return (n.count ?? 1) > 1
        ? t("notifications.newEpisodes", { count: n.count, episode: n.episode })
        : t("notifications.newEpisode", { episode: n.episode });
    }
    if (n.kind === "next-season") {
      return n.fresh
        ? t("notifications.nextSeasonFreshBody")
        : t("notifications.nextSeasonOldBody");
    }
    return t("notifications.resumeBody", { days: n.days });
  };

  const list = (
    <>
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-white/50 text-sm">
                {t("notifications.empty")}
              </div>
            ) : (
              <ul className="divide-y divide-white/5">
                {notifications.map((n) => (
                  <li key={n.id}>
                    <Link
                      href={animeHref(n.mediaId, clickTarget)}
                      onClick={() => {
                        setOpen(false);
                        onNavigate?.();
                      }}
                      className="flex gap-3 px-4 py-3 hover:bg-white/5 transition-colors"
                    >
                      {n.coverImage ? (
                        <Image
                          src={n.coverImage}
                          alt=""
                          width={40}
                          height={56}
                          className="w-10 h-14 object-cover rounded-md shrink-0 ring-1 ring-white/10"
                        />
                      ) : (
                        <div className="w-10 h-14 rounded-md bg-white/10 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium line-clamp-1">{n.title}</div>
                        <div className="text-xs text-white/60 mt-0.5 line-clamp-2">
                          {bodyFor(n)}
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
    </>
  );

  if (trigger)
    return (
      <>
        {trigger(toggle, unreadCount)}
        <Sheet open={open} onClose={() => setOpen(false)} title={t("notifications.title")} contentClassName="pb-2">
          {list}
        </Sheet>
      </>
    );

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

      {/* Au doigt : panneau du bas, comme toute fenetre (components/mobile). */}
      {touch && (
        <Sheet open={open} onClose={() => setOpen(false)} title={t("notifications.title")} contentClassName="pb-2">
          {list}
        </Sheet>
      )}

      {!touch &&
        presence.mounted &&
        mounted &&
        createPortal(
          <div
            ref={panelRef}
            data-state={presence.state}
            className="as-menu origin-top-right fixed right-2 left-2 top-[var(--as-nav-h)] w-auto sm:left-auto sm:right-4 sm:w-80 max-h-[70vh] overflow-y-auto rounded-xl bg-secondary ring-1 ring-white/10 shadow-2xl z-[10000]"
          >
            <div className="px-4 py-3 border-b border-white/10 font-semibold text-sm">
              {t("notifications.title")}
            </div>
            {list}
          </div>,
          document.body
        )}
    </div>
  );
}
