import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import ClocheSheet from "@/components/notifications/Cloche";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { basculePanneau, preparePanneau, poseConnexion, usePanneau } from "@/lib/notifications/panneau";
import { useNotifications } from "@/lib/notifications/useNotifications";
import { useSonne } from "@/lib/notifications/useSonne";

/**
 * La cloche de la barre du haut (docs/NOTIFICATIONS.md). A la souris elle ouvre et ferme le
 * panneau de droite, qui vit hors de la page (components/notifications/PanneauPC) ; au doigt,
 * le panneau du bas.
 */
export default function NotificationBell({ onAuth }: { onAuth?: () => void }) {
  const { t } = useTranslation();
  const { nonLues: unreadCount } = useNotifications();
  const { cloche, pastille } = useSonne(unreadCount);
  const [open, setOpen] = useState(false);
  const { ouvert, quoi } = usePanneau();
  const panneau = ouvert && quoi === "notifs";
  const touch = useTouchUI();
  const auth = useRef(onAuth);
  auth.current = onAuth;
  useEffect(() => poseConnexion(() => auth.current?.()), []);

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        data-cloche-pc=""
        aria-expanded={touch ? open : panneau}
        onPointerEnter={() => touch || preparePanneau()}
        onFocus={() => touch || preparePanneau()}
        onClick={() => (touch ? setOpen(!open) : basculePanneau())}
        aria-label={t("notifications.title")}
        title={t("notifications.title")}
        /* nav-chrome: recoloured when the navbar sits on light artwork
           (styles/globals.css + lib/color/navContrast). */
        className="nav-chrome relative w-6 h-6 text-white/80 hover:text-white transition-colors"
      >
        <svg ref={cloche} viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
          <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
        </svg>
        {unreadCount > 0 && (
          <span ref={pastille} className="as-bell-n absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-action text-[10px] font-bold leading-4 text-white text-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {touch && <ClocheSheet open={open} onClose={() => setOpen(false)} onAuth={onAuth} />}
    </div>
  );
}
