import { useSearch } from "@/lib/context/isOpenState";
import { getCurrentSeason } from "@/lib/utils/getTimes";
import { ArrowUpCircleIcon } from "@heroicons/react/20/solid";
import { UserIcon } from "@heroicons/react/24/solid";
import { signOut, useSession } from "next-auth/react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import { pickAvatar } from "@/lib/auth/avatar";
import { isFrameAsset } from "@/lib/profile/frames";
import { FrameImage } from "@/components/profile/FramedAvatar";
import { profileHref } from "@/lib/profile/href";
import Logo from "./Logo";
import ChangelogButton from "./ChangelogButton";
import ReportButton from "./ReportButton";
import NotificationBell from "./NotificationBell";
import LanguageToggle from "./LanguageToggle";
import MobileNav from "./MobileNav";
import { isAdminSession } from "@/lib/auth/isAdmin";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { useNavOnLight } from "@/lib/color/navContrast";
import { useTranslation } from "react-i18next";

/* How far down the page the "back to top" button appears. This used to be
   inlined as `scrollPosition?.y ?? 0 >= 180`, which parses as
   `scrollPosition?.y ?? (0 >= 180)` — so the test was "is y a non-zero number",
   and the button actually appeared after ONE pixel of scroll, not 180. */
const TOP_BUTTON_AT = 180;

/* The sign-in modal is a whole form + its validation: loaded only when a
   signed-out visitor actually asks for it, never on first paint. */
const AuthModal = dynamic(() => import("@/components/auth/AuthModal"), {
  ssr: false,
});

/* Le menu de l'avatar en panneau, pour le tactile : charge au premier appui. */
const AccountSheet = dynamic(() => import("./mobile/AccountSheet"), { ssr: false });

/* Ecran tactile ou etroit : le menu de l'avatar ne peut pas s'ouvrir au survol,
   un appui ouvre donc le panneau au lieu de mener au profil. Lu au moment de
   l'appui (pas de rendu different serveur/client). Le PC a souris n'est pas
   concerne : il garde le survol et le clic vers le profil. */
const TOUCH_MENU = "(hover: none), (max-width: 767px)";

const getScrollPosition = (el: Window | Element = window) => {
  if (el instanceof Window) {
    return { x: el.pageXOffset, y: el.pageYOffset };
  } else {
    return { x: el.scrollLeft, y: el.scrollTop };
  }
};

type NavbarProps = {
  info?: AniListInfoTypes | null;
  scrollP?: number;
  toTop?: boolean;
  withNav?: boolean;
  paddingY?: string;
  home?: boolean;
  back?: boolean;
  shrink?: boolean;
  bgHover?: boolean;
};

export function Navbar({
  info = null,
  // Default scroll threshold lowered so the background fades in almost
  // immediately as the user scrolls — avoids the page content briefly
  // sitting on a transparent navbar.
  scrollP = 20,
  toTop = false,
  // Unified navbar — always shows nav links + search by default so every
  // page gets the same layout the home page does.
  withNav = true,
  paddingY = "py-3",
  home = false,
  back = false,
  shrink = false,
  bgHover = false,
}: NavbarProps) {
  const { data: session }: { data: any } = useSession();
  const router = useRouter();
  const titlePref = useTitlePref();
  const { t } = useTranslation();
  const [scrolled, setScrolled] = useState(false);
  /* BARRE QUI SE CACHE (16/12/2026, Luc) : sur la fiche (html.as-nav-auto,
     pose par Hero), elle monte hors de l'ecran quand on descend et redescend
     quand on remonte, ou quand la souris approche du haut. Jamais cachee en
     haut de page, ni pendant qu'on s'en sert (survol, focus : recherche,
     menus). Animation : globals.css, .as-nav-cachee. */
  const [cachee, setCachee] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const [pastTopButton, setPastTopButton] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authView, setAuthView] = useState<"signin" | "signup">("signin");
  const [sheetOpen, setSheetOpen] = useState(false);
  const touchMenu = () =>
    typeof window !== "undefined" && window.matchMedia(TOUCH_MENU).matches;

  const openAuth = (view: "signin" | "signup") => {
    setAuthView(view);
    setAuthOpen(true);
  };

  /* An AniScroll-only account has no AniList avatar: the picture falls back to
     the generic icon. It DOES have a profile page — the route reads its list
     from the account's cloud backup — so "Profile" no longer detours through
     the settings. The tag goes in the URL because two people can share a
     pseudo; "-" separates it, since a browser would swallow everything after a
     "#" as a fragment and the server would never see it. */
  const avatarUrl = pickAvatar(session?.user);
  const frame = (session?.user as any)?.frame;
  const frameAsset = isFrameAsset(frame) ? frame : null;
  const profileTarget = profileHref(session?.user);
  const { setIsOpen } = useSearch();


  const year = new Date().getFullYear();
  const season = getCurrentSeason();

  /* When the page passed an `info` (anime detail / watch pages do
     this), the navbar's Report button gets pre-targeted at that
     anime + the episode currently in the URL. The user can still
     switch tabs to file a Site bug. On other pages we leave the
     context null so only the Site-bug tab is selectable. */
  const animeReportContext = info
    ? {
        animeId: info.id,
        animeTitle: pickTitle(info.title, titlePref),
        episode: (() => {
          const m = router.asPath.match(/[?&]num=(\d+)/);
          return m ? Number(m[1]) : undefined;
        })(),
      }
    : null;

  /* The navbar is mounted on essentially every page, and this used to store the
     raw scroll offset — i.e. a React state update, and a re-render of this
     whole (large) component, on EVERY scroll event. Nothing reads the number:
     the only things derived from it are the two booleans below. So we compute
     them in the handler, coalesce to one read per animation frame, and only
     call setState when a flag actually flips — two renders per page session
     instead of one per frame. */
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const y = getScrollPosition().y;
      setScrolled((prev) => (prev === y >= scrollP ? prev : y >= scrollP));
      setPastTopButton((prev) =>
        prev === y >= TOP_BUTTON_AT ? prev : y >= TOP_BUTTON_AT,
      );
    };
    const handleScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(read);
    };

    read(); // seed, e.g. after a back-navigation that restores the scroll position
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [scrollP]);

  useEffect(() => {
    let dernierY = getScrollPosition().y;
    let frame = 0;
    const auto = () => document.documentElement.classList.contains("as-nav-auto");
    const occupee = () => {
      const n = navRef.current;
      return !!n && (n.matches(":hover") || n.contains(document.activeElement));
    };
    const lis = () => {
      frame = 0;
      const y = getScrollPosition().y;
      const d = y - dernierY;
      // Quelques pixels de tremblement (pave tactile) ne decident rien.
      if (Math.abs(d) < 6) return;
      dernierY = y;
      if (!auto() || y < 120) return setCachee(false);
      if (d > 0 && !occupee()) setCachee(true);
      else if (d < 0) setCachee(false);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(lis);
    };
    // La souris dans la bande du haut fait revenir la barre.
    const onMove = (e: MouseEvent) => {
      if (e.clientY <= 72) setCachee(false);
    };
    // Plus de fiche (navigation) : la barre revient.
    const obs = new MutationObserver(() => {
      if (!auto()) setCachee(false);
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      obs.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);
  /* ── Chrome colour ──
     The navbar is white-on-transparent, which vanishes over a light banner
     (see lib/color/navContrast: the hero measures the pixels under us). Flip to
     dark chrome only while we're still transparent — past the scroll threshold
     the navbar paints its own dark background and white wins again. */
  const bannerIsLight = useNavOnLight();
  const onLight = bannerIsLight && !scrolled;

  // ── Unified navbar layout ──
  // Same structure on every page: logo left, nav links spread, centered
  // search bar, avatar right. Symmetric horizontal padding so the logo's
  // distance from the left edge equals the avatar's distance from the right.
  // The `info` / `home` props no longer drive different layouts — they only
  // toggle ancillary affordances (back button, title fade-in).
  const PAD_X = "px-6 lg:px-10";
  return (
    <>
      <nav
        // z-[9999] beats every other element on the page (player ambient
        // glow at z-auto in its own stacking context, modals at z-999, etc.).
        //
        // Opera blur-bleed-through fix (also harmless on Chrome / Edge /
        // Firefox / Safari):
        //   - `translateZ(0)` promotes the navbar onto its own GPU layer
        //     with whole-pixel rasterisation, so fractional-DPR (Windows
        //     125%/150%) doesn't leave a sub-pixel seam at the corners.
        //   - `isolation: isolate` creates a fresh stacking context for the
        //     navbar so the watch-page blur sibling can't composite pixels
        //     into the navbar's box.
        //   - `backface-visibility: hidden` hints to the compositor that
        //     the navbar is fully opaque, killing edge-sampling artefacts.
        ref={navRef}
        onFocusCapture={() => setCachee(false)}
        className={`as-navbar fixed top-0 left-0 right-0 z-[9999] w-full ${PAD_X} py-2 rounded-none border-0 ${cachee ? "as-nav-cachee" : ""} ${
          bgHover ? "hover:bg-tersier" : ""
        } ${scrolled ? "bg-tersier" : ""} ${
          onLight ? "nav-on-light" : ""
        }`}
        style={{
          borderRadius: 0,
          transform: "translateZ(0)",
          isolation: "isolate",
          backfaceVisibility: "hidden",
          willChange: "transform",
        }}
      >
        {/* Three-zone layout:
            - LEFT: logo + nav links, stretched to fill its half.
            - CENTER: search bar, absolutely positioned in the viewport
              center so it never drifts when links change width.
            - RIGHT: avatar, mirroring the logo's left margin.
            We use a positioning trick (the bar lives outside the flex flow)
            so the search bar stays in the geometric center of the navbar
            regardless of how many nav items are rendered.
            min-h drives the navbar's overall height; items are centered
            inside via items-center on the flex row. */}
        <div className="relative flex items-center w-full gap-6 min-h-[48px]">
          {/* Centered search bar — geometric center of the viewport. */}
          {withNav && (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              title={t("nav.search")}
              className={`hidden lg:flex absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 items-center gap-2 w-[320px] h-9 px-4 rounded-full ring-1 transition-[background-color,color,box-shadow] ${
                onLight
                  ? "bg-black/[0.06] hover:bg-black/10 ring-black/10 text-black/60 hover:text-black/80"
                  : "bg-white/10 hover:bg-white/15 ring-white/10 text-white/70 hover:text-white/90"
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                className="shrink-0"
              >
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M15 15l6 6m-11-4a7 7 0 110-14 7 7 0 010 14z"
                ></path>
              </svg>
              <span className="text-base font-karla truncate">{t("common.searchPlaceholder")}</span>
            </button>
          )}

          {/* Left: logo + nav links. Fills the half-width up to the search bar.
              No back-arrow on anime detail pages — clicking the logo returns
              to the home, which is the same outcome and keeps the navbar
              visually identical across every page. */}
          <div className="flex items-center gap-8 flex-1 min-w-0">
            <Logo size="sm" />

            {withNav && (
              /* The links carry no colour of their own — they inherit the page
                 text colour, so the light-banner variant is set here rather
                 than on the <nav> (which also holds dark dropdown panels). */
              <ul
                className={`hidden lg:flex items-center gap-8 font-outfit text-[16px] ${
                  onLight ? "text-black/80" : ""
                }`}
              >
                <li>
                  <Link
                    /* Lower-case season + year only. The search page
                       auto-applies format=TV + sort=POPULARITY_DESC
                       when a season is selected and no other filters
                       are present, so the URL stays human-readable. */
                    href={`/en/search/anime?season=${season.toLowerCase()}&year=${year}`}
                    className="hover:text-action/80 transition-[color] duration-150 ease-linear whitespace-nowrap"
                  >
                    {t("nav.season")}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/en/discover"
                    className="hover:text-action/80 transition-[color] duration-150 ease-linear whitespace-nowrap"
                  >
                    {t("nav.discover")}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/en/schedule"
                    className="hover:text-action/80 transition-[color] duration-150 ease-linear whitespace-nowrap"
                  >
                    {t("nav.schedule")}
                  </Link>
                </li>
                {/* My List: AniList profile when signed in, local list page
                    otherwise (guests get a full local list too). */}
                <li>
                  <Link
                    href={
                      session ? profileTarget : "/en/my-list"
                    }
                    className="hover:text-action/80 transition-[color] duration-150 ease-linear whitespace-nowrap"
                  >
                    {t("nav.myList")}
                  </Link>
                </li>
              </ul>
            )}
          </div>

          {/* Right: avatar / sign-in. Fixed at the right edge — its margin
              from the right edge equals the logo's margin from the left,
              both controlled by the parent's symmetric PAD_X. */}
          <div className="flex shrink-0 items-center gap-4">
            {/* Mobile-only search icon — desktop has the inline pill above. */}
            <button
              type="button"
              title={t("nav.search")}
              onClick={() => setIsOpen(true)}
              className="hidden flex-center w-[26px] h-[26px]"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="32"
                height="32"
                viewBox="0 0 24 24"
              >
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M15 15l6 6m-11-4a7 7 0 110-14 7 7 0 010 14z"
                ></path>
              </svg>
            </button>
            {/* Discord + report + changelog — sit just left of the avatar so
                users can always reach them no matter what page they're on.
                They share a tight gap so they read as a group, not separate
                icons. Discord is first (leftmost) and opens in a new tab. */}
            <div className="flex items-center gap-0">
              <a
                href="https://discord.gg/CbrFwstYfC"
                target="_blank"
                rel="noopener noreferrer"
                title="Join our Discord"
                aria-label="Join our Discord"
                /* `nav-chrome` = "recolour me when the navbar sits on light
                   artwork" (styles/globals.css). Same marker on the bell /
                   report / changelog buttons, which live in their own files. */
                /* Sous 640 px il passe dans le panneau du compte (AccountSheet) :
                   la barre n'a pas la place pour cinq icones et l'avatar. */
                className="nav-chrome flex-center max-sm:!hidden w-9 h-9 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="w-5 h-5"
                  aria-hidden
                >
                  <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.07.07 0 0 0-.074.035c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.074-.035 19.74 19.74 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.873-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.029zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                </svg>
              </a>
              <NotificationBell />
              <ReportButton anime={animeReportContext} />
              <ChangelogButton />
            </div>
            {/* Avatar + hover menu — same shell whether signed-in or out.
                Signed-out users used to only see a single "login" icon
                that did nothing on hover; now they get the same dropdown
                affordance with a Sign-In entry + a Settings link, which
                lets them tweak preferences (title language, etc.) before
                signing in. The signed-in variant keeps the avatar image
                + click-to-profile behaviour. */}
            {/* (Une pastille comptant les badges non vus a vecu ici le temps d'un
                aller-retour, le 23/09 : un chiffre de plus sur l'avatar, pour une
                chose qu'on decouvre tres bien en ouvrant l'onglet.) */}
            <div className="w-10 h-10 relative flex flex-col items-center group shrink-0">
              {session ? (
                <button
                  type="button"
                  onClick={() =>
                    touchMenu() ? setSheetOpen(true) : router.push(profileTarget)
                  }
                  className="relative w-10 h-10 rounded-full"
                  title={t("nav.profile")}
                >
                  <span className="block w-10 h-10 overflow-hidden rounded-full bg-white/30">
                    {avatarUrl ? (
                      <Image
                        src={avatarUrl}
                        alt="avatar"
                        width={64}
                        height={64}
                        className="w-10 h-10 object-cover"
                      />
                    ) : (
                      <UserIcon className="w-full h-full translate-y-1" />
                    )}
                  </span>
                  {/* Le cadre du profil, comme sur la page (08/11/2026, Luc) :
                      1,2 fois l'avatar, posé dessus (cf. FramedAvatar). */}
                  {frameAsset ? (
                    <FrameImage
                      asset={frameAsset}
                      className="pointer-events-none absolute -left-[10%] -top-[10%] h-[120%] w-[120%] max-w-none select-none"
                    />
                  ) : null}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    touchMenu() ? setSheetOpen(true) : openAuth("signin")
                  }
                  title={t("nav.signIn")}
                  className={`w-10 h-10 rounded-full overflow-hidden shrink-0 ${
                    onLight ? "bg-black/10 text-black/70" : "bg-white/30"
                  }`}
                >
                  <UserIcon className="w-full h-full translate-y-1" />
                </button>
              )}

              {/* Hover dropdown — pure CSS via `group-hover`, no JS state.
                  Padded top by mirroring the avatar height so the hover
                  bridge doesn't collapse when the cursor moves down. */}
              <div className="hidden md:grid absolute z-50 right-0 top-full pt-2 w-36 origin-top-right opacity-0 invisible -translate-y-1 scale-[0.97] group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-[opacity,transform,visibility] duration-as2 ease-as-out">
                <div className="bg-secondary text-white shadow-2xl rounded-md p-1 py-2 font-karla font-light grid place-items-stretch gap-1 text-center">
                  {session ? (
                    <>
                      <Link href={profileTarget} className="hover:text-action py-1">
                        {t("nav.profile")}
                      </Link>
                      {/* Admin link shows for the NEXT_PUBLIC_ADMIN_USERNAMES
                          list, or for an account whose row carries role=admin. */}
                      {isAdminSession(session) && (
                        <Link href="/admin" className="hover:text-action py-1">
                          {t("nav.admin")}
                        </Link>
                      )}
                      <Link href="/en/settings" className="hover:text-action py-1">
                        {t("nav.settings")}
                      </Link>
                      <button
                        type="button"
                        onClick={() => signOut({ redirect: true })}
                        className="hover:text-action py-1"
                      >
                        {t("nav.signOut")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openAuth("signin")}
                        className="hover:text-action py-1"
                      >
                        {t("nav.signIn")}
                      </button>
                      {/* Signing up is a different intention from signing in,
                          and a visitor with no account should not have to
                          guess that it hides behind "Connexion". */}
                      <button
                        type="button"
                        onClick={() => openAuth("signup")}
                        className="hover:text-action py-1"
                      >
                        {t("auth.createAccount")}
                      </button>
                      <Link href="/en/my-list" className="hover:text-action py-1">
                        {t("nav.myList")}
                      </Link>
                      <Link href="/en/settings" className="hover:text-action py-1">
                        {t("nav.settings")}
                      </Link>
                    </>
                  )}
                  {/* Language switch — visible to everyone, signed in or not. */}
                  <div className="mt-1 pt-2 border-t border-white/10">
                    <LanguageToggle />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </nav>
      <AuthModal
        open={authOpen}
        initialView={authView}
        onClose={() => setAuthOpen(false)}
      />
      {sheetOpen && (
        <AccountSheet open={sheetOpen} onClose={() => setSheetOpen(false)} onAuth={openAuth} />
      )}
      {/* Barre d'onglets du bas (< lg) — montee ici pour toutes les pages qui
          ont une barre du haut ; invisible sur PC (lg:hidden). */}
      <MobileNav />
      {toTop && (
        <button
          type="button"
          onClick={() => {
            window.scrollTo({
              top: 0,
              behavior: "smooth",
            });
          }}
          className={`${
            pastTopButton
              ? "-translate-x-6 opacity-100"
              : "translate-x-[100%] opacity-0"
          } as-above-tabbar transform transition-[opacity,transform] duration-as3 ease-as-out fixed bottom-24 lg:bottom-14 right-0 z-[500]`}
        >
          <ArrowUpCircleIcon className="w-10 h-10 text-white" />
        </button>
      )}
    </>
  );
}
