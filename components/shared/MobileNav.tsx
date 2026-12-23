import {
  BookmarkIcon as BookmarkSolid,
  HomeIcon as HomeSolid,
  SparklesIcon as SparklesSolid,
  UserIcon,
} from "@heroicons/react/24/solid";
import { BookmarkIcon, ChevronLeftIcon, HomeIcon, MagnifyingGlassIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { useSession } from "next-auth/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePageBack } from "@/components/fiche/PageCloseButton";
import { FrameImage } from "@/components/profile/FramedAvatar";
import { pickAvatar } from "@/lib/auth/avatar";
import { useSearch } from "@/lib/context/isOpenState";
import { useMountedOnce } from "@/lib/hooks/useMountedOnce";
import { useNotifications } from "@/lib/notifications/useNotifications";
import { isFrameAsset } from "@/lib/profile/frames";
import { profileHref } from "@/lib/profile/href";
import { demandeListe, lireOnglet, TAB_EVENT } from "@/lib/profile/tabHash";
import type { AnimeReportContext } from "./ReportModal";

const AccountSheet = dynamic(() => import("./mobile/AccountSheet"), { ssr: false });
const AuthModal = dynamic(() => import("@/components/auth/AuthModal"), { ssr: false });

type MobileNavProps = {
  /** L'anime de la page, pour « Signaler un probleme » du menu. */
  report?: AnimeReportContext | null;
};

/**
 * LA NAVIGATION SOUS 1024 PX (docs/mobile/README.md) : barre d'onglets en bas,
 * et rien en haut (23/12/2026, Luc : « une vraie interface mobile, on n'a pas de
 * navbar »). Le dernier onglet est l'avatar : il ouvre le menu du profil
 * (AccountSheet), qui porte tout ce que la barre du haut portait.
 *
 * Montee par <Navbar>, ou directement par les pages sans barre du haut
 * (CatalogGrid, recent…) — jamais les deux. `owner` compte les instances pour
 * que la classe de <body> ne tombe qu'au demontage de la derniere.
 */
let owner = 0;

/** Pages ouvertes depuis une autre : fleche de retour en haut, qui defile. Les
    Parametres et les catalogues ont la leur dans leur propre en-tete. */
const SOUS_PAGE = /^\/en\/(schedule|about|contact|dmca|sources|auth\/)|^\/reset-password/;

export default function MobileNav({ report = null }: MobileNavProps) {
  const { data: session, status }: { data: any; status: string } = useSession();
  const { t } = useTranslation();
  const router = useRouter();
  // `useSearch()` peut rendre `undefined` : <MobileNav> est monte par des pages
  // d'erreur hors du fournisseur. On ne fait pas tomber la barre pour un bouton.
  const search = useSearch();
  const { unreadCount } = useNotifications();
  const [menu, setMenu] = useState(false);
  const menuMonte = useMountedOnce(menu);
  const [auth, setAuth] = useState<"signin" | "signup" | null>(null);
  const [vueAuth, setVueAuth] = useState<"signin" | "signup">("signin");
  const authMonte = useMountedOnce(!!auth);

  useEffect(() => {
    owner++;
    document.body.classList.add("has-tabbar");
    return () => {
      owner--;
      if (owner <= 0) document.body.classList.remove("has-tabbar");
    };
  }, []);

  /* Le prefixe de langue ramene a /en : les adresses /fr/... sont reecrites vers
     l'arbre /en (next.config.js), et toutes les comparaisons ci-dessous visent
     /en. Sans ca, sur une adresse francaise, aucun onglet n'etait surligne, la
     barre « lecture » ne s'appliquait pas, et une page statique (rendue en /en
     au build) ne s'hydratait pas avec le meme onglet que le serveur. */
  const path = (router?.asPath?.split(/[?#]/)[0] || "").replace(/^\/fr(?=\/|$)/, "/en");
  const onWatch = path.startsWith("/en/anime/watch");
  // Classe sur <body> plutot qu'un `body:has(.as-tabbar-watch)` en CSS : sous
  // Safari, un :has() sur body revalide la page entiere a chaque mutation.
  useEffect(() => {
    document.body.classList.toggle("tabbar-watch", onWatch);
    return () => document.body.classList.remove("tabbar-watch");
  }, [onWatch]);

  /* Ma liste et Profil sont la meme page, a deux onglets differents. */
  const profil = session ? profileHref(session.user) : "/en/my-list";
  const chezMoi = path === profil || path === "/en/my-list";
  const [surListe, setSurListe] = useState(false);
  useEffect(() => {
    const lis = () => setSurListe(lireOnglet() === "list");
    lis();
    const evts = ["hashchange", "popstate", TAB_EVENT];
    evts.forEach((e) => window.addEventListener(e, lis));
    return () => evts.forEach((e) => window.removeEventListener(e, lis));
  }, [router?.asPath]);

  const retour = usePageBack();
  // Le profil de quelqu'un d'autre : la fleche se pose sur sa banniere.
  const surBanniere = status !== "loading" && !chezMoi && /^\/en\/profile\/(?!me$)/.test(path);
  const avatar = pickAvatar(session?.user);
  const cadre = session?.user?.frame;
  const profilOn = menu || (chezMoi && !surListe) || /^\/en\/(settings|schedule)/.test(path);

  const cls = (on: boolean) =>
    `as-tab flex h-full w-full flex-col items-center justify-center gap-[3px] transition-colors ${on ? "text-action" : "text-white/60"}`;
  const nom = "max-w-full truncate font-karla text-[11px] font-semibold leading-[14px]";
  const lien = (href: string, label: string, on: boolean, Icon: any, IconOn: any, clic?: (e: React.MouseEvent) => void) => {
    const I = on ? IconOn : Icon;
    return (
      <Link
        href={href}
        className={`${cls(on)} as-press`}
        aria-current={on ? "page" : undefined}
        onClick={clic ?? ((e) => {
          // Appui sur l'onglet deja ouvert : remonter, comme dans une app.
          if (!on || path !== href.split(/[?#]/)[0] || window.scrollY < 40) return;
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: "smooth" });
        })}
      >
        <I className="h-6 w-6" aria-hidden />
        <span className={nom}>{label}</span>
      </Link>
    );
  };

  return (
    <>
      <div className="as-haut-voile lg:hidden" aria-hidden />
      {(surBanniere || SOUS_PAGE.test(path)) && (
        <div className={`as-sous-page lg:hidden ${surBanniere ? "as-sous-page-nu" : ""}`}>
          <button type="button" onClick={retour} aria-label={t("common.back")}>
            <ChevronLeftIcon className="h-5 w-5" strokeWidth={2.4} />
          </button>
          {/* Les autres sous-pages ont deja leur grand titre. */}
          {path.startsWith("/en/schedule") && <h1>{t("nav.schedule")}</h1>}
        </div>
      )}
      <nav
        aria-label="Navigation"
        className={`as-tabbar ${onWatch ? "as-tabbar-watch " : ""}fixed bottom-0 left-0 right-0 z-[900] lg:hidden border-t border-white/10 bg-[#17171f]`}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="mx-auto flex h-[60px] max-w-[560px] items-stretch justify-around px-1 [&>li]:flex [&>li]:min-w-0 [&>li]:flex-1">
          <li>{lien("/en", t("nav.home"), path === "/en" || path === "/en/" || path === "/", HomeIcon, HomeSolid)}</li>
          <li>{lien("/en/discover", t("nav.discover"), path.startsWith("/en/discover"), SparklesIcon, SparklesSolid)}</li>
          <li>
            <button type="button" className={cls(path.startsWith("/en/search"))} onClick={() => search?.setIsOpen(true)}>
              <MagnifyingGlassIcon className="h-6 w-6" strokeWidth={path.startsWith("/en/search") ? 2.4 : 1.5} aria-hidden />
              <span className={nom}>{t("nav.search")}</span>
            </button>
          </li>
          <li>{lien(`${profil}#list`, t("nav.myList"), chezMoi && surListe && !menu, BookmarkIcon, BookmarkSolid, (e) => {
              // La section Ma liste, pas le haut du profil. Deja sur le profil :
              // sur place, Next ne previendrait pas la page (tabHash.ts).
              if (e.metaKey || e.ctrlKey) return;
              if (chezMoi) e.preventDefault();
              demandeListe(chezMoi);
            })}</li>
          <li>
            <button type="button" className={`${cls(profilOn)} as-tab-profil`} aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)}>
              {/* La photo dans SA boite ronde, comme dans la barre du PC : posee nue
                  dans une grille, une photo en hauteur debordait du rond, sous le
                  cadre, et on voyait deux images. Le cadre fait deja la bordure. */}
              <span className={`relative block h-[26px] w-[26px] rounded-full ${profilOn && !isFrameAsset(cadre) ? "ring-2 ring-action" : ""}`}>
                <span className="block h-[26px] w-[26px] overflow-hidden rounded-full bg-white/20">
                  {avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatar} alt="" className="block h-[26px] w-[26px] max-w-none object-cover" />
                  ) : (
                    <UserIcon className="h-full w-full translate-y-[2px]" aria-hidden />
                  )}
                </span>
                {isFrameAsset(cadre) && (
                  <FrameImage asset={cadre} className="pointer-events-none absolute -left-[10%] -top-[10%] h-[120%] w-[120%] max-w-none select-none" />
                )}
                {unreadCount > 0 && (
                  <span className="absolute -right-2 -top-1 h-4 min-w-[16px] rounded-full bg-action px-1 text-center text-[10px] font-bold leading-4 text-white ring-2 ring-[#17171f]">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </span>
              <span className={nom}>{t("nav.profile")}</span>
            </button>
          </li>
        </ul>
      </nav>
      {menuMonte && (
        <AccountSheet
          open={menu}
          onClose={() => setMenu(false)}
          report={report}
          onAuth={(vue) => {
            setVueAuth(vue);
            setAuth(vue);
          }}
        />
      )}
      {authMonte && <AuthModal open={!!auth} initialView={vueAuth} onClose={() => setAuth(null)} />}
    </>
  );
}
