import {
  ArrowLeftOnRectangleIcon,
  ArrowRightOnRectangleIcon,
  ClockIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  FlagIcon,
  ListBulletIcon,
  ShieldCheckIcon,
  UserIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { FrameImage } from "@/components/profile/FramedAvatar";
import { isAdminSession } from "@/lib/auth/isAdmin";
import { pickAvatar } from "@/lib/auth/avatar";
import { LIEN_REGLAGES } from "@/lib/notifications/lienReglages";
import { isFrameAsset } from "@/lib/profile/frames";
import { MOI, profileHref } from "@/lib/profile/href";
import ChangelogButton from "./ChangelogButton";
import ReportButton from "./ReportButton";
import type { AnimeReportContext } from "./ReportModal";

/**
 * LE MENU DE L'AVATAR SUR PC (docs/COMPOSANTS.md ; 27/12/2026, Luc : le n° 20 des mélanges). La carte du
 * visiteur, puis une ligne par lien, sur un fond de verre. Nouveautes, Discord et Signaler y sont, plus
 * dans la barre. Sans pastille ni langue (elle est dans les parametres). Au doigt : AccountSheet.
 * S'ouvre au survol de l'avatar, ou au clavier (`.as-menu-compte`, styles/globals.css).
 */
const LIGNE = "flex min-h-[38px] w-full items-center gap-3 rounded-lg px-2.5 text-left transition-colors duration-150 hover:bg-white/10";
const TRAIT = <hr className="my-[7px] border-white/10" />;

function Discord({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.07.07 0 0 0-.074.035c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.074-.035 19.74 19.74 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.873-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.029zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}
const contenu = (Icon: typeof UserIcon | typeof Discord, nom: string) => (
  <>
    <Icon className="h-[19px] w-[19px] shrink-0 text-white/70" aria-hidden />
    <span className="min-w-0 flex-1 truncate">{nom}</span>
  </>
);

export default function MenuCompte({ anime, onAuth }: { anime: AnimeReportContext | null; onAuth: (vue: "signin" | "signup") => void }) {
  const { t } = useTranslation();
  const { data: session }: { data: any } = useSession();
  const avatar = pickAvatar(session?.user);
  const cadre = session?.user?.frame;

  return (
    <div className="as-menu-compte absolute right-0 top-full z-50 w-[252px] pt-2">
      <div data-menu-compte="" className="as-menu-verre rounded-[18px] p-2 font-karla text-[16px] text-white">
        <Link href={session ? profileHref(session.user) : MOI} className="flex items-center gap-3 rounded-xl px-2 pb-2.5 pt-1.5 transition-colors duration-150 hover:bg-white/10">
          <span className="relative h-10 w-10 shrink-0">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="h-full w-full rounded-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center rounded-full bg-white/10">
                <UserIcon className="h-5 w-5 text-white/80" aria-hidden />
              </span>
            )}
            {isFrameAsset(cadre) && <FrameImage asset={cadre} className="pointer-events-none absolute -left-[10%] -top-[10%] h-[120%] w-[120%] max-w-none select-none" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold leading-tight">{session?.user?.name || t("nav.guest")}</span>
            <span className="block truncate text-[13px] text-white/60">{t("nav.viewProfile")}</span>
          </span>
        </Link>
        {TRAIT}
        {/* A-1 (28/11/2026) : jamais par le pseudo, cf. isAdminSession. */}
        {isAdminSession(session) && <Link href="/admin" className={LIGNE}>{contenu(ShieldCheckIcon, t("nav.admin"))}</Link>}
        {!session && <Link href={`${MOI}#list`} className={LIGNE}>{contenu(ListBulletIcon, t("nav.myList"))}</Link>}
        <Link href="/en/history" data-historique="" className={LIGNE}>{contenu(ClockIcon, t("nav.history"))}</Link>
        <Link {...LIEN_REGLAGES} className={LIGNE}>{contenu(Cog6ToothIcon, t("nav.settings"))}</Link>
        {TRAIT}
        <ChangelogButton trigger={(ouvre) => <button type="button" data-nouveautes="" onClick={ouvre} className={LIGNE}>{contenu(DocumentTextIcon, t("nav.changelog"))}</button>} />
        <a href="https://discord.gg/CbrFwstYfC" target="_blank" rel="noopener noreferrer" className={LIGNE}>{contenu(Discord, "Discord")}</a>
        <ReportButton anime={anime} trigger={(ouvre) => <button type="button" data-signaler="" onClick={ouvre} className={LIGNE}>{contenu(FlagIcon, t("nav.report"))}</button>} />
        {TRAIT}
        {session ? (
          <button type="button" onClick={() => signOut({ redirect: true })} className={LIGNE}>{contenu(ArrowRightOnRectangleIcon, t("nav.signOut"))}</button>
        ) : (
          <>
            <button type="button" onClick={() => onAuth("signin")} className={LIGNE}>{contenu(ArrowLeftOnRectangleIcon, t("nav.signIn"))}</button>
            <button type="button" onClick={() => onAuth("signup")} className={LIGNE}>{contenu(UserPlusIcon, t("auth.createAccount"))}</button>
          </>
        )}
      </div>
    </div>
  );
}
