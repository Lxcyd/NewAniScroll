import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { enleve, marqueLues } from "@/lib/notifications/boite";
import { useNotifications } from "@/lib/notifications/useNotifications";
import { usePresence } from "@/lib/hooks/usePresence";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import Sheet from "@/components/mobile/Sheet";
import ListeNotifs from "@/components/notifications/ListeNotifs";
import { etatPush, proposePush, VEUT } from "@/lib/notifications/push";

/**
 * LA CLOCHE (docs/NOTIFICATIONS.md) : ce qu'on n'a pas encore enleve, comme le centre de
 * notifications d'un telephone. L'historique et le reste sont dans « Tout voir ».
 * Closes on outside click / Escape ; opening it marks everything as read.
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
  /** Ouvre la connexion : allumer les notifications demande un compte. */
  onAuth?: () => void;
};
const MAX_PILES = 12;

export default function NotificationBell({ trigger, onNavigate, onAuth }: Props = {}) {
  const { t } = useTranslation();
  const { lignes, nonLues: unreadCount } = useNotifications();
  const { data: session } = useSession();
  const uid: string | undefined = (session as any)?.user?.uid;
  /* Ouvrir eteint la pastille, mais les nouvelles restent en evidence le temps de les lire. */
  const [neuves, setNeuves] = useState<Set<string>>(() => new Set());
  const [proposable, setProposable] = useState(false);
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
    if (!open) {
      setNeuves(new Set(lignes.filter((l) => !l.n.luLe).map((l) => l.n.cle)));
      setProposable(!!uid && ["eteint", "a-installer"].includes(etatPush(uid)));
      // Opening clears the badge — the user has now seen them.
      marqueLues(lignes.map((l) => l.n.cle));
    }
    setOpen(!open);
  };

  const ferme = () => {
    setOpen(false);
    onNavigate?.();
  };
  const active = () => {
    ferme();
    if (uid) return proposePush();
    try {
      localStorage.setItem(VEUT, String(Date.now()));
    } catch {}
    onAuth?.();
  };
  const accueil = lignes.some((l) => l.n.genre === "bienvenue");
  const list = (
    <div className="p-2.5 font-karla max-lg:px-4" data-cloche>
      {proposable && !accueil && (
        <button
          type="button"
          onClick={active}
          data-activer=""
          className="mb-2 flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl bg-white/[0.07] px-3.5 py-2.5 text-left text-[13px] font-semibold transition hover:bg-white/10"
        >
          {t("settings.notif.push.eteint")}
          <span className="shrink-0 text-action">{t("settings.notif.push.activer")}</span>
        </button>
      )}
      {lignes.length === 0 && <div className="px-4 py-8 text-center text-sm text-white/50">{t("notifications.empty")}</div>}
      <ListeNotifs lignes={lignes} neuves={neuves} max={MAX_PILES} onSuivie={ferme} onActive={active} />
    </div>
  );
  /* Toujours a portee, meme sous quarante cartes. */
  const pied = (
    <div className="flex gap-2 font-karla">
      <Link href="/en/notifications" onClick={ferme} data-tout="" className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-white/10 text-[14px] font-semibold transition hover:bg-white/15">
        {t("notifications.toutVoir")}
      </Link>
      {lignes.length > 0 && (
        <button type="button" data-efface="" onClick={() => enleve(lignes.map((l) => l.n.cle))} className="min-h-[44px] flex-1 rounded-xl bg-white/[0.05] text-[14px] font-semibold text-white/75 transition hover:bg-white/10 hover:text-white">
          {t("notifications.toutEffacer")}
        </button>
      )}
    </div>
  );
  const reglages = (
    <Link href="/en/settings#notifications" onClick={ferme} className="text-[13px] font-semibold text-white/60 transition hover:text-white max-lg:block max-lg:py-3 max-lg:text-center">
      {t("nav.settings")}
    </Link>
  );

  if (trigger)
    return (
      <>
        {trigger(toggle, unreadCount)}
        <Sheet open={open} onClose={() => setOpen(false)} title={t("notifications.title")} footer={pied} contentClassName="pb-2">
          {list}
          {reglages}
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
        <Sheet open={open} onClose={() => setOpen(false)} title={t("notifications.title")} footer={pied} contentClassName="pb-2">
          {list}
          {reglages}
        </Sheet>
      )}

      {!touch &&
        presence.mounted &&
        mounted &&
        createPortal(
          <div
            ref={panelRef}
            data-state={presence.state}
            className="as-menu origin-top-right fixed right-2 left-2 top-[var(--as-nav-h)] w-auto sm:left-auto sm:right-4 sm:w-[440px] max-h-[70vh] flex flex-col overflow-hidden rounded-xl bg-secondary ring-1 ring-white/10 shadow-2xl z-[10000]"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 font-semibold text-sm">
              {t("notifications.title")}
              {reglages}
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain">{list}</div>
            <div className="border-t border-white/10 p-2.5">{pied}</div>
          </div>,
          document.body
        )}
    </div>
  );
}
