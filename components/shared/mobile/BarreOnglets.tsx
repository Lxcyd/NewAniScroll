import {
  BookmarkIcon as BookmarkSolid,
  HomeIcon as HomeSolid,
  SparklesIcon as SparklesSolid,
  UserIcon,
} from "@heroicons/react/24/solid";
import { BookmarkIcon, HomeIcon, MagnifyingGlassIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { useSession } from "next-auth/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FrameImage } from "@/components/profile/FramedAvatar";
import { pickAvatar } from "@/lib/auth/avatar";
import { useSearch } from "@/lib/context/isOpenState";
import { useMountedOnce } from "@/lib/hooks/useMountedOnce";
import { CLOCHE_EVENT, clocheDemandee } from "@/lib/notifications/cloche";
import { useNotifications } from "@/lib/notifications/useNotifications";
import { prendsPriorite, rendsPriorite } from "@/lib/ui/priorite";
import { AttenteDoigt, enlevePremiere, premiereImage, resteAGlisser } from "@/components/notifications/Attente";
import { useSonne } from "@/lib/notifications/useSonne";
import { isFrameAsset } from "@/lib/profile/frames";
import { profileHref } from "@/lib/profile/href";
import { usePlayerFullscreen } from "@/lib/player/usePlayerFullscreen";
import { demandeListe, lireOnglet, TAB_EVENT } from "@/lib/profile/tabHash";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { getDataSaver } from "@/lib/prefs/dataSaver";
import { apresChargement } from "@/lib/ui/afterLoad";
import { signalementCourant } from "@/lib/mobile/signalement";
import type { AnimeReportContext } from "../ReportModal";

const chargeCloche = () => import("@/components/notifications/Cloche");
const ClocheSheet = dynamic(chargeCloche, { ssr: false });
const AccountSheet = dynamic(() => import("./AccountSheet"), { ssr: false });
const AuthModal = dynamic(() => import("@/components/auth/AuthModal"), { ssr: false });

/**
 * LA BARRE DU BAS, UNE SEULE POUR TOUT LE SITE (24/12/2026, Luc : « elle doit rester en
 * permanence » ; docs/mobile/README.md). Montee par _app hors des pages : ni une
 * navigation, ni un ecran de chargement, ni une fiche ne la remonte. Le dernier onglet
 * est l'avatar : il ouvre le menu du profil (AccountSheet).
 */
const SANS_BARRE = /^\/(_offline|_error|admin(\/.*)?)?$/;

export default function BarreOnglets() {
  const router = useRouter();
  return SANS_BARRE.test(router.pathname) ? null : <Barre />;
}

function Barre() {
  const { data: session }: { data: any } = useSession();
  const { t } = useTranslation();
  const router = useRouter();
  // `useSearch()` peut rendre `undefined` : les pages d'erreur
  // sont hors du fournisseur. On ne fait pas tomber la barre pour un bouton.
  const search = useSearch();
  const { nonLues: unreadCount } = useNotifications();
  const { pastille } = useSonne(unreadCount);
  /* Lecteur en plein ecran, telephone debout : la barre passait par-dessus la video. */
  const pleinEcran = usePlayerFullscreen();
  const [menu, setMenu] = useState(false);
  /** L'anime a l'ecran quand le menu s'ouvre, pour « Signaler un probleme ». */
  const [report, setReport] = useState<AnimeReportContext | null>(null);
  const menuMonte = useMountedOnce(menu);
  const [auth, setAuth] = useState<"signin" | "signup" | null>(null);
  const [vueAuth, setVueAuth] = useState<"signin" | "signup">("signin");
  const authMonte = useMountedOnce(!!auth);
  const [cloche, setCloche] = useState(false);
  const clocheMontee = useMountedOnce(cloche);
  /* Dessinee d'avance, cachee, quand la page est au repos : l'appui ne fait que la glisser. */
  const [avance, setAvance] = useState(false);
  useEffect(() => {
    if (!isTouchUI() || getDataSaver()) return;
    let id = 0;
    void apresChargement().then(() => (id = window.setTimeout(() => setAvance(true), 1500)));
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    const ouvre = () => {
      if (!clocheDemandee()) return;
      prendsPriorite();
      if (premiereImage()) setDeja(0);
      setCloche(true);
    };
    ouvre();
    window.addEventListener(CLOCHE_EVENT, ouvre);
    return () => window.removeEventListener(CLOCHE_EVENT, ouvre);
  }, []);

  /* Le menu du profil s'ouvre : la cloche est a un appui, on n'attend plus la page. */
  useEffect(() => {
    if (menu) setAvance(true);
  }, [menu]);
  /** Son code est la. Sinon, des cartes grises tiennent la place (Attente). */
  const [codeLa, setCodeLa] = useState(false);
  const [deja, setDeja] = useState<number | null>(null);
  useEffect(() => {
    if (!(cloche || avance) || codeLa) return;
    let la = true;
    void chargeCloche().then(() => {
      if (!la) return;
      setDeja(resteAGlisser());
      setCodeLa(true);
    }).catch(() => {});
    return () => void (la = false);
  }, [cloche, avance, codeLa]);
  // Les fois suivantes, il monte du bas.
  useEffect(() => {
    if (!cloche && !premiereImage()) setDeja(null);
  }, [cloche]);
  // Le vrai menu est peint : le gris du HTML (alerte, app fermee) s'en va.
  useEffect(() => {
    if (cloche && codeLa) enlevePremiere();
  }, [cloche, codeLa]);

  useEffect(() => {
    document.body.classList.add("has-tabbar");
    return () => document.body.classList.remove("has-tabbar");
  }, []);

  /* Le prefixe de langue ramene a /en : les adresses /fr/... sont reecrites vers
     l'arbre /en (next.config.js), et toutes les comparaisons ci-dessous visent
     /en. Sans ca, sur une adresse francaise, aucun onglet n'etait surligne, la
     barre « lecture » ne s'appliquait pas, et une page statique (rendue en /en
     au build) ne s'hydratait pas avec le meme onglet que le serveur. */
  const chemin = (u?: string) => (u?.split(/[?#]/)[0] || "").replace(/^\/fr(?=\/|$)/, "/en");
  /* L'onglet s'allume des l'appui, sans attendre la page. */
  const [vers, setVers] = useState<string | null>(null);
  useEffect(() => {
    const part = (url: string, o?: { shallow?: boolean }) => !o?.shallow && setVers(url);
    const fini = () => setVers(null);
    router.events.on("routeChangeStart", part);
    router.events.on("routeChangeComplete", fini);
    router.events.on("routeChangeError", fini);
    return () => {
      router.events.off("routeChangeStart", part);
      router.events.off("routeChangeComplete", fini);
      router.events.off("routeChangeError", fini);
    };
  }, [router.events]);
  const path = chemin(vers ?? router.asPath);
  const onWatch = chemin(router.asPath).startsWith("/en/anime/watch");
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

  const avatar = pickAvatar(session?.user);
  const cadre = session?.user?.frame;
  const profilOn = menu || (chezMoi && !surListe) || /^\/en\/(settings|schedule)/.test(path);

  const cls = (on: boolean) =>
    `as-tab flex h-full w-full flex-col items-center justify-center gap-[3px] transition-colors ${on ? "text-action" : "text-white/60"}`;
  const nom = "max-w-full truncate font-karla text-[12px] font-bold leading-[14px]";
  const lien = (href: string, label: string, on: boolean, Icon: any, IconOn: any, clic?: (e: React.MouseEvent) => void) => {
    const I = on ? IconOn : Icon;
    return (
      <Link
        href={href}
        className={`${cls(on)} as-press`}
        aria-current={on ? "page" : undefined}
        onClick={clic ?? ((e) => {
          // Une fiche la couvre : l'onglet de la page dessous ferme la fiche.
          if (on && document.querySelector(".as-fiche-sheet:not([data-gardee])")) {
            e.preventDefault();
            return void window.dispatchEvent(new Event("aniscroll:ferme-fiche"));
          }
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
      <nav
        aria-label="Navigation"
        className={`as-tabbar ${onWatch ? "as-tabbar-watch " : ""}fixed bottom-0 left-0 right-0 z-[900] lg:hidden border-t border-white/10 bg-[#17171f]`}
        style={{ paddingBottom: "var(--as-tab-bas)", display: pleinEcran ? "none" : undefined }}
      >
        <ul className="mx-auto flex h-[56px] max-w-[560px] items-stretch justify-around px-1 [&>li]:flex [&>li]:min-w-0 [&>li]:flex-1">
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
            <button type="button" className={`${cls(profilOn)} as-tab-profil`} aria-haspopup="dialog" aria-expanded={menu} onClick={() => {
              setReport(signalementCourant());
              setMenu(true);
            }}>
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
                  <span ref={pastille} data-pastille="" className="absolute -right-2 -top-1 h-4 min-w-[16px] rounded-full bg-action px-1 text-center text-[10px] font-bold leading-4 text-white ring-2 ring-[#17171f]">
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
      {cloche && !codeLa && !premiereImage() && <AttenteDoigt titre={String(t("notifications.title"))} onClose={() => (rendsPriorite(), setCloche(false))} />}
      {codeLa && (clocheMontee || avance) && (
        <ClocheSheet
          garde
          deja={deja}
          open={cloche}
          onClose={() => setCloche(false)}
          onAuth={() => {
            setVueAuth("signin");
            setAuth("signin");
          }}
        />
      )}
      {authMonte && <AuthModal open={!!auth} initialView={vueAuth} onClose={() => setAuth(null)} />}
    </>
  );
}
