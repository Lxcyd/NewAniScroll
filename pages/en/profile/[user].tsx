import { gunzipSync, gzipSync } from "node:zlib";

import Head from "next/head";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ResetWidgetsButton, { FadeSwap, popIn } from "@/components/profile/ResetWidgetsButton";
import { useTranslation } from "react-i18next";
import { isSessionRevoked, staleSession } from "@/lib/auth/sessionVersion";
import { areFriends, relation } from "@/lib/auth/friends";
import { visibilityOf } from "@/lib/profile/visibility";
import { oublieCopie, profilEnEdition, useProfilFrais, type Marque } from "@/lib/profile/copieProfil";
import { getServerSession } from "next-auth";
import { useSession } from "next-auth/react";
import { authOptions } from "../../api/auth/[...nextauth]";

import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import QueueSection from "@/components/list/QueueSection";
import ProfileHero, {
  heroStats,
  previewBanner,
  type HeroBanner,
  type StudioBridge,
} from "@/components/profile/ProfileHero";
import type { ListFocus } from "@/components/profile/ProfileList";
import ProfileAside from "@/components/profile/ProfileAside";
import dynamic from "next/dynamic";
import { useMountedOnce } from "@/lib/hooks/useMountedOnce";
import type { StudioAnime } from "@/components/profile/BannerStudio";
/* Full-screen editor that renders nothing while closed (~40 KB raw with its
   colour picker): fetched on the first open, then kept mounted. */
const BannerStudio = dynamic(() => import("@/components/profile/BannerStudio"), { ssr: false });

import { anilistFetch } from "@/lib/anilist/anilistFetch";
import { notify } from "@/lib/notifications/noticeStore";
import { redis } from "@/lib/redis";
import { waitUntil } from "@/lib/http/waitUntil";
import { lirePrive } from "@/lib/profile/visibility";
import { findByTag, setProfileLayout, setProfilePrivateCache } from "@/lib/auth/users";
import { pickAvatar } from "@/lib/auth/avatar";
import {
  getAnilistFeed,
  getAnilistSnapshot,
  getData,
  getProfileDigest,
  putAnilistSnapshot,
  putData,
  putProfileDigest,
  type DataKind,
  type StoredKind,
} from "@/lib/auth/userData";
import {
  entriesFromAniList,
  entriesFromLocalList,
  localListFromCloudPayload,
  statsFromEntries,
} from "@/lib/profile/sources";
import { bannerCandidates, rankCandidates, studioOrder } from "@/lib/profile/favorite";
import { useOwnLiveEntries } from "@/lib/profile/liveEntries";
import { hasOwnPlate, normalizeDressing, poseSurAuto, type Dressing } from "@/lib/profile/dressing";
import { packEntries, unpackEntries, type PackedEntries } from "@/lib/profile/packEntries";
import { resolveFavoriteBanner, type KnownArt } from "@/lib/profile/resolve";
import { DEFAULT_BLOCKS, DEFAULT_LAYOUT, blockBounds, blockType, isKnownBlock } from "@/lib/profile/blocks";
import { isValidLayout, sanitizeLayout, type GridItem } from "@/lib/profile/grid";
import {
  activityFromCloud,
  historyFromCloud,
  progressFromCloud,
  HISTORY_ROWS,
  type ActivityRow,
  type Binge,
  type FeedEvent,
  type ProgressMap,
  type WatchDays,
} from "@/lib/profile/activity";
import type { HistoryRow } from "@/lib/profile/history";
import { trailersFor } from "@/lib/db/anime";
import ProfileTabs from "@/components/profile/ProfileTabs";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import FriendButton from "@/components/profile/FriendButton";
/* Liste, Stats, Badges : hors du chunk d'entree, precharges au repos (cf.
   components/profile/lazyTabs.ts). */
import {
  ProfileBadges,
  ProfileFriends,
  ProfileList,
  ProfileStatsPanel,
  preloadProfileTabs,
  preloadProfileTab,
} from "@/components/profile/lazyTabs";
import { BadgesSkeleton, FriendsSkeleton, GridSkeleton, ListSkeleton } from "@/components/profile/TabSkeletons";
import { KeepAlivePanel, useKeepAliveTabs } from "@/lib/profile/useKeepAliveTabs";
import { ecrireOnglet, lireOnglet, useVersListe } from "@/lib/profile/tabHash";
import {
  mergeBadgeState,
  parseBadgeState,
  useBadgeState,
  type BadgeState,
} from "@/lib/badges/store";
import { noteListCounter } from "@/lib/badges/facts";
import ProfileOverview, { skeletonLayout } from "@/components/profile/ProfileOverview";
import ProfileStage from "@/components/profile/ProfileStage";
import PageScrollbar from "@/components/shared/PageScrollbar";
import { parsePublishedProgress, type PublishedProgress } from "@/lib/badges/publishedProgress";
import { readSeals, SEALED_KEY, servedBadges, servedFacts } from "@/lib/badges/serverClean";
import { DIGEST_V, hiddenForVisitor } from "@/lib/badges/seal";
import { legacyKeyOf, readLegacySetting, readSettingByName } from "@/lib/auth/legacyProfile";
import type {
  ProfileCharacter,
  ProfileEntry,
  ProfileIdentity,
  ProfileStats,
} from "@/lib/profile/types";

/** Les deux blocs nourris par l'activité de lecture du propriétaire. */
/* Le binge, l'objectif et le bingo (03/11/2026) lisent la même table. */
const ACTIVITY_BLOCKS = new Set(["resume", "recents", "calendar", "heatmap", "binge", "goal", "bingo"]);
/** Les blocs qui lisent le fil d'activité AniList (jours, sessions). */
const FEED_BLOCKS = new Set(["calendar", "heatmap", "goal", "bingo", "binge", "recents"]);

/** Une disposition stockée, remise en forme — `null` si elle est illisible. */
function parseLayout(raw: string | null | undefined): GridItem[] | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return isValidLayout(value)
      ? sanitizeLayout(value, isKnownBlock, blockBounds)
      : null;
  } catch {
    return null;
  }
}

/**
 * A profile — the same page whether the account is AniList, AniScroll, or both.
 *
 * The URL carries `Pseudo-TAG`, the tag being the only unique half of an
 * identity. What the list is READ from depends on the account:
 *   - linked to AniList → AniList's MediaListCollection, the richer source;
 *   - AniScroll only    → the cloud backup of that account's local list.
 * Both are normalised to ProfileEntry[] before they reach a component, which is
 * what keeps the two looking identical.
 *
 * A signed-out visitor has no account and therefore no public profile: their
 * list only exists on their own device, so it lives at /en/profile/me.
 */

/* Ce que le studio rend et ce qui est stocké sur le compte : un habillage
   complet (fond + musique + flou), et non plus une seule URL. La forme et sa
   relecture vivent dans lib/profile/dressing.ts, partagées avec l'API. */

type Props = {
  identity: ProfileIdentity;
  stats: ProfileStats;
  /** Compactees pour le voyage (lib/profile/packEntries), decompactees a
   *  l'arrivee dans `Profile` : le reste de la page recoit des ProfileEntry. */
  entries: PackedEntries | ProfileEntry[];
  /** Personnages favoris AniList — vide pour un compte qui n'en a pas. */
  characters: ProfileCharacter[];
  banner: HeroBanner;
  /** Titles offered by the banner picker, favourite first. */
  topAnimes: StudioAnime[];
  /** The banner is a manual pick rather than the automatic one. */
  pinned: boolean;
  isOwner: boolean;
  /** La grille DU PROFIL REGARDÉ, lue sur sa ligne `users`. `null` = il n'y a
   *  rien de rangé, la disposition par défaut s'applique. Elle est la même pour
   *  tout le monde : c'est ce qui fait qu'un visiteur voit le profil tel que son
   *  propriétaire l'a arrangé, et non tel que LUI l'a arrangé chez lui. */
  profileLayout: GridItem[] | null;
  /** L'activité de lecture du propriétaire, quand sa grille l'affiche. */
  activity: ActivityRow[] | null;
  /** Chez soi seulement : la progression du compte complétée par le fil
   *  AniList (120 jours), mêlée à celle du navigateur par « Vu récemment ». */
  ownerProgress?: ProgressMap | null;
  /** Chez soi seulement : l'historique du compte, mêlé à celui du navigateur. */
  ownerHistory?: HistoryRow[] | null;
  /** Chez soi seulement : le fil AniList sur 120 jours, appliqué par withFeed. */
  ownerFeed?: FeedEvent[] | null;
  /** Ses jours consécutifs de lecture, comptés en même temps que `activity`. */
  streak: number | null;
  /** Ses jours de lecture, pour le calendrier — seulement s'il est posé. */
  watchDays?: WatchDays | null;
  /** `watchDays` vient du fil AniList seul (cf. watchesOf). */
  anilistDays?: boolean;
  /** Son plus long binge — seulement si le bloc est posé. */
  binge?: Binge | null;
  /** La collection de badges du proprietaire, telle qu'elle est sauvegardee.
   *  Absente sur un profil prive, `got` vide pour un compte qui n'a rien encore. */
  badges?: BadgeState | null;
  /** Les barres des badges publiées par le propriétaire (visiteur seulement). */
  badgeProgress?: PublishedProgress | null;
  /** Ses compteurs de faits bruts (visiteur seulement). */
  badgeFacts?: string | null;
  /** La liste servie fait foi : liste AniList à jour, ou sauvegarde d'un
   *  compte sans AniList ; pas une copie de panne (V2-R-2/V2-R-3, 28/11/2026). */
  listeFiable?: boolean;
  /** Set when the profile is private and the viewer isn't its owner. */
  locked?: boolean;
  /** Servi depuis la copie de l'appareil (lib/profile/copieProfil.ts). */
  copieDe?: Marque;
  friendTag?: string | null;
  /** Profil privé, mais cette personne t'a envoyé une demande : de quoi y répondre. */
  demandeTag?: string | null;
  viewedName?: string;
  /** Le visiteur a mis la musique du profil en pause une fois (cookie) : le
   *  lecteur YouTube est alors rendu SANS `autoplay`. */
  musicPaused?: boolean;
  /** Le segment du profil quand les champs du filtre ne sont pas dans les
   *  entrées : l'onglet Liste les demande (lib/profile/listFields.ts). */
  champsDiff?: string;
};

import { PROFILE_AUTOPLAY_COOKIE } from "@/components/profile/ProfileHero";

/* UN PROFIL = UN MONTAGE (07/11/2026, Luc : « sur le profil d'un ami c'est mon
   fond qui est chargé »). Next garde le même composant d'une page profil à
   l'autre : sans clé, tout l'état (`useState(initialBanner)`, le brouillon du
   studio, l'onglet, la disposition…) survivait à la navigation, et le profil
   d'un ami s'affichait avec l'habillage du précédent. */

/** `useLayoutEffect` au navigateur, `useEffect` au serveur (qui l'ignorerait
 *  en avertissant). */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
/** La page d'un profil fermé (privé, ou « amis uniquement ») vue par quelqu'un
 *  d'autre ; `tag` = de quoi proposer la demande d'ami. Hors de
 *  ProfileView : le serveur n'envoie alors AUCUNE donnée du profil, et ses hooks
 *  plantaient dessus (`stats.episodes`, 29/11/2026). */
function LockedProfile({ tag, demande, name }: { tag?: string | null; demande?: string | null; name?: string }) {
  const { t } = useTranslation();
  return (
    <>
      <Head>
        <title>{name ? `${name} • AniScroll` : "AniScroll"}</title>
      </Head>
      <Navbar withNav shrink bgHover scrollP={110} paddingY={"py-1"} />
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <div className="mb-5 rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="h-10 w-10 text-white/50"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
            />
          </svg>
        </div>
        <h1 className="mb-2 text-2xl font-bold">{t(tag ? "profile.friendsOnlyTitle" : "profile.privateTitle")}</h1>
        <p className="max-w-sm text-white/60">{t(tag ? "profile.friendsOnlyBody" : "profile.privateBody")}</p>
        {tag ? (
          <div className="mt-6 flex justify-center">
            <FriendButton tag={tag} />
          </div>
        ) : demande ? (
          <div className="mt-6 flex justify-center">
            <FriendButton tag={demande} recue />
          </div>
        ) : null}
      </div>
    </>
  );
}

export default function Profile(recu: Props) {
  const props = useProfilFrais(recu);
  /* Decompactees UNE fois par jeu de props (cf. lib/profile/packEntries). */
  const entries = useMemo(() => unpackEntries(props.entries), [props.entries]);
  if (props.locked) return <LockedProfile tag={props.friendTag} demande={props.demandeTag} name={props.viewedName} />;
  return (
    <ProfileView
      key={props.identity?.tag ?? "profile"}
      {...props}
      entries={entries}
    />
  );
}

function ProfileView({
  identity,
  stats,
  entries: serverEntries,
  characters,
  banner: initialBanner,
  topAnimes,
  pinned: initialPinned,
  isOwner,
  profileLayout,
  activity,
  ownerProgress,
  ownerFeed,
  ownerHistory,
  streak,
  watchDays,
  anilistDays,
  binge,
  badges,
  badgeProgress,
  badgeFacts,
  listeFiable,
  champsDiff,
  musicPaused,
}: Omit<Props, "entries"> & { entries: ProfileEntry[] }) {
  const { t } = useTranslation();
  /* Pour rafraîchir l'avatar et le cadre de la barre après une sauvegarde. */
  const { update: refreshSession } = useSession();
  /* Sur son propre profil, ses modifications récentes passent par-dessus la
     copie du serveur (lib/profile/liveEntries). */
  const entries = useOwnLiveEntries(serverEntries ?? [], !!isOwner, identity?.anilistName);
  /* Chez un autre : de quoi recalculer ses barres de badges sur SES données
     (lib/badges/visitorProgress.ts). Mémorisé : l'onglet relance le calcul
     quand l'objet change. */
  const badgeVisitor = useMemo(
    () =>
      isOwner
        ? null
        : {
            entries,
            factsRaw: badgeFacts ?? null,
            hasFavourites: !!identity?.anilistName,
            accountCreatedAt: identity?.createdAt ?? null,
            /* V2-R-3 (28/11/2026) : sur une liste de panne, la barre publiée. */
            listeFiable: listeFiable !== false,
          },
    [isOwner, entries, badgeFacts, identity?.anilistName, identity?.createdAt, listeFiable],
  );

  /* Tout ce que le studio peut proposer, pas seulement les douze meilleurs
     candidats à la bannière.
     Le classement sert à CHOISIR UNE BANNIÈRE : il met en tête les titres dont
     l'illustration est bonne, et douze suffisaient pour ça. La recherche
     musique s'en accommode mal — chercher un anime de sa liste ne renvoyait
     rien dès qu'il sortait de ces douze.
     Dérivé ici plutôt que côté serveur, et c'est ce qui rend l'élargissement
     gratuit : `entries` voyage DÉJÀ dans les props pour les listes du profil,
     donc reconstruire la liste complète au client n'ajoute pas un octet à la
     charge utile, là où renvoyer un `topAnimes` complet l'aurait dupliquée. */
  const studioAnimes: StudioAnime[] = useMemo(() => {
    if (!isOwner) return [];
    /* TOUTE LA LISTE DANS L'ORDRE DES PRÉFÉRENCES (21/10/2026, règle de Luc :
       favori > revisionnages > note > statut, cf. `studioOrder`). Plus les
       douze candidats à la bannière en tête, ni l'ordre brut de la liste —
       celui des derniers regardés. Les titres que le classement a résolus
       (`known`) restent repris. */
    const nom = new Map(topAnimes.map((a) => [a.mediaId, a.title]));
    const titre = (e: (typeof entries)[number]) =>
      nom.get(e.mediaId) || e.title?.english || e.title?.romaji || e.title?.userPreferred || `#${e.mediaId}`;
    return studioOrder(entries, titre).map((e) => ({
        mediaId: e.mediaId,
        title: titre(e),
        cover: e.cover ?? null,
        trailer: e.trailer ?? null,
        /* Le nombre d'épisodes que la liste connaît : le compte du menu Vidéo
           quand AniList ne répond pas (21/10/2026). */
        aired: e.total ?? null,
      }));
  }, [isOwner, topAnimes, entries]);

  /* ── LES DEUX COMPTEURS DE LA PAGE N'EN FONT PLUS QU'UN ─────────────────────
     L'en-tête affiche « ÉPISODES 5261 », et l'onglet Badges affichait
     « 5208 / 5000 » quinze centimètres plus bas. Le premier est
     `statistics.anime.episodesWatched` d'AniList, que rien dans la liste ne
     permet de retrouver (cf. lib/badges/facts.ts) ; le second était recalculé.
     On recopie donc celui qui est AFFICHÉ dans les faits, où l'évaluateur des
     badges le lira comme un plancher.

     Chez soi seulement : les faits sont un magasin local, et y écrire le total
     d'un profil visité fabriquerait des badges avec les épisodes d'un autre.
     Et en silence, comme une synchro — ce chiffre arrive avec la page, il ne
     récompense aucun geste qu'on vient de faire. */
  /* L'ÉVALUATEUR EST CHARGÉ À LA DEMANDE (26/11/2026, passe vitesse) : importé
     ici d'office, il tirait catalogue, dérivations et mesures (~35 Ko minifiés)
     dans le JS de la page, alors que _app le charge de toute façon au repos.
     Même ordre qu'avant — le silence d'abord, les compteurs ensuite —, juste
     après l'arrivée du module (le même morceau que celui de _app). */
  useEffect(() => {
    if (!isOwner) return;
    let live = true;
    import("@/lib/badges/evaluate").then(
      ({ silenceNextEvaluation }) => {
        if (!live) return;
        silenceNextEvaluation();
        noteListCounter("listEpisodes", stats.episodes);
        if (stats.minutes) noteListCounter("listMinutes", stats.minutes);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [isOwner, stats.episodes, stats.minutes]);

  const [banner, setBanner] = useState<HeroBanner>(initialBanner ?? { url: null, animeId: null, title: null });
  const [pinned, setPinned] = useState(!!initialPinned);
  /* LE mode édition : widgets ET habillage, un seul état. Le studio n'est plus
     qu'un dock en bas de la page, et la page montre son brouillon. */
  const [picker, setPicker] = useState(false);
  useEffect(() => {
    if (!picker) return;
    profilEnEdition(true);
    return () => profilEnEdition(false);
  }, [picker]);
  /* L'habillage choisi depuis un autre appareil, arrive avec la version fraiche. Celui
     que le site choisit seul ne change pas sous les yeux. */
  const habillage = initialPinned ? JSON.stringify(initialBanner) : "";
  const habillageVu = useRef(habillage);
  useEffect(() => {
    if (habillageVu.current === habillage) return;
    habillageVu.current = habillage;
    setBanner(initialBanner ?? { url: null, animeId: null, title: null });
    setPinned(!!initialPinned);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- le contenu, pas l'objet
  }, [habillage]);
  const studioEverOpened = useMountedOnce(picker);
  const [draft, setDraft] = useState<Dressing | null>(null);
  /** Le studio réduit : le profil sort de la scène, l'édition continue. */
  const [compact, setCompact] = useState(false);
  const studioBridge = useRef<StudioBridge>({
    remote: { current: null },
    progress: { current: null },
  }).current;
  const shownBanner = picker && draft ? previewBanner(draft, banner) : banner;
  /* L'identité descend dans une colonne à gauche — et le bandeau ne la porte
     plus. Un seul booléen tient les deux moitiés du même agencement. */
  const asideLayout = shownBanner.layout === "column";
  /* Les badges obtenus, pour filtrer ceux mis en avant. Chez soi, l'état
     sauvegardé PLUS celui de cet appareil — comme l'onglet Badges (`live`) :
     un badge tombé depuis la dernière synchro peut déjà être mis en avant. */
  const localBadges = useBadgeState();
  /* B-1 → LE SCEAU (28/11/2026) : chez un visiteur, les badges non justifiés
     sont déjà retirés par le serveur (getServerSideProps, lib/badges/seal.ts).
     Plus de calcul au navigateur, plus de saut de mise en page (V2-R-2). */
  const shownBadges = badges;
  const earned = useMemo(
    () => (isOwner ? mergeBadgeState(badges ?? { v: 1, got: {} }, localBadges) : shownBadges)?.got ?? null,
    [isOwner, badges, shownBadges, localBadges],
  );
  /* L'onglet ouvert. « Aperçu » d'abord : c'est la vitrine, la liste complète
     est à un clic. L'état reste local, mais il est MIROITÉ DANS LE FRAGMENT
     (`#stats`, `#badges`) — pas dans le chemin : une URL par onglet ferait
     re-tourner getServerSideProps, donc la requête AniList, pour un changement
     qui ne coûte rien côté client. Le fragment, lui, ne voyage pas jusqu'au
     serveur. Voir lib/profile/tabHash.ts. */
  const [tab, setTab] = useState("overview");
  useEffect(() => preloadProfileTabs(), []);
  /* Restauration, et elle N'ÉCRIT RIEN : la notification de badge arrive avec
     un `#badge-<id>` (lib/badges/reveal.ts) que ProfileBadges doit encore lire
     pour surligner le bon jeton. Réécrire l'adresse ici le remplacerait par
     `#badges` et ferait perdre la cible.

     Dans un EFFET et pas dans l'état initial : `location` n'existe pas au rendu
     serveur, et choisir l'onglet dès le premier rendu client ferait diverger
     l'hydratation. On écoute `hashchange` ET `popstate` — un retour arrière qui
     retombe sur le même fragment n'émet que le second. */
  /* L'onglet de l'adresse est-il lu ? Jusque-là, aucun onglet n'est marqué
     actif : le HTML du serveur, peint avant le JavaScript, montrait la pilule
     sur « Aperçu » puis la faisait sauter sur `#list` (08/11, Luc). La lecture
     se fait AVANT la première peinture côté client (effet de mise en page). */
  const [tabReady, setTabReady] = useState(false);
  useIsoLayoutEffect(() => {
    const sync = () => setTab(lireOnglet());
    sync();
    setTabReady(true);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);
  /* Le seul chemin qui ÉCRIT dans l'adresse : un onglet choisi à la main. */
  const kt = useKeepAliveTabs(tab);
  const { markSwitch } = kt;
  const changeTab = useCallback((key: string) => {
    markSwitch();
    setTab(key);
    ecrireOnglet(key);
  }, [markSwitch]);
  const panelsRef = useRef<HTMLDivElement>(null);
  useVersListe(panelsRef, () => {
    markSwitch();
    setTab("list");
  });
  const hasFriends = !!identity.tag;
  const tabKeys = useMemo(() => ["overview", "list", ...(hasFriends ? ["friends"] : []), "stats", "badges"], [hasFriends]);
  useSwipeTabs(
    panelsRef,
    tabKeys,
    tab,
    (key) => {
      changeTab(key);
      /* Le nouvel onglet commence a son debut, barre d'onglets en vue. */
      const top = (panelsRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY - 140;
      if (window.scrollY > top) window.scrollTo(0, top);
    },
    !picker,
  );
  /* Sur quoi l'onglet « Ma liste » s'ouvre quand on n'y arrive pas en cliquant
     dessus mais en cliquant une colonne de l'histogramme des notes. Un objet
     neuf à chaque clic : c'est son identité qui rejoue le filtre, donc cliquer
     deux fois la même colonne fonctionne aussi (cf. `ListFocus`). */
  const [listFocus, setListFocus] = useState<ListFocus | null>(null);
  /* La barre d'onglets, pour y ramener la page : la grille peut être longue, et
     basculer sur la liste depuis un bloc du bas laisserait le lecteur au milieu
     d'une liste dont il n'aurait vu ni le titre ni les filtres. Le dégagement
     est celui de la barre de navigation, collante et opaque. */
  const tabsRef = useRef<HTMLDivElement | null>(null);
  function openScore(score: number, completedOnly: boolean) {
    setListFocus({ status: completedOnly ? "COMPLETED" : "all", score });
    /* Un geste de l'utilisateur comme un autre : l'adresse suit. */
    changeTab("list");
    requestAnimationFrame(() => {
      const el = tabsRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY - 96;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
  }

  /* L'édition se fait sur l'Aperçu : c'est lui qui porte les widgets. */
  /* Le studio s'ouvre sur l'onglet où l'on est (08/11/2026, Luc) : il ne
     ramène plus à l'Aperçu. */
  function openEditor() {
    setPicker(true);
  }
  function closeEditor() {
    setPicker(false);
    setDraft(null);
    setCompact(false);
  }

  /** Pin an habillage on the account, or drop the pin and go back to automatic. */
  async function save(choice: Dressing | null) {
    const before = { banner, pinned };
    if (choice) {
      setBanner(choice);
      setPinned(true);
    } else {
      /* `initialBanner` est l'habillage retiré quand le profil en portait un. */
      setBanner(initialPinned ? { url: null, animeId: null, title: null } : initialBanner);
      setPinned(false);
    }
    closeEditor();
    const annule = () => {
      setBanner(before.banner);
      setPinned(before.pinned);
      notify.error(t("profile.studioSaveError"));
    };
    try {
      const r = await fetch("/api/v2/account/profile-banner", {
        method: choice ? "PUT" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: choice ? JSON.stringify(choice) : undefined,
      });
      /* Un refus (400, 401) n'est pas une panne reseau : sans ce test, la plaque
         restait changee a l'ecran et l'ancienne revenait au rechargement. */
      if (!r.ok) {
        annule();
      } else {
        oublieCopie();
        /* La barre lit l'avatar et le cadre dans la session (08/11/2026). */
        void refreshSession();
      }
    } catch {
      annule();
    }
  }

  return (
    <>
      <Head>
        {/* UNE SEULE EXPRESSION, ET C'EST OBLIGATOIRE. `{nom} • AniScroll`
            donne à React DEUX enfants texte, qu'il sépare au rendu serveur par
            un `<!-- -->` pour pouvoir les recoller à l'hydratation. Partout
            ailleurs ce marqueur est un commentaire HTML invisible ; dans
            `<title>`, dont le contenu est du texte brut (RCDATA), le navigateur
            n'y voit pas un commentaire et l'AFFICHE — « Lucyd <!-- --> •
            AniScroll » dans l'onglet, jusqu'à ce que React reprenne la main. */}
        <title>{`${identity.name} • AniScroll`}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
        <link rel="icon" type="image/png" href="/icon-64.png" />
      </Head>

      <Navbar withNav shrink bgHover scrollP={110} paddingY={"py-1"} />

      {/* En édition, tout le profil recule dans un cadre et le studio range
          ses outils autour (ProfileStage). Réduit, il reprend sa taille. */}
      <ProfileStage scene={picker && !compact}>
      <ProfileHero
        name={identity.name}
        tag={identity.tag}
        avatar={shownBanner.avatar || identity.avatar}
        anilistName={identity.anilistName}
        createdAt={identity.createdAt}
        banner={shownBanner}
        entries={entries}
        stats={heroStats(t, stats)}
        earned={earned}
        isOwner={isOwner}
        /* Plus de palette sur le bandeau (08/11/2026, Luc) : « Personnaliser
           le profil », à côté des onglets, est la seule entrée du studio. */
        studio={picker ? studioBridge : null}
        musicPaused={musicPaused}
      />

      {/* relative z-10: the wallpaper an illustration is worn as is a z-0 layer
          (html carries its own colour, so it cannot go negative), and a static
          block would be painted under it. Nothing is painted ON it here — the
          contrast comes from .as-page-scrim on the plate itself and from the
          cards' own backing; see the note by .as-page-under in globals.css. */}
      {/* PAS de `as-fade-in` ici, et c'est ce qui rend le flou des widgets
          visible. Mesure du 08/09/2026 sur dev, gradient moyen a l'interieur
          d'une carte : 15,27 avec l'animation, 13,76 sans — a papier peint
          identique (temoin hors carte : 0,92 dans les deux cas).

          La regle est celle des « backdrop root » : une animation d'opacite en
          `fill-mode: both` garde son effet indefiniment, donc ce conteneur
          restait une racine de fond bien apres ses 0,3 s. Un `backdrop-filter`
          ne floute que ce qui est peint DANS sa racine — et le papier peint
          (.as-page-plate) est peint dehors, un etage plus haut. Le filtre etait
          donc parfaitement declare, calcule a `blur(32px)`, et sans le moindre
          effet.

          Le fondu d'arrivee n'est pas perdu : le conteneur du dessus le porte
          pour toute la page, papier peint compris. */}
      <div className="relative z-10">
        <PageScrollbar touch />
        {/* L'agencement « column » sort l'identité du bandeau et la pose à
            gauche du contenu : les widgets occupent alors la place à sa droite,
            et continuent sous elle en défilant, la colonne restant collée en
            haut. En dessous de `lg` la colonne repasse au-dessus du contenu —
            deux colonnes sur un téléphone n'en font qu'une, étroite.
            À partir de 1800 px, la colonne des widgets garde la place et la
            largeur de l'agencement sans colonne (centrée, screen-xl) et la
            carte d'identité passe dans la marge de gauche (07/11/2026, Luc). */}
        <div
          className={`mx-auto w-full max-w-screen-xl px-4 pb-16 pt-10 ${
            asideLayout
              ? "flex flex-col gap-6 lg:flex-row lg:items-start min-[1800px]:grid min-[1800px]:max-w-none min-[1800px]:grid-cols-[minmax(0,1fr)_minmax(0,80rem)_minmax(0,1fr)] min-[1800px]:items-start min-[1800px]:gap-0 min-[1800px]:px-0"
              : ""
          }`}
        >
        {asideLayout ? (
          <div className="w-full shrink-0 lg:w-72 min-[1800px]:w-[min(18rem,calc(100%-2rem))] min-[1800px]:ml-4 min-[1800px]:justify-self-center">
            <ProfileAside
              name={identity.name}
              tag={identity.tag}
              avatar={shownBanner.avatar || identity.avatar}
              frame={shownBanner.frame}
              avatarCrop={shownBanner.avatarCrop}
              avatarScale={shownBanner.avatarScale}
              nameScale={shownBanner.nameScale}
              badges={shownBanner.badges}
              badgeScale={shownBanner.badgeScale}
              earned={earned}
              anilistName={identity.anilistName}
              createdAt={identity.createdAt}
              stats={heroStats(t, stats)}
            />
          </div>
        ) : null}
        <div className={asideLayout ? "min-w-0 flex-1 min-[1800px]:px-4" : "contents"}>
        <div ref={tabsRef} className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <ProfileTabs
            tabs={[
              { key: "overview", label: t("profile.tabs.overview") },
              { key: "list", label: t("profile.tabs.list"), count: entries.length },
              /* Les amis n'existent que pour un compte (lib/auth/friends.ts) ;
                 entre la liste et les stats (03/11/2026, Luc). */
              ...(identity.tag ? [{ key: "friends", label: t("profile.tabs.friends") }] : []),
              { key: "stats", label: t("profile.tabs.stats") },
              { key: "badges", label: t("profile.tabs.badges") },
            ]}
            active={tab}
            ready={tabReady}
            onChange={changeTab}
            onIntent={preloadProfileTab}
          />
          {/* RÉINITIALISER LES WIDGETS (08/11/2026, Luc) : dans le studio
              seulement, À LA PLACE de « Personnaliser le profil », et sur les
              deux onglets à widgets (24/11/2026). */}
          {isOwner ? (
          <FadeSwap k={!picker ? "custom" : tab === "overview" || tab === "stats" ? "reset" : "none"}>
          {picker && (tab === "overview" || tab === "stats") ? <ResetWidgetsButton tab={tab} /> : null}
          {/* PERSONNALISER LE PROFIL, à la place de « Pour toi » (08/11/2026,
              Luc) : LE bouton qui ouvre le studio. */}
          {!picker && (
            <button
              ref={popIn}
              type="button"
              onClick={openEditor}
              /* Le halo s'intensifie au survol (08/11/2026, Luc), à la couleur
                 du thème. */
              className="inline-flex items-center gap-2 rounded-full bg-action px-5 py-2.5 font-karla text-sm font-bold text-white shadow-glow transition-[transform,box-shadow] duration-300 hover:scale-105 hover:shadow-[0_0_34px_6px_color-mix(in_srgb,var(--brand-primary,#E94560)_55%,transparent)]"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
                <path d="M12,22q-2.05,0-3.88-0.79Q6.3,20.43 4.94,19.06Q3.58,17.7 2.79,15.88T2,12Q2,9.92 2.81,8.1q0.81-1.83 2.2-3.17Q6.4,3.57 8.25,2.79T12.2,2q2,0 3.78,0.69t3.11,1.9t2.13,2.88Q22,9.13 22,11.05q0,2.88-1.75,4.41T16,17H14.15q-0.22,0-0.31,0.13T13.75,17.4q0,0.3 0.38,0.86t0.38,1.29q0,1.25-0.69,1.85T12,22Zm0-10ZM7.58,12.58Q8,12.15 8,11.5T7.58,10.43T6.5,10T5.43,10.43T5,11.5t0.43,1.07T6.5,13t1.08-0.43Zm3-4Q11,8.15 11,7.5T10.58,6.43T9.5,6T8.43,6.43T8,7.5T8.43,8.57T9.5,9t1.08-0.43Zm5,0Q16,8.15 16,7.5T15.58,6.43T14.5,6T13.43,6.43T13,7.5t0.43,1.07T14.5,9t1.08-0.43Zm3,4Q19,12.15 19,11.5t-0.43-1.08T17.5,10t-1.07,0.42T16,11.5t0.43,1.07T17.5,13t1.07-0.43ZM12,20q0.23,0 0.36-0.13t0.14-0.32q0-0.35-0.38-0.82T11.75,17.3q0-1.05 0.73-1.68T14.25,15H16q1.65,0 2.82-0.96T20,11.05q0-3.03-2.31-5.04T12.2,4Q8.8,4 6.4,6.32T4,12q0,3.32 2.34,5.66T12,20Z" />
              </svg>
              {t("profile.customizeProfile")}
            </button>
          )}
          </FadeSwap>
          ) : null}
          {!isOwner && identity.tag ? <FriendButton tag={identity.tag} /> : null}
        </div>

        {/* Au doigt : glisser d'un onglet a l'autre (docs/mobile/GESTES.md). */}
        <div ref={panelsRef}>
        {kt.skeleton("overview") ? <GridSkeleton layout={skeletonLayout(!!isOwner, undefined, profileLayout ?? null)} /> : null}
        {kt.mounted("overview") ? (
          <KeepAlivePanel {...kt.panel("overview")}>
          <ProfileOverview
            entries={entries}
            characters={characters}
            isOwner={isOwner}
            accountLayout={profileLayout ?? null}
            activity={activity ?? null}
            ownerProgress={ownerProgress ?? null}
            ownerHistory={ownerHistory ?? null}
            ownerFeed={ownerFeed ?? null}
            streak={streak ?? null}
            watchDays={watchDays ?? null}
            anilistDays={anilistDays}
            binge={binge ?? null}
            earned={earned}
            who={identity}
            onPickScore={openScore}
            editing={picker}
            onEditingChange={(on) => (on ? openEditor() : closeEditor())}
          />
          </KeepAlivePanel>
        ) : null}

        {/* L'onglet Statistiques sur la grille de l'aperçu (07/11/2026, Luc) :
            six blocs fixes, déplaçables, redimensionnables et réglables, mais ni
            ajoutés ni retirés (variant="stats", ProfileOverview.tsx). */}
        {kt.skeleton("stats") ? <GridSkeleton layout={skeletonLayout(!!isOwner, "stats")} /> : null}
        {kt.mounted("stats") ? (
          <KeepAlivePanel {...kt.panel("stats")}>
          <ProfileOverview
            variant="stats"
            entries={entries}
            characters={characters}
            isOwner={isOwner}
            activity={activity ?? null}
            streak={streak ?? null}
            watchDays={watchDays ?? null}
            anilistDays={anilistDays}
            binge={binge ?? null}
            earned={earned}
            who={identity}
            onPickScore={openScore}
            /* En édition avec le studio, comme l'Aperçu (08/11/2026, Luc :
               plus de bouton « Réorganiser ») : on range les statistiques en
               ouvrant le studio puis l'onglet. */
            editing={picker}
            onEditingChange={(on) => (on ? setPicker(true) : closeEditor())}
          />
          </KeepAlivePanel>
        ) : null}

        {/* `live` seulement chez soi : les barres se calculent depuis les
            stores de CET appareil. Sur le profil d'un autre, on n'a que sa
            collection sauvegardee, et inventer un avancement qu'on n'a pas
            mesure serait un chiffre faux. */}
        {kt.skeleton("badges") ? <BadgesSkeleton /> : null}
        {kt.mounted("badges") ? (
          <KeepAlivePanel {...kt.panel("badges")}>
            <ProfileBadges
              state={(isOwner ? badges : shownBadges) ?? { v: 1, got: {} }}
              live={isOwner}
              savedProgress={isOwner ? null : badgeProgress ?? null}
              visitor={badgeVisitor}
            />
          </KeepAlivePanel>
        ) : null}

        {kt.skeleton("friends") ? <FriendsSkeleton /> : null}
        {kt.mounted("friends") ? (
          <KeepAlivePanel {...kt.panel("friends")}>
            {/* Caché, l'onglet garde ses amis mais ne sonde plus le serveur. */}
            <ProfileFriends isOwner={!!isOwner} tag={identity.tag ?? null} name={identity.name} entries={entries} active={tab === "friends"} />
          </KeepAlivePanel>
        ) : null}

        {kt.skeleton("list") ? <ListSkeleton editable={!!isOwner} /> : null}
        {kt.mounted("list") ? (
          <KeepAlivePanel {...kt.panel("list")}>
            {isOwner && <QueueSection />}
            <ProfileList
              entries={entries}
              fieldsFrom={champsDiff ?? null}
              focus={listFocus}
              editable={!!isOwner}
              emptyAction={
                <Link
                  href="/en/search/anime"
                  className="rounded-lg px-4 py-2 text-sm ring-1 ring-action hover:bg-action/10"
                >
                  {t("profile.startWatching")}
                </Link>
              }
            />
          </KeepAlivePanel>
        ) : null}
        </div>
        </div>
        </div>
      </div>

      <div className="relative z-10">
        <Footer />
      </div>
      </ProfileStage>

      {isOwner && (
        <>
          {studioEverOpened && (
            <BannerStudio
              open={picker}
              onClose={closeEditor}
              onDraft={setDraft}
              onMini={setCompact}
              bridge={studioBridge}
              animes={studioAnimes}
              entries={entries}
              earned={earned}
              value={pinned ? normalizeDressing(banner) : null}
              auto={{
                url: initialBanner?.url ?? null,
                source: initialBanner?.source ?? null,
                title: initialBanner?.title ?? null,
              }}
              identity={{
                name: identity.name,
                avatar: identity.avatar ?? null,
                anilistName: identity.anilistName ?? null,
                stats: heroStats(t, stats).map((s) => s.value),
              }}
              onApply={(d) => void save(d)}
            />
          )}
        </>
      )}
    </>
  );
}

/* ────────────────────────────────────────────────────────────────
   Server
   ──────────────────────────────────────────────────────────────── */

const ANILIST_QUERY = `
  query ($username: String) {
    MediaListCollection(userName: $username, type: ANIME, sort: SCORE_DESC) {
      user {
        id
        name
        createdAt
        avatar { large }
        bannerImage
        statistics { anime { count episodesWatched meanScore minutesWatched } }
        favourites {
          anime(perPage: 50) { nodes { id } }
          # Les personnages favoris alimentent le bloc du même nom. Ils viennent
          # de la requête qu'on faisait déjà : aucun appel supplémentaire.
          # 25 (le plafond d'AniList par page) : le bloc défile, il n'est plus
          # limité aux douze premiers.
          characters(perPage: 25) {
            nodes {
              id
              name { full }
              image { large }
              media(perPage: 1, sort: POPULARITY_DESC) {
                nodes { title { english romaji } }
              }
            }
          }
        }
      }
      lists {
        status
        name
        # Une liste personnalisée arrive comme une liste de plus, portant les
        # mêmes entrées : sans ce drapeau on ne peut pas la distinguer d'une
        # liste de statut, et l'appartenance se perdait à la déduplication.
        isCustomList
        entries {
          mediaId
          status
          progress
          repeat
          score(format: POINT_10_DECIMAL)
          # La dernière modification de l'entrée (secondes) : « En cours de
          # visionnage » se range du plus récemment regardé au plus ancien.
          updatedAt
          # La date de fin : le bingo y lit ce qui a été TERMINÉ pendant la
          # saison (06/11/2026 — un « Completed » sans épisode n'a pas de trace
          # dans le fil).
          completedAt { year month day }
          media {
            id
            title { english romaji native userPreferred }
            episodes
            # Le prochain épisode à sortir, pour une série en cours sans total
            # (One Piece) : « ép. 1109 / 1150+ » dans « En cours de visionnage ».
            # airingAt : le compte à rebours des titres en diffusion, en tête
            # du bloc quand le réglage airingFirst est allumé.
            nextAiringEpisode { episode airingAt }
            meanScore
            bannerImage
            coverImage { large extraLarge }
            # Ce que lisent les blocs frise des sorties, genres et studios. Même
            # requête, même aller-retour — une liste locale, elle, ne les a pas
            # et ces blocs affichent alors leur état vide.
            format
            # La durée d'un épisode, en minutes : c'est elle qui rend le temps
            # passé calculable année par année, pour la bulle de la frise.
            # AniList la donne ici même, sans un aller-retour de plus.
            duration
            startDate { year }
            # La bande-annonce : c'est elle que le studio propose comme fond
            # « Vidéo ». Elle arrive avec le reste de la requête — aucun appel
            # de plus pour l'obtenir sur toute la liste, alors qu'une par une
            # aurait coûté un aller-retour par titre.
            trailer { id site }
            genres
            # TOUS les studios (le filtre les compte tous, 12/11) ; le principal
            # se reconnaît à isMain.
            studios { edges { isMain node { name } } }
            # Ce que lit le panneau « Sort & Filter » de l'onglet Liste (08/11) :
            # statut de diffusion, saison, source, pays, contenu adulte, tags.
            # Même requête, aucun aller-retour de plus.
            status
            season
            # version 3 : sans elle AniList range Web Novel, Comic, Game… sous
            # d'anciennes valeurs (Other, Light Novel…).
            source(version: 3)
            countryOfOrigin
            isAdult
            tags { name rank isMediaSpoiler }
          }
        }
      }
    }
  }
`;

/**
 * LA LISTE ANILIST, GARDÉE À DEUX ÉTAGES.
 *
 * Cette page est rendue à chaque visite (getServerSideProps) et la requête
 * AniList en est tout le coût : 3,8 s / 11,7 s / 4,5 s mesurées sur une liste de
 * 824 entrées, et **9,1 s relevées le 02/09/2026** sur la navigation client
 * (`_next/data/…/profile….json`) contre 0,66 s pour une fiche anime. Elle était
 * repayée EN ENTIER à chaque rechargement, à chaque retour arrière, et par
 * chaque visiteur du même profil.
 *
 *   1. UNE MAP DE MODULE, 60 s. Gratuite, aucune commande, aucun réseau. Elle
 *      couvre le cas courant — recharger, revenir depuis une fiche — mais elle
 *      meurt avec la lambda, c'est-à-dire à chaque déploiement et à chaque
 *      démarrage à froid, qui sont précisément les moments où l'on mesure 9 s.
 *   2. UPSTASH, PARTAGÉ, 24 h. Il survit à la lambda et sert tous les visiteurs
 *      du même profil. La fraîcheur ne vient pas du TTL mais de l'horodatage
 *      rangé avec la liste : en deçà de FRAIS_MS on la sert telle quelle, au
 *      delà on redemande à AniList et on ne garde l'ancienne que si la demande
 *      échoue.
 *
 * ET C'EST CETTE DERNIÈRE LIGNE QUI COMPTE LE PLUS. Le 02/09/2026,
 * `graphql.anilist.co` répondait **403 à tout** — « The AniList API has been
 * temporarily disabled due to severe stability issues ». Sans copie de secours,
 * un profil affiche alors « 0 anime » : un chiffre FAUX, pas une absence de
 * chiffre, exactement le défaut que le délai de 14 s ci-dessus avait été monté
 * pour éviter. Une liste de la veille est infiniment plus vraie qu'un zéro.
 *
 * LE COÛT UPSTASH. Un GET par vue de profil, un SET seulement quand on
 * rafraîchit — à comparer à une projection mensuelle mesurée à **24 % du
 * plafond gratuit** (tools/usage-monitor/HISTORY.md). C'est la route la moins
 * fréquentée du site ; la règle « ne rien mettre dans Upstash » vise les GET
 * partagés d'un catalogue, pas une liste par profil.
 *
 * POURQUOI GZIP. La liste dépasse plusieurs centaines de kilo-octets, et le REST
 * d'Upstash la fait passer dans le corps d'une requête HTTP, deux fois (aller à
 * l'écriture, retour à la lecture). Comprimée elle tombe autour du dixième :
 * cela tient largement sous la limite de taille de requête, et cela évite
 * surtout de rajouter des centaines de millisecondes de transfert devant chaque
 * rendu — ce qui aurait mangé le gain qu'on vient chercher.
 */
const LIST_TTL_MS = 60_000;
/* Redescendu de 12 à 4 : avec Upstash derrière, garder douze listes de
   plusieurs mégaoctets dans la mémoire de la lambda n'achète plus rien. */
const LIST_CACHE_MAX = 4;
/* `at` = l'heure de mise en mémoire (TTL de 60 s) ; `dataAt` = celle de la
   réponse AniList, que la copie soit neuve ou reprise d'Upstash. La ligne
   « profil prêt » range `dataAt` : c'est ce qui la marque fraîche ou non. */
const listCache = new Map<string, { at: number; data: any; dataAt: number }>();
type Collecte = { data: any; at: number };

/** Au-delà, on redemande à AniList — mais on garde l'ancienne s'il refuse. */
const FRAIS_MS = 5 * 60_000;
const PARTAGE_TTL_S = 24 * 60 * 60;
/** Une copie assez récente pour être servie sans attendre AniList — toute copie
 *  encore rangée (24 h) : c'est l'attente d'AniList, 4 à 12 s sur une grosse
 *  liste, qui rendait le profil « extrêmement long » (18/09/2026). */
const RECENTE_MS = PARTAGE_TTL_S * 1000;
/**
 * v2 : la requête demande la bande-annonce de chaque titre (`trailer`) depuis le
 * 06/09/2026, et une copie v1 n'en porte aucune — d'où « aucune bande-annonce
 * dans cette liste » sur une liste qui en est pleine, tant que la page est
 * servie depuis le cache.
 *
 * L'ANCIENNE CLÉ RESTE LUE, et ce n'est pas une précaution de principe :
 * `graphql.anilist.co` répond 403 à tout depuis le 02/09/2026 (« temporarily
 * disabled due to severe stability issues », vérifié le 07/09). Pendant une
 * panne pareille, aucune requête neuve n'aboutit : jeter la copie v1 en même
 * temps qu'on change de clé aurait vidé les profils au lieu de leur ajouter des
 * bandes-annonces. On a donc lu v2 puis v1 à défaut, le temps de la bascule.
 *
 * Repli v1 retiré le 21/09/2026 : ces clés vivaient 24 h et ne sont plus
 * écrites depuis le 07/09, il ne restait donc qu'un GET Upstash raté à chaque
 * absence de v2.
 */
/* v3 (25/10/2026) : la requête demande `nextAiringEpisode` — « ép. 1109 /
   1180+ » sur One Piece. Une copie v2 n'en porte pas, et comme elle est
   servie tout de suite (stale-while-revalidate) et réécrite par les
   déploiements qui tournent encore l'ancienne requête, la carte restait sur
   « ép. 1109 ». */
/* v4 (même jour) : `nextAiringEpisode.airingAt`, le compte à rebours. */
/* v5 (12/11/2026) : TOUS les studios de chaque titre (`studios { edges }`) pour
   le filtre Studio ; une copie v4 ne porte que le principal, et le panneau
   comptait 83 studios là où AniList en compte 308. */
/* v6 (21/11/2026) : `source(version: 3)` ; une copie v5 porte les anciennes
   valeurs et le filtre Source n'affichait ni Web Novel, ni Comic, ni Game. */
const partageKey = (name: string) => `anilist:list:v6:${name.toLowerCase()}`;

/** Ce qu'Upstash range : l'heure de la réponse, et la liste gzip + base64. */
type ListePartagee = { at: number; z: string };

async function partageLu(name: string): Promise<{ at: number; data: any } | null> {
  try {
    if (!redis) return null;
    const raw = await redis.get(partageKey(name));
    if (!raw) return null;
    const box = JSON.parse(raw) as ListePartagee;
    if (!box?.z || typeof box.at !== "number") return null;
    return { at: box.at, data: JSON.parse(gunzipSync(Buffer.from(box.z, "base64")).toString("utf8")) };
  } catch {
    /* Cache illisible (format changé, écriture tronquée, Upstash muet) : on
       redemande à AniList. Jamais une erreur de rendu pour une erreur de
       cache. */
    return null;
  }
}

async function partageEcrit(name: string, z: string): Promise<void> {
  try {
    if (!redis) return;
    const box: ListePartagee = { at: Date.now(), z };
    await redis.set(partageKey(name), JSON.stringify(box), "EX", PARTAGE_TTL_S);
  } catch {
    /* L'écriture est un confort : la page est déjà rendue sans elle. */
  }
}

function memoire(key: string, data: any, dataAt = Date.now()) {
  // Réinsérée, pas mise à jour sur place : une Map garde l'ordre d'insertion,
  // et c'est lui qui désigne la plus ancienne quand le plafond est atteint.
  listCache.delete(key);
  listCache.set(key, { at: Date.now(), data, dataAt });
  if (listCache.size > LIST_CACHE_MAX) {
    const oldest = listCache.keys().next().value;
    if (oldest !== undefined) listCache.delete(oldest);
  }
}

/**
 * `onFresh` : appelé avec chaque réponse NEUVE d'AniList (jamais avec une copie),
 * y compris celle qui finit en arrière-plan. C'est là que la copie durable du
 * compte est rangée (putAnilistSnapshot).
 */
/** Une réponse NEUVE d'AniList, rangée en mémoire, dans Upstash et (onFresh)
 *  dans la copie durable du compte. */
function fetchFresh(username: string, onFresh?: (z: string) => Promise<void>): Promise<any | null> {
  const key = username.toLowerCase();
  return fetchAniList(username).catch(() => null).then(async (data) => {
    if (data) {
      memoire(key, data);
      // Comprimée UNE fois, pour les deux copies (Upstash 24 h, compte durable).
      const z = gzipSync(Buffer.from(JSON.stringify(data), "utf8")).toString("base64");
      await Promise.all([partageEcrit(key, z), onFresh?.(z).catch(() => {})]);
    }
    return data;
  });
}

/**
 * Une liste de MOINS de FRAIS_MS, et rien d'autre : c'est ce que range le
 * rafraîchissement de la ligne « profil prêt ». cachedAniList, lui, peut servir
 * une copie de 23 h (stale-while-revalidate) — la ranger avec l'heure d'écriture
 * la ferait passer pour fraîche.
 */
async function freshAniList(username: string, onFresh?: (z: string) => Promise<void>): Promise<Collecte | null> {
  const key = username.toLowerCase();
  const hit = listCache.get(key);
  if (hit && Date.now() - hit.dataAt < FRAIS_MS) return { data: hit.data, at: hit.dataAt };
  const partage = await partageLu(key);
  if (partage && Date.now() - partage.at < FRAIS_MS) {
    memoire(key, partage.data, partage.at);
    return partage;
  }
  const data = await fetchFresh(username, onFresh);
  return data ? { data, at: Date.now() } : null;
}

async function cachedAniList(
  username: string,
  onFresh?: (z: string) => Promise<void>,
): Promise<Collecte | null> {
  const key = username.toLowerCase();
  const hit = listCache.get(key);
  if (hit && Date.now() - hit.at < LIST_TTL_MS) return { data: hit.data, at: hit.dataAt };

  /* `ANILIST_SIMULATE_DOWN=long` : une panne de plus de 24 h, la copie Upstash
     a expiré. */
  const partage = process.env.ANILIST_SIMULATE_DOWN === "long" ? null : await partageLu(key);
  if (partage && Date.now() - partage.at < FRAIS_MS) {
    memoire(key, partage.data, partage.at);
    return partage;
  }

  const frais = fetchFresh(username, onFresh);

  /* AniList met 4 à 12 s sur une grosse liste. Avec une copie RÉCENTE en main,
     elle est servie TOUT DE SUITE et la réponse fraîche finit en arrière-plan
     (waitUntil), rangée pour la visite suivante — stale-while-revalidate.

     On l'attendait PATIENCE_MS (1,5 s) avant, « au cas où ». Mesuré le
     21/09/2026 sur dev : 2,0 s de TTFB au premier passage contre 0,7 s au
     second — l'écart EST cette attente, payée par presque chaque visite
     puisque la copie a plus de FRAIS_MS dès qu'on revient après 5 min, et
     AniList ne répond jamais en 1,5 s sur une grosse liste. Sans copie
     récente, on attend comme avant. */
  if (partage && Date.now() - partage.at < RECENTE_MS) {
    waitUntil(frais);
    memoire(key, partage.data, partage.at);
    return partage;
  }

  const data = await frais;
  if (data) return { data, at: Date.now() };
  // AniList a refusé ou traîné. La copie d'hier, si elle existe, plutôt qu'un
  // profil vide — et on la remet en mémoire pour ne pas re-sonder une API en
  // panne à chaque visite.
  if (partage) {
    memoire(key, partage.data, partage.at);
    return partage;
  }
  return null;
}

/**
 * L'appel lui-même — par le point de passage commun, pas par un `fetch` à part.
 *
 * Cette page était le SEUL appelant serveur d'AniList à ouvrir sa propre
 * connexion (`lib/anilist/anilistFetch.ts` centralise tous les autres). Elle se
 * privait donc des trois choses que ce point de passage apporte, et dont la plus
 * chère du site a le plus besoin :
 *
 *   - LE LIMITEUR PARTAGÉ. AniList tolère ~30 requêtes/minute par IP. Une page
 *     qui tire une liste entière hors budget commun, ce sont des 429 pour les
 *     autres pages — fiche, lecteur, calendrier — qui, elles, comptent leurs
 *     points ;
 *   - LA FUSION DES APPELS EN VOL. Deux visiteurs du même profil au même
 *     instant partagent une requête au lieu d'en payer deux de neuf secondes ;
 *   - LA GESTION DU 429, qui met le seau en pause au lieu de marteler.
 *
 * `cacheSeconds: 0` parce que le cache de réponses de ce module écrirait la
 * liste NON COMPRIMÉE dans Upstash à chaque requête — plusieurs centaines de
 * kilo-octets par écriture. Le cache de cette page (ci-dessus) la comprime et
 * sait servir une copie périmée quand AniList refuse : c'est lui qui garde la
 * liste, ce module ne fait que l'aller-retour.
 *
 * `timeoutMs` reste à 14 s, contre 5 s par défaut. Mesure sur une liste de 824
 * entrées : 3,8 s / 11,7 s / 4,5 s. À 6 s, un profil sur trois était abandonné
 * en cours de route et rendu vide, « 0 anime » — un chiffre faux, pas une
 * absence de chiffre. Le coût d'un abandon est bien plus élevé que celui de
 * l'attente.
 */
async function fetchAniList(username: string): Promise<any | null> {
  const json = (await anilistFetch({
    query: ANILIST_QUERY,
    variables: { username },
    timeoutMs: 14000,
    cacheSeconds: 0,
    label: "profile-list",
  })) as any;
  return json?.data?.MediaListCollection ?? null;
}

/** `p`, ou `repli` s'il échoue ou tarde au-delà de `ms`. */
function borne<T, R>(p: Promise<T>, ms: number, repli: R): Promise<T | R> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.catch(() => repli),
    new Promise<R>((r) => {
      timer = setTimeout(() => r(repli), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Une entrée allégée pour __NEXT_DATA__ — rien que le client ne relise.
 *
 * Les entrées faisaient 343 Ko sur les 352 Ko de props d'un profil de 682
 * titres (mesuré le 21/09/2026), sérialisées dans le HTML PUIS reparsées à
 * l'hydratation. Un tiers était du vide : `native` et `userPreferred` ne sont
 * que des replis de pickTitle derrière `english`/`romaji`, et `favourite:
 * false`, `repeat: 0`, `customLists: []`, `trailer: null` sont les valeurs
 * par défaut que tout lecteur de ProfileEntry sait déjà supposer (`?.`, `|| 0`).
 */
/* ────────────────────────────────────────────────────────────────
   LES CHAMPS DU FILTRE DE LA LISTE QUITTENT LA PAGE (26/11/2026, passe
   vitesse du profil). Mesuré sur un profil de 693 animes (dev) : les entrées
   pesaient 105 Ko compressés dans le HTML — 130 Ko en tout, arrivés à 4,9 s
   sur une 4G lente, l'hydratation ne pouvant partir qu'après. Tous les tags
   d'un titre, son état de diffusion, sa source et son pays en faisaient 22 Ko,
   et SEUL le filtre de l'onglet Liste les lit (lib/profile/listFilter.ts,
   ListSortFilter). L'onglet les demande à son ouverture (`?champs=1`, même
   fonction, mêmes contrôles) et les recolle (lib/profile/listFields.ts).
   ──────────────────────────────────────────────────────────────── */
const CHAMPS_FILTRE = ["allTags", "airStatus", "source", "country"] as const;

function pourLaPage(e: ProfileEntry, isOwner: boolean): ProfileEntry {
  const out: any = e;
  for (const k of CHAMPS_FILTRE) delete out[k];
  if (!isOwner) delete out.trailer;
  return out;
}

/** Par titre : [tous les tags, diffusion, source, pays] ; les tags en indices
 *  d'un dictionnaire, comme packEntries. */
function champsDuFiltre(entries: ProfileEntry[]): { d: string[]; c: Record<number, unknown[]> } {
  const d: string[] = [];
  const idx = new Map<string, number>();
  const ix = (t: string) => {
    let i = idx.get(t);
    if (i === undefined) {
      i = d.length;
      idx.set(t, i);
      d.push(t);
    }
    return i;
  };
  const c: Record<number, unknown[]> = {};
  for (const e of entries) {
    c[e.mediaId] = [
      Array.isArray(e.allTags) ? e.allTags.map(ix) : null,
      e.airStatus ?? null,
      e.source ?? null,
      e.country ?? null,
    ];
  }
  return { d, c };
}

function compacte(e: ProfileEntry): ProfileEntry {
  const out: ProfileEntry = { ...e };
  const t = e.title;
  if (t && (t.english || t.romaji)) {
    out.title = {
      ...(t.english ? { english: t.english } : {}),
      ...(t.romaji ? { romaji: t.romaji } : {}),
    };
  }
  if (!out.favourite) delete out.favourite;
  if (!out.repeat) delete out.repeat;
  if (!out.customLists?.length) delete out.customLists;
  if (!out.trailer) delete out.trailer;
  if (!out.updatedAt) delete out.updatedAt;
  if (!out.aired) delete out.aired;
  if (!out.nextEpisode) delete out.nextEpisode;
  if (!out.airingAt) delete out.airingAt;
  return out;
}

/* ────────────────────────────────────────────────────────────────
   LE PROFIL PRÊT À SERVIR (26/11/2026, Luc : « optimise au maximum la page
   de profil, sans rien casser »)
   ────────────────────────────────────────────────────────────────

   Chaque vue d'un profil lié à AniList refaisait le même travail : relire la
   liste brute dans Upstash (ou attendre AniList 4 à 12 s quand la copie avait
   expiré), la décompresser, analyser plusieurs Mo de JSON, normaliser les
   entrées, puis résoudre la bannière automatique (fanarts, TMDB). Le résultat
   est rangé ici, une ligne Turso par compte (lib/auth/userData.ts) : une vue la
   lit et sert, et au-delà de FRAIS_MS la ligne est refaite EN ARRIÈRE-PLAN —
   jamais pendant que le visiteur attend. Plus d'expiration à 24 h : tout profil
   déjà vu une fois s'ouvre sans attendre AniList.

   Ce qui dépend de QUI REGARDE (bandes-annonces et studio du propriétaire,
   activité, badges, disposition, épinglage) n'y est pas : calculé à chaque vue,
   comme avant. */

/** À monter dès que la forme de `Derived` ou de entriesFromAniList change :
 *  une ligne d'une autre version est ignorée (et refaite). */

/** Ce que la page tire d'une MediaListCollection, quelle qu'en soit la source. */
type Derived = {
  entries: ProfileEntry[];
  favIds: number[];
  characters: ProfileCharacter[];
  stats: ProfileStats;
  ownBanner: string | null;
  user: { name: string | null; avatar: string | null; createdAt: number | null };
};
type DigestBody = Omit<Derived, "entries"> & {
  /** Le compte AniList décrit : un compte relié à un AUTRE AniList ne doit
   *  jamais recevoir la liste du précédent. */
  who: string;
  entries: PackedEntries;
  /** La bannière automatique. ABSENTE = pas encore résolue (la vue la résout
   *  alors comme avant) ; `null` = résolue, aucune illustration trouvée. */
  auto?: HeroBanner | null;
  /** Reconstruite depuis la copie de panne (anilist_snapshot), pas d'AniList. */
  snap?: true;
};

function deriveFromCollection(collection: any): { derived: Derived; known: Map<number, KnownArt> } {
  const favIds = new Set<number>(
    (collection.user.favourites?.anime?.nodes || []).map((n: any) => n.id),
  );
  const entries = entriesFromAniList(collection.lists, favIds);
  // The banner and mean score of every entry arrived with the query — keep
  // them here rather than in the props, so the chain below needs no extra
  // request and the payload stays the size of the list itself.
  const known = new Map<number, KnownArt>();
  for (const list of collection.lists || []) {
    for (const e of list?.entries || []) {
      const m = e.media;
      if (!m?.id || known.has(m.id)) continue;
      known.set(m.id, {
        id: m.id,
        title: m.title?.english || m.title?.romaji || m.title?.native || null,
        bannerImage: m.bannerImage ?? null,
        coverImage: m.coverImage?.extraLarge || m.coverImage?.large || null,
        meanScore: m.meanScore ?? null,
      });
    }
  }
  /* Les personnages favoris, tels qu'AniList les publie. `media` n'est
     demandé qu'à un titre : il sert de sous-titre, pas de filmographie. */
  const characters: ProfileCharacter[] = (collection.user.favourites?.characters?.nodes || [])
    .filter((n: any) => n?.id && n?.name?.full)
    .map((n: any) => ({
      id: n.id,
      name: n.name.full,
      image: n.image?.large ?? null,
      from:
        n.media?.nodes?.[0]?.title?.english ||
        n.media?.nodes?.[0]?.title?.romaji ||
        null,
    }));
  const anime = collection.user.statistics?.anime;
  const stats: ProfileStats = {
    count: anime?.count ?? entries.length,
    episodes: anime?.episodesWatched ?? 0,
    minutes: anime?.minutesWatched ?? null,
    // AniList's meanScore is /100 whatever the user's own scoring format;
    // the entries are POINT_10_DECIMAL, so bring it onto the same scale.
    meanScore: anime?.meanScore ? Math.round(anime.meanScore) / 10 : null,
  };
  return {
    derived: {
      entries,
      favIds: [...favIds],
      characters,
      stats,
      ownBanner: collection.user.bannerImage || null,
      user: {
        name: collection.user.name || null,
        avatar: collection.user.avatar?.large || null,
        createdAt: collection.user.createdAt ? collection.user.createdAt * 1000 : null,
      },
    },
    known,
  };
}

/** Ce que la ligne permet de reconstruire de `known` : la note moyenne et le
 *  titre. Pas d'image — artOf va alors les chercher (getMediaMeta), ce qui ne
 *  sert que si la bannière automatique n'était pas encore résolue. */
function knownFromEntries(entries: ProfileEntry[]): Map<number, KnownArt> {
  const known = new Map<number, KnownArt>();
  for (const e of entries) {
    if (known.has(e.mediaId)) continue;
    known.set(e.mediaId, {
      id: e.mediaId,
      title: e.title?.english || e.title?.romaji || null,
      bannerImage: null,
      coverImage: null,
      meanScore: e.rating ?? null,
    });
  }
  return known;
}

type Resolved = Awaited<ReturnType<typeof resolveFavoriteBanner>>;
function autoOf(resolved: Resolved): HeroBanner | null {
  return resolved.banner.url
    ? {
        url: resolved.banner.url,
        animeId: resolved.banner.animeId,
        title: resolved.banner.title,
        source: resolved.banner.source,
        fallback: !!resolved.banner.fallback,
      }
    : null;
}

async function lireDigest(userId: string, anilistName: string): Promise<(DigestBody & { at: number }) | null> {
  const row = await getProfileDigest(userId);
  if (!row || row.v !== DIGEST_V) return null;
  try {
    const body = JSON.parse(gunzipSync(Buffer.from(row.z, "base64")).toString("utf8")) as DigestBody;
    if (body?.who !== anilistName.toLowerCase() || !body.entries || !body.stats || !body.user) return null;
    return { ...body, at: row.at };
  } catch {
    return null;
  }
}

/**
 * Range la ligne. `entries` : copiées par `compacte` AVANT que la vue n'y
 * accroche les bandes-annonces du propriétaire (sans quoi ses visiteurs les
 * recevraient). `resolved` absent = la bannière n'a pas été résolue pendant la
 * vue (épinglée, ou bornée et trop lente) : on la résout ici, après la réponse.
 */
async function ecrireDigest(
  userId: string,
  anilistName: string,
  at: number,
  derived: Derived,
  entries: ProfileEntry[],
  known: Map<number, KnownArt>,
  resolved: Resolved | undefined,
  snap: boolean,
): Promise<void> {
  let done = resolved;
  if (done === undefined) {
    const meanScoreOf = (id: number) => known.get(id)?.meanScore ?? null;
    const r = await borne(resolveFavoriteBanner(bannerCandidates(derived.entries, meanScoreOf), known), 8000, null);
    if (r) done = r;
  }
  const body: DigestBody = {
    who: anilistName.toLowerCase(),
    entries: packEntries(entries),
    favIds: derived.favIds,
    characters: derived.characters,
    stats: derived.stats,
    ownBanner: derived.ownBanner,
    user: derived.user,
    ...(done !== undefined ? { auto: autoOf(done) } : {}),
    ...(snap ? { snap: true as const } : {}),
  };
  const z = gzipSync(Buffer.from(JSON.stringify(body), "utf8")).toString("base64");
  await putProfileDigest(userId, DIGEST_V, at, z);
}

/* Un rafraîchissement par compte et par minute dans cette lambda : tant
   qu'AniList ne répond pas, chaque vue d'une ligne périmée n'en relance pas un. */
const digestTried = new Map<string, number>();
async function rafraichirDigest(
  userId: string,
  anilistName: string,
  onFresh?: (z: string) => Promise<void>,
): Promise<void> {
  const last = digestTried.get(userId);
  if (last && Date.now() - last < LIST_TTL_MS) return;
  digestTried.set(userId, Date.now());
  if (digestTried.size > 200) digestTried.delete(digestTried.keys().next().value as string);
  const c = await freshAniList(anilistName, onFresh);
  if (!c?.data?.user) return;
  const { derived, known } = deriveFromCollection(c.data);
  await ecrireDigest(userId, anilistName, c.at, derived, derived.entries.map(compacte), known, undefined, false);
}

/** Le chronomètre du rendu, dans l'en-tête `Server-Timing` (DevTools > Réseau >
 *  Timing) : chaque étape porte l'heure à laquelle ELLE a fini, depuis le début
 *  du rendu — les étapes parallèles se lisent donc côte à côte. */
function chrono(res: any) {
  const t0 = Date.now();
  const marks: Array<[string, number]> = [];
  const mark = (label: string) => void marks.push([label, Date.now() - t0]);
  return {
    mark,
    wrap<T>(label: string, p: Promise<T>): Promise<T> {
      return p.finally(() => mark(label));
    },
    flush() {
      mark("total");
      try {
        if (res?.setHeader && !res.headersSent) {
          res.setHeader("Server-Timing", marks.map(([l, ms], i) => `${i}-${l};dur=${ms}`).join(", "));
        }
      } catch {
        /* un en-tête de mesure ne doit jamais casser une page */
      }
    },
  };
}

export async function getServerSideProps(context: any) {
  const tm = chrono(context.res);
  const segment = String(context.query.user || "");
  /* LES CHAMPS DU FILTRE DE LA LISTE, SEULS (`?champs=1`, cf. CHAMPS_FILTRE) :
     l'onglet Liste les demande ici, à la MÊME fonction, pour passer par les
     mêmes contrôles — compte, profil privé, propriétaire — sans rien dupliquer.
     Ni activité, ni badges, ni fil : on répond dès que la liste est connue. */
  const champsSeuls = context.query.champs === "1";

  /* The tag is the identity; the pseudo in front of it is decoration. A
     segment with no tag (or an unknown one) is taken as an AniList username,
     which is what every link minted before accounts existed looks like. */
  const match = /^(.*)-([0-9A-Za-z]{6})$/.exec(segment);
  // La session ne dépend de rien : lancée ici, elle court pendant findByTag au
  // lieu de l'attendre, puis rejoint le Promise.all plus bas.
  const sessionPromise = tm.wrap(
    "session",
    getServerSession(context.req, context.res, authOptions).catch(() => null) as Promise<any>,
  );
  const account = match ? await tm.wrap("tag", findByTag(match[2]).catch(() => null)) : null;
  const anilistName = account ? account.anilistName : segment;

  /* ── UNE SEULE LECTURE DE user_data, ET SEULEMENT CE QU'ON AFFICHERA ──
     Cette page est en getServerSideProps : chaque vue est un MISS, et tout ce
     qu'on demande ici est payé à chaque visite. D'où deux règles.

     1. Les catégories sont choisies avant de lire, pas filtrées après. `list`
        monte à MAX_PAYLOAD_BYTES (1 Mo) et ne sert qu'aux comptes sans AniList ;
        `prefs` ne sert que tant que la colonne `profile_layout` est vide.
     2. L'activité de lecture n'est lue QUE si la grille l'affiche. La ligne
        `users` est déjà en main (findByTag), donc quand `profile_layout` est
        renseignée on connaît la disposition sans rien demander, et un profil qui
        a retiré ces deux blocs ne coûte pas un octet de plus qu'avant.

     Quand la colonne est vide, on demande l'activité d'office : la disposition
     viendra du rattrapage `prefs` ou du défaut, et le défaut contient les deux
     blocs. Une requête dans le cas courant, lancée EN MÊME TEMPS que la liste :
     elle ne dépend que de la ligne `users`, déjà en main. */
  const layoutInColumn = parseLayout(account?.profileLayout);
  /* Une disposition absente n'est pas une disposition vide : c'est celle par
     défaut, et DEFAULT_BLOCKS contient les deux blocs d'activité. */
  const layoutWantsActivity = (items: GridItem[] | null) =>
    items
      ? items.some((o) => ACTIVITY_BLOCKS.has(blockType(o.i)))
      : DEFAULT_BLOCKS.some((id) => ACTIVITY_BLOCKS.has(id));

  const kinds: DataKind[] = [];
  if (champsSeuls) {
    /* Seule la liste compte : sans AniList, c'est la sauvegarde du compte. */
    if (account && !anilistName) kinds.push("list");
  } else {
  /* Les badges sont TOUJOURS demandes : l'onglet existe sur tous les profils,
     et la charge est minuscule (un objet id -> date). Ils rejoignent la lecture
     unique de `user_data` deja faite ici, donc ils ne coutent AUCUNE requete de
     plus -- cf. le commentaire de getData() dans lib/auth/userData.ts. */
  if (account) kinds.push("badges");
  /* La liste et les favoris sauvegardes ne servent que sans liste AniList.
     Sans nom AniList, on le sait d'avance ; avec, seulement si AniList n'a
     rien rendu — une seconde lecture, alors, apres coup (cas de panne). */
  if (account && !anilistName) kinds.push("list", "favourites");
  if (account && !layoutInColumn) kinds.push("prefs");
  if (account && (!layoutInColumn || layoutWantsActivity(layoutInColumn))) {
    kinds.push("progress", "recent");
  }
  }

  /* LES DEUX EN MÊME TEMPS. La session ne dit rien de la liste et la liste ne
     dit rien de la session : les attendre l'une après l'autre ajoutait la
     lecture du cookie devant une requête qui dure déjà plusieurs secondes. Le
     réglage de visibilité et `user_data` ne dépendent que du compte : ils
     partent avec elles. */
  /* V2-A-3 (28/11/2026) : la clé du profil Prisma n'est plus le pseudo libre
     d'un compte sans AniList mais `u:<id>` (lib/auth/legacyProfile.ts) ; sans
     compte, le nom AniList de l'URL comme avant. */
  const settingsKey = account ? legacyKeyOf(account) : anilistName || null;
  /* La copie durable, rangée à chaque réponse NEUVE d'AniList — et seulement
     si elle a changé (putAnilistSnapshot ne réécrit pas un contenu identique). */
  const rangeCopie = account ? (z: string) => putAnilistSnapshot(account.id, z) : undefined;
  /* LE FIL AniList PART AVEC LE RESTE quand on sait déjà que la grille le
     montre (disposition rangée sur la ligne `users`, ou celle par défaut) : il
     attendait la fin du Promise.all, un aller-retour de plus devant chaque vue.
     Il n'est SERVI que si la grille finale le montre (garde-fou plus bas). */
  const wantsFeed = (items: readonly GridItem[]) => items.some((o) => FEED_BLOCKS.has(blockType(o.i)));
  const feedEarly =
    !champsSeuls && account && account.anilistId && wantsFeed(layoutInColumn ?? DEFAULT_LAYOUT)
      ? tm.wrap("feed", getAnilistFeed(account.id).catch(() => null))
      : null;
  /* La ligne « profil prêt » d'abord ; AniList (ou Upstash) seulement si elle
     manque. Un aller-retour Turso de plus devant le chemin froid seulement —
     celui qui attendait déjà AniList. */
  const digestP =
    account && anilistName
      ? tm.wrap("digest", lireDigest(account.id, anilistName).catch(() => null))
      : null;
  const collectionP: Promise<Collecte | null> | null = anilistName
    ? (digestP ?? Promise.resolve(null)).then((d) =>
        d ? null : tm.wrap("anilist", cachedAniList(anilistName, rangeCopie)),
      )
    : null;
  /* LE RÉGLAGE « PRIVÉ » SANS POSTGRES, quand on en a une copie sûre sur la
     ligne `users` (déjà lue) : Prisma prenait les 2/3 du rendu (mesuré sur dev
     le 26/11 : fini à 152 ms sur 174 à chaud, 950 sur 991 à froid). La copie ne
     vaut que pour le MÊME nom Prisma et pendant PRIVE_TTL_MS ; sinon on relit
     Postgres comme avant, et une PANNE de Postgres n'est jamais recopiée. */
  const prive = lirePrive(account?.profilePrivate, settingsKey);
  const viewedP: Promise<{ setting?: { private?: boolean; friendsOnly?: boolean } } | null> | null =
    prive !== undefined
      ? Promise.resolve({ setting: prive })
      : settingsKey
        ? tm.wrap(
            "prisma",
            (account ? readLegacySetting(account) : readSettingByName(settingsKey)).then(
              (u) => {
                if (account) {
                  const s = u?.setting as { private?: boolean; friendsOnly?: boolean } | undefined;
                  const value = JSON.stringify({
                    k: settingsKey,
                    p: s?.private === true,
                    f: s?.friendsOnly === true,
                    at: Date.now(),
                  });
                  waitUntil(setProfilePrivateCache(account.id, value));
                }
                return u;
              },
              () => null,
            ),
          )
        : null;
  const [session, digest, collected, viewed, stored] = await Promise.all([
    sessionPromise,
    digestP,
    collectionP,
    viewedP,
    account && kinds.length
      ? tm.wrap("userdata", getData(account.id, kinds).catch(() => [] as StoredKind[]))
      : ([] as StoredKind[]),
  ]);
  /* AniList muet, et plus de copie Upstash (panne de plus de 24 h, ou quota
     épuisé) : la copie durable du compte. C'est la liste TELLE QU'ANILIST LA
     RENDAIT — stats, favoris et personnages compris —, donc le profil reste
     identique, figé à la dernière réponse. */
  let collection = collected?.data ?? null;
  let collectionAt = collected?.at ?? 0;
  let staleSince: number | null = digest?.snap ? digest.at : null;
  if (account && anilistName && !digest && !collection?.user) {
    const copie = await tm.wrap("snapshot", getAnilistSnapshot(account.id).catch(() => null));
    if (copie) {
      try {
        collection = JSON.parse(gunzipSync(Buffer.from(copie.z, "base64")).toString("utf8"));
        staleSince = copie.at;
        collectionAt = copie.at;
      } catch {
        /* copie illisible : on retombe sur la sauvegarde de la liste */
      }
    }
  }
  if (account && anilistName && !digest && !collection?.user) {
    stored.push(...(await getData(account.id, ["list", "favourites"]).catch(() => [])));
  }

  /* Ce que la page tire de la liste AniList : de la ligne prête, ou calculé ici
     (et alors rangé pour les vues suivantes, après la réponse). */
  let derived: Derived | null = null;
  let known = new Map<number, KnownArt>();
  if (digest) {
    derived = { ...digest, entries: unpackEntries(digest.entries) };
    known = knownFromEntries(derived.entries);
    /* Périmée : servie quand même, refaite pour la vue suivante. */
    if (Date.now() - digest.at >= FRAIS_MS) {
      waitUntil(rafraichirDigest(account!.id, anilistName!, rangeCopie));
    }
  } else if (collection?.user) {
    ({ derived, known } = deriveFromCollection(collection));
  }
  /* Copiées MAINTENANT pour la ligne : les bandes-annonces du propriétaire s'y
     accrochent plus bas, sur les objets d'origine. */
  const pourDigest = !digest && derived && account && anilistName ? derived.entries.map(compacte) : null;
  const payloadOf = (kind: DataKind) => stored.find((d) => d.kind === kind)?.payload;

  /* V2-A-4 (28/11/2026) : sans compte, le nom AniList VÉRIFIÉ de la session —
     `session.user.name` est le pseudo libre d'un compte non lié, et prendre
     « Lxcyd » suffisait à ouvrir le profil privé de Lxcyd. */
  const isOwner = account
    ? session?.user?.uid === account.id && !staleSession(session.user, account) // 29/11/2026
    : !!session?.user?.anilistName &&
      String(session.user.anilistName).toLowerCase() === String(anilistName).toLowerCase();

  if (!account && !derived) {
    tm.flush();
    return { notFound: true };
  }

  /* Visibility. The setting lives in the legacy Prisma profile, keyed by the
     name the account signs in with (read above, alongside the list). */
  const visibility = visibilityOf(viewed?.setting);
  /* « Amis uniquement » : il faut un visiteur dont la session tient toujours et
     une amitié acceptée avec CE compte. Sans compte visé, fermé. */
  const viewerId = typeof session?.user?.uid === "string" ? session.user.uid : null;
  const friendAllowed =
    visibility === "friends" && !isOwner && !!account && !!viewerId
      ? !(await isSessionRevoked(session.user)) && (await areFriends(viewerId, account.id).catch(() => false))
      : false;
  if (visibility !== "public" && !isOwner && !friendAllowed) {
    const recue =
      visibility !== "friends" && account && viewerId && !(await isSessionRevoked(session.user))
        ? (await relation(viewerId, account.tag).catch(() => null)) === "in"
        : false;
    tm.flush();
    return {
      props: {
        locked: true,
        /* La demande d'ami ne se propose qu'en « amis uniquement ». */
        friendTag: visibility === "friends" && account ? account.tag : null,
        demandeTag: recue ? account!.tag : null,
        viewedName: account?.username || anilistName || segment,
      },
    };
  }

  /* ── The list ───────────────────────────────────────────────── */
  let entries: ProfileEntry[];
  let stats: ProfileStats;
  let characters: ProfileCharacter[] = [];

  if (derived) {
    entries = derived.entries;
    characters = derived.characters;
    stats = derived.stats;
    /* LES FAVORIS SONT RECOPIÉS DANS LE COMPTE, et ce n'est pas du confort.
       Ils n'existent que chez AniList : la sauvegarde AniScroll de la liste,
       elle, n'a jamais porté la notion. Le jour où AniList ne répond plus — 403
       sur tout depuis le 02/09/2026 — le profil bascule sur cette sauvegarde et
       tous les favoris disparaissent d'un coup, ce qui fait retomber la vitrine
       sur les mieux notés. Une copie, écrite à chaque passage où AniList a
       répondu, suffit à traverser la panne suivante.

       Seulement pour le propriétaire, seulement quand la liste est non vide (un
       zéro pendant une réponse partielle d'AniList effacerait la copie), et
       jamais en bloquant le rendu. */
    if (isOwner && account && derived.favIds.length && staleSince == null) {
      putData(account.id, "favourites", derived.favIds).catch(() => {});
    }
  } else {
    // AniScroll-only account: its list is the cloud backup of the local one.
    entries = entriesFromLocalList(localListFromCloudPayload(payloadOf("list")));
    stats = statsFromEntries(entries);
    /* Les favoris repris de la copie écrite quand AniList répondait encore.
       C'est le seul moment où ils peuvent revenir : la sauvegarde de la liste
       ne les porte pas, et sans eux la vitrine « Favoris » retombe sur les
       mieux notés — ce qu'elle dit alors honnêtement, mais ce n'est pas ce
       qu'on lui demandait. */
    const savedFav = payloadOf("favourites");
    if (Array.isArray(savedFav) && savedFav.length) {
      const ids = new Set<number>(savedFav.map((n: unknown) => Number(n)).filter(Boolean));
      for (const e of entries) if (ids.has(e.mediaId)) e.favourite = true;
    }
  }

  /* Les bandes-annonces que la liste ne porte pas, reprises du cache d'animés.
     Deux cas les font manquer, et le second n'a pas de fin prévisible : une
     copie de liste écrite avant que la requête ne demande `trailer`, et une
     panne d'AniList — 403 sur tout depuis le 02/09/2026 — qui empêche d'en
     écrire une neuve. Or la fiche anime, elle, continue d'afficher la
     bande-annonce : elle la lit dans `anime`, la table que getMediaMeta
     alimente. C'est donc la même source, en une requête pour toute la liste.

     Réservé au PROPRIÉTAIRE : seul le studio les propose, et lui seul l'ouvre. */
  if (champsSeuls) {
    tm.flush();
    return { props: { champs: champsDuFiltre(entries) } };
  }

  /* ── The plate ──────────────────────────────────────────────── */
  /* L'habillage épinglé. `normalizeDressing` relit aussi bien la forme du
     studio que l'ancienne (`{url, animeId, title, source}`) — donc rien à
     migrer en base, et une valeur illisible vaut « pas d'épinglage ». */
  const pinnedBanner = normalizeDressing(account?.profileBanner ?? null);

  /* Les bandes-annonces et la bannière automatique, EN MÊME TEMPS : deux
     allers-retours indépendants (Turso d'un côté, fanart/TMDB de l'autre) qui
     s'additionnaient. La bannière ne lit pas `trailer`. */
  const meanScoreOf = (id: number) => known.get(id)?.meanScore ?? null;
  /* BORNÉS : deux compléments, pas le profil. Une base lente ou muette ne doit
     pas tenir la page entière en otage — la bannière retombe alors sur celle
     d'AniList (cf. `ownBanner`), le studio sur les bandes-annonces de la liste. */
  /* La bannière automatique déjà résolue dans la ligne prête n'est pas
     recalculée : c'était un aller-retour fanarts/TMDB à chaque vue. */
  const autoRanged = digest && "auto" in digest ? (digest.auto ?? null) : undefined;
  const [found, resolved] = await Promise.all([
    isOwner
      ? tm.wrap("trailers", borne(trailersFor(entries.filter((e) => !e.trailer).map((e) => e.mediaId)), 1500, null))
      : null,
    hasOwnPlate(pinnedBanner) || autoRanged !== undefined
      ? null
      : tm.wrap("banner", borne(resolveFavoriteBanner(bannerCandidates(entries, meanScoreOf), known), 2500, null)),
  ]);
  /* Rangée APRÈS la réponse (waitUntil) : la vue n'attend pas son écriture.
     Depuis une liste reprise d'Upstash, `collectionAt` est l'heure de cette
     copie — la ligne naît alors périmée et sera refaite à la vue suivante. */
  if (pourDigest && derived && account && anilistName) {
    waitUntil(
      ecrireDigest(
        account.id,
        anilistName,
        collectionAt || Date.now(),
        derived,
        pourDigest,
        known,
        resolved ?? undefined,
        staleSince != null,
      ),
    );
  }
  if (found?.size) {
    for (const e of entries) {
      const id = found.get(e.mediaId);
      if (id) e.trailer = id;
    }
  }

  /* ── La grille, et l'activité qu'elle demande ────────────────────
     La disposition est lue sur la ligne DU PROFIL, jamais sur la session :
     c'est le rangement de son propriétaire, et c'est ce que tout le monde doit
     voir. Nettoyée ici plutôt que dans le navigateur, pour que la première
     peinture soit déjà la bonne — la route d'écriture nettoie aussi, mais une
     ligne peut dater d'une version où un bloc existait encore. */
  let profileLayout = layoutInColumn;

  if (!profileLayout && account) {
    /* RATTRAPAGE, et il vaut mieux qu'un rattrapage côté navigateur.
       Avant que la grille ne devienne publique, elle vivait dans
       `aniscroll:profileLayout` — une clé locale, donc déjà sauvegardée dans la
       catégorie `prefs` du compte par cloudSync. Elle est donc lisible ICI,
       sans attendre que le propriétaire repasse sur son propre profil : sans ce
       chemin, son profil resterait sur la grille par défaut pour tous ses
       visiteurs jusqu'à sa prochaine visite.

       Écrit dans la colonne au passage, pour que la catégorie `prefs` cesse
       d'être demandée. C'est une écriture déclenchée par un GET, ce qui se
       justifie ici et seulement ici : elle est idempotente, elle ne fait que
       déplacer la donnée du propriétaire d'un endroit à l'autre, et elle
       s'éteint d'elle-même dès qu'elle a servi. */
    const prefs = payloadOf("prefs") as Record<string, string> | undefined;
    profileLayout = parseLayout(prefs?.["aniscroll:profileLayout"]);
    if (profileLayout) {
      void setProfileLayout(account.id, JSON.stringify(profileLayout)).catch(() => {});
    }
  }

  /* L'activité du propriétaire, et SEULEMENT si la grille l'affiche.
     Ce garde-fou fait deux choses d'un coup. Il évite de peindre une donnée que
     personne n'a demandée — et surtout, comme la disposition est publique, il
     donne son sens à « je retire le bloc » : sans lui, l'activité resterait
     lisible dans __NEXT_DATA__ alors que plus rien ne l'afficherait à l'écran.
     C'est le seul moyen qu'a quelqu'un de ne pas publier sa lecture. */
  /* Le fil d'activité AniList (03/11/2026) : seulement pour les blocs qui
     comptent des jours ou des sessions. Une ligne de plus, lue par profil. */
  /* Sans disposition rangée, c'est la disposition par défaut qui s'affiche :
     les garde-fous lisent donc celle-là. */
  const shown: readonly GridItem[] = profileLayout ?? DEFAULT_LAYOUT;
  const feed =
    account && account.anilistId && wantsFeed(shown)
      ? await (feedEarly ?? tm.wrap("feed", getAnilistFeed(account.id).catch(() => null)))
      : null;
  const read = layoutWantsActivity(profileLayout)
    ? activityFromCloud({ recent: payloadOf("recent"), progress: payloadOf("progress"), feed: feed?.e }, HISTORY_ROWS)
    : null;
  /* Les coups d'œil ne voyagent pas : aucun bloc ne les montre, et on lit
     large (HISTORY_ROWS) justement pour qu'ils ne chassent pas les vraies
     lignes. */
  const activity: ActivityRow[] | null = read ? read.rows.filter((r) => !r.glance).slice(0, 20) : null;
  /* CHEZ SOI, LA PROGRESSION DU COMPTE ET DU FIL ANILIST (08/11/2026, Luc).
     « Vu récemment » lit le navigateur du propriétaire, plus frais et vivant —
     mais aveugle à ce qu'il a regardé ailleurs (un autre site, aniscroll.com vu
     depuis le serveur local, un autre appareil). On lui envoie donc la table
     du compte complétée par le fil, sur 120 jours : son navigateur garde le
     dernier mot sur les épisodes qu'il connaît (DeviceBlocks.tsx). */
  /* « Reprendre » aussi (25/11/2026, Luc : son profil en navigation privée
     montrait Firefly Wedding, le sien non). Il n'avait ni la progression ni
     l'historique du compte : le navigateur ne relit la copie du compte que si
     un AUTRE appareil a écrit après lui. */
  const ownerWants = isOwner && !!read && shown.some((o) => ["recents", "resume"].includes(blockType(o.i)));
  /* L'HISTORIQUE DU COMPTE, chez soi : ce qu'un autre appareil a regardé. Le
     navigateur garde le dernier mot anime par anime (DeviceBlocks.tsx). */
  const ownerHistory: HistoryRow[] | null = ownerWants ? historyFromCloud(payloadOf("recent"), HISTORY_ROWS) : null;
  /* LA MÊME RECETTE QUE CHEZ LE VISITEUR : la table du compte et le fil
     AniList partent SÉPARÉMENT. Les cartes ne lisent que la table (site
     seulement, 25/11/2026) ; le fil ne sert plus qu'à la flamme. 120 jours
     suffisent aux deux blocs. */
  const since = Date.now() - 120 * 86_400_000;
  const ownerProgress: ProgressMap | null = ownerWants
    ? Object.fromEntries(
        Object.entries(progressFromCloud(payloadOf("progress"))).filter(([, e]) => Number(e?.updatedAt) > since),
      )
    : null;
  const ownerFeed: FeedEvent[] | null = ownerWants
    ? (feed?.e ?? []).filter((f) => Array.isArray(f) && Number(f[0]) * 1000 > since)
    : null;
  /* La serie suit exactement le meme garde-fou que les lignes : elle decrit la
     lecture du proprietaire, elle ne doit pas rester lisible dans
     __NEXT_DATA__ quand la grille n'affiche plus le bloc qui la montre. */
  const streak: number | null = read?.streak ?? null;
  /* Le journal des jours, sous le même garde-fou et seulement si la grille
     montre le calendrier ou la heatmap : sans eux, rien ne l'afficherait. */
  const watchDays: WatchDays | null =
    read && shown.some((o) => ["calendar", "heatmap", "goal", "bingo"].includes(blockType(o.i))) ? read.days : null;
  /* Le plus long binge, sous le même garde-fou, seulement si son bloc est posé. */
  const binge: Binge | null = read && shown.some((o) => o.i === "binge") ? read.binge : null;

  /* An AniList account brings its own banner. It is the plate only when there
     is no list to draw one from — an anime the viewer actually rated says more
     about them than the picture they set once — and the safety net when the
     favourite anime turns out to have no wide artwork anywhere. */
  const ownBanner: string | null = derived?.ownBanner || null;

  const auto = autoRanged !== undefined ? autoRanged : resolved ? autoOf(resolved) : null;
  const plaque: HeroBanner = auto ?? { url: ownBanner, animeId: null, title: null, source: "anilist" };
  const banner: HeroBanner = pinnedBanner
    ? /* Servi tel qu'il a été rangé : le type de fond, la couleur, la musique
         et le flou font partie de l'habillage, et les jeter ici est ce qui
         ferait porter une vidéo comme une image fixe. */
      poseSurAuto(pinnedBanner, plaque)
    : plaque;

  /* What the picker may offer. Only the owner ever opens it, so it is only
     computed — and only shipped — for them. */
  const topAnimes: StudioAnime[] = isOwner
    ? rankCandidates(bannerCandidates(entries, meanScoreOf))
        .slice(0, 12)
        .map((c) => {
          const entry = entries.find((e) => e.mediaId === c.mediaId)!;
          return {
            mediaId: c.mediaId,
            title:
              entry.title?.english ||
              entry.title?.romaji ||
              known.get(c.mediaId)?.title ||
              `#${c.mediaId}`,
            cover: entry.cover ?? null,
            trailer: entry.trailer ?? null,
            aired: entry.total ?? null,
          };
        })
    : [];

  const identity: ProfileIdentity = {
    name: derived?.user.name || account?.username || anilistName || segment,
    tag: account?.tag ?? null,
    avatar: account
      ? pickAvatar(account) || derived?.user.avatar || null
      : derived?.user.avatar || null,
    anilistName: derived?.user.name ?? null,
    createdAt: account?.createdAt ?? derived?.user.createdAt ?? null,
  };

  /* La collection, telle qu'elle est sauvegardee. On la parse ici plutot que
     dans le composant pour que le visiteur recoive une forme propre, et que
     `payload` -- ecrit par un client qu'on ne controle pas -- ne traverse pas
     la page tel quel. */
  /* B-7 (28/11/2026) : seuls les ids du catalogue voyagent dans la page.
     V2-B-4 : chez le visiteur `{ v, got }` seulement, dates bornées. */
  const badgesRow = payloadOf("badges") as Record<string, unknown> | undefined;
  const badgesRaw = badgesRow?.["aniscroll:badges"];
  const badges = servedBadges(parseBadgeState(typeof badgesRaw === "string" ? badgesRaw : null), Date.now(), !!isOwner);
  /* LE SCEAU (28/11/2026, décision de Luc ; lib/badges/seal.ts) : chez un
     visiteur, un badge mesurable sur la liste et pas encore scellé par le
     serveur n'est montré que si la liste SERVIE le justifie — et seulement
     quand cette liste fait foi (V2-R-2) : la liste AniList à jour (pas une
     copie de panne) ou, sans AniList, la sauvegarde du compte, qui EST sa
     liste. Calculé ici plutôt qu'au navigateur : pas de badge forgé dans
     __NEXT_DATA__, pas de saut de mise en page. Ne coûte rien quand tout est
     scellé (le cas courant) ; toute erreur → rien de caché. */
  const listeFiable = entries.length > 0 && (anilistName ? !!derived && staleSince == null : true);
  if (!isOwner && Object.keys(badges.got).length) {
    try {
      const hidden = hiddenForVisitor(badges.got, readSeals(badgesRow?.[SEALED_KEY]), entries, {
        listeFiable,
        accountCreatedAt: account?.createdAt ?? null,
      });
      for (const id of hidden) delete badges.got[id];
    } catch {
      /* rien de caché */
    }
  }

  tm.flush();
  return {
    props: {
      identity,
      stats,
      /* Sans les champs du filtre (chargés par l'onglet Liste, cf.
         CHAMPS_FILTRE), et sans bandes-annonces chez le visiteur : seul le
         studio du propriétaire les lit. */
      entries: packEntries(entries.map((e) => pourLaPage(compacte(e), !!isOwner)), true),
      champsDiff: segment,
      characters,
      banner,
      topAnimes,
      pinned: !!pinnedBanner,
      isOwner,
      profileLayout,
      activity,
      ownerProgress,
      ownerFeed,
      ownerHistory,
      streak,
      watchDays,
      anilistDays:!!watchDays && !!feed?.e?.length,
      binge,
      badges,
      listeFiable,
      /* Les barres des badges, mesurées et publiées par le propriétaire :
         seulement pour le visiteur, le propriétaire mesure chez lui. */
      badgeProgress: isOwner
        ? null
        : parsePublishedProgress(
            (payloadOf("badges") as Record<string, string> | undefined)?.["aniscroll:badgeProgress"] ?? null,
          ),
      /* Ses compteurs de faits, pour recalculer ses barres chez le visiteur
         (lib/badges/visitorProgress.ts). Relus par parseFacts côté client. */
      /* B-4 (28/11/2026) : en liste blanche, compteurs bornés (serverClean.ts). */
      badgeFacts: isOwner
        ? null
        : servedFacts((payloadOf("badges") as Record<string, string> | undefined)?.["aniscroll:badgeFacts"]),
      musicPaused: context.req?.cookies?.[PROFILE_AUTOPLAY_COOKIE] === "0",
    },
  };
}
