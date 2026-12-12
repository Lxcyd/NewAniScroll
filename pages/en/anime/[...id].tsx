import Head from "next/head";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import {
  warmChain,
  clearPrefetchedSourcesFor,
  setPlannedServer,
  setVerifiedServer,
  markPlannedFailed,
} from "@/lib/watch/sourcePrefetch";
import { preloadPlayerCode } from "@/lib/watch/playerCode";
import { warmVidmolyClient } from "@/lib/clientVidmoly";
import { prefetchSkips } from "@/lib/skip/prefetchSkips";
import { chargeDispo } from "@/lib/watch/dispo";
import { libereVideoNative } from "@/lib/watch/nativeHls";
import { episodeLocal, getResumeTime } from "@/lib/watch/progress";
import { prefetchEpisodeList } from "@/lib/watch/episodePrefetch";
import { setPrefetchedInfo } from "@/lib/watch/infoPrefetch";

import { useSession } from "next-auth/react";
import { useShowAdultReady } from "@/lib/prefs/adultPrefs";
import AdultBlocked from "@/components/shared/AdultBlocked";
import dynamic from "next/dynamic";

import { useTranslation } from "react-i18next";
import Footer from "@/components/shared/footer";
import { mediaInfoQuery } from "@/lib/graphql/query";

import { redis } from "@/lib/redis";
import { primeMediaCache } from "@/lib/anilist/getMediaMeta";
import { anilistFetch } from "@/lib/anilist/anilistFetch";
import { getUserList, peekListEntry, hasUserList } from "@/lib/anilist/userListCache";
import { FAVOURITES_EVENT, loadFavourites, readFavouriteIds, toggleFavourite as toggleFavCache } from "@/lib/anilist/favouritesCache";
import { peekLocalEntry, LOCAL_LIST_EVENT } from "@/lib/list/localList";
import { seedListStatus } from "@/lib/list/seedStatus";
import { getServerPref } from "@/lib/prefs/serverPref";
import { getEffectiveLangOrder, pickServerForLangs } from "@/lib/prefs/langPref";
import { getAnimeServer } from "@/lib/prefs/animeServerPref";
import { getAnimeHost } from "@/lib/prefs/animeHostMemory";
import { chargeFrembedCatalog, sansFrembed } from "@/lib/watch/frembedCatalog";
import { chargeDubCatalog, vfPossible } from "@/lib/watch/dubCatalog";
import { getCachedAnime } from "@/lib/db/anime";
import { refreshCopyLater, pageCacheSeconds } from "@/lib/anime/refreshCopy";
import { PAGE_KEY, FENTRY_KEY } from "@/lib/anime/cacheKeys";
import { ogCardUrl } from "@/lib/og/sign";
import type { SeasonEntry } from "@/lib/anilist/seasonChain";
import { buildFicheProps, colorFor, hasInfoShape } from "@/lib/anime/ficheProps";
import { getFicheEntries } from "@/lib/anime/ficheEntries";
import { waitUntil } from "@/lib/http/waitUntil";
import type { FilmVariant } from "@/lib/anilist/resolveSeason";
import { notify } from "@/lib/notifications/noticeStore";
import { Navbar } from "@/components/shared/NavBar";
import { AniListInfoTypes } from "@/lib/types/info/AnilistInfoTypes";
import InfoPage from "@/components/anime/v2/InfoPage";
import PageCloseButton from "@/components/fiche/PageCloseButton";
import { relationsTreeUrl } from "@/lib/anilist/franchiseTreeVersion";
import { takePrimedTree } from "@/lib/anilist/treePrime";
/* La mise en page telephone dans son propre chunk (~27 Ko bruts, 29 % du chunk
   de la page) : un PC ne la telechargeait que pour ne jamais la rendre. Le rendu
   serveur est GARDE (pas de `ssr: false`) : quand le serveur la rend pour un
   telephone, Next ecrit son chunk dans le HTML et attend qu'il soit la avant
   d'hydrater — meme page, meme premier affichage. */
const InfoPageMobile = dynamic(
  () => import("@/components/anime/v2/mobile/InfoPageMobile"),
);
import { useIsMobile } from "@/lib/hooks/useIsMobile";
import { slugifyTitle, SeasonInfo, TitleImage } from "@/components/anime/v2/helpers";
import { watchCta } from "@/lib/anime/watchCta";
import { setPrefetchedSeasons } from "@/lib/watch/seasonsPrefetch";

import type { FanartsMeta } from "@/components/anime/v2/helpers";
import { replaceUrlPreservingState } from "@/lib/navigation/replaceUrl";
import { DEFAULT_SERVER_ID, getServersByLang } from "@/lib/servers";
import { serverPerfRank } from "@/lib/watch/serverPerf";

// Behind `open`, which starts false — the editor is a dialog the visitor has to
// ask for. Deferring it keeps its AniList mutations and its whole form out of
// the page's entry chunk; the render gate below is unchanged, so it still
// appears exactly when it did.
const ListEditor = dynamic(() => import("@/components/shared/listEditor"), {
  ssr: false,
});

type InfoTypes = {
  info: AniListInfoTypes;
  color: string;
  api: string;
  chapterNotFound: string;
  /** Counts only — the fanart rows are fetched on tab click (useFanarts).
   *  See FanartsMeta for why. */
  fanartsMeta: FanartsMeta | null;
  /** Clearart/logo URL picked at SSR time so the <img> is in the
   *  initial HTML and starts streaming with the document. Carries a
   *  cycle queue for clearart so the client can swap images on click. */
  initialTitleImage: TitleImage | null;
  /** S<n> of N — resolved by walking PREQUEL/SEQUEL chains at SSR. */
  seasonInfo: SeasonInfo;
  /** Ordered list of season-like sibling entries (incl. current). */
  seasonList: SeasonEntry[];
  /** Franchise bonus films (SIDE_STORY movies) for the separate "Films"
   *  dropdown. Empty when the franchise has none (hides the dropdown). */
  bonusFilms: FilmVariant[];
  /** Pre-fetched list state for the signed-in user. SSR'd so the heart
   *  and the watch-button don't flash "empty" before useEffect resolves. */
  initialFav: boolean;
  initialStatusLabel: string | null;
  initialProgress: number;
  /** Useragent string sniffed at SSR so the very first render already
   *  picks the right mobile/desktop layout — no client-only flash. */
  initialUA: string | null;
  /** Absolute site origin (e.g. https://aniscroll.com) derived from the
   *  request headers at SSR. Used to build an ABSOLUTE og:image URL in the
   *  HTML, so link-unfurlers (Discord/X/Slack) — which read the raw SSR
   *  markup, never run our client JS — get a card instead of a broken
   *  relative URL. */
  baseUrl: string;
  /** L'URL SIGNÉE de la carte de partage (V2-A-8, 28/11/2026 ; lib/og/sign.ts),
   *  calculée au rendu serveur : le secret ne va pas au navigateur. */
  ogImageUrl?: string | null;
  /** Rendue dans la pop-up de l'essai /lab/fiche-popup (jamais par le
   *  serveur) : sans Navbar ni Footer, prechauffage du lecteur retarde. */
  popup?: boolean;
};

// Bump when the shape of `info` changes — or when a SSR-side computation
// it influences (e.g. seasonInfo) gets a non-backwards-compatible fix.
// Past payloads remain in Redis under the old key and naturally expire.
//
// v3 — season detection rewrite.
// v4 — added seasonList SSR for the Episodes-tab season switcher.
//      We re-compute seasonList every request (it walks getMediaMeta,
//      which is cached three layers deep so it's cheap) so this bump
//      is only needed to refresh the `info` payload — not strictly
//      required for the switcher to work.
// v5: flush any partial/legacy SSR blobs (missing coverImage/title) that
// crashed Hero with FUNCTION_INVOCATION_FAILED on the back-button path.
// v6: evicts the blobs written from the Turso fallback during the 02/09/2026
// AniList outage. They were stored with the FULL 30-day TTL (see cacheTime
// below), so ~5 300 pages would otherwise have served outage-era metadata for
// up to a month after the service came back — long past anything a counter
// would have shown.
// La cle elle-meme : lib/anime/cacheKeys.ts (PAGE_KEY), sans le slug depuis le 08/12/2026.

/**
 * L'anime le plus ancien qu'AniList connaisse : Katsudou Shashin, 1907.
 *
 * Verifie contre l'API le 16/09/2026 (`sort: START_DATE`, dates nulles
 * ecartees). C'est le plus vieux film d'animation japonais connu : la liste
 * n'aura pas de nouveau premier, sauf decouverte d'archive.
 */
const OLDEST_ANIME_ID = 101429;
/** Fiches montees, par titre : la purge du cache de sources les epargne. */
const fichesMontees = new Map<number, number>();

export default function Info({
  info,
  chapterNotFound,
  fanartsMeta,
  initialTitleImage,
  seasonInfo,
  seasonList,
  bonusFilms,
  initialFav,
  initialStatusLabel,
  initialProgress,
  initialUA,
  baseUrl,
  ogImageUrl: signedOgImageUrl,
  popup = false,
}: InfoTypes) {
  const isMobile = useIsMobile(initialUA);
  const { data: session, status: sessionStatus }: any = useSession();
  // When AniList sync is off, a connected user's status comes from the local
  // list too (the editor writes there), so the info page must read from the
  // same place to stay consistent.
  const { t } = useTranslation();
  const router = useRouter();
  const showAdult = useShowAdultReady();

  // Seed with the SSR-resolved values so the first paint already shows
  // the correct heart / list-status / resume-episode — no flash from
  // "empty" to "filled" on hydration.
  /* Fiche en pop-up (rendu client seulement) : l'état de liste part des
     copies déjà là, pas de « … » ni d'épisode 1 au premier rendu. */
  const [seed] = useState(() =>
    popup ? seedListStatus(Number(info?.id), session?.user?.name, sessionStatus === "unauthenticated") : null,
  );
  const [progress, setProgress] = useState<number>(seed ? seed.progress : initialProgress);
  const [statusLabel, setStatusLabel] = useState<string | null>(seed ? seed.statusLabel : initialStatusLabel);
  /* Le cœur part de la copie des favoris du navigateur (05/12/2026, Luc : « le
     cœur met trop de temps à apparaître ») : il attendait une requête AniList
     par fiche. En pop-up (rendu client) dès le premier rendu, sinon dès
     l'hydratation (effet plus bas). */
  const [fav, setFav] = useState<boolean>(() =>
    initialFav || (popup && !!session?.user?.name && !!readFavouriteIds()?.has(Number(info?.id))),
  );
  // Whether the signed-in user's list status has finished resolving. The page
  // SSRs an identical (status=null) HTML for everyone so it can be edge-cached,
  // then fetches the per-user status from AniList on the client. Until that
  // settles we must NOT render "Add to list" for a signed-in user — otherwise
  // the button flashes "Add to list" then flips to the real status. For
  // anonymous visitors there's nothing to load, so it's resolved from the start.
  const [statusResolved, setStatusResolved] = useState<boolean>(!session || !!seed);

  const [open, setOpen] = useState(false);

  /* Deux badges se jouent a l'ouverture d'une fiche.

     « Curieux » compte des fiches DISTINCTES : recharger dix fois la meme page
     ne doit rien donner, d'ou `bumpDistinct` et non `bumpCounter`.

     « Le tout premier » demande l'anime le plus ancien du catalogue. Notre
     table `anime` ne pouvait pas repondre : c'est un cache a TTL, son plus
     ancien change au fil des fetches et des expirations. Le catalogue du site,
     c'est AniList — et la, la reponse est stable et definitive : Katsudou
     Shashin (1907), le plus vieux film d'animation japonais connu. Une
     constante, donc, et pas une requete. */
  useEffect(() => {
    const id = Number(info?.id);
    if (!Number.isFinite(id)) return;
    import("@/lib/badges/facts")
      .then((f) => {
        f.bumpDistinct("animeOpened", id);
        if (id === OLDEST_ANIME_ID) f.recordFlag("oldest");
      })
      .catch(() => {});
  }, [info?.id]);

  useEffect(() => {
    if (chapterNotFound) {
      notify.error(t("anime.sourceNotFound"));
      const cleanUrl = window.location.origin + window.location.pathname;
      replaceUrlPreservingState(cleanUrl);
    }
  }, [chapterNotFound]);

  // Rewrite the URL to include a human-readable slug after the AniList
  // id (e.g. /en/anime/108511/that-time-i-got-reincarnated-as-a-slime).
  // The catch-all route (`[...id]`) already accepts and ignores extra
  // segments, so the page itself doesn't need to change — we just
  // decorate the URL via history.replaceState so it's nice to share.
  // Anything after the hash (#episodes etc.) is preserved.
  useEffect(() => {
    if (!info?.id) return;
    const slug = slugifyTitle(info.title);
    if (!slug) return;
    const current = window.location.pathname;
    // Preserve the current locale prefix (/en or /fr) so we don't fight the
    // I18nProvider's locale swap.
    const locale = current.startsWith("/fr/") || current === "/fr" ? "fr" : "en";
    const expected = `/${locale}/anime/${info.id}/${slug}`;
    if (current === expected) return;
    // Only rewrite when the current path is the bare /{locale}/anime/{id}
    // form — don't touch URLs that already carry some other segment
    // the user typed manually.
    if (
      current === `/${locale}/anime/${info.id}` ||
      current === `/${locale}/anime/${info.id}/`
    ) {
      const search = window.location.search || "";
      const hash = window.location.hash || "";
      replaceUrlPreservingState(expected + search + hash);
    }
  }, [info?.id, info?.title]);

  // Reset modal on first mount.
  useEffect(() => {
    handleClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync local state when the SSR props change (Next router does
  // SPA-style navigation between /en/anime/{id} pages, which re-runs
  // getServerSideProps but keeps the React tree mounted). Without
  // this, navigating from anime A → anime B would carry over A's
  // fav/progress until the user reloaded.
  useEffect(() => {
    setProgress(initialProgress);
    setStatusLabel(initialStatusLabel);
    setFav(initialFav || (!!session?.user?.name && !!readFavouriteIds()?.has(Number(info?.id))));
    // Navigating to another anime restarts the per-user resolution: a signed-in
    // user's status is unknown again until the fetch below re-runs.
    setStatusResolved(!session);
  }, [info?.id, initialProgress, initialStatusLabel, initialFav, session]);

  // Hydrate the signed-in user's heart / progress / list-status CLIENT-side.
  // The SSR HTML is identical for everyone (so Vercel edge-caches the page for
  // logged-in users too). Rather than query AniList per-anime every time an
  // info page opens (slow, repeated for every anime browsed), we fetch the
  // user's WHOLE list once per session (lib/anilist/userListCache) and look the
  // current anime up locally — O(1) map read, no per-page network. A cached
  // list (mem or sessionStorage) means the right status shows instantly; the
  // first load of a session pays one full-list fetch, then every subsequent
  // anime is free. The favourite flag isn't in MediaListCollection, so we read
  // it from the same lightweight per-anime query only as a side fetch.
  useEffect(() => {
    const token = session?.user?.token;
    const userName = session?.user?.name;
    const aniId = Number(info?.id);
    /* PAS DE GARDE SUR `syncEnabled` — voir la note longue dans
       lib/list/useListStatus.ts. Ce réglage gouverne ce qu'on ÉCRIT chez
       AniList, jamais ce qu'on en lit ; s'en servir pour couper la lecture
       donnait un site à deux mémoires, avec un profil qui affiche 381 animés
       et une fiche qui propose l'épisode 1 d'une série terminée. */
    if (!token || !userName || !Number.isFinite(aniId)) return;
    let cancelled = false;

    /* Le local prime : il peut porter une édition faite sur ce poste, et cette
       lecture-ci est asynchrone donc elle arriverait après. */
    const applique = (e: { status: string | null; progress: number } | undefined) => {
      if (peekLocalEntry(aniId)) return;
      setStatusLabel(e?.status ?? null);
      setProgress(e?.progress || 0);
      setStatusResolved(true);
    };

    // 1. Synchronous seed from whatever list is already cached → instant status.
    const cached = peekListEntry(userName, aniId);
    if (cached) applique(cached);
    // List is cached and this anime isn't on it → confirmed "not in list".
    else if (hasUserList(userName)) applique(undefined);

    // 2. Refresh the whole list (cache-aware) and re-read this anime from it.
    (async () => {
      const map = await getUserList(userName, token);
      if (cancelled) return;
      applique(map.get(aniId));
    })();

    // 3. Favourite : the whole favourites list, cached in the browser and
    // shared with the hover previews (lib/anilist/favouritesCache) — one
    // read per session, not one AniList call per title.
    const readFav = () => {
      const set = readFavouriteIds();
      if (set && !cancelled) setFav(set.has(aniId));
    };
    readFav();
    window.addEventListener(FAVOURITES_EVENT, readFav);
    void loadFavourites(token).then(readFav);

    return () => {
      cancelled = true;
      window.removeEventListener(FAVOURITES_EVENT, readFav);
    };
  }, [session?.user?.token, session?.user?.name, info?.id]);

  // ── Local-list status (guests, and connected users with sync off) ─────
  // Status/progress come from the local list (lib/list/localList.ts) when the
  // user has no AniList session OR has turned sync off (the editor writes
  // locally in both cases). We re-read on the local-list change event so
  // finishing an episode (or editing) reflects immediately.
  //
  // IMPORTANT for the signed-in case: only treat a missing session as "guest"
  // once next-auth has CONFIRMED it (status === "unauthenticated"). During the
  // brief post-hydration "loading" phase `session` is undefined for a signed-in
  // user too — acting then would flash "Add to list" over their real status.
  useEffect(() => {
    const aniId = Number(info?.id);
    if (!Number.isFinite(aniId)) return;
    /* L'ABSENCE d'entrée locale ne veut plus dire « pas dans la liste » : elle
       veut dire « rien à dire ici », et c'est AniList qui répond. Sauf chez un
       invité, où l'absence reste une réponse. */
    const invite = sessionStatus === "unauthenticated";
    const read = () => {
      const e = peekLocalEntry(aniId);
      if (!e && !invite) return;
      setStatusLabel(e?.status ?? null);
      setProgress(e?.progress || 0);
      setStatusResolved(true);
    };
    read();
    window.addEventListener(LOCAL_LIST_EVENT, read);
    return () => window.removeEventListener(LOCAL_LIST_EVENT, read);
  }, [sessionStatus, info?.id]);

  // ── Prefetch the player for the "Watch" target ───────────────────────
  // Visitors who open an anime page usually go on to watch it, so we warm
  // the whole playback path in the background once the page is idle (so the
  // info page itself — images, metadata — keeps priority). When the user hits
  // "Watch", the route + player chunk are cached, the episode source is
  // already resolved (read from the shared cache), and the first HLS segment
  // is primed — playback starts almost instantly. Everything here is
  // best-effort and fire-and-forget; failures never affect the info page.
  // Stash the full Media payload in the shared client cache the instant we
  // have it (synchronously, before any idle deferral) so a fast click on
  // "Watch" can hydrate the watch page from memory with zero network wait.
  useEffect(() => {
    if (info?.id) setPrefetchedInfo(info.id, info);
  }, [info?.id, info]);
  // Les saisons aussi : la page de lecture ne les redemande pas (10/12/2026).
  useEffect(() => {
    setPrefetchedSeasons(seasonList);
  }, [seasonList]);

  /* L'episode de reprise n'est connu qu'une fois la session tranchee ET la
     liste de l'utilisateur lue (les deux arrivent APRES l'hydratation : le SSR
     sert `initialProgress: 0` a tout le monde pour rester cacheable au bord).
     Sans cette porte, l'effet ci-dessous partait deux fois pour quiconque a
     deja commence la serie : une premiere fois sur l'episode 1 — un scrape
     `/api/v2/source` complet, le poste le plus cher du site, pour un episode
     que personne n'ouvrira — puis une seconde sur le bon. On paie donc le prix
     fort en Active CPU sur la page la plus visitee, pour prechauffer a cote.
     Attendre coute au pire la resolution de la session (deja en vol au montage,
     ~100 ms) : bien moins que le scrape jete. */
  /* Dans la pop-up : 300 ms (12/12/2026, Luc : la video se precharge des
     l'ouverture de la fiche). C'etait 2 s plus le repos du navigateur, si bien
     que rien n'etait pret avant 4 a 7 s. La fiche n'est montee qu'une fois ses
     images du haut decodees (FicheSheet) : on ne passe pas devant elles, et une
     pop-up refermee aussitot ne coute toujours rien au serveur. */
  const [popupWarmOk, setPopupWarmOk] = useState(!popup);
  useEffect(() => {
    if (!popup) return;
    const t = window.setTimeout(() => setPopupWarmOk(true), 300);
    return () => window.clearTimeout(t);
  }, [popup]);
  /* Vraie page de fiche (lien direct, rechargement) : ses recommandations et
     onglets se préchargent au repos, comme dans la pop-up (lib/fiche/around ;
     la pop-up l'appelle elle-même, components/fiche/FicheSheet). */
  useEffect(() => {
    if (popup || !info?.id) return;
    const ric = (window as any).requestIdleCallback;
    const go = () => import("@/lib/fiche/around").then((m) => m.warmAround({ info })).catch(() => {});
    const h = ric ? ric(go, { timeout: 2500 }) : window.setTimeout(go, 1200);
    return () => (ric ? (window as any).cancelIdleCallback?.(h) : window.clearTimeout(h));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popup, info?.id]);
  /* …mais pas plus de 800 ms (12/12/2026) : la liste AniList entiere peut en
     prendre plusieurs, et rien ne se prechargeait pendant ce temps. Passe ce
     delai on part sur l'episode que la progression de CET appareil designe ;
     si la liste en donne un autre, l'effet repart dessus. */
  const [assezAttendu, setAssezAttendu] = useState(false);
  useEffect(() => {
    setAssezAttendu(false);
    const t = window.setTimeout(() => setAssezAttendu(true), 800);
    return () => window.clearTimeout(t);
  }, [info?.id]);
  const listeConnue = sessionStatus !== "loading" && statusResolved;
  const resumeKnown = (listeConnue || assezAttendu) && popupWarmOk;

  useEffect(() => {
    if (!info?.id) return;
    if (!resumeKnown) return;
    /* L'episode que le bouton « Regarder » OUVRIRA (10/12/2026) : `watchCta`,
       la meme fonction que le bouton. `progress + 1` ici prechauffait a cote
       dans deux cas courants — serie terminee (le bouton revise l'episode 1)
       et serie a jour (le bouton reste sur le dernier episode diffuse, le
       suivant n'existe pas encore). Meme adresse aussi : la cle du routeur et
       celle des props remises au survol sont les memes. */
    const n = listeConnue ? Math.max(1, (progress || 0) + 1) : Math.min(episodeLocal(info.id), info.episodes || Infinity);
    const slug = slugifyTitle(info?.title) || "watch";
    const cta = watchCta(
      info,
      `/en/anime/watch/${info.id}/${slug}?id=${DEFAULT_SERVER_ID}-${info.id}-${n}&num=${n}`,
      statusLabel,
      t,
    );
    if (cta.isNotYetReleased) return;
    const resumeEp = cta.epNum;
    /* Le lecteur qu'on PRECHAUFFE doit etre celui que la page de lecture va
       reellement ouvrir : « megaplay » etait ecrit ici, et depuis son retrait
       (lib/servers.js) c'etait un scrape jete a chaque visite de la page la
       plus vue du site, sur un hote qui ne rend plus de source. */
    const server = DEFAULT_SERVER_ID;
    const watchHref = cta.href;

    const releasing = info.status === "RELEASING";
    const malId = (info as any)?.idMal as number | undefined;

    let cancelled = false;
    // Le serveur qu'on prechauffe, en promesse : la passe « au repos » plus bas
    // (donnees de skip, stockees PAR HOTE) doit viser le MEME, sinon elle
    // chauffe l'entree d'un hote que personne n'ouvrira. En attendre le
    // resultat evite de dependre de l'ordre d'arrivee des deux passes.
    let warmTargetP: Promise<string> = Promise.resolve(server);
    // Aborts every in-flight prefetch fetch the moment the user leaves this
    // info page (unmount / navigates to another anime). Paired with a cache
    // purge in cleanup so nothing we warmed lingers after we're gone.
    const ac = new AbortController();

    // ── Tier 1: the things the watch page actually blocks on ───────────
    // The player can't render until the EPISODE LIST returns (it builds
    // `episodeNavigation` from it) and the SOURCE resolves. These are the
    // gate on "time to player", so we start them on a short fixed delay —
    // long enough not to fight the info page's above-the-fold fetches, but
    // well before a typical user finishes reading and clicks "Watch".
    const runCritical = () => {
      if (cancelled) return;
      // Warm the Next.js route + the player's dynamic chunk.
      try {
        router.prefetch(watchHref, undefined, { priority: true });
      } catch {}
      // Le chunk du lecteur ET hls.js, qui ne vient plus de jsDelivr. Pas sur
      // une connexion économe ou en 2G : ~280 Ko gz que la page de lecture
      // chargera de toute façon si l'on clique « Regarder ».
      const conn = (navigator as any).connection;
      if (!conn?.saveData && !/2g/.test(conn?.effectiveType || "")) {
        preloadPlayerCode();
      }

      // Episode list — the request the player waits on. Writes to the shared
      // cache the watch page reads first, and primes the browser HTTP cache.
      const listeP = prefetchEpisodeList(info.id, { releasing, priority: "low" });
      /* Et la vignette de l'episode, que le lecteur montre quand la video
         s'ouvre sur du noir (12/12/2026) : demandee a l'arrivee, elle laissait
         un rectangle noir. Au debut de l'episode seulement (une reprise montre
         la video), sur ordinateur, comme la video elle-meme. */
      if (!conn?.saveData && !window.matchMedia?.("(pointer: coarse)").matches && !getResumeTime(info.id, resumeEp)) {
        void listeP.then((l) => {
          const carte = l?.find((x: any) => x?.map === true) || l?.[0];
          const ep = carte?.episodes?.find((x: any) => x.number === resumeEp);
          const vignette = ep?.imgHd || ep?.img || ep?.image;
          if (vignette && !cancelled) new Image().src = vignette;
        });
      }

      const mediaMeta = {
        id: info.id,
        idMal: (info as any).idMal,
        title: info.title,
        synonyms: (info as any).synonyms,
        relations: info.relations,
      };
      const titleStr = info?.title?.romaji || info?.title?.english || undefined;

      // On prechauffe LE serveur que la page de lecture va reellement ouvrir,
      // et lui seul.
      //
      // Avant : megaplay + `preferred_server`, en dur. C'etait juste tant que la
      // page de lecture demarrait sur megaplay. Depuis l'ordre de preference des
      // lecteurs, elle demarre sur le lecteur retenu pour cette serie, ou sur le
      // plus rapide de la langue n°1 — donc on prechauffait deux serveurs dont
      // AUCUN n'etait celui qui allait s'ouvrir : le scrape lourd etait paye
      // pour rien, et l'utilisateur attendait quand meme une extraction froide.
      //
      // Meme resolution que la page de lecture, dans le meme ordre (exception de
      // la serie -> serveur epingle -> ordre des langues -> megaplay), plus un
      // raffinement qu'elle ne peut pas s'offrir : l'instantane de disponibilite
      // (`/api/v2/availability`, un GET mis en cache CDN 10 min) dit ce qui a
      // reellement repondu pour cet episode.
      /* Ce commentaire creditait l'instantane d'une garantie qu'il ne rendait
         pas : « sans lui, un utilisateur qui classe la VF en n°1 ferait
         prechauffer un hote VF sur une serie qui n'en a pas ». Ce cas-la est
         tenu par `deprioriser: sansVf` (MyDubList, via `vfPossible`), qui ne
         depend pas de l'instantane — il tenait donc deja sans lui. Corrige le
         22/09/2026 en meme temps que la liste blanche ci-dessous, pour ne pas
         laisser une raison morte justifier le code qui la remplace. */
      /* On en lit `absent`, PAS `ok` (22/09/2026).
         L'instantane servait de liste blanche : le candidat n°1 etait le
         meilleur hote PARMI ceux qu'il confirmait. Or il ne contient que ce
         qu'un visiteur precedent a eu le temps de sonder — c'est un « ceux-ci
         marchent », jamais un « les autres, non ». Sur un episode dont
         l'instantane ne connaissait qu'un hote lent, on l'elisait donc n°1
         devant des hotes mieux classes que PERSONNE n'avait essayes ; et comme
         `warmChain` s'arrete au premier succes et que la page de lecture
         ouvre d'emblee un candidat `verifie`, rien ne rattrapait ensuite.
         Constate sur One Piece ep. 1 : ouverture sur Sibnet (rang 4) alors que
         Frembed (rang 1) et Ansembed (rang 2) servent la serie — ils
         n'apparaissaient qu'apres le fan-out de sondes de la page de lecture.
         `absent` est l'autre moitie de l'instantane et porte, elle, un vrai
         verdict d'absence : l'ecarter des candidats garde le benefice voulu
         (ne pas prechauffer un hote qui n'a pas l'episode) sans laisser une
         connaissance partielle gouverner le classement. */
      /* Non plus UN serveur, mais l'ORDRE dans lequel on les essaierait. Le
         prechauffage ne descendait pas cette liste : quand le premier ne
         repondait pas, plus personne ne prenait le relais et la page de
         lecture repartait a froid. `warmChain` ne lance le suivant que sur une
         mort ou un doute, donc le cas normal coute toujours UNE resolution. */
      const resolveWatchCandidates = async (): Promise<string[]> => {
        const pinned = getAnimeServer(info.id) || getServerPref();
        const order = getEffectiveLangOrder();
        /* Les hotes que l'instantane a prouves SANS source pour cet episode.
           Vide sur un instantane ancien (forme historique : un simple tableau
           de confirmes, donc `absent` absent) — on retombe alors sur le choix
           a l'aveugle, qui est correct, simplement moins econome. */
        /* `chargeDispo` : la requete que la page de lecture reprendra. Et ces
           absents ecartent AUSSI le lecteur retenu ou epingle (12/12/2026) : la
           page de lecture les ecarte, la fiche prechauffait donc un lecteur que
           personne n'ouvrirait. */
        const morts = new Set<string>((await chargeDispo(info.id, resumeEp, "sub"))?.absent || []);
        const liste: string[] = [];
        const ajoute = (id?: string | null) => {
          if (id && !liste.includes(id) && !morts.has(id)) liste.push(id);
        };
        // 1. L'exception memorisee pour cette serie, ou le lecteur epingle…
        ajoute(pinned);
        // …puis celui qui a REELLEMENT joue cette serie la derniere fois. Le
        // prechauffer d'abord, c'est commencer par la reponse qu'on connait
        // deja au lieu de reparcourir un classement theorique.
        ajoute(getAnimeHost(info.id));
        // 2. Le classement de langues, epuise par appels successifs : chaque
        //    choix rejoint `failed` pour que le suivant en sorte un autre.
        /* Meme verdict que la page de lecture : sur une serie que MyDubList ne
           donne pas doublee en francais, prechauffer un lecteur VF c'est payer
           une resolution pour s'entendre dire non. On les renvoie en fin
           d'ordre sans les retirer — la liste est tronquee a 3, donc ils n'y
           figureront pas, mais ils restent atteignables par les sondes de la
           page de lecture. */
        const sansVf = vfPossible(info.idMal) ? null : (["vf"] as const);
        if (order) {
          for (let i = 0; i < 3; i++) {
            /* Un seul appel, la ou il y en avait deux : le second n'etait qu'un
               repli pour la liste blanche epuisee, et il n'y a plus de liste
               blanche. Les morts rejoignent `failed`, comme les deja-choisis. */
            const pick = pickServerForLangs(order, {
              failed: new Set([...liste, ...morts]),
              deprioriser: sansVf ? [...sansVf] : null,
            });
            if (!pick) break;
            ajoute(pick);
          }
        }
        // 3. Sans classement : le defaut, puis les plus rapides mesures.
        ajoute(server);
        const groups = getServersByLang(serverPerfRank);
        for (const s of [...groups.multi, ...groups.vo, ...groups.vf]) ajoute(s.id);
        /* Frembed est classe premier (CDN direct, ~100 ms) mais son catalogue
           ne compte que quelques centaines de fiches : hors de cette liste, le
           prechauffer c'est payer une resolution pour s'entendre dire non.
           Liste inconnue = on ne filtre pas. */
        return sansFrembed(liste, info.id).slice(0, 3);
      };

      const candidatsP = resolveWatchCandidates();
      warmTargetP = candidatsP.then((c) => c[0] || server);
      void candidatsP.then((candidats) => {
        if (cancelled) return;
        /* Le premier candidat n'est qu'un PARI tant que rien ne l'a prouve —
           il sert au clic tres rapide, pas de certitude. Le verdict vient de
           `onPlanned` (flux prouve jouable) et de `onFailed` (prouve mort), et
           c'est lui que la page de lecture suit. Publier le pari comme un
           verdict etait le defaut signale : dix secondes sur la page info,
           clic, frembed demarre et echoue alors qu'on avait de quoi savoir. */
        setPlannedServer(info.id, candidats[0] || server);
        void warmChain(
          candidats,
          { aniId: info.id, episode: resumeEp, sub: "sub", title: titleStr, mediaMeta },
          {
            signal: ac.signal,
            /* Le segment ENTIER du lecteur retenu, des la fiche, sur
               ordinateur seulement (decision de Luc, 10/12/2026) : mobile et
               economie de donnees le prennent a l'intention (warmWatchPath).
               Il est servi au lecteur depuis la memoire : la video est prete
               au clic, en qualite maximale. */
            plein: !(navigator as any).connection?.saveData && !window.matchMedia?.("(pointer: coarse)").matches,
            onPlanned: (srv) => {
              if (cancelled) return;
              setVerifiedServer(info.id, srv);
              warmTargetP = Promise.resolve(srv);
            },
            onFailed: (srv) => {
              if (!cancelled) markPlannedFailed(info.id, srv);
            },
            /* L'extraction de l'embed (ansembed/vidmoly) est faite par le
               NAVIGATEUR : elle ne coute rien au quota, et c'est le poste le
               plus lent du demarrage (2,2 s mesurees le 20/09). Son jeton est
               lie a l'IP et a l'instant, d'ou la reprise a usage unique et les
               60 s de validite cote clientVidmoly. */
            onStream: (_srv, data) => {
              const ce = data?.clientExtract;
              if (ce?.type === "vidmoly" && ce.embedUrl) warmVidmolyClient(ce.embedUrl);
            },
          },
        );
      });

      // We deliberately DON'T warm every other server here anymore. Doing so
      // fired a /api/v2/source resolution — heavy anime-sama / voiranime
      // scraping — for ~8 servers on EVERY info-page view, even when the
      // visitor was only browsing and never watched. That's a big, mostly
      // wasted cost (invocations + CPU + scraping bandwidth). Only megaplay
      // (the server the watch page starts on) and the user's preferred server
      // are warmed above; any other server resolves on-demand the instant it's
      // selected on the watch page (~1-2s — and the watch page's own probes
      // seed the cache too), so the UX cost is negligible.
    };

    // ── Tier 2: nice-to-have warmups, deferred to a real idle moment ───
    // AniSkip chapter data shares SKIP_MEMO with the watch page; it only
    // matters once the video reports its duration, so it can wait for idle.
    const runIdle = () => {
      if (cancelled) return;
      // La liste des animes que frembed possede, pour ne plus le proposer en
      // vain (cf. lib/watch/frembedCatalog). Une fois par jour et par visiteur,
      // servie par le cache d'edge.
      chargeFrembedCatalog();
      chargeDubCatalog();
      // Warm the per-host entry for the server the watch page starts on, so the
      // overlay reads a hit on arrival. Sur le serveur reellement prechauffe, et
      // non plus megaplay en dur : les skips sont stockes PAR HOTE, une entree
      // chauffee sur le mauvais hote ne sert a rien.
      if (malId) {
        void warmTargetP.then((srv) => {
          if (!cancelled) void prefetchSkips(malId, resumeEp, info.id, { server: srv });
        });
      }
    };

    // Short delay: just enough to let the info page's first paint + its own
    // above-the-fold image/metadata fetches kick off, but well under the time
    // it takes a user to read the page and click "Watch". (Was 800ms, which
    // lost the race on fast clicks — the prefetch hadn't started yet.)
    /* APRES LE CHARGEMENT DE LA PAGE (25/11/2026, passe vitesse). Partir a
       200 ms lancait ~280 Ko de code du lecteur, la resolution de la source et
       un premier segment video PENDANT l'affichage de la fiche : sur mobile en
       4G lente, l'image principale arrivait apres (LCP 10 s sur Frieren). On
       attend `load` (bureau : < 1 s, rien ne change), au plus 5 s. Le clic
       rapide reste couvert : le bouton « Regarder » prechauffe au doigt et au
       survol (warmWatchPath). */
    let timeoutId: number | undefined;
    const lancer = () => {
      if (timeoutId == null && !cancelled) timeoutId = window.setTimeout(runCritical, 200);
    };
    let plafondId: number | undefined;
    if (document.readyState === "complete") lancer();
    else {
      window.addEventListener("load", lancer, { once: true });
      plafondId = window.setTimeout(lancer, 5000);
    }

    const w = window as any;
    let idleId: number | undefined;
    let idleTimeoutId: number | undefined;
    if (typeof w.requestIdleCallback === "function") {
      idleId = w.requestIdleCallback(runIdle, { timeout: 3000 });
    } else {
      idleTimeoutId = window.setTimeout(runIdle, 1500);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      window.clearTimeout(plafondId);
      window.removeEventListener("load", lancer);
      if (idleId != null && typeof w.cancelIdleCallback === "function") {
        w.cancelIdleCallback(idleId);
      }
      if (idleTimeoutId != null) window.clearTimeout(idleTimeoutId);

      // Stop every in-flight prefetch the instant we leave the page.
      ac.abort();
      /* La purge du cache n'est plus ici (10/12/2026) : voir l'effet suivant. */
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.id, progress, resumeKnown, listeConnue, statusLabel]);

  /* Purge the sources we cached for this anime when we LEAVE it — unless we're
     going to its own watch page, the consumer this cache exists for.

     Deux defauts mesures au CDP le 10/12/2026, quand la purge vivait dans le
     nettoyage de l'effet de prechauffage :
     - ce nettoyage tourne aussi quand l'effet se RELANCE (progress, statut
       connus apres coup) : la purge jetait la source tout juste resolue, et la
       fiche repayait un /api/v2/source a chaque visite ;
     - au clic sur « Regarder », il tournait alors que l'adresse etait encore
       celle de la fiche : `goingToWatch` valait faux, la source prechauffee
       disparaissait, et la page de lecture la redemandait au reseau.
     D'ou un effet a part, qui ne se nettoie qu'au depart de CETTE fiche, et
     qui juge la destination une fois la navigation faite. */
  useEffect(() => {
    const id = info?.id;
    if (!id) return;
    fichesMontees.set(id, (fichesMontees.get(id) || 0) + 1);
    return () => {
      fichesMontees.set(id, (fichesMontees.get(id) || 1) - 1);
      window.setTimeout(() => {
        /* La fiche se DEMONTE puis se REMONTE quand l'adresse recoit son slug
           (mesure le 10/12 : purge 2 s apres, sur la fiche meme) : la nouvelle
           instance se sert de ce cache, on n'y touche pas. */
        if ((fichesMontees.get(id) || 0) > 0) return;
        const surSaLecture = new RegExp(`/anime/watch/${id}(?:[/?#]|$)`).test(
          window.location.pathname + window.location.search,
        );
        if (!surSaLecture) {
          clearPrefetchedSourcesFor(id);
          libereVideoNative();
        }
      }, 2000);
    };
  }, [info?.id]);

  /* Optimistic favourite toggle. Flips the heart immediately so the
     click feels instant; if the AniList mutation fails we roll back
     and surface a notify. Requires the user to be signed in. */
  const handleToggleFav = async () => {
    if (!session?.user?.name) {
      handleOpen(); // opens the login modal that the list-editor uses
      return;
    }
    const previous = fav;
    setFav(!previous);
    const token = session?.user?.token;
    if (!token) return;
    // Through the shared cache, so the hover previews follow (and a failed
    // call is queued and replayed, cf. anilistOutbox).
    const now = await toggleFavCache(Number(info.id), token);
    setFav(now);
    if (now === previous) notify.error(t("anime.couldntUpdateFav", { message: t("anime.unknown") }));
  };

  function handleOpen() {
    if (!session) {
      setOpen(true);
      document.body.style.overflow = "hidden";
      return;
    }
    setOpen(true);
    document.body.style.overflow = "hidden";
  }

  function handleClose() {
    setOpen(false);
    if (typeof document !== "undefined") document.body.style.overflow = "auto";
  }

  const title = info?.title?.english || info?.title?.romaji || "Anime";

  // Absolute OG-card URL. Built from the SSR-derived origin so the meta tag is
  // an absolute URL in the very first HTML — link-unfurlers (Discord/X/Slack)
  // read that markup without running our JS, so a relative URL wouldn't work.
  // The card route (pages/api/og.tsx) draws the cover on the left + title /
  // meta / genres / score on the right. Sharing the page link embeds this card.
  /* V2-A-8 (28/11/2026) : l'URL est construite ET signée au rendu serveur
     (ogCardUrl, lib/og/sign.ts) ; la route refuse une URL non signée. */
  const ogImageUrl = signedOgImageUrl || "";
  const pageUrl = `${baseUrl}/en/anime/${info?.id ?? ""}`;

  // The second path segment is the human-readable anime slug (was "megaplay").
  // The watch route ignores it for routing (real provider falls back to the
  // first episode-list provider), so it's purely a readable/SEO URL — e.g.
  // /anime/watch/178754/kaijuu-8-gou-2nd-season?num=8. Falls back to "watch"
  // when the title hasn't resolved yet so the URL is never empty.
  const watchSlug = slugifyTitle(info?.title) || "watch";
  const watchUrl = info
    ? `/en/anime/watch/${info.id}/${watchSlug}?id=${DEFAULT_SERVER_ID}-${info.id}-${
        Math.max(1, progress + 1)
      }&num=${Math.max(1, progress + 1)}`
    : undefined;

  /* Une page -18 est cachee tant que le reglage n'est pas LU comme allume : pas un instant de contenu. */
  if (info?.isAdult && showAdult !== true) return <AdultBlocked />;

  return (
    <>
      <Head>
        <title>AniScroll • Beta</title>
        <meta
          name="title"
          content={info?.title?.romaji}
          data-title-romaji={info?.title?.romaji}
          data-title-english={info?.title?.english || ""}
          data-title-native={info?.title?.native || ""}
        />
        <meta name="description" content={info?.description?.slice(0, 220) || ""} />

        {/* Open Graph — drives the embed card shown when the page link is
            shared (Discord, X, Slack, iMessage, …). og:image is the dynamic
            card route with the cover on the left. */}
        <meta property="og:type" content="video.tv_show" />
        <meta property="og:site_name" content="AniScroll" />
        <meta property="og:title" content={`${title} • AniScroll`} />
        <meta
          property="og:description"
          content={
            (info?.description?.replace(/<[^>]+>/g, "").slice(0, 180) || "") +
            "…"
          }
        />
        <meta property="og:url" content={pageUrl} />
        <meta property="og:image" content={ogImageUrl} />
        {/* Must match SCALE / CARD_W / CARD_H in pages/api/og.tsx. */}
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`AniScroll - ${title}`} />
        <meta
          name="twitter:description"
          content={`${info?.description?.replace(/<[^>]+>/g, "").slice(0, 180) || ""}...`}
        />
        <meta name="twitter:image" content={ogImageUrl} />
        {/* Space Grotesk + JetBrains Mono, utilisées par le design V2 de cette
            page seulement. AUTO-HÉBERGÉES depuis le 25/10/2026
            (public/fonts/anime-v2) à la place de Google Fonts : plus de
            connexions tierces (googleapis + gstatic). Mêmes graisses, mêmes
            sous-ensembles, même `swap`. Toujours une <link> du <Head> : elle
            part quand on quitte la fiche, et la page de lecture garde son
            repli system-ui comme avant (une feuille importée, elle, restait
            active après la navigation — vérifié). */}
        <link rel="stylesheet" href="/fonts/anime-v2/fonts.css" />
        {/* Open the connection to the fanart.tv CDN before the preload
            below fires. Without preconnect the browser still pays DNS +
            TCP + TLS (~200-500ms) before any byte of the clearart
            arrives — that gap is most of why clearart felt slow vs.
            banner/cover (those reuse the AniList CDN connection the
            page already speaks to). */}
        {initialTitleImage?.url && (() => {
          try {
            const origin = new URL(initialTitleImage.url).origin;
            return (
              <>
                <link rel="preconnect" href={origin} />
                <link rel="dns-prefetch" href={origin} />
              </>
            );
          } catch {
            return null;
          }
        })()}
        {/* No rel=preload for the clearart: its <img> may swap to the
            original assets.fanart.tv URL at render time when the CF
            transformation proxy errors (429/502 once the monthly quota is
            spent — see lib/images/fanartFallback). A preload pinned to the
            proxy URL would then go unconsumed and Chrome logs "preloaded but
            not used". The <img> is already loading="eager" + fetchpriority
            "high", and we keep the preconnect above, so first-paint speed is
            unchanged. Banner/cover stay preloaded — those AniList URLs are
            stable and never rewritten. */}
        {info?.bannerImage && (
          <link
            rel="preload"
            as="image"
            href={info.bannerImage}
            // @ts-expect-error fetchPriority not in lib.dom yet
            fetchpriority="high"
          />
        )}
        {(info?.coverImage?.extraLarge || info?.coverImage?.large) && (
          <link
            rel="preload"
            as="image"
            href={info.coverImage.extraLarge || info.coverImage.large}
            // @ts-expect-error fetchPriority not in lib.dom yet
            fetchpriority="high"
          />
        )}
        {/* The franchise graph, started by the PRELOAD SCANNER rather than by
            the component that needs it.

            The board is client-only, so its fetch could not leave before
            hydration: measured on dev, the HTML was in at 260ms and the request
            still did not start until 428ms, then took 284ms. That 168ms of dead
            air is bought back here — the browser opens the request while it is
            still parsing and compiling, and the component finds it in flight.

            `crossorigin="anonymous"` IS required, and leaving it off is what
            made the browser refuse the match: without the attribute a preload
            carries credentials mode "include", while a plain `fetch()` defaults
            to "same-origin" — "A preload for … is found, but is not used
            because the request credentials mode does not match". The attribute
            maps to "same-origin" too, so the pair agrees. Which also means the
            fetch must stay PLAIN: forcing `credentials: "omit"` there breaks
            the match again from the other side, and the browser said so.

            `key` because next/head keeps ONE tag per key: without it a re-render
            of this page emitted the tag again, and the console carried three
            copies of the same "preloaded but not used" complaint. */}
        {/* Pas quand l'arbre est déjà là (paquet de fiches de la pop-up) :
            le préchargement partirait pour rien. */}
        {info?.id && !takePrimedTree(Number(info.id)) && (
          <link
            key="preload-relations-tree"
            rel="preload"
            as="fetch"
            crossOrigin="anonymous"
            href={relationsTreeUrl(Number(info.id))}
          />
        )}
      </Head>

      {!popup && <Navbar info={info} />}
      {!popup && <PageCloseButton animeId={info?.id ? Number(info.id) : undefined} />}

      {/* List editor renders its OWN overlay (matching the reference design),
          so it's not wrapped in <Modal>. Works for everyone: signed-in users
          edit their AniList entry, guests edit the local list (the editor
          detects the missing session and switches to local mode). */}
      {open && info && (
        <ListEditor
          animeId={info.id}
          session={session}
          stats={statusLabel || undefined}
          prg={progress}
          max={info?.episodes ?? undefined}
          info={info}
          close={handleClose}
          onSaved={(next) => {
            // Apply the edit in place — no full page reload. The editor already
            // patched the whole-list cache; we just sync the button/progress.
            setStatusLabel(next.removed ? null : next.status);
            setProgress(next.progress);
            setStatusResolved(true);
          }}
          onFavouriteChange={(f) => setFav(f)}
        />
      )}


      <main>
        {isMobile ? (
          <InfoPageMobile
            info={info}
            fanartsMeta={fanartsMeta}
            initialTitleImage={initialTitleImage}
            seasonInfo={seasonInfo}
            seasonList={seasonList}
            bonusFilms={bonusFilms}
            statusLabel={statusLabel}
            statusResolved={statusResolved}
            fav={fav}
            progress={progress}
            watchUrl={watchUrl}
            onOpenListEditor={handleOpen}
            onToggleFav={handleToggleFav}
          />
        ) : (
          <InfoPage
            info={info}
            fanartsMeta={fanartsMeta}
            initialTitleImage={initialTitleImage}
            seasonInfo={seasonInfo}
            seasonList={seasonList}
            bonusFilms={bonusFilms}
            statusLabel={statusLabel}
            statusResolved={statusResolved}
            fav={fav}
            progress={progress}
            watchUrl={watchUrl}
            onOpenListEditor={handleOpen}
            onToggleFav={handleToggleFav}
          />
        )}
      </main>

      {!popup && <Footer />}
    </>
  );
}


/* Emit RFC 8288 `Link: rel=preload` HTTP headers so the browser starts
   downloading the hero artwork BEFORE we've finished computing the rest
   of the SSR response. Next.js (Pages Router) doesn't stream, but
   headers are flushed at status-line time — well ahead of the HTML
   body. We send one header per asset; URLs that we can't resolve until
   later (the clearart depends on loadFanarts, the banner depends on
   AniList) are emitted as soon as they become known.

   Each `Link` entry follows: <url>; rel=preload; as=image; fetchpriority=high.
   The browser's preload scanner picks these up and opens the connection
   + starts the byte stream immediately, in parallel with whatever
   getServerSideProps is still awaiting. */
function appendPreloadHeader(res: any, url: string): void {
  if (!url || !res?.setHeader) return;
  // Header value is multi-valued: append using getHeader/setHeader to
  // avoid clobbering previous Link entries set on the same response.
  const existing = res.getHeader?.("Link");
  const entry = `<${url}>; rel=preload; as=image; fetchpriority=high`;
  if (Array.isArray(existing)) {
    res.setHeader("Link", [...existing, entry]);
  } else if (typeof existing === "string" && existing.length > 0) {
    res.setHeader("Link", `${existing}, ${entry}`);
  } else {
    res.setHeader("Link", entry);
  }
}

/* Per-phase SSR timer. No-op unless PROFILE_SSR=1, so this stays free
   in normal dev/prod. Logs to one line per request so it's easy to grep
   and doesn't drown the terminal. */
const PROFILE_SSR = process.env.PROFILE_SSR === "1";

/* Les etapes du rendu, toujours dans l'en-tete `Server-Timing` (25/11/2026,
   passe vitesse) : les journaux de fonction ne sont pas lisibles par le CLI sur
   ce compte, et l'en-tete se lit de l'exterieur sur n'importe quel rendu
   (DevTools > Reseau > Timing). Le journal reste reserve a PROFILE_SSR. */
function makeTimer(res?: { setHeader?: (k: string, v: string) => unknown; headersSent?: boolean }) {
  const t0 = Date.now();
  const marks: Array<[string, number]> = [];
  return {
    mark(label: string) {
      marks.push([label, Date.now() - t0]);
    },
    end(label: string) {
      marks.push([label, Date.now() - t0]);
      try {
        if (res?.setHeader && !res.headersSent) {
          const nom = (l: string) => l.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40);
          res.setHeader(
            "Server-Timing",
            marks.map(([l, ms], i) => `${i}-${nom(l)};dur=${ms}`).join(", "),
          );
        }
      } catch {
        /* un en-tete de mesure ne doit jamais casser une page */
      }
      if (!PROFILE_SSR) return;
      const summary = marks.map(([l, ms]) => `${l}=${ms}ms`).join(" ");
      // eslint-disable-next-line no-console
      console.log(`[ssr info] ${summary}`);
    },
  };
}


export async function getServerSideProps(ctx: any) {
  const { id, notfound } = ctx.query;
  const timer = makeTimer(ctx.res);

  // Mobile or desktop layout, decided by the URL and NEVER by this request's
  // User-Agent: the response is edge-cached per URL, so reading the UA here let
  // the first visitor of each 6 h window pick the layout for everyone. The
  // `__m=1` flag is added by a UA-conditioned rewrite (next.config.js), on the
  // server and in the client router alike. The value only feeds
  // useIsMobile's UA test, so any string it classifies as mobile will do.
  const initialUA = ctx.query.__m === "1" ? "iPhone" : null;

  // Absolute origin for OG meta. Crawlers read the SSR HTML (no client JS), so
  // a relative og:image won't unfurl — we need the scheme+host here. Prefer the
  // forwarded headers Vercel sets, fall back to host, then to the prod domain.
  const fwdProto = ctx.req?.headers?.["x-forwarded-proto"];
  const fwdHost =
    ctx.req?.headers?.["x-forwarded-host"] || ctx.req?.headers?.host;
  const baseUrl = fwdHost
    ? `${(Array.isArray(fwdProto) ? fwdProto[0] : fwdProto) || "https"}://${
        Array.isArray(fwdHost) ? fwdHost[0] : fwdHost
      }`
    : "https://aniscroll.com";

  let API_URI: string | null;
  API_URI = process.env.API_URI || null;
  if (API_URI && API_URI.endsWith("/")) {
    API_URI = API_URI.slice(0, -1);
  }

  let cache: string | null = null;
  let chapterNotFound: string | null = null;

  if (notfound) {
    chapterNotFound = Math.random().toString(36).substring(7);
  }

  /* Une cle par titre (lib/anime/cacheKeys.ts) : `${id}` y mettait le slug. */
  const cacheKey = PAGE_KEY(Number(id?.[0]));

  const animeIdNum = Number(id?.[0]);

  /* LA FICHE PRÉCHARGÉE D'ABORD (08/12/2026). `fentry:…:<lang>:<id>` porte
     les props EXACTES de cette page (lib/anime/ficheEntries.ts, même
     buildFicheProps), et elles ne dépendent pas de la langue. Lue dans le même
     aller-retour Redis que la copie de la page : servie telle quelle, la page ne
     touche pas Turso. Mesuré le 08/12 : Turso ferme une connexion inactive au
     bout de ~5 s et en rouvrir une coûte ~230 ms, même depuis Dublin — le prix
     de presque chaque rendu hors cache, pour ~25 ms de requêtes. */
  let fiche: any = null;
  if (redis) {
    // Guarded: a Redis blip (timeout / dropped connection) must NOT crash the
    // whole SSR with FUNCTION_INVOCATION_FAILED — we just fall through to the
    // live AniList path as if it were a cache miss.
    try {
      const [c, fr, en] = await redis.mget(cacheKey, FENTRY_KEY("fr", animeIdNum), FENTRY_KEY("en", animeIdNum));
      cache = c;
      for (const raw of [fr, en]) {
        if (fiche || !raw) continue;
        try {
          const e = JSON.parse(raw);
          if (e?.props?.info?.coverImage) fiche = e.props;
        } catch {
          /* copie illisible : chemin normal */
        }
      }
    } catch (e: any) {
      console.warn(`[anime SSR] redis.mget failed:`, e?.message);
      cache = null;
    }
  }
  timer.mark("redis");

  // The signed-in user's heart / progress / list-status are NO LONGER read
  // here. Fetching the session server-side made the SSR response per-user,
  // which forced `private, no-store` and re-invoked this function on EVERY
  // logged-in view. They now hydrate client-side (with a heart fill-in
  // animation — see the effect in the component below), so the SSR payload
  // is identical for everyone and Vercel's edge cache serves every visitor,
  // logged-in or not. This is the big invocation / Fast Origin Transfer win
  // on the site's busiest page — same pattern the home page already uses for
  // its personalised carousels.
  //
  // Headers:
  //  - `Cache-Control` → BROWSER cache (60s, so a hard refresh sees fresh
  //    metadata, no "stuck on yesterday's status").
  //  - `CDN-Cache-Control` → Vercel's edge cache (6h + 24h stale-while-
  //    revalidate). AniList metadata shifts slowly (episode count on an
  //    airing, status on a finale), so worst case a viewer sees a count
  //    off by a bit for a few hours while the next visitor refreshes it —
  //    and the nightly refresh-cache cron re-primes RELEASING anime anyway.
  //    Widened from 1h → 6h to cut Fluid Active CPU: most views on this, the
  //    busiest page, now hit the edge cache instead of re-invoking SSR. The
  //    24h stale-while-revalidate is unchanged, so there's no added staleness
  //    risk beyond serving a slightly older edge copy for longer.
  ctx.res.setHeader("Cache-Control", "public, max-age=60");
  ctx.res.setHeader(
    "CDN-Cache-Control",
    "public, s-maxage=21600, stale-while-revalidate=86400",
  );

  if (fiche) {
    /* Ce qui dépend de CETTE requête : l'hôte (carte de partage, liens absolus
       — la fiche a pu être bâtie depuis l'autre hôte, dev et prod partagent
       Redis), la variante mobile, le chapitre introuvable. Mêmes en-têtes de
       préchargement que buildFicheProps. */
    const info = fiche.info;
    const cover = info?.coverImage?.extraLarge || info?.coverImage?.large;
    if (cover && !initialUA) appendPreloadHeader(ctx.res, cover);
    if (info?.bannerImage) appendPreloadHeader(ctx.res, info.bannerImage);
    const ogImageUrl = await ogCardUrl(baseUrl, info).catch(() => null);
    timer.end(`fiche id=${id?.[0]}`);
    return {
      props: { ...fiche, ogImageUrl, baseUrl, api: API_URI, initialUA, chapterNotFound: chapterNotFound || null },
    };
  }

  // A corrupt / partial cached value must not crash the function — treat a
  // parse failure as a cache miss and fall through to the live fetch below.
  let parsedCache: { info?: any; color?: any } | null = null;
  if (cache) {
    try {
      parsedCache = JSON.parse(cache);
    } catch (e: any) {
      console.warn(`[anime SSR] corrupt cache for ${id?.[0]}:`, e?.message);
      parsedCache = null;
    }
  }

  // A cached entry is only usable if it carries the fields the page renders
  // unconditionally. A partial/legacy blob missing coverImage or title would
  // crash SSR (Hero reads info.coverImage.* and the title) with
  // FUNCTION_INVOCATION_FAILED — exactly the back-button 500. Treat such an
  // entry as a miss and fall through to the live fetch, which rebuilds a
  // complete payload.
  const cacheUsable =
    !!parsedCache?.info?.coverImage &&
    !!(parsedCache.info.title?.userPreferred ||
       parsedCache.info.title?.romaji ||
       parsedCache.info.title?.english);

  /**
   * Everything after the AniList payload is known — identical whether it came
   * out of Redis or was just fetched, so it is written once, in
   * lib/anime/ficheProps.ts (shared with /api/v2/fiche/<id>).
   *
   * `pending` is anything that must finish before the response (the Redis write
   * on a miss) without delaying the reads.
   */
  const finishProps = async (
    info: any,
    color: any,
    label: string,
    pending: Promise<unknown> = Promise.resolve(),
  ) => {
    const props = await buildFicheProps({
      id: animeIdNum,
      info,
      color,
      baseUrl,
      api: API_URI,
      initialUA,
      chapterNotFound,
      pending,
      onPreload: (url) => appendPreloadHeader(ctx.res, url),
      mark: (l) => timer.mark(l),
      /* Servie sans ses lignes MAL (Jikan trop lent, la copie arrive après) :
         le bord la garde 5 min au lieu de 6 h, la suivante les aura. */
      onPartial: () =>
        ctx.res.setHeader("CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=600"),
    });
    timer.end(label);
    /* Pas de fiche préchargée : on la bâtit APRÈS la réponse, pour que le
       visiteur suivant prenne le chemin rapide (une seule lecture Redis).
       Anglais : pas de traduction à attendre, et la page lit l'une ou
       l'autre langue. */
    if (redis) waitUntil(getFicheEntries([animeIdNum], "en", { baseUrl, api: API_URI }).catch(() => null));
    return { props };
  };

  if (parsedCache?.info && cacheUsable) {
    const { info, color } = parsedCache;
    return finishProps(info, color, `cache-hit id=${id?.[0]}`);
  }

  let data: any = null;
  const simulateDown = process.env.ANILIST_SIMULATE_DOWN === "1";

  /* LA COPIE TURSO AVANT ANILIST (23/10/2026), comme la page de lecture depuis
     le 01/10. Mesure sur un rendu hors cache : AniList 330-580 ms, une ligne
     Turso lue par cle primaire ~50-100 ms. Prise si elle a la FORME de cette
     page (`hasInfoShape`), fraiche ou non (08/12, plus bas) : la meme ligne est aussi
     ecrite par la page de lecture et getMediaMeta, avec une requete qui n'a ni
     les tags spoilers, ni les notes des recommandations. Lue une seule fois :
     elle sert aussi de repli si AniList echoue, plus bas. */
  let copie: Awaited<ReturnType<typeof getCachedAnime>> = null;
  try {
    copie = await getCachedAnime(animeIdNum);
  } catch (e: any) {
    console.warn(`[anime SSR] DB read failed:`, e?.message);
  }
  timer.mark("turso");
  /* 08/12/2026 : la copie complete est servie MEME PERIMEE ; AniList est
     relu apres la reponse (lib/anime/refreshCopy.ts), le visiteur suivant a la
     version a jour. Avant, une copie perimee faisait attendre AniList ici. */
  const fromTurso = !!(copie && hasInfoShape(copie.data));
  const copiePerimee = fromTurso && copie!.isStale;
  if (copiePerimee && !simulateDown) refreshCopyLater(animeIdNum, cacheKey);
  if (fromTurso) {
    /* Ce que la ligne porte en plus, venu des autres requetes (FULL_MEDIA_QUERY)
       et que mediaInfoQuery ne demande pas : retire, sinon ~6 Ko de plus dans le
       HTML (streamingEpisodes) et une page qui differerait de celle d'AniList. */
    const { streamingEpisodes, trending, updatedAt, ...rest } = copie!.data;
    data = rest;
  }

  if (!data) try {
    if (simulateDown) throw new Error("simulated AniList outage");
    const resp = await anilistFetch({
      /* PAS DE CACHE DE REPONSE ICI (16/09/2026, jour ou le quota Upstash a
         saute). Mesure sur les logs de prod : `get anilist:resp` 44 pour
         `set anilist:resp` 44 -- cette couche n'a quasiment jamais servi, elle
         n'a fait qu'ecrire. La raison est structurelle : la requete est unique
         par anime, et le resultat COMPOSE de cette page est deja garde sous
         `anime:vN` juste en dessous, bien plus longtemps. Deux caches du meme
         contenu, dont celui du dessus repond le premier : le second coutait un
         GET et un SET par page vue, sur la page la plus visitee du site, et
         n'epargnait rien.
         `mediaInfoQuery` n'a pas d'autre appelant, donc cette cle n'est
         partagee avec personne. */
      cacheSeconds: 0,
      query: mediaInfoQuery,
      variables: { id: id?.[0] },
      label: `info-ssr:${id?.[0]}`,
    });
    data = resp?.data?.Media || null;
  } catch (e: any) {
    console.warn(`[anime SSR] AniList fetch failed for ${id?.[0]}:`, e?.message);
  }
  timer.mark("anilist");

  /* Whether `data` came from AniList or from the Turso fallback. It decides the
     cache lifetime below, so it has to be tracked here — this is the only place
     that still knows. */
  let fromFallback = false;

  if (data) {
    // Une copie Turso n'est pas reecrite dans Turso : elle en vient.
    if (!fromTurso) primeMediaCache(animeIdNum, data);
  } else if (copie?.data) {
    // AniList muet : la copie, meme perimee, plutot qu'une 404.
    data = copie.data;
    fromFallback = true;
  }
  timer.mark("dbFallback");

  /* The provenance decides the TTL, not the shape of the payload.

     This used to read the payload alone: airing → 10 min, otherwise 30 days.
     That is right for a live answer and wrong for a fallback one, and the two
     were indistinguishable at this line. A Turso row that has been stale for a
     week often has no `nextAiringEpisode` left — so a series that IS airing,
     served from that row during the 02/09/2026 outage, took the 30-DAY branch.
     Roughly 5 300 keys were written that way in four days.

     A fallback payload gets five minutes: long enough to spare the next visitor
     the same three-layer lookup, short enough that the page is correct within
     minutes of AniList returning rather than within a month. */
  /* Une copie perimee aussi : 5 min, le temps que la relecture la remplace
     (elle reecrit cette cle elle-meme si AniList repond). */
  const cacheTime = fromFallback || copiePerimee ? 5 * 60 : pageCacheSeconds(data);
  if (copiePerimee)
    ctx.res.setHeader("CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");

  if (!data) {
    return { notFound: true };
  }

  const color = colorFor(data);

  // Still awaited with the rest (inside finishProps) so the write can't be cut
  // off when the response returns — it just no longer delays anything else.
  const cacheWriteP = redis
    ? redis
        .set(cacheKey, JSON.stringify({ info: data, color }), "EX", cacheTime)
        .catch((e: any) => {
          console.warn(`[anime SSR] redis.set failed:`, e?.message);
        })
    : Promise.resolve();

  /* `data` is what redis.set just persisted as the shared AniList blob, and
     finishProps only ever spreads it — it stays free of TMDB URLs. */
  return finishProps(data, color, `cache-miss id=${id?.[0]}`, cacheWriteP);
}
