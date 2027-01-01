import "@/lib/fonts";
import "../styles/globals.css";
import "../styles/scrollbar.css";
import "react-loading-skeleton/dist/skeleton.css";
/* Tout le CSS propre au telephone, dans son fichier (cf. docs/mobile/README.md) :
   chaque regle y est sous une media query mobile, le PC ne le lit pas. */
import "../styles/mobile.css";
import "../styles/playlists.css";
import "../styles/affiches.css";
import "../styles/sorties.css";
import "../styles/historique.css";
import Head from "next/head";
import * as boite from "@/lib/notifications/boite";
import { useAppui } from "@/lib/notifications/appui";
import { useVersionNeuve } from "@/lib/navigation/versionNeuve";
import dynamic from "next/dynamic";
import Router, { useRouter } from "next/router";
import RouteProgress from "@/components/shared/RouteProgress";
import Isole from "@/components/shared/Isole";
import { SessionProvider, signOut, useSession } from "next-auth/react";
import { publishSession } from "@/lib/auth/clientSession";
import { noteSession } from "@/lib/auth/sessionOnglets";
import { SkeletonTheme } from "react-loading-skeleton";
import { SearchProvider, useSearch } from "@/lib/context/isOpenState";
import { WatchPageProvider } from "@/lib/context/watchPageProvider";
import I18nProvider from "@/lib/i18n/I18nProvider";
import { useEffect, useRef, useState } from "react";
import { unixTimestampToRelativeTime } from "@/lib/utils/getTimes";
import { asCssVars, BRAND } from "@/lib/theme";
import { applyAccent, getAccent } from "@/lib/prefs/accentColor";
import NoticeStack from "@/components/shared/NoticeStack";
import NouvelAn from "@/components/shared/NouvelAn";
import TeleGate from "@/components/tele/TeleGate";
import MobileRuntime from "@/components/mobile/MobileRuntime";
import PagesGardees from "@/components/mobile/PagesGardees";
import { videVieuxCache } from "@/lib/mobile/cacheNeuf";
import { protegeStockage } from "@/lib/mobile/stockage";
import { redemandeMorceaux } from "@/lib/ui/morceaux";
import { veilleAffiches } from "@/lib/images/affichesManquantes";
import BarreOnglets from "@/components/shared/mobile/BarreOnglets";
import { useAchievement } from "@/lib/badges/achievementStore";
import EpisodeTransitionOverlay from "@/components/shared/episodeTransitionOverlay";
import { notify } from "@/lib/notifications/noticeStore";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { getSyncPrefs, setSyncPrefs } from "@/lib/prefs/syncPrefs";
import { useMountedOnce } from "@/lib/hooks/useMountedOnce";
import type { SyncDirection } from "@/components/shared/SyncDirectionModal";
import { useTranslation } from "react-i18next";
import type { AppProps } from "next/app";
import type { i18n as I18n } from "i18next";
import { poseGardeAnilist } from "@/lib/anilist/garde";
import { installAnilistWriteGuard } from "@/lib/anilist/writeGuard";
import { installPopupLinks, onSheetWanted } from "@/lib/fiche/popupLinks";
import { AfterLoad, apresChargement, useAfterLoadAll } from "@/lib/ui/afterLoad";
import { quandLibre } from "@/lib/ui/priorite";
import { AttentePC } from "@/components/notifications/Attente";
import { usePanneau } from "@/lib/notifications/panneau";
import { oublieListes } from "@/lib/home/homeStore";
import { oublieCopie } from "@/lib/profile/copieProfil";
import { installPageTransitions } from "@/lib/ui/pageTransition";
import { installImageFade } from "@/lib/ui/imageFade";

/* Pas la barre « Installer » que Chrome affiche de lui-meme a l'arrivee. Le bouton des reglages est
   parti (26/12/2026) ; l'installation reste dans le menu du navigateur. */
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", (e) => e.preventDefault());

redemandeMorceaux();

/* Hors de aniscroll.com, aucune mutation ne part vers AniList (localhost,
   dev, previews) — posé avant tout effet, au chargement du module. */
if (typeof window !== "undefined") installAnilistWriteGuard();
/* Un stop d'AniList arrete toutes les lectures, dans tous les onglets. */
poseGardeAnilist();

/*
 * Everything below is mounted by _app on EVERY page, and none of it renders a
 * single node before something happens — a hover, a keypress, a fetch that says
 * "there is a changelog to show". Static imports put all of it in the shared
 * `_app` chunk, which is the one file no visitor can avoid downloading; a
 * `dynamic` import moves it to its own chunk fetched after hydration (or, for
 * the palette, only on the first open) without changing WHEN any of it appears.
 *
 * ssr:false is correct for all of them because all of them render `null` on the
 * server today: the palette's dialog is closed, the changelog hasn't fetched,
 * the health banner returns null unconditionally, and the hover preview bails on
 * `typeof document === "undefined"`. So the server HTML is byte-identical.
 */
const SearchPalette = dynamic(() => import("@/components/shared/searchPalette"), {
  ssr: false,
});
const ChangeLogs = dynamic(() => import("../components/shared/changelogs"), {
  ssr: false,
});
const AnilistHealthBanner = dynamic(
  () => import("../components/shared/AnilistHealthBanner"),
  { ssr: false },
);
/* Notifications site ferme : reveille l'abonnement, montre la carte, suit l'appui. */
const PushRuntime = dynamic(() => import("@/components/notifications/PushRuntime"), {
  ssr: false,
});
/** L'appui sur une alerte du systeme, des l'hydratation. */
const Appui = () => (useAppui(), useVersionNeuve(), null);
/* `<Link>` precharge les pages visibles : une trentaine de fichiers, qui passaient devant les affiches
   du menu qu'on vient d'ouvrir. Une page demandee (`priority`) n'attend pas. */
if (typeof window !== "undefined")
  Router.ready(() => {
    const r = Router.router!;
    const charge = r.prefetch.bind(r);
    r.prefetch = async (url, as, o) => {
      if (!o?.priority) await quandLibre();
      return charge(url, as, o);
    };
  });
/* Le panneau des notifications sur PC : hors des pages, il reste quand on navigue. */
const PanneauPC = dynamic(() => import("@/components/notifications/PanneauPC"), { ssr: false, loading: () => <PanneauAttendu /> });
function PanneauAttendu() {
  const { t } = useTranslation();
  const { quoi } = usePanneau();
  /* Vu seulement si on l'a deja ouvert (`data-panneau-la`). */
  return typeof document === "undefined" ? null : <AttentePC quoi={quoi} titre={String(t(quoi === "reglages" ? "settings.title" : "notifications.title"))} />;
}
/** Apres la page, ou des qu'on s'approche de la cloche. */
function PanneauGate() {
  const { voulu } = usePanneau();
  return useAfterLoadAll() || voulu ? <PanneauPC /> : null;
}
const HoverPreviewProvider = dynamic(
  () => import("@/components/shared/HoverPreview/HoverPreviewProvider"),
  { ssr: false },
);
const SyncDirectionModal = dynamic(
  () => import("@/components/shared/SyncDirectionModal"),
  { ssr: false },
);
const DangerConfirmModal = dynamic(
  () => import("@/components/shared/DangerConfirmModal"),
  { ssr: false },
);
/* En différé, et pour une raison mesurable : ce composant tire le catalogue des
   badges (176 définitions) et son jeu d'icônes (137 composants react-icons).
   Statique, tout cela entrerait dans le chunk partagé que PERSONNE ne peut
   éviter — celui-là même qu'on a divisé par deux le 26/08 (devlog/infra.md). */
const AchievementToast = dynamic(
  () => import("@/components/shared/AchievementToast"),
  { ssr: false },
);
/* Squelette de navigation vers une page de lecture, et les prechauffages de
   donnees (fiche, profil, pages du menu). Rien a rendre avant une navigation. */
const RouteSkeleton = dynamic(
  () => import("@/components/shared/RouteSkeleton"),
  { ssr: false },
);
/* La fiche en pop-up (docs/PRECHARGEMENT-PLAN.md §3) : l'écouteur de liens est
   ici (léger), la feuille dans son chunk, montée au repos ou au premier clic. */
const FicheSheet = dynamic(() => import("@/components/fiche/FicheSheet"), {
  ssr: false,
});
function FicheSheetGate() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const stop = installPopupLinks();
    onSheetWanted(() => setOn(true));
    let vivant = true;
    void apresChargement().then(() => vivant && setOn(true));
    return () => {
      vivant = false;
      stop();
      onSheetWanted(null);
    };
  }, []);
  return on ? <FicheSheet /> : null;
}

/** Mounts the palette on its first open — see useMountedOnce. */
function SearchPaletteMount() {
  const { isOpen } = useSearch();
  return useMountedOnce(isOpen) ? <SearchPalette /> : null;
}

// Cloudflare Worker base. The same Worker that proxies HLS also serves a few
// endpoints offloaded from Vercel to cut Fluid Active CPU: /w/track (analytics),
// /w/broadcast and /w/health (polled banners). Mirrors the default used by the
// player (UniversalPlayer / lib/extractors). When the env var is unset we fall
// back to the Vercel routes so nothing breaks in local dev.
const WORKER_BASE =
  (process.env.NEXT_PUBLIC_PROXY_BASE as string | undefined) ||
  "https://proxy.aniscroll.com";

/**
 * Rend la session du provider lisible hors de React (lib/auth/clientSession) :
 * la synchro AniList de fond la lit la au lieu de refaire `/api/auth/session`.
 */
function SessionBridge() {
  const { data, status } = useSession();
  useEffect(() => {
    // Révoquée côté serveur (mot de passe changé ailleurs, 29/11/2026).
    if ((data as any)?.user?.revoked) void signOut({ redirect: false });
    publishSession(status, data);
    if (status !== "loading") noteSession(data);
    if (status === "unauthenticated") {
      oublieListes();
      // Sans reseau, la session est illisible : ce n'est pas une deconnexion.
      if (navigator.onLine !== false) oublieCopie();
    }
  }, [status, data]);
  return null;
}

/**
 * First-login sync bootstrap. Lives INSIDE <SessionProvider> so it can read the
 * live AniList session via useSession(). On the first authenticated load after
 * connecting AniList it:
 *   1. flips the sync master toggle ON (default behaviour),
 *   2. shows a toast confirming sync is now active,
 *   3. opens the one-time direction chooser (AniList → local, or local →
 *      AniList), recording the answer in `directionChosen` so it never re-nags.
 *
 * The `directionChosen` flag is the single guard: once the user has answered
 * (here or in Settings), this component does nothing on subsequent loads and
 * the normal background resync in MyApp takes over.
 */
function SyncBootstrap() {
  const { data: session, status } = useSession();
  const { t } = useTranslation();
  const [showDirection, setShowDirection] = useState(false);
  const [busy, setBusy] = useState(false);

  const isConnected = !!(session as any)?.user?.token;

  useEffect(() => {
    if (status === "loading") return;
    // Disconnected: turn sync off (a logged-out user has no AniList account to
    // sync with) and clear `directionChosen` so a future reconnect re-asks the
    // direction question fresh. Only write when something actually changes, to
    // avoid a redundant storage event on every render.
    if (!isConnected) {
      const p = getSyncPrefs();
      if (p.enabled || p.directionChosen) {
        setSyncPrefs({ enabled: false, directionChosen: false });
      }
      return;
    }
    const prefs = getSyncPrefs();
    if (prefs.directionChosen) return; // already answered once — don't re-nag.

    // First connect → ask whether (and how) to sync. We DON'T pre-enable here:
    // the popup itself is the enable action, and "Don't sync" must leave it off.
    setShowDirection(true);
  }, [isConnected, status]);

  const choose = async (direction: SyncDirection) => {
    // "Don't sync" — leave both lists untouched, sync stays off.
    if (direction === "off") {
      setSyncPrefs({ enabled: false, directionChosen: true });
      notify.message(t("settings.sync.dismissedToast"));
      setShowDirection(false);
      return;
    }

    setBusy(true);
    // Picking a direction enables sync (+ confirmation toast, same style as the
    // "list entry saved" toast).
    setSyncPrefs({ enabled: true });
    notify.success(t("settings.sync.enabledToast"), {
      description: t("settings.sync.enabledToastDesc"),
    });
    try {
      // Loaded here rather than at the top of the file: the sync engine is a
      // reconciler for the whole AniList list, and nothing on the site touches
      // it until the visitor picks a direction (here) or the idle resync below
      // fires — neither of which is on any page's first-paint path.
      const { fullSyncFromAniList, fullSyncToAniList, runAutoPauseSweep } =
        await import("@/lib/list/syncEngine");
      const r =
        direction === "fromAniList"
          ? await fullSyncFromAniList({ replace: true })
          : await fullSyncToAniList();
      if (r.ok) {
        notify.success(
          direction === "fromAniList"
            ? t("settings.sync.synced", { count: r.count })
            : t("settings.sync.pushed", { count: r.count }),
        );
        await runAutoPauseSweep().catch(() => {});
      } else {
        notify.error(t("settings.sync.syncFailed"));
      }
    } finally {
      // Record the answer whatever the outcome so we don't re-prompt on every
      // load after a transient AniList failure — the user can still use
      // "Resync now" / the Settings toggle to retry.
      setSyncPrefs({ directionChosen: true });
      setBusy(false);
      setShowDirection(false);
    }
  };

  const cancel = () => {
    // Dismissing the prompt (backdrop / no pick) = same as "Don't sync": leave
    // sync off, mark it answered so it doesn't reopen on every navigation.
    setSyncPrefs({ enabled: false, directionChosen: true });
    setShowDirection(false);
  };

  return (
    <SyncDirectionModal
      open={showDirection}
      onChoose={choose}
      onCancel={cancel}
      busy={busy}
    />
  );
}

/**
 * Cloud backup bootstrap, for an AniScroll account (session.user.uid).
 *
 * Kept apart from SyncBootstrap on purpose: that one negotiates with AniList,
 * this one only mirrors the device's own stores to our database. A visitor can
 * have either, both, or neither.
 *
 * On the first authenticated render it pulls, applies what is unambiguous, and
 * only opens the merge modal for the categories that moved on both sides. Then
 * it subscribes to the stores for the rest of the session.
 */
/**
 * Démarre l'évaluateur de badges, pour TOUT LE MONDE — invités compris.
 *
 * Les badges se calculent depuis les stores de l'appareil (localStorage), pas
 * depuis un compte : quelqu'un qui n'est pas connecté en gagne comme les
 * autres, ils vivent simplement sur sa machine jusqu'au jour où il s'inscrit
 * (`snapshotAll()` les emporte alors, cf. lib/list/cloudSync.ts).
 *
 * Chargé en différé : le module n'entre pas dans le bundle initial, et rien de
 * tout ceci ne tourne avant que la page soit rendue.
 */
/** Vrai quand la synchro a depose les donnees du compte ; faux apres 20 s sans elles. */
function badgesDuCompte(): Promise<boolean> {
  if ((window as any).__aniscrollCloudPulled) return Promise.resolve(true);
  return new Promise((ok) => {
    const fini = (v: boolean) => () => {
      clearTimeout(t);
      window.removeEventListener("aniscroll:cloudPullDone", oui);
      ok(v);
    };
    const oui = fini(true);
    const t = setTimeout(fini(false), 20_000);
    window.addEventListener("aniscroll:cloudPullDone", oui);
  });
}

function BadgesBootstrap() {
  const { data: session, status } = useSession();
  const createdAt = (session as any)?.user?.createdAt as number | undefined;
  const anilistLinked = !!(session as any)?.user?.anilistId;
  const hasAvatar = !!(session as any)?.user?.image;

  useEffect(() => {
    if (status === "loading") return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    (async () => {
      /* Attendre que le navigateur souffle : l'import (~16 Ko gz) et la
         première évaluation complète tombaient en pleine hydratation. */
      await apresChargement();
      if (cancelled) return;
      const badges = await import("@/lib/badges/evaluate");
      if (cancelled) return;
      /* « Un an ici » a besoin de la date de création du compte. Un invité n'en
         a pas : le badge reste « pas encore mesurable » plutôt que d'être
         compté depuis une date inventée. */
      badges.setAccountCreatedAt(createdAt ?? null);
      badges.setSignedIn(status === "authenticated");
      /* Les gestes qui n'appartiennent a aucune page (sequence de touches,
         console, changements de langue en rafale). Deux ecouteurs et un
         intervalle qui s'eteint : rien qui tourne en continu. */
      const { startGestures } = await import("@/lib/badges/gestures");
      const stopGestures = startGestures();
      stop = stopGestures;
      /* CONNECTE : les badges du compte d'abord (24/12/2026, Luc : « AniList lie »
         regagne a chaque connexion). La deconnexion vide la collection de
         l'appareil ; evaluer avant que le compte l'ait rendue, c'est annoncer
         comme neuf ce qu'il possede deja. Sans reponse (panne, conflit), on evalue
         quand meme, mais les ETATS ci-dessous attendent la prochaine page. */
      const complet = status !== "authenticated" || (await badgesDuCompte());
      if (cancelled) return stopGestures();
      /* « Compte lie » se LIT sur la session : il n'y a aucun geste a
         intercepter, et le lire ici le rend retroactif pour tous ceux qui
         avaient deja lie leur compte avant que les badges existent. */
      if (complet && (anilistLinked || hasAvatar)) {
        const { recordFlag } = await import("@/lib/badges/facts");
        if (anilistLinked) recordFlag("anilistLinked");
        /* Idem pour « Avatar » : la photo de profil est un ETAT, pas un geste.
           La lire ici la rend retroactive, et evite d'aller instrumenter les
           trois endroits d'ou elle peut changer. */
        if (hasAvatar) recordFlag("avatar");
      }
      const stopEval = badges.start();
      stop = () => { stopEval(); stopGestures(); };
    })();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [status, createdAt, anilistLinked, hasAvatar]);

  return null;
}

/**
 * La garde qui empêche le chunk des badges d'être chargé pour rien.
 *
 * `dynamic()` ne suffit pas à lui seul : le composant est rendu sur toutes les
 * pages, donc son chunk partirait à chaque chargement du site — exactement ce
 * qu'on voulait éviter. Cette garde-ci ne dépend que du store d'achievements,
 * qui pèse quelques lignes et n'importe ni le catalogue ni les icônes. Le vrai
 * composant, et ses cent trente-sept icônes, ne sont demandés qu'au moment où
 * un badge tombe réellement.
 */
function AchievementGate() {
  const ach = useAchievement();
  if (!ach) return null;
  return <AchievementToast />;
}

/**
 * Même idée pour l'aperçu au survol : le provider se désactive lui-même hors
 * d'un vrai pointeur (HoverPreviewProvider, `(hover: hover) and (pointer:
 * fine)`), mais son chunk (~40 Ko gz : carte, TrailerStage, icônes) partait
 * quand même sur chaque téléphone. On ne le monte que là où il peut servir, et
 * on suit le changement si l'appareil bascule (souris branchée sur une tablette).
 */
function HoverPreviewGate() {
  const [pointer, setPointer] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    /* Et l'ecran tactile, depuis l'apercu a l'appui long (HoverPreviewProvider,
       `touchMode`). Le chunk n'est charge qu'ici, apres l'hydratation. */
    const touch = window.matchMedia("(hover: none) and (pointer: coarse)");
    let vivant = true;
    const apply = () => {
      if (mq.matches) setPointer(true);
      // Au doigt, l'apercu demande un appui long : l'image de la page d'abord.
      else if (touch.matches) void apresChargement().then(() => vivant && setPointer(true));
    };
    apply();
    mq.addEventListener?.("change", apply);
    return () => {
      vivant = false;
      mq.removeEventListener?.("change", apply);
    };
  }, []);
  return pointer ? <HoverPreviewProvider /> : null;
}

/** Les ids des series terminees, pour la reprise a 0 (lib/list/finies). */
function FiniesBootstrap() {
  const { data: session, status } = useSession();
  const nom = (session as any)?.user?.name as string | undefined;
  useEffect(() => {
    if (status === "loading") return;
    const maj = () => void import("@/lib/list/finies").then((m) => m.majFinies(nom)).catch(() => {});
    maj();
    const evts = ["aniscroll:localList:change", "aniscroll:userlist", "aniscroll:cloudPullDone"];
    evts.forEach((e) => window.addEventListener(e, maj));
    return () => evts.forEach((e) => window.removeEventListener(e, maj));
  }, [nom, status]);
  return null;
}

function CloudSyncBootstrap() {
  const { data: session, status } = useSession();
  const { t } = useTranslation();
  const [conflicts, setConflicts] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const uid = (session as any)?.user?.uid as string | undefined;
  /* An AniList-linked account already gets the direction chooser
     (SyncDirectionModal) on connect, which asks the very same question with more
     options. Showing this warning on top of it means two modals for one
     decision, so the plain "replace this browser?" prompt is reserved for the
     AniScroll-account-only case. */
  const hasAniList = !!(session as any)?.user?.token;
  /* Declining is remembered for the tab, otherwise the warning would come
     back on every single navigation until the divergence is resolved. */
  const DECLINED = "aniscroll:cloudReplaceDeclined";

  useEffect(() => {
    if (status === "loading") return;
    let stop: (() => void) | null = null;
    let cancelled = false;

    (async () => {
      /* Deconnecte : `forget()` ne fait qu'effacer cette cle. Sans elle il n'y a
         rien a oublier, et le chunk (cloudSync + listes, file, historique,
         badges) n'est pas telecharge — c'est le cas de tout visiteur anonyme.
         La cle est recopiee de REV_KEY (lib/list/cloudSync.ts). */
      boite.deviens(uid ?? null);
      if (!uid) {
        try {
          if (!localStorage.getItem("aniscroll:cloudRev")) return;
        } catch {
          return;
        }
        (await import("@/lib/list/cloudSync")).forget();
        return;
      }
      const cloud = await import("@/lib/list/cloudSync");
      try {
        const result = await cloud.pullAll();
        if (cancelled) return;
        let declined = false;
        try {
          declined = sessionStorage.getItem(DECLINED) === "1";
        } catch {
          /* private mode — just ask again */
        }
        if (result.conflicts.length && !declined && !hasAniList)
          setConflicts(result.conflicts);
      } catch {
        // A failed pull must not stop the pushes: the device stays the source
        // of truth and will re-pull on the next load.
      } finally {
        boite.synchroFinie();
      }
      if (!cancelled) stop = cloud.start();
      /* Le fil d'activité AniList (03/11/2026) : en arrière-plan, sans bloquer
         la navigation, et au plus une fois toutes les 30 min. */
      if (!cancelled && hasAniList) {
        void import("@/lib/anilist/feedImport")
          .then((m) => m.syncAnilistFeed((session as any)?.user?.token, uid))
          .then(async (changed) => {
            /* Une fois l'import fini, un profil ouvert se met à jour (Luc) :
               ses props serveur sont relues, sans recharger toute la page. */
            if (!changed || cancelled || !/\/profile\//.test(window.location.pathname)) return;
            const Router = (await import("next/router")).default;
            void Router.replace(Router.asPath, undefined, { scroll: false });
          })
          .catch(() => {});
      }
    })();

    return () => {
      cancelled = true;
      stop?.();
    };
  }, [uid, status, hasAniList]);

  const replaceWithAccount = async () => {
    setBusy(true);
    try {
      const cloud = await import("@/lib/list/cloudSync");
      await cloud.pullAll({ force: true });
      // Wholesale replacement: reload rather than try to refresh every screen
      // in place. Same gesture as "restore defaults" in the settings.
      window.location.reload();
    } finally {
      setBusy(false);
      setConflicts([]);
    }
  };

  /* « Garder ce navigateur » (24/11/2026) : ce bouton s'appelait « Annuler »,
     et un nouveau membre a cru annuler sa connexion — qui avait déjà eu lieu.
     Il dit maintenant ce qu'il fait, et le fait : ce navigateur part sur le
     compte, au lieu d'un entre-deux qui reposait la question plus tard. */
  const decline = async () => {
    try {
      sessionStorage.setItem(DECLINED, "1");
    } catch {
      /* best-effort */
    }
    setBusy(true);
    try {
      await (await import("@/lib/list/cloudSync")).pushAll();
    } finally {
      setBusy(false);
      setConflicts([]);
    }
  };

  return (
    <DangerConfirmModal
      open={conflicts.length > 0 && !hasAniList}
      title={t("auth.cloudReplace.title")}
      body={t("auth.cloudReplace.body")}
      confirmLabel={t("auth.cloudReplace.confirm")}
      cancelLabel={t("auth.cloudReplace.keepDevice")}
      onConfirm={replaceWithAccount}
      onCancel={decline}
      busy={busy}
    />
  );
}

/**
 * Replaces every {{date:VALUE}} placeholder in `text` with a date string
 * formatted in the visitor's local timezone. VALUE can be either:
 *   - a Unix timestamp in seconds  ({{date:1736000000}})
 *   - an ISO date string           ({{date:2026-12-25T15:00}})
 * Anything else is passed through unchanged so a typo doesn't make the
 * message disappear.
 */
function formatBroadcastDates(text: string): string {
  return text.replace(/\{\{\s*date:([^}]+?)\s*\}\}/g, (match, raw) => {
    const trimmed = raw.trim();
    const asNumber = Number(trimmed);
    let d: Date | null = null;
    if (Number.isFinite(asNumber) && asNumber > 0) {
      // Unix seconds vs ms: assume seconds if it's a "small" number.
      d = new Date(asNumber < 1e12 ? asNumber * 1000 : asNumber);
    } else {
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
    if (!d) return match;
    // No timeZoneName — render the date implicitly in the visitor's local
    // timezone without surfacing "UTC+1" or similar TZ suffixes.
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  });
}

export default function App({
  Component,
  pageProps: { session, ...pageProps },
  serverI18n,
}: AppProps & { serverI18n?: I18n }) {
  const router = useRouter();

  /* PAS DE PRECHARGEMENT « PARCE QUE VISIBLE » SUR ECRAN TACTILE (25/11/2026,
     passe vitesse). next/link precharge le code de toute page dont un lien
     entre dans l'ecran, puis l'EXECUTE au repos : sur la fiche mobile en 4G
     lente, ~260 Ko (Decouvrir, profil, lecture…) passaient avant l'image
     principale, plus ce que ces modules lancent eux-memes. Sans survol, ce
     prechargement ne precede aucune intention. On garde ceux qui en ont une :
     le TOUCHER d'un lien (next/link passe `priority: true`) et nos appels
     explicites (idem). Installe au premier rendu, avant que les liens
     observent l'ecran. Le bureau ne change pas. */
  useState(() => {
    if (typeof window === "undefined") return null;
    const r: any = router;
    if (r.__prefetchTactile) return null;
    const tactile = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
    if (!tactile || typeof r.prefetch !== "function") return null;
    const original = r.prefetch.bind(r);
    r.prefetch = (url: string, asPath?: string, options?: { priority?: boolean }) =>
      options?.priority ? original(url, asPath, options) : Promise.resolve();
    r.__prefetchTactile = true;
    return null;
  });

  useEffect(() => veilleAffiches(), []);
  useEffect(videVieuxCache, []);
  useEffect(protegeStockage, []);
  /* Le fondu enchaine entre deux pages (lib/ui/pageTransition). Sur l'instance
     REELLE du routeur (`Router.router`) : celle de useRouter est une copie
     publique, sans `sub`. */
  useEffect(() => {
    installPageTransitions((Router as any).router);
    installImageFade();
  }, []);

  // Inject the theme colors from lib/theme.ts as CSS custom properties on
  // :root so every component (Tailwind utilities, raw CSS, inline styles)
  // can read them. Single source of truth; edit lib/theme.ts to rebrand.
  useEffect(() => {
    const vars = asCssVars();
    for (const [k, v] of Object.entries(vars)) {
      document.documentElement.style.setProperty(k, v);
    }
    // User accent override (after the defaults so it wins).
    applyAccent(getAccent());
  }, []);

  // GPU saver: when the tab isn't visible, freeze all CSS animations site-wide
  // by toggling a `tab-hidden` class on <html> (see globals.css). Loaders,
  // pulsing status dots, and entrance animations don't need to keep compositing
  // on the GPU for a tab nobody is looking at. Everything resumes instantly on
  // refocus — no feature is removed, only paused while invisible.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      if (document.hidden) root.classList.add("tab-hidden");
      else root.classList.remove("tab-hidden");
    };
    apply();
    document.addEventListener("visibilitychange", apply);
    return () => document.removeEventListener("visibilitychange", apply);
  }, []);

  /* Le classement des lecteurs mis en commun, recupere une fois par jour et sur
     temps mort. Ici et pas sur la page de lecture : il sert aussi a la page
     d'anime, qui choisit deja un lecteur par defaut (`pickServerForLangs`).
     Sans effet sur la page en cours — l'ordre y est fige au chargement — il
     prepare la suivante. Voir lib/watch/serverPerf. */
  useEffect(() => {
    // Import differe : serverPerf tire lib/servers, inutile au premier rendu
    // de chaque page — ce travail part deja sur temps mort.
    apresChargement()
      .then(() => import("@/lib/watch/serverPerf"))
      .then((m) => m.chargerPriorPartage())
      .catch(() => {});
  }, []);

  /* Hors de l'effet ci-dessous, et c'est voulu : l'effet depend de `router`,
     dont l'identite change quand une page STATIQUE devient prete (Next la
     remplace apres l'hydratation). L'effet se relancait, avec une memoire de
     dedoublonnage remise a zero, et renvoyait la meme visite : mesure le
     23/10/2026, deux POST /w/track identiques sur /en/anime/popular, recent,
     manga... — chaque visite d'une page statique comptee deux fois. */
  const lastTrackedPath = useRef<string | null>(null);

  // Lightweight pageview analytics — fires on every route change. The
  // visitor_id is a stable random token kept in localStorage so we can
  // count unique visitors without identifying anyone. Fully fire-and-
  // forget; never blocks navigation.
  useEffect(() => {
    let visitorId: string;
    try {
      const KEY = "aniscroll.visitorId";
      visitorId = localStorage.getItem(KEY) || "";
      if (!visitorId) {
        visitorId =
          (crypto as any)?.randomUUID?.() ||
          Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem(KEY, visitorId);
      }
    } catch {
      visitorId = "anon-" + Math.random().toString(36).slice(2);
    }

    // Dedupe consecutive identical paths. Next.js fires routeChangeComplete
    // multiple times for shallow-route updates (slug rewrites, query-only
    // changes) — without this guard we'd ship 3-5 duplicate analytics POSTs
    // per real navigation.
    const send = (path: string) => {
      // Normalise: strip the hash + collapse double slashes so /foo and
      // /foo#bar both count as one visit.
      const norm = (path || "/").split("#")[0].replace(/\/+/g, "/");
      if (norm === lastTrackedPath.current) return;
      lastTrackedPath.current = norm;
      try {
        // Offloaded to the Cloudflare Worker (/w/track) so a per-navigation ping
        // no longer invokes a Vercel function. The Worker writes to the same
        // Turso analytics table. Falls back to the Vercel route when no Worker
        // base is configured (local dev).
        const trackUrl = WORKER_BASE.startsWith("http")
          ? `${WORKER_BASE.replace(/\/+$/, "")}/w/track`
          : "/api/v2/track";
        fetch(trackUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visitorId, path: norm }),
          keepalive: true,
        }).catch(() => {});
      } catch {}
    };

    send(router.asPath);
    const onRoute = (url: string) => send(url);
    // Une fiche ouverte en pop-up est une visite aussi (components/fiche/FicheSheet).
    const onVirtual = (e: Event) => send(String((e as CustomEvent).detail || ""));
    router.events.on("routeChangeComplete", onRoute);
    window.addEventListener("aniscroll:virtual-page", onVirtual);
    return () => {
      router.events.off("routeChangeComplete", onRoute);
      window.removeEventListener("aniscroll:virtual-page", onVirtual);
    };
  }, [router]);

  useEffect(() => {
    // Sonner's toast.message stacks every call — without a stable `id`,
    // React strict-mode + the fast-refresh dev server double-fires this
    // effect and produces two visible toasts. Passing a fixed `id` makes
    // the second call update the first instead of stacking.
    let cancelled = false;
    async function getBroadcast() {
      if (cancelled) return;
      try {
        // Offloaded to the Cloudflare Worker (/w/broadcast), which serves the
        // value from KV at the edge — so polling no longer invokes a Vercel
        // function. Falls back to the Vercel route in local dev (no Worker base).
        // The X-Broadcast-Key header is only needed by the Vercel route's soft
        // guard; the Worker ignores it.
        const useWorker = WORKER_BASE.startsWith("http");
        const url = useWorker
          ? `${WORKER_BASE.replace(/\/+$/, "")}/w/broadcast`
          : "/api/v2/admin/broadcast";
        const res = await fetch(url, {
          method: "GET",
          // Let the browser honour the server's Cache-Control header
          // (s-maxage=60). Setting "no-store" here was forcing a network
          // round-trip on every page load even when the response was
          // identical to one we'd just received.
          headers: useWorker
            ? { "Content-Type": "application/json" }
            : {
                "Content-Type": "application/json",
                "X-Broadcast-Key": "get-broadcast",
              },
        });
        const data = await res.json();
        if (!data?.show) return;

        // Persistent dismiss: once the user closes a broadcast we keep
        // its signature in localStorage so refresh / nav doesn't bring it
        // back. The signature is the message + start_at — any admin edit
        // (new message OR new schedule) generates a fresh signature and
        // the toast shows again. updated_at would be more precise but the
        // endpoint doesn't expose it yet.
        const signature = `${data.title || ""}|${data.message}|${data.startAt || ""}|${data.endAt || ""}`;
        try {
          const dismissed = localStorage.getItem("aniscroll.broadcast.dismissed");
          if (dismissed === signature) return;
        } catch {}

        // Render dates inside the message in the user's local timezone.
        // The admin types {{date:UNIX_SECONDS}} or {{date:YYYY-MM-DDTHH:mm}}
        // and we replace each occurrence with a localised string.
        const localised = formatBroadcastDates(String(data.message || ""));

        // Optional "until" date (admin can schedule when the broadcast
        // should stop showing). Once we're past it, do not toast at all.
        if (data.endAt && Math.floor(Date.now() / 1000) > Number(data.endAt)) {
          return;
        }

        const description = data?.startAt
          ? `${localised} (${unixTimestampToRelativeTime(data.startAt)})`
          : localised;

        // Admin can customise the heading — fallback to "Update notice"
        // when they leave it empty.
        const heading = (data.title || "").trim() || "Update notice";
        notify.message(heading, {
          id: "global-broadcast",
          important: true,
          duration: Infinity,
          className: "font-karla",
          description,
          // When the visitor closes the toast, persist the dismiss so we
          // don't re-show the same broadcast on the next page load.
          onDismiss: () => {
            try {
              localStorage.setItem("aniscroll.broadcast.dismissed", signature);
            } catch {}
          },
        });
      } catch (err) {
        console.log(err);
      }
    }
    getBroadcast();
    // Poll for freshly-published broadcasts. 5 min (not 30 s) is plenty for
    // an admin announcement banner. The toast carries a fixed id so repeated
    // polls update in place instead of stacking, and any active broadcast still
    // shows immediately on load.
    //
    // On-focus gating: the interval only runs while the tab is VISIBLE. A
    // backgrounded tab that nobody is looking at doesn't need to keep polling;
    // we stop the timer when hidden and poll once on return so a broadcast
    // published while away still appears promptly.
    let interval: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (interval == null) interval = setInterval(getBroadcast, 300_000);
    };
    const stopPolling = () => {
      if (interval != null) {
        clearInterval(interval);
        interval = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        getBroadcast();
        startPolling();
      } else {
        stopPolling();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (typeof document === "undefined" || document.visibilityState === "visible") {
      startPolling();
    }
    return () => {
      cancelled = true;
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Once per app load, deferred to idle (never blocks first paint), best-effort:
  //   1. Resync: pull AniList → local when sync is on + connected. Keeps the
  //      local mirror fresh (and recovers it after AniList was down). No-op /
  //      leaves local untouched on failure, so the list survives an outage.
  //   2. Auto-pause sweep on the (now fresh) local list.
  //
  // GATE: skip the auto pull until the user has answered the one-time
  // direction prompt (SyncBootstrap). Before that choice we must NOT pull
  // AniList → local, or a first-time user with a local list would silently lose
  // it to a (non-destructive but overriding) reconcile before they got to pick
  // "push my list up to AniList instead".
  useEffect(() => {
    const run = async () => {
      const { fullSyncFromAniList, runAutoPauseSweep } = await import(
        "@/lib/list/syncEngine"
      );
      /* ── LE COMPTE LIÉ SANS SYNCHRO A DROIT À SA LISTE ──────────────────
       *
       * Sans ça, un compte AniList lié dont la synchro est éteinte — le
       * DÉFAUT du site — vivait avec une liste locale vide, donc sans un
       * seul badge accordé et avec des fiches qui proposaient l'épisode 1
       * de séries terminées. Le profil, lui, lisait AniList au rendu serveur
       * et affichait les 381 animés : deux mémoires pour un même compte.
       *
       * `merge` est ce qui rend ce pull acceptable AVANT le choix de
       * direction, là où la réconciliation stricte ne l'était pas : il
       * ajoute ce qui manque, garde toute entrée locale plus récente, et ne
       * supprime jamais rien. La crainte notée ici — « un utilisateur avec
       * une liste locale la perdrait avant d'avoir pu choisir de la pousser
       * vers AniList » — ne s'applique donc pas.
       *
       * Une fois la direction choisie, c'est le miroir strict qui reprend :
       * l'utilisateur a désigné AniList comme source de vérité, et une entrée
       * qui n'existe que localement doit alors disparaître. */
      if (!getSyncPrefs().directionChosen) {
        await fullSyncFromAniList({ merge: true }).catch(() => {});
        // Sans AniList aussi, la mise en pause promise par le reglage se fait ici.
        await runAutoPauseSweep().catch(() => {});
        return;
      }
      await fullSyncFromAniList().catch(() => {});
      await runAutoPauseSweep().catch(() => {});
    };
    /* LA FILE D'ENVOI SE VIDE AU RETOUR D'ANILIST, pas seulement au prochain
       chargement (lib/list/anilistOutbox) : tant qu'elle n'est pas vide, on
       retente toutes les 2 minutes, au retour du réseau et au retour sur
       l'onglet. File vide = aucun appel : rien ne tourne pour qui n'a rien à
       envoyer. Les appels vont à AniList, jamais à Vercel. */
    let busy = false;
    const retry = async () => {
      if (busy || document.visibilityState !== "visible") return;
      try {
        if (!localStorage.getItem("aniscroll:anilistOutbox")) return;
      } catch {
        return;
      }
      busy = true;
      try {
        const { fullSyncFromAniList } = await import("@/lib/list/syncEngine");
        await fullSyncFromAniList({ merge: !getSyncPrefs().directionChosen }).catch(() => {});
      } finally {
        busy = false;
      }
    };
    const every = window.setInterval(() => void retry(), 120_000);
    const onBack = () => void retry();
    window.addEventListener("online", onBack);
    document.addEventListener("visibilitychange", onBack);
    const stopRetry = () => {
      window.clearInterval(every);
      window.removeEventListener("online", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };

    let vivant = true;
    void apresChargement().then(() => (vivant ? run() : undefined));
    return () => {
      vivant = false;
      stopRetry();
    };
  }, []);

  /* Purge UNIQUE du cache SW `apis` d'avant le 21/09/2026. Il peut contenir des
     reponses `/api/v2/source` dont les URL sont mortes depuis des heures — c'est
     ce qui donnait « une page d'erreur au lieu que la video se recharge » au
     reveil du PC (voir le commentaire d'API_VOLATILE dans next.config.js).
     Depuis ce correctif ces entrees ne sont plus jamais LUES, puisque plus
     aucune route du SW ne matche ces URL : cette purge est de l'hygiene de
     stockage, pas le correctif. D'ou le temps mort — elle ne doit rien couter
     au chargement — et le drapeau, qui la rend definitivement non rejouable.
     Zero requete reseau. */
  useEffect(() => {
    try {
      if (localStorage.getItem("aniscroll:purgeApis") === "1") return;
    } catch {
      return; // stockage refuse (navigation privee) : on ne tente rien
    }
    const run = () => {
      const marquer = () => {
        try {
          localStorage.setItem("aniscroll:purgeApis", "1");
        } catch {}
      };
      if (typeof caches === "undefined") return marquer();
      caches.delete("apis").then(marquer, marquer);
    };
    const ric = (window as any).requestIdleCallback;
    if (typeof ric === "function") {
      const id = ric(run, { timeout: 4000 });
      return () => (window as any).cancelIdleCallback?.(id);
    }
    const tid = setTimeout(run, 2000);
    return () => clearTimeout(tid);
  }, []);

  return (
    <>
      {/* `viewport-fit=cover` : sans lui l'iPhone ne donne jamais ses zones
          sures (encoche, barre d'accueil) et `env(safe-area-inset-*)` vaut 0.
          Les pages qui posent leur propre balise viewport ont la meme valeur. */}
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
      </Head>
      {/* Le SDK Google Cast n'est plus charge ici, sur TOUTES les pages : le
          lecteur (UniversalPlayer) l'injecte lui-meme a son montage, seul
          endroit ou le bouton Chromecast existe. Deux scripts tiers de moins
          sur l'accueil, la fiche, la recherche… (18/09/2026). */}
      {/* SessionProvider polls /api/auth/session every minute by default
          AND on every window focus. Each poll = 1 Vercel function
          invocation. With users keeping tabs open for hours that adds up
          fast on the Hobby tier. We keep the SSR-side session prop (no
          flash on first render) but disable client polling entirely —
          the JWT lives in a cookie that's still validated on every
          server-side request that needs it (getServerSession in API
          routes), so security isn't affected, just the convenience
          refresh on the client. */}
      <SessionProvider
        session={session}
        refetchInterval={0}
        refetchOnWindowFocus={false}
      >
        <I18nProvider instance={serverI18n}>
        <SearchProvider>
          <WatchPageProvider>
            <SkeletonTheme baseColor="#232329" highlightColor="#2a2a32">
                <Isole><NoticeStack /></Isole>
                <Isole><MobileRuntime /></Isole>
                {/* La telecommande de la tele : hors de <Component>, elle suit d'une page a l'autre. */}
                <Isole><TeleGate /></Isole>
                {/* Holds fullscreen (and shows the pink loading bar) while the
                    player navigates to another episode. Must live OUTSIDE
                    <Component> so it survives the navigation. */}
                <Isole><EpisodeTransitionOverlay /></Isole>
                {/* Rien à montrer au chargement : code et appels réseau
                    après `load` + repos (07/12/2026, passe vitesse). */}
                <AfterLoad>
                  <Isole><ChangeLogs /></Isole>
                  <Isole><AnilistHealthBanner /></Isole>
                  <Isole><PushRuntime /></Isole>
                  <Isole><NouvelAn /></Isole>
                </AfterLoad>
                <Isole><PanneauGate /></Isole>
                <Appui />
                <SessionBridge />
                <SyncBootstrap />
                <CloudSyncBootstrap />
                <FiniesBootstrap />
                <BadgesBootstrap />
                {/* La notification d'achievement. Comme <NoticeStack/>, elle
                    vit HORS de <Component> : un badge peut tomber pendant une
                    navigation d'épisode, et elle doit y survivre. */}
                <Isole><AchievementGate /></Isole>
                {/* Site-wide anime hover preview. One delegated listener +
                    one portal for every card on the page — see
                    lib/preview/anchor.ts for how a card opts in. */}
                <Isole><HoverPreviewGate /></Isole>
                {/* App-shell fade-in only (CSS keyframe, see globals.css). We
                    deliberately do NOT use an enter/exit transition here: on
                    browser back/forward (popstate) the exit animation could
                    stall and leave the new page pinned at opacity:0 — content
                    "didn't load" until you navigated again. A plain 0→1 fade
                    has no exit phase to get stuck on, so back/forward always
                    paints. */}
                {/* Plus de fondu d'entrée (07/12/2026, passe vitesse) : ce bloc
                    ne se monte qu'une fois, donc le fondu 0→1 ne jouait qu'au
                    premier chargement, et il y rendait TOUTE la page invisible.
                    Animé sur le compositeur, il repoussait aussi le premier
                    affichage compté (FCP/LCP) au prochain dessin du fil
                    principal, après l'hydratation : l'accueil peint à 0,28 s
                    était compté à 0,93 s sur PC. `isolate` garde le contexte
                    d'empilement que l'animation en fill créait : la page reste
                    une couche sous les notifications et fenêtres d'ici. */}
                <div className="isolate z-50 w-full">
                  <RouteProgress color={BRAND.primary} />

                  <Isole><SearchPaletteMount /></Isole>
                  {/* Dans CE conteneur, pas a cote : il cree un contexte
                      d'empilement (`isolate`, avant l'animation d'opacite), et le squelette doit
                      partager celui de la navbar de la page (z-[9999]) pour
                      passer dessous au lieu de la recouvrir. */}
                  <AfterLoad>
                    <Isole><RouteSkeleton /></Isole>
                  </AfterLoad>
                  <Isole><FicheSheetGate /></Isole>
                  <PagesGardees Component={Component} pageProps={pageProps} router={router} />
                  {/* Vercel Web Analytics — free, beacon-based, doesn't count
                      against the Hobby function quota and gives us per-page
                      visitor stats on the Vercel dashboard. Replaces / lives
                      alongside our own /api/v2/track (which is the only
                      analytics that sees the visitor IP for moderation).
                      Vercel-only: self-hosted, its script 404s. */}
                  {process.env.NEXT_PUBLIC_VERCEL_ENV && <Analytics />}
                  {/* LA VITESSE CHEZ LES VRAIS VISITEURS (20/11/2026) : LCP, CLS,
                      INP, TTFB par page, dans l'onglet Speed Insights du projet
                      Vercel (a activer dans le tableau de bord). Script differe,
                      balise envoyee en fin de page : aucun CPU Fluid. */}
                  {process.env.NEXT_PUBLIC_VERCEL_ENV === "production" && <SpeedInsights />}
                </div>
                <Isole><BarreOnglets /></Isole>
              </SkeletonTheme>
          </WatchPageProvider>
        </SearchProvider>
        </I18nProvider>
      </SessionProvider>
    </>
  );
}
