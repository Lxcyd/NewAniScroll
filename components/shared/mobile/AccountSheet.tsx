import CaseRose from "@/components/shared/CaseRose";
import {
  ArrowRightOnRectangleIcon,
  BellIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  ClockIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  FlagIcon,
  LanguageIcon,
  ShieldCheckIcon,
  SunIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Sheet from "@/components/mobile/Sheet";
import { FrameImage } from "@/components/profile/FramedAvatar";
import { isAdminSession } from "@/lib/auth/isAdmin";
import { pickAvatar } from "@/lib/auth/avatar";
import { getLang, setLang, Lang, LANG_EVENT } from "@/lib/i18n/languagePref";
import { isFrameAsset } from "@/lib/profile/frames";
import { MOI, profileHref } from "@/lib/profile/href";
import { getCurrentSeason } from "@/lib/utils/getTimes";
import ChangelogButton from "../ChangelogButton";
import { ouvreCloche } from "@/lib/notifications/cloche";
import { useNotifications } from "@/lib/notifications/useNotifications";
import ReportButton from "../ReportButton";
import type { AnimeReportContext } from "../ReportModal";

/**
 * LE MENU DU PROFIL (dernier onglet de la barre du bas ; avatar de la barre du
 * haut sur une tablette couchee). Depuis le 23/12/2026 il porte tout ce que la
 * barre du haut portait : notifications, signalement, nouveautes, Discord,
 * langue — plus Programme et Parametres.
 *
 * Nouveautes et signalement s'ouvrent PAR-DESSUS : les fermer ramene ici. Les
 * notifications, elles, prennent sa place (24/12/2026, Luc : pas de menu dans un menu).
 */
type Props = {
  open: boolean;
  onClose: () => void;
  onAuth: (view: "signin" | "signup") => void;
  report?: AnimeReportContext | null;
};

const LIGNE = "as-press flex w-full min-h-[52px] items-center gap-3.5 px-4 text-left font-karla text-[16px] text-white/90";
const GROUPE = "divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-white/[0.05]";
const TUILE = "as-press relative flex min-h-[84px] flex-col justify-between rounded-2xl bg-white/[0.05] p-3.5 text-left font-karla text-[15px] font-semibold text-white/90";

export default function AccountSheet({ open, onClose, onAuth, report = null }: Props) {
  const { t } = useTranslation();
  const { data: session }: { data: any } = useSession();
  const [lang, setLangState] = useState<Lang | null>(null);

  useEffect(() => {
    setLangState(getLang());
    const onChange = () => setLangState(getLang());
    window.addEventListener(LANG_EVENT, onChange);
    return () => window.removeEventListener(LANG_EVENT, onChange);
  }, []);

  const { nonLues } = useNotifications();
  const season = getCurrentSeason();
  const avatar = pickAvatar(session?.user);
  const cadre = session?.user?.frame;
  const profil = session ? profileHref(session.user) : MOI;

  const ligne = (Icon: any, label: ReactNode, fin: ReactNode = <ChevronRightIcon className="h-4 w-4 text-white/30" />) => (
    <>
      <Icon className="h-[22px] w-[22px] shrink-0 text-white/60" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {fin}
    </>
  );
  const tuile = (Icon: any, label: string) => (
    <>
      <Icon className="h-6 w-6 text-action" aria-hidden />
      <span className="truncate">{label}</span>
    </>
  );
  const connexion = (vue: "signin" | "signup") => () => {
    onClose();
    onAuth(vue);
  };

  return (
    <Sheet open={open} onClose={onClose} label={t("nav.profile")} grip contentClassName="px-4 pb-4">
      <nav className="grid gap-3" onClick={(e) => (e.target as Element).closest("a") && onClose()}>
        <Link href={profil} className="as-press flex items-center gap-3.5 rounded-2xl bg-white/[0.05] p-3.5">
          <span className="relative h-14 w-14 shrink-0">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="h-full w-full rounded-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center rounded-full bg-white/10">
                <UserIcon className="h-7 w-7 text-white/70" aria-hidden />
              </span>
            )}
            {isFrameAsset(cadre) && (
              <FrameImage asset={cadre} className="pointer-events-none absolute -left-[10%] -top-[10%] h-[120%] w-[120%] max-w-none select-none" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-outfit text-[19px] font-semibold text-white">{session?.user?.name || t("nav.guest")}</span>
            <span className="block truncate font-karla text-[14px] text-white/60">{t("nav.viewProfile")}</span>
          </span>
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-white/30" aria-hidden />
        </Link>

        {!session && (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="min-h-[48px] rounded-2xl bg-action px-3 font-karla text-[15px] font-bold text-white" onClick={connexion("signin")}>
              {t("nav.signIn")}
            </button>
            <button type="button" className="min-h-[48px] rounded-2xl bg-white/10 px-3 font-karla text-[15px] font-bold text-white" onClick={connexion("signup")}>
              {t("auth.createAccount")}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Link href="/en/schedule" className={TUILE}>{tuile(CalendarDaysIcon, t("nav.schedule"))}</Link>
          <button
            type="button"
            data-ouvre-cloche=""
            onClick={() => {
              onClose();
              ouvreCloche();
            }}
            className={TUILE}
          >
            {tuile(BellIcon, t("notifications.title"))}
            {nonLues > 0 && (
              <span className="absolute right-3.5 top-3.5 h-[22px] min-w-[22px] rounded-full bg-action px-1.5 text-center text-[12px] font-bold leading-[22px] text-white">
                {nonLues > 9 ? "9+" : nonLues}
              </span>
            )}
          </button>
          <Link href={`/en/search/anime?season=${season.toLowerCase()}&year=${new Date().getFullYear()}`} className={TUILE}>
            {tuile(SunIcon, t("nav.currentSeason"))}
          </Link>
          <Link href="/en/settings" className={TUILE}>{tuile(Cog6ToothIcon, t("nav.settings"))}</Link>
        </div>

        <div className={GROUPE}>
          <Link href="/en/history" data-historique="" className={LIGNE}>{ligne(ClockIcon, t("nav.history"))}</Link>
          <ChangelogButton trigger={(ouvre) => <button type="button" onClick={ouvre} className={LIGNE}>{ligne(DocumentTextIcon, t("nav.changelog"))}</button>} />
          <ReportButton
            anime={report}
            trigger={(ouvre) => <button type="button" onClick={ouvre} className={LIGNE}>{ligne(FlagIcon, t(report ? "report.reportAnimeIssue" : "report.reportBug"))}</button>}
          />
          <a href="https://discord.gg/CbrFwstYfC" target="_blank" rel="noopener noreferrer" className={LIGNE}>
            {ligne(Discord, "Discord")}
          </a>
          {/* A-1 (28/11/2026) : jamais par le pseudo, cf. isAdminSession. */}
          {isAdminSession(session) && <Link href="/admin" className={LIGNE}>{ligne(ShieldCheckIcon, t("nav.admin"))}</Link>}
          {lang && (
            <div className={LIGNE.replace("as-press ", "")}>
              {ligne(
                LanguageIcon,
                t("nav.language"),
                <span className="isolate flex rounded-full bg-white/[0.06] p-1">
                  {(["en", "fr"] as Lang[]).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => l !== lang && setLang(l)}
                      aria-pressed={lang === l}
                      className={`relative h-9 min-w-[48px] rounded-full text-[13px] font-bold uppercase transition-colors ${lang === l ? "text-white" : "text-white/60"}`}
                    >
                      {lang === l && <CaseRose />}
                      {l}
                    </button>
                  ))}
                </span>,
              )}
            </div>
          )}
        </div>

        {session && (
          <div className={GROUPE}>
            <button type="button" className={`${LIGNE} !text-action`} onClick={() => signOut({ redirect: true })}>
              <ArrowRightOnRectangleIcon className="h-[22px] w-[22px] shrink-0" aria-hidden />
              {t("nav.signOut")}
            </button>
          </div>
        )}
      </nav>
    </Sheet>
  );
}

function Discord({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.07.07 0 0 0-.074.035c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.074-.035 19.74 19.74 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.873-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.029zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}
