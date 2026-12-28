import { useSearch } from "@/lib/context/isOpenState";
import { getCurrentSeason } from "@/lib/utils/getTimes";
import { ArrowUpCircleIcon } from "@heroicons/react/20/solid";
import { UserIcon } from "@heroicons/react/24/solid";
import { useSession } from "next-auth/react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import { pickAvatar } from "@/lib/auth/avatar";
import { isFrameAsset } from "@/lib/profile/frames";
import { FrameImage } from "@/components/profile/FramedAvatar";
import { MOI, profileHref } from "@/lib/profile/href";
import Logo from "./Logo";
import NotificationBell from "./NotificationBell";
import MenuCompte from "./MenuCompte";
import MobileNav from "./MobileNav";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { useNavOnLight } from "@/lib/color/navContrast";
import { useTranslation } from "react-i18next";
import { useMountedOnce } from "@/lib/hooks/useMountedOnce";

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
const TOUCH_MENU = "(hover: none), (pointer: coarse), (max-width: 767px)";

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
  const [pastTopButton, setPastTopButton] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  // Sans cette garde, `dynamic` la chargeait (10 fichiers) a chaque page.
  const authMonte = useMountedOnce(authOpen);
  const [authView, setAuthView] = useState<"signin" | "signup">("signin");
  const [sheetOpen, setSheetOpen] = useState(false);
  // Monte au premier appui puis garde : demonte a la fermeture, le panneau
  // disparaissait sans animation de sortie.
  const sheetMonte = useMountedOnce(sheetOpen);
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
      /* Sur la fiche, la barre reste transparente (components/anime/v2/CalqueBarre) : sur une
         banniere claire, ses textes ne repassent en blanc qu'une fois le voile
         assez sombre (~0,4 a 200 px). */
      const seuil = document.documentElement.classList.contains("as-nav-fondu") ? 200 : scrollP;
      setScrolled((prev) => (prev === y >= seuil ? prev : y >= seuil));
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
        className={`as-navbar max-lg:hidden fixed top-0 left-0 right-0 z-[9999] w-full ${PAD_X} py-2 rounded-none border-0 ${
          bgHover ? "hover:bg-tersier" : ""
        } ${scrolled ? "bg-tersier" : ""} ${
          onLight ? "nav-on-light" : ""
        } transition-colors duration-200 ease-linear`}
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
        <div className="as-nav-rang relative flex items-center w-full gap-6 min-h-[48px]">
          {/* Centered search bar — geometric center of the viewport. */}
          {withNav && (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              title={t("nav.search")}
              className={`as-nav-search hidden lg:flex absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 items-center gap-2 w-[320px] h-9 px-4 rounded-full ring-1 transition-[background-color,color,box-shadow] ${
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
                      session ? profileTarget : MOI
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
          <div className="as-nav-droite flex shrink-0 items-center gap-4">
            {/* Discord, Signaler et Nouveautes sont dans le menu de l'avatar (MenuCompte). */}
            <div className="flex items-center gap-0">
              {/* Pas la place pour le champ : `.as-nav-rang`, styles/globals.css. */}
              {withNav && (
                <button
                  type="button"
                  title={t("nav.search")}
                  aria-label={t("nav.search")}
                  onClick={() => setIsOpen(true)}
                  className="as-nav-loupe nav-chrome hidden h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" className="h-5 w-5" aria-hidden>
                    <path d="M15 15l6 6m-11-4a7 7 0 110-14 7 7 0 010 14z" />
                  </svg>
                </button>
              )}
              <NotificationBell onAuth={() => openAuth("signin")} />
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

              <MenuCompte anime={animeReportContext} onAuth={openAuth} />
            </div>
          </div>
        </div>
      </nav>
      {authMonte && (
        <AuthModal
          open={authOpen}
          initialView={authView}
          onClose={() => setAuthOpen(false)}
        />
      )}
      {sheetMonte && (
        <AccountSheet open={sheetOpen} onClose={() => setSheetOpen(false)} onAuth={openAuth} />
      )}
      {/* Sous 1024 px, plus de barre du haut (23/12/2026, Luc) : la barre
          d'onglets et le menu du profil la remplacent ; invisible sur PC. */}
      <MobileNav report={animeReportContext} />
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
          } as-totop as-above-tabbar transform transition-[opacity,transform] duration-as3 ease-as-out fixed bottom-24 lg:bottom-14 right-0 z-[500]`}
        >
          <ArrowUpCircleIcon className="w-10 h-10 text-white" />
        </button>
      )}
    </>
  );
}
