import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { UsersIcon } from "@heroicons/react/24/solid";
import Details from "@/components/watch/primary/details";
import EpisodeLists from "@/components/watch/secondary/episodeLists";
import ServerSelector from "@/components/watch/primary/serverSelector";
import Footer from "@/components/shared/footer";
// The v2 design tokens, scoped. `.tokens` carries the custom properties the
// info-page components read, WITHOUT that page's furniture (background,
// 100vh floor) — so the rail renders here exactly as it does there.
import v2Styles from "@/components/anime/v2/styles.module.css";
import { prefetchSkips } from "@/lib/skip/prefetchSkips";
import { useMountedOnce } from "@/lib/hooks/useMountedOnce";
import dynamic from "next/dynamic";
import { preloadPlayerCode } from "@/lib/watch/playerCode";
/* Le chunk du lecteur et hls.js partent DES l'evaluation de ce module, pendant
   l'hydratation. `dynamic()` ne les demandait qu'au premier rendu de
   <UniversalPlayer>, c'est-a-dire apres la source ET la liste d'episodes : sur
   une arrivee directe, tout le telechargement du lecteur s'ajoutait en serie. */
/* SEULEMENT SI CETTE PAGE EST CELLE AFFICHEE (25/11/2026, passe vitesse). Next
   EXECUTE aussi ce module quand il precharge la page depuis un lien visible
   (route-loader : prefetch puis loadRoute au repos) : sur la fiche mobile, ca
   tirait ~300 Ko de lecteur et de hls.js avant l'image principale, sans que
   personne ait demande a regarder. Les chemins qui menent ici prechauffent
   deja le lecteur eux-memes (bouton « Regarder », fiche apres load). */
if (typeof window !== "undefined" && /\/anime\/watch\//.test(window.location.pathname)) {
  preloadPlayerCode();
}
// Vidstack uses Web Components — must be loaded client-only or hydration fails.
/* Sous la ligne de flottaison : son JS sort du chunk de la page (20/11/2026).
   ssr garde, donc le HTML ne change pas. */
const Recommendations = dynamic(() => import("@/components/anime/v2/Recommendations"));

const UniversalPlayer = dynamic(
  () => import("@/components/watch/primary/UniversalPlayer"),
  {
    ssr: false,
    /* Le composant charge n'a pas encore ses props : l'image de la page passe
       par `imageDeLaPage`. */
    loading: () =>
      imageDeLaPage ? (
        <AttenteImage image={imageDeLaPage} />
      ) : (
        <Attente />
      ),
  }
);
let imageDeLaPage = null;
import { AttenteImage } from "@/components/watch/primary/PremiereImage";
import Attente, { Roue } from "@/components/watch/primary/Attente";
import { IMAGE_EVENT, abandonneImage, adopteImageDepart, premiereImage } from "@/lib/watch/premiereImage";
import PlayerErrorBoundary from "@/components/watch/primary/PlayerErrorBoundary";
import { setPlayerFullscreen } from "@/lib/player/playerFullscreen";
import { useWatchProvider } from "@/lib/context/watchPageProvider";
import { getRemovedMedia } from "@/prisma/removed";
/* La liste des lecteurs est importee UNE fois, en tete.
   Elle etait jusqu'ici `require`e a l'interieur de trois fonctions — et un
   quatrieme appelant, ajoute le 20/09/2026, s'est contente d'ecrire `SERVERS`
   sans le require qui allait avec. Ca ne pouvait pas se voir a la relecture (le
   nom est defini trois fois dans le fichier) ni au build (c'est une variable
   libre, pas une erreur de syntaxe) : ca ne se voyait qu'a l'execution, en
   ReferenceError, donc en page d'erreur. Un import de module rend l'oubli
   impossible. */
import SERVERS, { DEFAULT_SERVER_ID, getServer } from "@/lib/servers";
import { primeMediaCache, getCachedMediaMeta } from "@/lib/anilist/getMediaMeta";
import { getCachedAnime } from "@/lib/db/anime";
import { watchPageProps, unairedTtl } from "@/lib/watch/watchProps";
import { redis } from "@/lib/redis";
import { FENTRY_KEY } from "@/lib/anime/cacheKeys";
import { dispoKey, dispoConnue, dispoDemandee, chargeDispo, retiensDispo, presents, ecarteSourceCarte } from "@/lib/watch/dispo";
import { lisInstantane } from "@/lib/db/carteLecteurs";
import { waitUntil } from "@/lib/http/waitUntil";
import { animeFinished } from "@/lib/anime/animeFinished";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { fixApostrophes } from "@/lib/text/apostrophes";
import { getPlayerPrefs } from "@/lib/prefs/playerPrefs";
import {
  getLangOrder,
  getEffectiveLangOrder,
  pickServerForLangs,
} from "@/lib/prefs/langPref";
import { getAnimeServer, setAnimeServer } from "@/lib/prefs/animeServerPref";
import { contreSaLangue, getAnimeLang } from "@/lib/prefs/animeLangPref";
import { getAnimeHost } from "@/lib/prefs/animeHostMemory";
import { chargeFrembedCatalog, frembedPossible } from "@/lib/watch/frembedCatalog";
import { chargeDubCatalog, vfPossible } from "@/lib/watch/dubCatalog";
import { memoriseChoix } from "@/lib/watch/earlyPick";
// Two dialogs the page only ever shows on request. LangPreferenceModal already
// returns null while closed and ReportModal renders an empty headless-ui
// Transition, so neither contributes a node to the watch page's HTML until it
// is opened — deferring the code changes nothing but when it is fetched.
const LangPreferenceModal = dynamic(
  () => import("@/components/watch/primary/LangPreferenceModal"),
  { ssr: false },
);
import { recordWatchToday } from "@/lib/stats/streak";
import { serverToHost } from "@/lib/hostRegistry";
import { useTranslation } from "react-i18next";
import { FULL_MEDIA_QUERY } from "@/lib/anilist/fullMediaQuery";
import { ouCarte, getPrefetchedSource, sourceKey, setPrefetchedSource, clearPrefetchedSourcesFor, getPlannedServer, isPlannedVerified, getPlannedFailures, resolveSource, sourceEnVol, warmStream } from "@/lib/watch/sourcePrefetch";
import { preconnectOrigin, preconnecteLecteur, playbackUrl } from "@/lib/watch/streamUrl";
import { prechargeManifeste } from "@/lib/watch/hlsPreload";
import { prechargeNatif } from "@/lib/watch/nativeHls";
import { lacheVideo, lacheVideoDe } from "@/lib/watch/videoGardee";
import { requestSource } from "@/lib/watch/sourceRequest";
import { arreteLecture, chaineActive, declareLecteur, lanceLecture, lecteurProuve, surPreuve } from "@/lib/watch/lanceLecture";
import { noteSourceResolved } from "@/lib/watch/airedAhead";
import { echecsRecents, noteEchec } from "@/lib/prefs/echecsLecture";
import { estInterdit } from "@/lib/prefs/lecteursPref";
import { ABSENCE_PROUVEE, lisibleIci } from "@/lib/watch/serverVisibility";
import { replaceUrlPreservingState } from "@/lib/navigation/replaceUrl";
import { getPrefetchedEpisodes, clearPrefetchedEpisodesFor, prefetchEpisodeList } from "@/lib/watch/episodePrefetch";
import { getPrefetchedInfo, setPrefetchedInfo, clearPrefetchedInfoFor } from "@/lib/watch/infoPrefetch";
import { hasFreshUserList, peekListEntry } from "@/lib/anilist/userListCache";
import { markComplete, getProgress, isCompleted, getResumeTime, watchedEnough } from "@/lib/watch/progress";
import { getSyncPrefs } from "@/lib/prefs/syncPrefs";
import { anilistFetch } from "@/lib/anilist/anilistFetch";
import Link from "next/link";
import { Navbar } from "@/components/shared/NavBar";
import { useSession } from "next-auth/react";
import { useShowAdultReady } from "@/lib/prefs/adultPrefs";
import AdultBlocked from "@/components/shared/AdultBlocked";
import { useListStatus } from "@/lib/list/useListStatus";
const ReportModal = dynamic(() => import("@/components/shared/ReportModal"), {
  ssr: false,
});
// L'editeur de liste complet, celui de la page d'info. Derriere `open`, donc
// hors du chunk d'entree de la page tant que personne ne le demande. Il gere
// lui-meme l'invite (ecriture dans la liste locale), d'ou la disparition de la
// petite modale « connectez-vous a AniList » qui gardait ce bouton.
const ListEditor = dynamic(() => import("@/components/shared/listEditor"), {
  ssr: false,
});
import Skeleton from "react-loading-skeleton";
import Head from "next/head";
import Router, { useRouter } from "next/router";
import { touchHistory, rowBefore } from "@/lib/profile/history";
import RateModal from "@/components/shared/RateModal";
import { notify } from "@/lib/notifications/noticeStore";
import { useWatchParty } from "@/lib/watch2gether/useWatchParty";
import { warmVidmolyClient } from "@/lib/clientVidmoly";
import { diag, flushDiag } from "@/lib/diag";
import { fusionDe, numeroAffiche, voisinAilleurs } from "@/lib/anilist/saisonsFusionnees";
// Watch-party UI: split out of the page bundle. It only ever renders behind
// `party || partyUIOpen` (see `partyPanelBlock` below), and it drags the whole
// chat stack — composer, member menu, and the ~24 kB unicode + anime emoji
// tables — behind it. Nearly nobody opens a party, so eagerly importing it
// taxed every viewer of the site's busiest page for a feature they never touch.
const WatchPartyPanel = dynamic(
  () => import("@/components/watch/party/WatchPartyPanel"),
  { ssr: false },
);

// Resolved video-proxy Worker base — mirrors the fallback the player and the
// source resolver hardcode when NEXT_PUBLIC_PROXY_BASE is unset. Used to warm
// the connection (preconnect/dns-prefetch) unconditionally in <Head>.
const PROXY_BASE =
  process.env.NEXT_PUBLIC_PROXY_BASE ||
  "https://proxy.aniscroll.com";

/* Lance l'extraction cote navigateur d'un embed vidmoly/ansembed des que
   /api/v2/source l'annonce, sans attendre que le lecteur ait telecharge son
   code et monte (cf. warmVidmolyClient). Appele AVANT setHlsData : les effets
   d'un enfant passent avant ceux du parent, un useEffect ici arriverait apres
   celui du lecteur lors d'un changement d'episode. */
function warmClientExtract(data, at = 0) {
  /* Flux natif (anizone) : playlists et, depuis le debut, premier segment
     dans le cache HTTP pendant que le lecteur monte (cf. prechargeNatif). */
  prechargeNatif(data?.sources?.[0] || data?.streams?.[0], { segments: !(at > 0) });
  const ce = data?.clientExtract;
  if (ce?.type === "vidmoly" && ce.embedUrl) {
    // La connexion vers l'embed AVANT de le demander : c'est le premier
    // aller-retour hors de chez nous sur le chemin de la premiere image.
    preconnectOrigin(ce.embedUrl);
    warmVidmolyClient(ce.embedUrl);
  }
  // Et vers le CDN du flux quand il est deja connu (frembed sert son adresse
  // directement) : les preconnect ecrits en dur ne peuvent pas suivre un CDN
  // dont le nom change.
  preconnectOrigin(
    playbackUrl(data?.streams?.[0] || data?.sources?.[0], data?.referer),
  );
}

/* Le manifeste du flux qu'on va JOUER, demande des la reponse de la source,
   pendant que le lecteur monte et que hls.js se charge (11/12/2026) : le
   `pLoader` du lecteur le reprend en memoire (lib/watch/hlsPreload.ts). Pas
   pour vidmoly/ansembed (l'extraction s'en charge, cf. clientVidmoly) ni pour
   un flux natif (cf. prechargeNatif). Un flux proxifie ne tire que le master
   et la meilleure variante : les deux requetes Worker que hls.js ferait. */
function prechargeFluxActif(data) {
  if (data?.clientExtract) return;
  const flux = data?.streams?.[0] || data?.sources?.[0];
  if (!flux || flux.native || !/\.m3u8(\?|$)/i.test(flux.url || "")) return;
  const url = playbackUrl(flux, data?.referer);
  if (url) prechargeManifeste(url, flux.directUrl ? {} : { variantes: 1 });
}

// Anti-bot decoy retries on the on-click source fetch. Some scraper hosts
// (sibnet) answer a cold hit with a decoy that extracts to nothing (204); the
// route seeds its player_map and the next call resolves. Seeding can outlast a
// single short retry, so back off across attempts — only ever paid on a 204
// that would otherwise drop the chip.
/* Ramene de [800, 1600, 3200] a [500, 1200] le 20/09/2026. Trois tentatives
   tenaient jusqu'a 5,6 s de roue qui tourne AVANT que quoi que ce soit d'autre
   ne soit tente — et pendant ce temps un lecteur libre attendait a cote. Un
   hote qui repond deux fois « reessaie » ne merite pas un troisieme tour devant
   lui : la bascule prend le relais a 1,7 s, et le troisieme essai est de toute
   facon celui qui aboutissait le moins souvent. */
const DECOY_BACKOFF_MS = [500, 1200];
const DECOY_RETRIES = DECOY_BACKOFF_MS.length;

/* Au-dela, une roue qui tourne n'informe plus : on nomme le lecteur en cause et
   on propose d'en changer. Large a dessein — sibnet sert un MP4 progressif a
   674 Ko/s (mesure du 29/08/2026), et la resolution froide d'anime-sama coute
   plusieurs secondes. Ce delai coupe les pannes, pas la lenteur. */
const SPINNER_MAX_MS = 15000;

/* Bornes de la reprise sur retour de reseau (cf. l'effet `reprendre`). Chaque
   relance automatique est une invocation de fonction Vercel : on en autorise
   trois par episode, espacees de 5 s. Au-dela c'est le bouton « Reessayer » de
   la carte d'erreur qui prend le relais — un clic humain, pas un compteur. */
const MAX_REPRISES_AUTO = 3;
const REPRISE_THROTTLE_MS = 5000;

/* trimForWatch, la regle des episodes pas encore sortis et la forme des props
   vivent dans lib/watch/watchProps.ts (10/12/2026) : la fiche calcule les memes
   pour les remettre au routeur avant le clic. */

/** Lecteurs dont l'absence est prouvee, par episode : pas redemandes pendant 10 min. */
const absencesVues = new Map();
const ABSENCE_TTL_MS = 10 * 60_000;

// ─────────────────────────────────────────────────────────────
// SSR
// ─────────────────────────────────────────────────────────────
export async function getServerSideProps(context) {
  const query = context?.query;
  if (!query) return { notFound: true };

  /* This render is the SAME for everyone — no session is read here at all.
     That is the whole point: the previous version baked the signed-in user into
     the props, which forced `private, no-store` and re-invoked this function on
     EVERY view *and every episode change* (SPA navigation still fetches the
     page's props). Signed-in users are the ones who watch the most episodes, so
     the busiest page on the site was also the least cacheable one.

     Where the per-user bits went:
       - `sessions` → `useSession()` in the component (same object, incl. the
         AniList token; the SessionProvider fetches it once per full page load
         and keeps it across SPA navigation).
       - `mediaListEntry` → the client backfill effect that already existed for
         it (GET /api/v2/list-entry/[id], `private, no-store`), because the SSR
         only ever had it on a cold hit anyway.

     Same trade the anime-info page already made. Episodes can appear while a
     copy is cached, hence 30 min (vs 6 h there) + a day of
     stale-while-revalidate. */
  context.res.setHeader("Cache-Control", "public, max-age=60");
  /* Une journee de « stale » sur dev aussi (01/10/2026). Elle avait ete ramenee
     a 60 s sur dev le 28/09, sur l'idee qu'une copie perimee survivait aux
     deploiements ; or un deploiement vide le cache du bord (devlog infra du
     20/09). Le seul effet mesure : passe 30 min, chaque ouverture attendait un
     rendu complet, 2,3 a 5 s de document avant meme la source du lecteur. */
  context.res.setHeader(
    "CDN-Cache-Control",
    "public, s-maxage=1800, stale-while-revalidate=86400",
  );
  /* Les connexions du lecteur, annoncees dans l'EN-TETE (27/11/2026) : le
     navigateur les ouvre avant meme d'avoir lu le HTML, et Cloudflare (Early
     Hints, a activer dans le tableau de bord) les renvoie en 103 pendant que
     la page se genere. Meme liste que les <link rel="preconnect"> du <Head>. */
  context.res.setHeader(
    "Link",
    [PROXY_BASE, "https://ansembed.net", "https://vidmoly.to"]
      .map((o) => `<${o}>; rel=preconnect; crossorigin`)
      .join(", "),
  );

  const [aniId] = query?.info;
  // `watchId` (cle unique par episode : id AniList + numero, jamais le `?id=`
  // cosmetique) et les autres props : watchPageProps, lib/watch/watchProps.ts.
  const epiNumber = query?.num;

  /* Chronometre du rendu, rendu dans `Server-Timing` : un document froid
     coutait 2,3 a 5 s (banc player-timeline, 01/10/2026) sans qu'on sache
     quel appel les prenait. Lisible dans l'onglet Reseau et par le banc. */
  const t0 = Date.now();
  const temps = [];
  const chrono = (nom, depuis) => temps.push(`${nom};dur=${Date.now() - depuis}`);

  // Started now, awaited after the metadata: on a cold function it is a
  // Postgres round trip that used to sit in front of the AniList fetch.
  const removedPromise = getRemovedMedia()
    .catch(() => null)
    .finally(() => chrono("retires", t0));

  // ── Non-blocking metadata resolution ──────────────────────────────────
  // Navigation here is SPA (router.push from the info page), but the Pages
  // Router still awaits getServerSideProps before mounting the page — so the
  // ONE thing that must stay fast is this function. The watch page no longer
  // depends on the SSR `info`: it hydrates from the shared client cache (or
  // GET /api/v2/media/[id]) on mount. So we try the *synchronous, in-process*
  // memory cache first (primed by the info page's SSR in the same lambda) and
  // only fall back to a short AniList fetch when it's a genuine cold/direct
  // hit — never letting a slow upstream gate the navigation.
  let data = { data: { Media: null } };

  // 1. Memory cache — instant, no I/O. The info page primed this for the same
  //    container on the previous request, so SPA navigation almost always hits.
  const mem = getCachedMediaMeta(Number(aniId));
  if (mem) {
    data = { data: { Media: { ...mem, mediaListEntry: null } } };
  }

  /* 1 bis. La fiche prechargee (`fentry`, 10/12/2026) : le MEME `info` que la
        fiche anime vient d'afficher, deja dans Redis. Une commande, pas de
        Turso : rouvrir une connexion Turso inactive coute ~230 ms (mesure du
        08/12), soit l'essentiel d'un rendu froid. Absente, on la fait batir
        apres la reponse pour le visiteur suivant. */
  let fentry = false;
  /* Et dans la MEME commande, l'instantane de disponibilite de cet episode
     (12/12/2026, lib/watch/dispo.ts) : le lecteur ouvert en premier est alors
     un lecteur connu pour marcher, au lieu d'un essai a l'aveugle suivi de
     bascules. Redis muet : la carte des copies (lib/db/carteLecteurs.ts) est
     lue en meme temps que le reste, et on ne l'attend que CARTE_SSR_MS — un
     indice, pas une condition, le navigateur la redemande de toute facon. */
  const CARTE_SSR_MS = 250;
  let dispoP = Promise.resolve(null);
  const dk =
    epiNumber && /^\d+$/.test(String(epiNumber))
      ? dispoKey(Number(aniId), Number(epiNumber), query?.dub ? "dub" : "sub")
      : null;
  const lisDispo = (raw) => {
    const t = Date.now();
    const p = lisInstantane(Number(aniId), Number(epiNumber), query?.dub ? "dub" : "sub", raw || null)
      .then((d) => (d.ok.length || d.absent.length || d.probable ? { k: dk, ...d } : null))
      .catch(() => null);
    waitUntil(p); // trop lente pour ce rendu, elle remplit Redis pour le suivant
    dispoP = Promise.race([p, new Promise((r) => setTimeout(() => r(null), CARTE_SSR_MS))]);
    void dispoP.then(() => chrono("dispo", t));
  };
  if (data?.data?.Media && redis && dk) {
    lisDispo(await redis.get(dk).catch(() => null));
  }
  if (!data?.data?.Media && redis) {
    const t = Date.now();
    try {
      const cles = [FENTRY_KEY("fr", Number(aniId)), FENTRY_KEY("en", Number(aniId))];
      if (dk) cles.push(dk);
      const tout = await redis.mget(...cles);
      if (dk) lisDispo(tout?.[2]);
      const raws = (tout || []).slice(0, 2);
      for (const raw of raws || []) {
        if (fentry || !raw) continue;
        try {
          const e = JSON.parse(raw);
          const i = e?.props?.info;
          if (i?.title && i?.coverImage && "recommendations" in i) {
            data = { data: { Media: { ...i, mediaListEntry: null } } };
            fentry = true;
          }
        } catch {
          /* copie illisible : chemin normal */
        }
      }
    } catch (e) {
      console.warn(`[watch SSR] redis.mget failed:`, e?.message);
    }
    chrono("fentry", t);
  }

  /* 2. La copie Turso, AVANT AniList (01/10/2026). L'ordre inverse faisait
        attendre a chaque ouverture froide la chaine cache Redis → sante →
        limiteur → AniList → ecriture Redis, soit l'essentiel des 2,3 a 5 s du
        document — et la source du lecteur ne part qu'une fois le document
        recu. Une ligne lue par cle primaire repond en ~0,1 s. On ne la prend
        que FRAICHE (`expires_at` : 1 h pour une serie en cours, 30 j terminee)
        et complete ; perimee, elle reste en main comme repli si AniList
        echoue, sans seconde lecture. Cout : une lecture Turso par rendu froid,
        contre un appel AniList et quatre commandes Redis economises. */
  let copie = null;
  if (!data?.data?.Media) {
    const t = Date.now();
    try {
      copie = await getCachedAnime(Number(aniId));
    } catch (e) {
      console.warn(`[watch SSR] DB read failed for ${aniId}:`, e?.message);
    }
    chrono("turso", t);
    const d = copie?.data;
    if (d?.title && "recommendations" in d && !copie.isStale) {
      data = { data: { Media: { ...d, mediaListEntry: null } } };
    }
  }

  // 3. Cold/direct hit only: fetch from AniList with a tight timeout. We don't
  //    want a full render with no metadata on a shared link, but we also never
  //    block longer than ~2.5s — the client will hydrate the rest.
  const simulateDown = process.env.ANILIST_SIMULATE_DOWN === "1";
  if (!data?.data?.Media) {
    const t = Date.now();
    try {
      if (simulateDown) throw new Error("simulated AniList outage");
      // No `authToken`: this response is shared by every visitor (and cached
      // as such), so it must not carry anyone's list entry. The client backfills
      // `mediaListEntry` right after mount — see the effect below.
      const json = await anilistFetch({
        // The exact string getMediaMeta sends: the response cache is keyed on
        // the request body, so the same query spelled with other whitespace
        // stored a second copy that the preview / media routes never read.
        query: FULL_MEDIA_QUERY,
        variables: { id: Number(aniId) },
        timeoutMs: 2500,
        label: `watch-ssr:${aniId}`,
      });
      if (json?.data?.Media) {
        data = json;
        // Prime memory + DB so source-API probes / refreshes can read instantly.
        primeMediaCache(aniId, data.data.Media);
      }
    } catch (e) {
      console.warn(`[watch SSR] AniList fetch failed for ${aniId}:`, e.message);
    }
    chrono("anilist", t);
  }

  // 4. AniList slow/down on a cold hit: the stale copy read above.
  if (!data?.data?.Media && copie?.data) {
    data = { data: { Media: { ...copie.data, mediaListEntry: null } } };
  }

  if (!fentry && data?.data?.Media && Number(aniId) > 0) {
    waitUntil(
      import("@/lib/anime/ficheEntries")
        .then(({ getFicheEntries, baseUrlOf, apiUri }) =>
          getFicheEntries([Number(aniId)], "en", { baseUrl: baseUrlOf(context.req?.headers || {}), api: apiUri() }),
        )
        .catch(() => {}),
    );
  }

  const [removed, dispo] = await Promise.all([removedPromise, dispoP]);
  chrono("total", t0);
  context.res.setHeader("Server-Timing", temps.join(", "));
  const isRemoved = removed?.find((i) => +i?.aniId === +aniId);
  if (isRemoved) {
    return { redirect: { destination: "/en/removed", permanent: false } };
  }

  // Episode pas encore diffuse : 404 courte (regle dans lib/watch/watchProps.ts).
  const ttl404 = unairedTtl(data?.data?.Media, epiNumber);
  if (ttl404 != null) {
    context.res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    context.res.setHeader("CDN-Cache-Control", `public, s-maxage=${ttl404}`);
    return { notFound: true };
  }

  /* NOTE — three Prisma round-trips used to run here on every signed-in view
     (createUser + createList + getEpisode) to build a `userData` prop that the
     component destructured and NEVER read. They were the bulk of this
     function's work on the site's busiest page, and the rows they wrote were
     stubs: `updateUserEpisode` (the only thing that fills in title / image /
     timeWatched) has no caller left, and /en/anime/recently-watched drops rows
     with no image or title — it explicitly falls back to localStorage, which is
     what actually holds the watch history now. So the writes bought nothing and
     the read fed a dead prop. If a server-side watch history comes back, it
     belongs in the progress-sync path (which knows what was watched), not in a
     page render that fires on every episode open. */

  return { props: { ...watchPageProps(query, data?.data?.Media), dispo } };
}

// ─────────────────────────────────────────────────────────────
// Page component
// ─────────────────────────────────────────────────────────────
export default function Watch({
  info: ssrInfo,
  watchId,
  dub,
  provider,
  epiNumber,
  aniId,
  dispo,
}) {
  /* L'instantane de disponibilite rendu par le serveur pour cet episode
     (lib/watch/dispo.ts) : retenu tout de suite, le choix du lecteur et la
     bascule le lisent par `dispoConnue`. Idempotent. */
  if (typeof window !== "undefined") retiensDispo(dispo);
  /* (aniId, episode, langue) de l'episode affiche, pour les fonctions stables
     (`pickNextServer`) qui lisent l'instantane sans se recreer. */
  const episodeCourantRef = useRef(null);
  episodeCourantRef.current = [aniId || ssrInfo?.id, epiNumber, dub ? "dub" : "sub"];
  /* Le lecteur des le PREMIER rendu (une fois) : couvre l'arrivee par
     navigation interne, ou le module a pu etre execute en avance depuis la
     fiche sans rien precharger (cf. le haut du fichier). Idempotent. */
  useState(() => {
    if (typeof window !== "undefined") {
      preloadPlayerCode();
      // La video cachee d'un autre episode ; celle-ci, le lecteur la reprend.
      lacheVideo(`${aniId}:${parseInt(epiNumber)}`);
      abandonneImage();
    }
    return null;
  });
  const titlePref = useTitlePref();
  const { t } = useTranslation();
  /* Client-side, deliberately: the SSR render is shared by every visitor so it
     can be edge-cached (see getServerSideProps). Same object as the old
     `sessions` prop — the AniList token included — resolved once per full page
     load by the app-level <SessionProvider> and kept across SPA navigation. It
     is null for the first paint of a cold load, so anything reading it must
     tolerate that (they all do: modals, list buttons and effects). */
  const { data: sessions, status: etatSession } = useSession();
  const showAdult = useShowAdultReady();

  // ── Client-hydratable metadata ────────────────────────────────────────
  // `info` no longer relies solely on the SSR prop. To make SPA navigation
  // from the anime info page feel instant, we initialise from the shared
  // client cache (the info page primed it) when available, fall back to the
  // SSR `info`, and as a last resort fetch GET /api/v2/media/[id] on mount.
  // This means a cold SSR (memory miss → `ssrInfo` null) still renders fast:
  // the player hydrates from the client the moment metadata arrives.
  const resolvedAniId = ssrInfo?.id || (aniId ? Number(aniId) : null);
  // Initialise from the SSR prop on BOTH server and the first client render so
  // hydration matches. The client cache / API fill in afterwards in an effect.
  const [info, setInfo] = useState(ssrInfo || null);

  // Statut de liste de l'utilisateur pour cet anime — la meme lecture que la
  // page d'info (cache de la liste complete, ou liste locale), pour que le
  // bouton dise la meme chose des deux cotes. Voir lib/list/useListStatus.
  const listStatus = useListStatus(info?.id);

  // On an in-app navigation to a DIFFERENT anime (e.g. a Watch-Party redirect),
  // Next reuses this page component, so the `info` useState above does NOT
  // re-initialise — it kept the previous anime and the player showed stale
  // content until a manual reload. Re-sync `info` whenever the SSR prop's id (or
  // the resolved aniId) changes so the new anime renders immediately.
  const lastSsrIdRef = useRef(ssrInfo?.id ?? (aniId ? Number(aniId) : null));
  useEffect(() => {
    const incoming = ssrInfo?.id ?? (aniId ? Number(aniId) : null);
    if (incoming == null) return;
    if (incoming === lastSsrIdRef.current && info?.id === incoming) return;
    lastSsrIdRef.current = incoming;
    // Adopt the fresh SSR metadata when present; otherwise null it so the
    // resolve effect below refetches for the new id (and the player doesn't
    // keep rendering the previous anime's stream).
    setInfo(ssrInfo && ssrInfo.id === incoming ? ssrInfo : null);
  }, [ssrInfo, aniId, info?.id]);

  /* L'info en main reste dans le cache partage : l'episode suivant (ou tout
     autre lien de lecture du meme titre) s'affiche alors a l'instant, info
     comprise (lib/watch/watchInstant.ts). */
  useEffect(() => {
    if (info?.id && info.title && info.coverImage && !getPrefetchedInfo(info.id)) setPrefetchedInfo(info.id, info);
  }, [info]);

  // Resolve metadata client-side when the SSR didn't supply it (cold/direct
  // hit with a memory miss). Prefer the prefetch cache (primed by the info
  // page during SPA navigation), then the warm API. Runs post-hydration so it
  // never causes an SSR/CSR mismatch.
  useEffect(() => {
    if (info?.id) return;
    if (!resolvedAniId) return;
    const cached = getPrefetchedInfo(resolvedAniId);
    if (cached) {
      setInfo(cached);
      return;
    }
    let cancelled = false;
    fetch(`/api/v2/media/${resolvedAniId}`)
      .then((r) => {
        /* Titre retire : meme sortie que le SSR (cf. lib/watch/watchInstant). */
        if (r.status === 410 && !cancelled) Router.replace("/en/removed");
        return r.ok ? r.json() : null;
      })
      .then((m) => {
        if (!cancelled && m && !m.error) setInfo(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [info?.id, resolvedAniId]);

  // The metadata sources above are all shared/cacheable and therefore never
  // carry the viewer's list entry (SSR skips it, and /api/v2/media/[id] is
  // edge-cached for everyone). Backfill it from the per-user endpoint so the
  // "on list" state and resume progress are correct for signed-in users.
  useEffect(() => {
    if (!sessions?.user?.name) return;
    if (!info?.id) return;
    if (info.mediaListEntry) return;
    // The session already holds the whole list whenever the viewer came
    // through an info page (userListCache, kept in step by syncEngine on every
    // progress write): read it there, no request at all. The per-user endpoint
    // below is `no-store` + a session decode + an AniList call from Vercel —
    // one invocation per watch view and per episode change. It stays for a
    // cold landing, where fetching the full list instead would be far heavier.
    const userName = sessions.user.name;
    if (hasFreshUserList(userName)) {
      const e = peekListEntry(userName, info.id);
      if (e) {
        setInfo((prev) =>
          prev
            ? {
                ...prev,
                mediaListEntry: {
                  progress: e.progress,
                  status: e.status,
                  repeat: e.repeat,
                  customLists: e.customLists,
                },
              }
            : prev,
        );
      }
      return;
    }
    let cancelled = false;
    fetch(`/api/v2/list-entry/${info.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (!cancelled && m?.mediaListEntry) {
          setInfo((prev) =>
            prev ? { ...prev, mediaListEntry: m.mediaListEntry } : prev,
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.id, sessions?.user?.name]);

  // (`artStorage` a disparu : la liste d'episodes lisait ce store par id
  //  d'episode alors qu'il est indexe par id d'ANIME — la lecture ne rendait
  //  jamais rien. Elle lit maintenant lib/watch/progress.ts, la meme source
  //  que la reprise de lecture. Le store `artplayer_settings` continue par
  //  ailleurs d'alimenter l'historique "repris recemment".)
  const [episodeNavigation, setEpisodeNavigation] = useState(null);
  const [episodesList,      setepisodesList]      = useState();
  const [mapEpisode,        setMapEpisode]        = useState(null);
  const [open,              setOpen]              = useState(false);
  const [isOpen,            setIsOpen]            = useState(false);
  // The report dialog is code-split; this latches on its first open so the
  // chunk is fetched then, and keeps it mounted afterwards for its exit fade.
  const reportEverOpened = useMountedOnce(isOpen);

  // ── Server state ──
  // Stable initial value to avoid SSR/CSR hydration mismatch.
  // The user's saved preference is loaded after mount in a useEffect below.
  const [activeServer, setActiveServer] = useState(DEFAULT_SERVER_ID);
  // Gates the first source fetch until we've read the user's saved server
  // preference from localStorage. Without this gate the page fetched + showed
  // megaplay (the SSR-safe default) first, then visibly SWITCHED to the user's
  // server once it confirmed — the jarring flip the user reported. With the
  // gate, the very first fetch already targets the preferred server.
  const [serverResolved, setServerResolved] = useState(false);
  const [hlsData, setHlsData]           = useState(null);
  /* A quel episode et quel lecteur appartient `hlsData` (19/12/2026). Il survit un
     rendu au changement d'episode : le lecteur du 10 se montait avec le flux du 9,
     et jetait la video cachee du 10, prete (frembed, anizone, megaplay). */
  const hlsCleRef = useRef("");
  const [hlsLoading, setHlsLoading]     = useState(false);
  // Map<serverId, reason string> — failed servers (kept for tracking, hidden from UI)
  const [failedServers, setFailedServers] = useState(new Map());
  // Set<serverId> — servers that returned a valid source (visible in UI)
  const [confirmedServers, setConfirmedServers] = useState(new Set());
  // Set<serverId> — servers that returned 200 but only via the fallback
  // iframe path (extraction failed). The selector renders these red so
  // the user knows playback won't use the custom Vidstack chrome.
  const [degradedServers, setDegradedServers] = useState(new Set());
  const markDegraded = useCallback((id) => {
    setDegradedServers((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  // Verdicts for servers resolved by the ACTIVE-source fast path
  // (fetchStreamSource), which runs OUTSIDE the probe fan-out's local Sets.
  // Without this, an active server confirmed here (e.g. the default `megaplay`,
  // or the user's preferred one) was marked in React state but NEVER added to
  // the `cachedConfirmed` Set the availability snapshot is built from — so it
  // was never published, and the NEXT visitor's snapshot omitted it, hiding the
  // chip. The probe effect reads this ref when publishing so those verdicts make
  // it into the snapshot.
  //
  // `ok` — plus the ONE kind of absence the click path may publish: `hardAbsent`,
  // where the route proved the upload is gone (404 from the host itself, see the
  // `hard` flag in lib/watch/sourceRequest). An ordinary absence still never
  // lands here: a cold anti-bot decoy and a genuine soft404 look identical, and
  // guessing wrong hides a working host for the snapshot's TTL (18 h). The
  // background probe, which retries properly, owns those via confirmedAbsent.
  const activeVerdictRef = useRef({ ok: new Set(), hardAbsent: new Set() });

  // Mirror of failedServers for sync reads inside markFailed without forcing
  // markFailed to depend on failedServers (which would invalidate fetchStreamSource
  // every probe and cancel in-flight requests).
  const failedServersRef = useRef(failedServers);
  useEffect(() => { failedServersRef.current = failedServers; }, [failedServers]);

  // Meme miroir pour les confirmations : `markFailed` doit pouvoir savoir, en
  // lecture synchrone, si le serveur qui vient d'echouer etait deja confirme.
  const confirmedServersRef = useRef(confirmedServers);
  useEffect(() => { confirmedServersRef.current = confirmedServers; }, [confirmedServers]);

  // Live mirror of `activeServer`. The probe fan-out is keyed on the EPISODE, so
  // its closure freezes whatever `activeServer` was when the effect ran — which
  // on mount is always the SSR-safe "megaplay" placeholder, before the saved
  // preference has been read. It used that frozen value to splice the active
  // server out of the pool ("fetchStreamSource resolves it, don't probe twice"),
  // so for anyone with a preference other than megaplay, megaplay was skipped by
  // the pool AND never fetched by the active path: its chip could not appear even
  // when the episode has a perfectly good megaplay source. Reading the ref at
  // splice time (after the awaits, i.e. once the preference has landed) skips the
  // server actually being fetched instead.
  const activeServerRef = useRef(activeServer);
  useEffect(() => { activeServerRef.current = activeServer; }, [activeServer]);

  // Classement des langues choisi par l'utilisateur (popup au premier episode,
  // cf. lib/prefs/langPref.ts). `null` = jamais repondu → on garde exactement le
  // comportement historique. Lu dans un ref pour rester accessible aux callbacks
  // stables (markFailed) sans les recreer.
  const langOrderRef = useRef(null);
  /* `["vf"]` quand MyDubList ne connait pas de doublage francais pour cette
     serie, `null` sinon — les langues a renvoyer en fin d'ordre sans les
     retirer. Un ref, parce que la bascule et le filet de securite s'en servent
     bien apres l'effet qui le calcule. */
  const sansVfRef = useRef(null);
  const [langModalOpen, setLangModalOpen] = useState(false);
  /** Aucun ordre de langues sur cet appareil : le compte en a peut-etre un (effet plus bas). */
  const [langInconnue, setLangInconnue] = useState(false);

  const markConfirmed = useCallback((id) => {
    setConfirmedServers((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  /* Il n'y a PLUS de liste de repli ecrite a la main.
   *
   * `PREFERRED_FALLBACK_ORDER` ([megaplay, animesama-sibnet,
   * animesama-sibnet-vo], reste de neuf ids dont six n'existent plus) etait
   * consultee AVANT tout classement : un lecteur qui tombait sautait sur sibnet
   * meme quand un lecteur nettement plus rapide etait libre. Et le filet qui
   * suivait balayait `lib/servers.js` dans son ordre de DECLARATION en le
   * commentant « fastest first » — ce qu'il n'est pas : le fichier est groupe
   * par langue, si bien qu'ansembed (speed 2) y est declare apres sendvid
   * (speed 4).
   *
   * La bascule suit desormais le meme classement que les chips a l'ecran —
   * `getServersByLang(serverPerfRankFrozen)`, donc les mesures reelles quand
   * elles existent et `speed` sinon. C'est exactement ce que le raccourci de
   * cycle (z) fait deja depuis le 29/08 ; seule la bascule automatique etait
   * restee en arriere. « Le lecteur suivant » veut dire le suivant DANS LA
   * LISTE QU'ON MONTRE, sans quoi la reprise contredit l'ordre affiche.
   */
  /* Les lecteurs deja tentes ET rates pour CET episode, quelle qu'en soit la
     raison. C'est une memoire distincte de `failedServers`, et il faut les deux.
     `failedServers` gouverne l'AFFICHAGE des chips, et n'enregistre volontairement
     pas un echec passager sur un lecteur confirme (voir le commentaire de
     `markFailed`) ; ce Set-ci gouverne la BASCULE automatique, ou l'oubli d'un
     echec est une boucle.
     Sans lui : sibnet echoue -> on bascule sur sendvid, mais sibnet n'a ete
     inscrit nulle part -> sendvid echoue -> sibnet est de nouveau candidat -> on
     y retourne -> il echoue -> et le filet de securite renvoie sur megaplay, tete
     de PREFERRED_FALLBACK_ORDER. C'est le « il essaie sibnet, puis sendvid, puis
     revient sur sibnet, puis revient au premier lecteur » signale le 29/08/2026.
     Remis a zero au changement d'episode : un lecteur mort sur l'episode 3 n'a
     aucune raison d'etre condamne sur le 4. */
  const triedFailedRef = useRef(new Set());

  /* Bornes de la reprise sur retour de reseau (l'effet `reprendre`, plus bas).
     Posees ICI, aux cotes de `triedFailedRef`, parce que l'effet de remise a
     zero au changement d'episode les touche bien avant que `reprendre` existe. */
  const dernierEssaiRef = useRef(0);
  const reprisesAutoRef = useRef(0);

  /* De quel lecteur on vient, et si on l'a quitte de son plein gre. Lus par
     l'effet d'annonce de la bascule (plus bas) ; poses ici parce que
     `handleServerChange` les touche avant d'y arriver. */
  const serveurPrecedentRef = useRef(null);
  const basculeVoulueRef = useRef(false);

  /* « Le lecteur suivant », calcule a UN SEUL endroit.
     Trois appelants en ont besoin et doivent tomber sur le MEME : la bascule
     (markFailed), le filet de securite plus bas, et le prechauffage sur doute
     — sans quoi on prepare un lecteur et on en ouvre un autre, ce qui rend le
     prechauffage inutile. `apres` permet de demander « le suivant en comptant
     celui-ci comme perdu » sans rien ecrire dans les memoires d'echec. */
  const pickNextServer = useCallback((id, { apres = [] } = {}) => {
    const { getServersByLang } = require("@/lib/servers");
    const { serverPerfRankFrozen } = require("@/lib/watch/serverPerf");
    const failedDef = SERVERS.find((s) => s.id === id);
    const failedLang = failedDef?.lang;

    /* L'instantane de disponibilite (12/12/2026) : un lecteur connu ABSENT
       sur cet episode n'est pas un candidat, et un lecteur connu PRESENT passe
       devant un inconnu. Sans ca, Firefly Wedding ep. 10 rebondissait de
       frembed a Voir-Anime Vidmoly puis a anizone — trois absents que
       l'instantane nommait — avant d'arriver sur Ansembed. Une sonde qui a
       depuis confirme un « absent » l'emporte : elle est plus recente. */
    const [ani, ep, sub] = episodeCourantRef.current || [];
    const d = ani && ep ? dispoConnue(ani, ep, sub) : null;
    const confirmes = new Set([...confirmedServersRef.current, ...presents(d)]);
    const absents = (d?.absent || []).filter((x) => !confirmes.has(x));
    /* Rate a la LECTURE il y a peu, sur cet appareil : en dernier, pas exclu
       (l'etape 3 le reprend s'il ne reste que lui). */
    const rates = ani && ep ? echecsRecents(ani, ep) : [];

    const failedSet = new Set([
      ...failedServersRef.current.keys(),
      ...triedFailedRef.current,
      ...absents,
      ...rates,
      ...apres,
      // Ce navigateur ne sait pas les lire : y basculer ne ferait qu'un echec de plus.
      ...SERVERS.filter((s) => !lisibleIci(s)).map((s) => s.id),
      id,
    ]);

    // Le classement des chips, tel quel : chaque groupe est deja trie du plus
    // rapide au plus lent par serverPerfRankFrozen (mesures reelles, `speed`
    // a defaut). On ne reordonne rien ici — on lit.
    const groups = getServersByLang(serverPerfRankFrozen);
    const libre = (s) => s && s.id !== id && !failedSet.has(s.id) && !estInterdit(s.id);

    // 1. MEME LANGUE, le plus rapide d'abord. Une personne qui a choisi un
    //    doublage francais veut un autre doublage francais, pas les
    //    sous-titres d'un lecteur VO — d'ou la priorite stricte, conservee.
    // 2. Langue epuisee : le classement de langues de l'utilisateur (2 puis
    //    3) avant toute heuristique. Sans ca, perdre le dernier lecteur VF
    //    renvoyait ailleurs meme quand la personne avait classe le VOSTFR
    //    juste apres la VF.
    // Les deux etapes passent d'abord parmi les lecteurs CONFIRMES, puis
    // parmi tous : on ne rouvre un inconnu que s'il n'y a plus de confirme.
    const parmi = (seuls) => {
      let n = (groups[failedLang] || []).find(
        (s) => libre(s) && (!seuls || seuls.has(s.id)),
      )?.id;
      if (!n && langOrderRef.current) {
        n = pickServerForLangs(langOrderRef.current, {
          failed: failedSet,
          sansInterdits: true,
          confirmed: seuls || undefined,
          deprioriser: sansVfRef.current,
        });
      }
      // Sans classement de langues : un confirme d'une autre langue, dans
      // l'ordre du selecteur, plutot qu'un inconnu de la meme.
      if (!n && seuls && !langOrderRef.current) {
        n = [...groups.multi, ...groups.vo, ...groups.vf].find(
          (s) => libre(s) && seuls.has(s.id),
        )?.id;
      }
      return n;
    };
    let next = (confirmes.size ? parmi(confirmes) : null) || parmi(null);

    // 3. Filet : n'importe quel lecteur libre, toujours dans l'ordre affiche
    //    (multi, puis vo, puis vf — l'ordre du selecteur).
    if (!next) {
      const tous = [...groups.multi, ...groups.vo, ...groups.vf];
      rates.forEach((x) => {
        if (x !== id && !apres.includes(x) && !absents.includes(x) && !triedFailedRef.current.has(x)) failedSet.delete(x);
      });
      next = tous.find(libre)?.id;
      /* 4. Dernier recours : un lecteur interdit dans les parametres (27/12/2026, Luc). */
      next ||= pickServerForLangs(langOrderRef.current, { failed: failedSet, deprioriser: sansVfRef.current });
    }
    return next || null;
  }, []);

  const markFailed = useCallback((id, reason, { hostDown = false } = {}) => {
    /* Un echec PASSAGER n'efface pas une confirmation deja acquise.
     *
     * C'est le « le lecteur sibnet s'affiche puis disparait » signale le
     * 17/08/2026 : l'instantane de disponibilite (ou une sonde precedente) avait
     * confirme `animesama-sibnet`, le chip etait peint — puis un unique 503 sur
     * une resolution froide (sibnet met ~2 a 5 s depuis Vercel) le retirait de
     * l'ecran. On effacait donc une CONNAISSANCE avec une NON-connaissance : un
     * 503 dit « je n'ai pas pu savoir », pas « ce lecteur n'existe pas ».
     *
     * Seule une absence PROUVEE (le 204/404 de la route, « Source not found »)
     * a le droit de retirer un chip confirme. Le reste — 5xx, reseau, timeout,
     * erreur de lecture — laisse le chip en place : au pire l'utilisateur clique
     * dessus et la resolution repart (souvent chaude, donc immediate), ce qui
     * est infiniment moins deroutant qu'un lecteur qui s'evapore sous le curseur.
     *
     * Le repli automatique ci-dessous, lui, n'est PAS conditionne : si c'est le
     * serveur ACTIF qui vient d'echouer, on bascule quand meme — ne pas cacher
     * le chip et laisser tourner un lecteur mort seraient deux erreurs, pas une.
     */
    // Toujours, meme quand le chip reste peint : c'est la memoire de la bascule.
    triedFailedRef.current.add(id);

    /* `hostDown` rejoint l'absence prouvee du cote des VERDICTS : ce ne sont
       pas les memes faits, mais ils ont la meme valeur ici. « Cet episode n'a
       pas de source » et « cet hote nous refuse tout » sont deux connaissances ;
       un 503 isole, lui, reste une non-connaissance et laisse le chip peint. */
    const provenAbsence = reason === ABSENCE_PROUVEE;
    if (provenAbsence || hostDown || !confirmedServersRef.current.has(id)) {
      setFailedServers((prev) => {
        if (prev.get(id) === reason) return prev;
        const next = new Map(prev);
        next.set(id, reason);
        return next;
      });
    }

    // Auto-fallback: if the active server is the one that failed, switch to the
    // next working server (prefer same language). Don't write to localStorage —
    // we want to remember the user's intentional choice.
    setActiveServer((current) => {
      if (current !== id) return current;
      const suivant = pickNextServer(id) || current;
      diag("bascule", { server: id, reason, hostDown, vers: suivant });
      flushDiag("bascule");
      return suivant;
    });
    diag("echec", { server: id, reason, hostDown });
  }, [pickNextServer]);

  /* Le lecteur doute : on prepare le SUIVANT pendant qu'il finit ses essais.
     Rien n'est interrompu — si le lecteur en cours repart, ce prechauffage est
     perdu et ce n'est pas grave ; s'il meurt, la bascule est deja prete et ne
     coute plus l'aller-retour de resolution ni l'extraction a froid.
     Le suivant est choisi par `pickNextServer`, le MEME que la bascule : sans
     ca, on chaufferait un lecteur et on en ouvrirait un autre.
     Une seule fois par (lecteur, episode) : le doute peut etre emis plusieurs
     fois, le travail ne doit l'etre qu'une. */
  const dejaPrechauffeRef = useRef(new Set());
  /* La premiere image est arrivee : c'est le signal qui libere la rafale de
     sondes (cf. l'effet des sondes de fond). Un ref, pas un state : personne
     n'a besoin d'un rendu pour ca. */
  const premiereImageRef = useRef(false);
  const prewarmNext = useCallback(
    async (from) => {
      if (!info?.id || !epiNumber) return;
      const next = pickNextServer(from);
      if (!next) return;
      const marque = `${epiNumber}:${next}`;
      if (dejaPrechauffeRef.current.has(marque)) return;
      dejaPrechauffeRef.current.add(marque);
      const sub = dub ? "dub" : "sub";
      const episode = parseInt(epiNumber);
      // Les sondes de fond ont peut-etre deja resolu ce lecteur : on lit leur
      // resultat avant d'en redemander un.
      let data = getPrefetchedSource(sourceKey(info.id, episode, next, sub));
      if (!data) {
        data = await resolveSource(
          {
            aniId: info.id,
            episode,
            server: next,
            sub,
            title: info?.title?.romaji || info?.title?.english,
            mediaMeta: { idMal: info?.idMal ?? null },
          },
          { priority: "high" },
        );
      }
      if (!data) return;
      warmClientExtract(data, getResumeTime(info.id, epiNumber));
      preconnectOrigin(
        playbackUrl(data?.streams?.[0] || data?.sources?.[0], data?.referer),
      );
      /* `viaProxy` : un flux proxifie ne se lit QUE par le Worker, donc le
         chauffer ailleurs ne sert a rien. On tire 256 Ko par le Worker, ce
         qu'on refuse sur la page info (visiteur qui ne regardera peut-etre
         jamais) mais qui se justifie ici : la personne regarde deja, et c'est
         le prix d'une bascule instantanee. */
      void warmStream(data, undefined, {
        viaProxy: true,
        // Le suivant reprendra au point sauvegarde : c'est ce segment qu'on chauffe.
        at: info?.id ? getResumeTime(info.id, epiNumber) : 0,
      });
    },
    [info?.id, info?.idMal, info?.title, epiNumber, dub, pickNextServer],
  );

  /* L'episode SUIVANT, prepare jusqu'au flux.
     La source etait deja resolue cinq secondes apres le demarrage, mais c'est
     le poste le moins cher : ce qui coute, c'est l'extraction de l'embed puis
     le manifeste (2 a 4 s). On ne pouvait pas les faire plus tot pour autant —
     le jeton du master est lie a l'IP et a l'instant. Le bon moment est celui
     ou le « suivant » apparait (debut de l'ED, ou la fin de l'episode) : le
     jeton est frais au moment du saut, et surtout ca marche aussi pour
     l'ENCHAINEMENT AUTOMATIQUE, qui ne survole jamais rien. */
  /* La chaine de la fiche (lib/watch/lanceLecture), avec le lecteur qui joue en
     tete : s'il est mort sur cet episode, un autre de la meme langue est pret a
     sa place (19/12/2026). Survoler la liste ou le bouton « suivant » passe par
     lib/watch/watchInstant, la meme chaine. */
  const aPreparerRef = useRef(null);
  const prepareEpisode = useCallback(
    (numero, ailleurs) => {
      const episode = parseInt(numero);
      if (!info?.id || !Number.isFinite(episode)) return;
      /* Saison reunie : le suivant est dans une autre fiche, dont on n'a pas l'info. */
      if (ailleurs && ailleurs !== info.id) {
        const sub = dub ? "dub" : "sub";
        void chargeDispo(ailleurs, episode, sub);
        void resolveSource(
          { aniId: ailleurs, episode, server: activeServer, sub, mediaMeta: { idMal: info?.idMal ?? null } },
          { priority: "low" },
        ).then((data) => data && warmClientExtract(data, getResumeTime(ailleurs, episode)));
        return;
      }
      aPreparerRef.current = episode;
      const sub = dub ? "dub" : "sub";
      // L'instantane de l'episode suivant : au changement d'episode, le choix
      // du lecteur et les chips le trouveront deja en main.
      void chargeDispo(info.id, episode, sub);
      if (!dub && !navigator.connection?.saveData) return void lanceLecture(info, episode, { premier: activeServer });
      void resolveSource(
        { aniId: info.id, episode, server: activeServer, sub, mediaMeta: { idMal: info?.idMal ?? null } },
        { priority: "low" },
      ).then((data) => data && warmClientExtract(data, getResumeTime(info.id, episode)));
    },
    [info, dub, activeServer],
  );
  /* Un survol abandonne a pris la place de la video du suivant : on la remonte
     (ses fichiers sont encore en memoire). */
  useEffect(() => {
    aPreparerRef.current = null;
    const refait = () => aPreparerRef.current && prepareEpisode(aPreparerRef.current);
    window.addEventListener("aniscroll:chauffe-lachee", refait);
    return () => window.removeEventListener("aniscroll:chauffe-lachee", refait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aniId, epiNumber, activeServer]);

  /* Souris posee sur un autre lecteur : son adresse et ses manifestes. Pas de
     seconde video. Cinq par episode au plus : `/source` ne part que pour un
     lecteur dont on n'a pas encore l'adresse. */
  const lecteursPreparesRef = useRef(new Set());
  const prepareLecteur = useCallback(
    async (serverId) => {
      const cle = `${epiNumber}:${serverId}`;
      const faits = lecteursPreparesRef.current;
      if (!info?.id || !epiNumber || serverId === activeServerRef.current || faits.has(cle)) return;
      if ([...faits].filter((c) => c.startsWith(`${epiNumber}:`)).length >= 5) return;
      faits.add(cle);
      preconnecteLecteur(serverId);
      const data = await resolveSource(
        { aniId: info.id, episode: parseInt(epiNumber), server: serverId, sub: dub ? "dub" : "sub", mediaMeta: { idMal: info?.idMal ?? null } },
        { priority: "low" },
      );
      if (!data) return;
      warmClientExtract(data, getResumeTime(info.id, epiNumber));
      // Par le Worker (megaplay), rien avant le clic.
      if ((data.streams?.[0] || data.sources?.[0])?.directUrl) prechargeFluxActif(data);
    },
    [info?.id, info?.idMal, epiNumber, dub],
  );

  /* REJOINDRE LA CHAINE (19/12/2026). Clic avant la fin de la preparation : la
     page ouvre le premier candidat pendant que la chaine en prouve peut-etre un
     autre. Tant qu'aucune image n'est la, on suit celui qu'elle a prouve, une
     seule fois, dans la meme langue, et jamais contre un choix de la personne.
     La premiere image arrete tout : plus de repli a chauffer. */
  const imageVueRef = useRef("");
  const suiviRef = useRef("");
  useEffect(() => {
    if (aniId) declareLecteur(aniId, activeServer);
  }, [aniId, activeServer]);
  useEffect(() => {
    if (!serverResolved || !aniId || !epiNumber) return;
    const ep = parseInt(epiNumber);
    const cle = `${aniId}:${ep}`;
    const suis = () => {
      const s = lecteurProuve(aniId, ep);
      const cur = activeServerRef.current;
      if (!s || s === cur || imageVueRef.current === cle || suiviRef.current === cle) return;
      if (new URLSearchParams(window.location.search).get("server") || getAnimeServer(aniId)) return;
      const [a, b] = [getServer(s), getServer(cur)];
      if (!a || (a.lang !== b?.lang && a.lang !== "multi") || triedFailedRef.current.has(s)) return;
      suiviRef.current = cle;
      basculeVoulueRef.current = true; // choisi, pas subi : aucun message
      diag("suit-chaine", { server: cur, vers: s });
      setActiveServer(s);
    };
    suis();
    return surPreuve(suis);
  }, [serverResolved, aniId, epiNumber]);
  useEffect(() => () => void (aniId && arreteLecture(Number(aniId))), [aniId]);

  // Load the user's saved preferred server after hydration.
  // Done in useEffect (not lazy useState) to avoid SSR/CSR mismatch.
  // We also patch the URL so the slug reflects the actual server in use,
  // not the static "megaplay" the route was initialised with. Otherwise
  // Load the user's saved server preference. The URL no longer carries the
  // server id (used to be in the path between {aniId} and the slug); the
  // canonical URL is now /en/anime/watch/{aniId}/{slug}. localStorage is
  // the only source of truth for the default server — old shared links
  // get migrated to the slug-only form by the canonicalization effect
  // below.
  // The user's saved server preference. We DON'T apply it blindly anymore:
  // doing so pointed `activeServer` at a server this particular anime doesn't
  // offer, so the source fetch failed and the player showed nothing. Instead
  // we remember the preference and only switch to it once it's confirmed
  // available for THIS anime (see the effect below). `appliedPrefRef` ensures
  // we only honour the saved preference once per mount — after that the user's
  // in-session clicks win.
  const preferredServerRef = useRef(null);
  const appliedPrefRef = useRef(false);
  useEffect(() => {
    // Priorite, du plus precis au plus general :
    //   1. le lecteur retenu POUR CET ANIME (un clic dans le selecteur pendant
    //      un episode le pose — cf. lib/prefs/animeServerPref.ts) ;
    //   2. l'ordre de preference des langues, puis celui des lecteurs
    //      (lib/prefs/lecteursPref), interdits en dernier recours.
    // Le premier est applique d'emblee, et si l'anime ne l'offre pas, le filet
    // de securite plus bas retombe sur un serveur confirme.
    // Choisie sur la fiche, la langue de cet anime ecarte ceux de l'autre
    // (animeLangPref). Via getAnimeServer (et non localStorage brut) : il ecarte
    // un lecteur interdit, et purge un lecteur retire.
    //   0. un `?server=<id>` dans l'URL — lien de verification (page de
    //      controle des timings OP/ED) : il impose le lecteur pour CE
    //      chargement seulement, sans rien epingler, comme un essai de megaplay.
    const serveurUrl = new URLSearchParams(window.location.search).get("server");
    const impose = serveurUrl && getServer(serveurUrl) ? serveurUrl : null;
    if (impose) triedFailedRef.current.delete(impose);
    const pref = impose || getAnimeServer(aniId) || null;
    preferredServerRef.current = pref;

    /* Ce que la page info a PROUVE mort pendant que la personne lisait la
       fiche. Sans ca on rouvrait l'hote qu'elle venait d'ecarter, on le
       regardait echouer, et on basculait — le trajet exact signale le
       20/09/2026 (frembed demarre, echoue, vidmoly prend le relais). Inscrit
       dans les deux memoires : `triedFailedRef` gouverne la bascule,
       `failedServers` l'affichage du chip. */
    // La liste frembed, si on ne l'a pas encore (arrivee directe). Elle arrive
    // trop tard pour CE choix-ci, jamais pour les suivants — et elle tient dans
    // le stockage local une demi-journee.
    chargeFrembedCatalog();
    // Meme chose pour le verdict de doublage : sur une serie que MyDubList ne
    // donne pas doublee en francais, ouvrir un lecteur VF coute une dizaine de
    // secondes d'« absent » enchaines.
    chargeDubCatalog();
    /* RETROGRADER, pas exclure : les lecteurs VF restent dans l'ordre, ils
       passent seulement derriere. Les sondes de fond les atteignent donc quand
       meme, et le chip s'allume si une VF existe malgre tout — ~2 % des cas,
       MyDubList recensant les doublages officiels quand anime-sama heberge
       parfois autre chose. */
    const sansVf = getAnimeLang(aniId) === "vf" || vfPossible(info?.idMal) ? null : ["vf"];
    sansVfRef.current = sansVf;
    /* Le lecteur IMPOSE par l'URL n'herite pas d'un echec de la page info :
       ce verdict le remettait dans les deux memoires juste apres qu'on l'en
       avait retire, et le filet de securite basculait avant meme la lecture.
       S'il est vraiment mort, il echouera ICI, et la bascule normale jouera. */
    const recales = getPlannedFailures(aniId).filter((id) => id !== impose);
    /* L'instantane de disponibilite de l'episode, s'il est deja en main (rendu
       serveur, ou intention sur le lien) : un lecteur connu absent n'est pas
       ouvert, meme retenu ou epingle ; un lecteur connu present est prefere au
       choix par langues. Inconnu = permis, comme avant. */
    const dispoEp = epiNumber ? dispoConnue(aniId, epiNumber, dub ? "dub" : "sub") : null;
    const absentsEp = new Set(dispoEp?.absent || []);
    const okEp = new Set(presents(dispoEp));
    /* Un lecteur qui vient de rater a la lecture ici n'est pas rouvert
       d'office ; un clic, ou `?server=`, l'ouvre toujours. */
    const rates = new Set(epiNumber ? echecsRecents(aniId, epiNumber) : []);
    const ouvrable = (id) => !!id && !absentsEp.has(id) && !rates.has(id) && !estInterdit(id) && lisibleIci(getServer(id) || {});
    const prefUtile = pref && (pref === impose || ouvrable(pref)) ? pref : null;
    // Hors catalogue frembed : on ne le propose pas, ni ici ni a la bascule.
    if (!frembedPossible(aniId)) {
      SERVERS.filter((s) => /^frembed/.test(s.id)).forEach((s) =>
        triedFailedRef.current.add(s.id),
      );
    }
    diag("choix", {
      impose,
      pref,
      recales,
      dispo: dispoEp,
      frembedPossible: frembedPossible(aniId),
      ep: epiNumber,
    });
    if (recales.length) {
      recales.forEach((id) => triedFailedRef.current.add(id));
      setFailedServers((prev) => {
        const next = new Map(prev);
        for (const id of recales) {
          if (!next.has(id)) next.set(id, "Verifie sans succes avant lecture");
        }
        return next;
      });
    }

    // Classement des langues. Absent = l'utilisateur n'a jamais repondu : on
    // ouvre la popup (une seule fois, elle n'a pas de sortie « sans reponse »)
    // et on ne touche a rien pour CE chargement.
    const langOrder = getEffectiveLangOrder(aniId);
    langOrderRef.current = langOrder;
    if (!getLangOrder()) setLangInconnue(true);
    // Un serveur explicitement epingle (Reglages > lecteur par defaut) reste
    // prioritaire sur le classement de langues : c'est un choix plus precis.
    // Sinon on demarre sur le plus rapide de la langue n°1 — la sonde corrigera
    // si cet anime ne l'offre pas (effet « filet de securite » plus bas).
    /* Un lecteur que la page info a PROUVE jouable passe avant l'aveugle : elle
       a fait, pendant que la personne lisait la fiche, exactement le test que
       cette page ferait en ouvrant le lecteur. Il ne passe pas avant un choix
       EXPLICITE (epinglage), qui reste la volonte de l'utilisateur. */
    /* Prepare pour un autre episode, il peut etre dans la langue qu'on n'a pas choisie. */
    const prepare = contreSaLangue(aniId, getPlannedServer(aniId), dispoEp?.carte ? [...okEp] : null) ? "" : getPlannedServer(aniId);
    const verifie = isPlannedVerified(aniId) && ouvrable(prepare) ? prepare : "";
    /* A defaut de preuve fraiche, le souvenir : le lecteur qui a REELLEMENT
       rendu une image pour cette serie la derniere fois (animeHostMemory).
       Sur les series ou le mieux classe n'existe pas — frembed absent, le cas
       le plus courant — c'est ce qui evite de rejouer la meme bascule ratee a
       chaque ouverture. Il ne passe ni devant un choix explicite, ni devant une
       verification faite il y a dix secondes. */
    const souvenir =
      recales.includes(getAnimeHost(aniId)) || !ouvrable(getAnimeHost(aniId)) ? "" : getAnimeHost(aniId);
    if (!prefUtile && verifie) {
      setActiveServer(verifie);
    } else if (!prefUtile && souvenir) {
      setActiveServer(souvenir);
    } else if (!prefUtile && langOrder) {
      // La page info a peut-etre deja mise sur un hote pour cette serie — et
      // elle a pu affiner son choix avec l'instantane de disponibilite, ce
      // qu'on ne peut pas se permettre ici (ce serait un aller-retour reseau
      // DEVANT le premier chargement). Suivre son pari aligne les deux pages :
      // la source prechauffee est alors lue telle quelle, sans rien redemander.
      // Absent (arrivee directe, lien partage), on choisit a l'aveugle.
      // `failed` porte ici les lecteurs qu'on sait hors jeu : ceux que la page
      // info a prouves morts, et frembed quand son catalogue ne contient pas
      // cette serie. Sans ca on ouvrait le plus rapide sur le papier pour le
      // voir echouer aussitot.
      const exclus = new Set([...triedFailedRef.current, ...absentsEp, ...rates]);
      const guess =
        (ouvrable(prepare) ? prepare : "") ||
        (okEp.size
          ? pickServerForLangs(langOrder, { failed: exclus, confirmed: okEp, deprioriser: sansVf })
          : null) ||
        pickServerForLangs(langOrder, {
          failed: exclus,
          deprioriser: sansVf,
        });
      if (guess) setActiveServer(guess);
    } else if (!prefUtile && okEp.size && (!okEp.has(DEFAULT_SERVER_ID) || !ouvrable(DEFAULT_SERVER_ID))) {
      /* Aucun ordre de langues, et la carte ne connait pas le lecteur par defaut
         ici : un de ceux qu'elle connait, plutot que 1 a 3 s a attendre un refus. */
      const prevu = prepare;
      const s =
        (ouvrable(prevu) && okEp.has(prevu) && prevu) ||
        pickServerForLangs(null, { failed: new Set([...triedFailedRef.current, ...absentsEp, ...rates]), confirmed: okEp });
      if (s) setActiveServer(s);
    }
    // Select the user's server UP FRONT so it's the one loaded in priority — not
    // megaplay-then-switch. If the anime doesn't actually offer this server the
    // fetch fails and the safety-net effect below falls back to a confirmed one,
    // which is exactly the "sauf s'il n'a pas l'anime" behaviour we want. With
    // no saved preference we keep the megaplay default.
    // …sauf s'il vient d'etre prouve mort pour cet episode : on laisse alors le
    // filet de securite choisir, plutot que d'ouvrir un lecteur qu'on sait KO.
    if (prefUtile && (prefUtile === impose || !recales.includes(prefUtile))) {
      appliedPrefRef.current = true;
      setActiveServer(pref);
    }

    /* Et on retient l'ordre que la regle vient de produire, pour que le
       PROCHAIN chargement puisse tirer /api/v2/source avant le bundle (cf.
       lib/watch/earlyPick.ts). On rappelle `pickServerForLangs` en lui
       interdisant ce qu'il vient de rendre : c'est la regle elle-meme qui
       enumere, on ne la reimplemente pas.
       Sans `failed` : cette liste vaut pour TOUTES les series, alors que les
       echecs sont propres a celle-ci et a cet episode. Le filtre qui depend de
       la serie — frembed hors catalogue — est applique a la relecture. */
    /* Rien a memoriser quand la VF vient d'etre retrogradee POUR CETTE SERIE :
       `earlyPick` est une memoire globale, relue par le script du `<head>` sur
       n'importe quel anime. Ce script connait l'id AniList de la page, jamais
       son `idMal` — il ne peut donc pas rejuger le doublage, et un ordre calcule
       ici pour une serie sans VF serait rejoue tel quel sur une serie qui en a
       une. On prefere ne rien ecrire : le chargement suivant retombe sur le
       comportement d'avant, qui est correct, simplement moins rapide. */
    // Ni quand la langue a ete choisie pour cet anime : l'ordre n'est pas le general.
    if (langOrder && !sansVf && !getAnimeLang(aniId)) {
      const ordre = [];
      /* L'ordre COMPLET, plus seulement les quatre premiers (12/12/2026) : le
         script du <head> y cherche le premier lecteur que l'instantane donne
         present, souvent au-dela du quatrieme (les -vo apres les VF). */
      for (let i = 0; i < SERVERS.length; i++) {
        const s = pickServerForLangs(langOrder, { failed: new Set(ordre), sansInterdits: true });
        if (!s) break;
        ordre.push(s);
      }
      memoriseChoix(ordre);
    }
    setServerResolved(true);
    // Cle sur l'anime : une navigation SPA vers une AUTRE serie doit relire son
    // exception a elle. Changer d'EPISODE ne rejoue rien (aniId ne bouge pas).
  }, [aniId]);

  // Apply the saved preference only when it's actually available for this
  // anime (i.e. it has been confirmed by the probes). Until then we stay on
  // the safe default. If the preferred server never confirms (this anime
  // doesn't have it), we simply never switch to it — no dead player.
  useEffect(() => {
    if (appliedPrefRef.current) return;
    const pref = preferredServerRef.current;
    if (!pref || pref === activeServer) return;
    if (confirmedServers.has(pref)) {
      appliedPrefRef.current = true;
      setActiveServer(pref);
    }
  }, [confirmedServers, activeServer]);

  /* L'ordre des langues vient d'etre connu : le meilleur lecteur de cet ordre, tout de suite. */
  const suisLangues = (order) => {
    langOrderRef.current = order;
    setLangInconnue(false);
    setLangModalOpen(false);
    if (preferredServerRef.current) return; // serveur epingle : il gagne
    const langue = (id) => getServer(id)?.lang;
    const best =
      pickServerForLangs(order, { confirmed: confirmedServers, failed: failedServers, deprioriser: sansVfRef.current }) ||
      pickServerForLangs(order, { failed: failedServers, deprioriser: sansVfRef.current });
    // Des copies confirmees, mais aucune dans la langue n°1 : elle n'est peut-etre pas encore sondee.
    const vise = pickServerForLangs(order, { failed: failedServers, deprioriser: sansVfRef.current });
    const choix = best && vise && langue(best) !== langue(vise) ? vise : best;
    if (choix && langue(choix) !== langue(activeServer)) setActiveServer(choix);
  };
  const suisLanguesRef = useRef(suisLangues);
  suisLanguesRef.current = suisLangues;
  /* TELEPHONE NEUF, COMPTE DEJA REGLE (26/12/2026, Luc) : l'ordre arrive avec le compte, quelques
     secondes apres la page. On ne pose la question que si le compte n'en a pas. */
  useEffect(() => {
    if (!langInconnue || etatSession === "loading") return;
    let t = 0;
    const lis = () => {
      const order = getLangOrder();
      if (order) suisLanguesRef.current(order);
      return !!order;
    };
    const demande = () => {
      if (!lis()) setLangModalOpen(true);
    };
    if (etatSession !== "authenticated" || window.__aniscrollCloudPulled) return void demande();
    t = window.setTimeout(demande, 12_000);
    window.addEventListener("aniscroll:languesRecues", lis);
    window.addEventListener("aniscroll:cloudPullDone", demande);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("aniscroll:languesRecues", lis);
      window.removeEventListener("aniscroll:cloudPullDone", demande);
    };
  }, [langInconnue, etatSession]);

  // Safety net: if the active server ends up confirmed-failed (and is NOT in
  // the confirmed set), jump to the first confirmed server so the user is
  // never left staring at an empty player. Runs whenever the probe verdicts
  // change.
  useEffect(() => {
    if (confirmedServers.has(activeServer)) return;
    if (!failedServers.has(activeServer)) return; // still pending — wait
    // Pick the best confirmed server, honouring the preferred fallback order.
    // Quand l'utilisateur a classe les langues, c'est SON ordre qui decide
    // (langue 1 confirmee d'abord, puis 2, puis 3), le classement statique ne
    // servant que de repli.
    /* `failedServers` ne suffit pas ici non plus : un lecteur confirme qui a
       echoue passagerement n'y figure pas, et les deux replis ci-dessous ne
       regardaient QUE `confirmedServers` — d'ou le retour sur megaplay, tete de
       PREFERRED_FALLBACK_ORDER, apres l'aller-retour sibnet/sendvid. On unit
       donc les deux memoires, ici comme dans la bascule. */
    const dejaRates = new Set([
      ...failedServers.keys(),
      ...triedFailedRef.current,
    ]);
    const firstConfirmed =
      (langOrderRef.current &&
        pickServerForLangs(langOrderRef.current, {
          confirmed: confirmedServers,
          failed: dejaRates,
          deprioriser: sansVfRef.current,
        })) ||
      /* `PREFERRED_FALLBACK_ORDER` etait lu ICI alors qu'il n'existe plus
         (retire avec la liste ecrite a la main, cf. le commentaire de
         `pickNextServer`) : sans classement de langues, cette ligne levait une
         ReferenceError dans un effet, donc emportait la page de lecture. Le
         meme choix que la bascule le remplace. */
      pickNextServer(activeServer, { apres: [...dejaRates] }) ||
      [...confirmedServers].find((id) => !dejaRates.has(id));
    /* Rien de neuf a proposer : on RESTE. Repartir sur un lecteur deja rate
       etait precisement le tourniquet — mieux vaut un lecteur arrete, dont
       l'erreur est lisible, qu'une ronde qui donne l'illusion d'essayer. */
    if (firstConfirmed && firstConfirmed !== activeServer) {
      diag("bascule-filet", {
        server: activeServer,
        raison: failedServers.get(activeServer),
        vers: firstConfirmed,
      });
      flushDiag("bascule-filet");
      setActiveServer(firstConfirmed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmedServers, failedServers, activeServer]);

  const router = useRouter();

  // ── Watch 2gether ──
  // A room is active when the URL carries ?party={roomId}. The hook is a no-op
  // (returns null) when absent, so the page behaves identically without one.
  const partyRoomId = router.query.party ? String(router.query.party) : null;
  // AniList session: the user id lives in `id` (from profile()) OR `sub` (from
  // the userinfo request) depending on the auth path — fall back across both so
  // a signed-in user is never mistaken for a guest.
  const sessionUserId = sessions?.user?.id ?? sessions?.user?.sub;
  const myUserId = sessionUserId != null ? String(sessionUserId) : null;

  // Panel is closable; a floating pill restores it. Reset to visible whenever a
  // new party is entered.
  const [partyPanelHidden, setPartyPanelHidden] = useState(false);
  // The right-hand panel is shown when in a party OR when the user opened the
  // lobby (Create / Join) via the "Watch together" button.
  const [partyUIOpen, setPartyUIOpen] = useState(false);

  // When we leave or are removed, strip ?party from the URL (and toast why).
  // We KEEP the panel open so it falls back to the lobby (create / join a room)
  // — the removed person should be able to start or rejoin another party.
  const stripParty = useCallback(() => {
    setPartyUIOpen(true);
    setPartyPanelHidden(false);
    // Build from the live location (not router.pathname/query): on this i18n
    // catch-all route those can drop the `info`/`num` segments and rewrite the
    // URL as /anime/watch/undefined/…?num=undefined, crashing the page.
    const params = new URLSearchParams(window.location.search);
    params.delete("party");
    const qs = params.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    router.replace(url, undefined, { shallow: true });
  }, [router]);

  const handleSelfRemoved = useCallback(
    (reason) => {
      if (reason === "kick") notify.error(t("party.toastKicked"));
      else if (reason === "ban") notify.error(t("party.toastBanned"));
      stripParty();
    },
    [stripParty, t]
  );

  const handleJoinRejected = useCallback(
    (reason) => {
      if (reason === "banned") notify.error(t("party.toastBanned"));
      else if (reason === "inactive") notify.error(t("party.toastInactive"));
      else if (reason === "locked") notify.error(t("party.toastLocked"));
      else if (reason === "full") notify.error(t("party.toastFull"));
      else notify.error(t("party.toastNotFound"));
      stripParty();
    },
    [stripParty, t]
  );

  const party = useWatchParty(
    partyRoomId,
    { aniId: aniId, epiNumber: epiNumber, dub: !!dub, server: activeServer },
    myUserId,
    { onSelfRemoved: handleSelfRemoved, onJoinRejected: handleJoinRejected }
  );
  useEffect(() => {
    if (partyRoomId) {
      setPartyPanelHidden(false);
      setPartyUIOpen(true);
    }
  }, [partyRoomId]);

  // Release the player's fullscreen mode when we actually LEAVE the watch page.
  // This lives here, not in UniversalPlayer: the player is remounted on every
  // episode change, on a server fallback, and for a beat whenever the router's
  // episode number lands before the new stream data does (its key holds both) —
  // releasing on its unmount kicked the user out of fullscreen mid-navigation.
  // This page stays mounted across all of that (same route), so its unmount is
  // the only honest "the user is gone" signal.
  useEffect(() => () => setPlayerFullscreen(false), []);

  // Track the player's pixel height so (on large screens) the party panel can
  // match it exactly. Falls back to a max-height via CSS when unset.
  // NOTE: the ResizeObserver effect lives lower (after `theaterMode` is read
  // from context) to avoid a TDZ on its dependency.

  // Episode sync: when WE change episode while in a party, tell everyone. When
  // a peer changes episode, navigate to it (preserving ?party). We track the
  // last episode we broadcast/applied to avoid feedback loops.
  const lastBroadcastEpRef = useRef(null);
  const applyingRemoteEpRef = useRef(false);
  // Guard against redirect loops: remember the last target we navigated to
  // (aniId-ep-dub). The snapshot keeps arriving on every (re)connect, so without
  // this the state-driven redirect could fire again before `info` finishes
  // hydrating to the new anime and push the same route in a tight loop ("on
  // charge en boucle"). We only ever push a given target once.
  const lastNavTargetRef = useRef(null);
  // A joiner must FOLLOW the host, never drag the room to its own page. Until we
  // have aligned with the room snapshot at least once, suppress broadcasting our
  // episode — otherwise a member who joins by code instantly broadcasts the page
  // they happened to be on and teleports the HOST to it (the inverted redirect).
  // The host (room creator) is synced from the start; everyone else syncs once
  // the snapshot lands (see the snapshot redirect effect below).
  const syncedToRoomRef = useRef(false);

  // Broadcast our episode whenever it changes (and we didn't just apply a remote one).
  useEffect(() => {
    if (!party || epiNumber == null) return;
    // The room creator is authoritative immediately; joiners wait until synced.
    if (party.isHost) syncedToRoomRef.current = true;
    const key = `${aniId}-${epiNumber}-${dub ? "dub" : "sub"}`;
    if (lastBroadcastEpRef.current === key) return;
    lastBroadcastEpRef.current = key;
    if (applyingRemoteEpRef.current) {
      applyingRemoteEpRef.current = false;
      return; // this change came FROM a peer — don't echo it back
    }
    // Not yet aligned with the room → don't broadcast our incidental page.
    if (!syncedToRoomRef.current) return;
    party.broadcast("episode", {
      aniId: aniId,
      epiNumber: epiNumber,
      dub: !!dub,
      server: activeServer,
      position: 0,
    });
  }, [party, epiNumber, dub, aniId, activeServer]);

  // Apply remote episode changes by navigating, keeping ?party intact. Also
  // handles the initial snapshot so a peer who joined by CODE on a different
  // page (or different anime) is taken to whatever the room is watching.
  useEffect(() => {
    if (!party) return;
    const navTo = (targetAniId, targetEp, targetDub) => {
      // Never navigate on a missing/"undefined" target (a malformed snapshot) —
      // buildWatchUrl would produce /anime/watch/undefined/…?num=undefined.
      const bad = (v) => v == null || v === "" || v === "undefined";
      if (bad(targetAniId) || bad(targetEp)) return;
      const sameAnime = String(aniId) === String(targetAniId);
      const sameEp = sameAnime && String(epiNumber) === String(targetEp) && !!dub === !!targetDub;
      if (sameEp) return;
      const target = `${targetAniId}-${targetEp}-${targetDub ? "dub" : "sub"}`;
      if (lastNavTargetRef.current === target) return; // already navigating there
      lastNavTargetRef.current = target;
      applyingRemoteEpRef.current = true;
      router.push(buildWatchUrl(targetAniId, targetEp, targetDub, activeServer, party.roomId), undefined, {
        shallow: false,
      });
    };
    const unsub = party.onRemote((e) => {
      if (e.type === "episode" && e.payload) {
        navTo(e.payload.aniId || info?.id || aniId, e.payload.epiNumber, e.payload.dub);
      } else if (e.type === "server" && e.payload?.server) {
        // Apply the server directly (not via handleServerChange) so it doesn't
        // re-broadcast back to the room.
        if (e.payload.server !== activeServer) setActiveServer(e.payload.server);
      } else if (e.type === "snapshot" && e.payload?.snapshot) {
        const s = e.payload.snapshot;
        navTo(s.aniId, s.epiNumber, s.dub);
        // Align the server for late joiners ONLY — never for the host who just
        // seeded this snapshot (they're already on the right server). Applying
        // it to the host swapped `activeServer` to the snapshot's value, which
        // re-ran the stream fetch and reloaded the <video> from 0s — THAT was
        // the "creating a party rewinds to 0" bug (not the playback snapshot,
        // which is host-guarded). Also skip when we're already on the room's
        // anime+episode: a server realign there is a source reload we don't want
        // mid-watch. Genuine cross-server joiners still align via the `server`
        // event and the initial mismatch handled before playback settles.
        const selfIsHost = e.payload?.selfIsHost === true;
        const sameAnime = String(aniId) === String(s.aniId);
        const sameEp =
          sameAnime && String(epiNumber) === String(s.epiNumber) && !!dub === !!s.dub;
        if (!selfIsHost && !sameEp && s.server && s.server !== activeServer) {
          setActiveServer(s.server);
        }
      }
    });
    return unsub;
  }, [party, epiNumber, dub, info?.id, aniId, activeServer, router]);

  // Robust redirect: whenever the room snapshot says we're on the wrong anime
  // or episode (e.g. joined by code from a different page), navigate there.
  // State-driven (not event-driven) so it can't miss the transient snapshot.
  useEffect(() => {
    // `etat` suit nos propres annonces : `snapshot`, lui, date de l'entree dans le salon.
    const s = party?.snapshot ? party.etat() : null;
    // Guard against a malformed snapshot (aniId/epiNumber missing or the literal
    // string "undefined" from a room seeded before the page had its metadata) —
    // navigating on it produced /anime/watch/undefined/…?num=undefined, which
    // crashed the page (Array.map over a null episode). Stay put instead.
    const bad = (v) => v == null || v === "" || v === "undefined";
    if (!s || bad(s.aniId) || bad(s.epiNumber)) return;
    // Compare against the page's OWN SSR prop (`aniId`), not `info?.id` which
    // hydrates asynchronously: while it lags the new anime, sameAnime reads
    // false and we'd push the same route over and over (the load loop).
    const sameAnime = String(aniId) === String(s.aniId);
    const sameEp =
      sameAnime && String(epiNumber) === String(s.epiNumber) && !!dub === !!s.dub;
    if (sameEp) {
      // We're on the room's episode — we're aligned. From now on our own
      // deliberate episode changes may broadcast to the room.
      syncedToRoomRef.current = true;
      return;
    }
    const target = `${s.aniId}-${s.epiNumber}-${s.dub ? "dub" : "sub"}`;
    if (lastNavTargetRef.current === target) return; // already navigating there
    lastNavTargetRef.current = target;
    applyingRemoteEpRef.current = true;
    router.push(
      buildWatchUrl(s.aniId, s.epiNumber, s.dub, s.server || activeServer, party.roomId),
      undefined,
      { shallow: false }
    );
  }, [party?.snapshot, party?.roomId, epiNumber, dub, aniId, activeServer, router]);

  // Canonicalize the URL to /en/anime/watch/{aniId}/{slug}. Strips any
  // legacy /{server} segment (old links shared before we removed the
  // server from the URL) and writes the human-readable slug. The [...info]
  // route ignores extra path parts so old links keep working; this just
  // tidies them in-place.
  useEffect(() => {
    if (!info?.id) return;
    const title =
      info?.title?.english || info?.title?.romaji || info?.title?.userPreferred;
    if (!title) return;
    const slug = title
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
    if (!slug) return;
    const path = window.location.pathname;
    const parts = path.split("/").filter(Boolean);
    // Expected prefix: ["{locale}", "anime", "watch", "{aniId}"]
    if (parts.length < 4 || parts[2] !== "watch") return;
    // Preserve whatever locale prefix is currently in the URL (/en or /fr) so
    // we don't fight the I18nProvider's locale swap.
    const locale = parts[0] === "fr" ? "fr" : "en";
    const aniIdPart = parts[3];
    const desired = `/${locale}/anime/watch/${aniIdPart}/${slug}`;
    if (path !== desired) {
      const next = `${desired}${window.location.search}${window.location.hash}`;
      replaceUrlPreservingState(next);
    }
  }, [info?.id, info?.title?.english, info?.title?.romaji, info?.title?.userPreferred]);

  // ── Keep the visible ?id= in sync with the active server ─────
  // The `id` query param is purely cosmetic for the URL bar (real routing is
  // the path + ?num=). We show it as `{server}-{episode}` — the numeric AniList
  // id that used to sit in the middle (`megaplay-113415-1`) is useless noise, so
  // we drop it. And when the user switches players, the server segment updates
  // to the new server's name instead of staying pinned to whatever opened the
  // page. replaceState (not push) so it doesn't pollute history or reload.
  useEffect(() => {
    if (!activeServer || epiNumber == null) return;
    const params = new URLSearchParams(window.location.search);
    const desiredId = `${activeServer}-${epiNumber}`;
    if (params.get("id") === desiredId) return;
    params.set("id", desiredId);
    const next = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
    replaceUrlPreservingState(next);
  }, [activeServer, epiNumber]);

  // ── Free prefetch caches when leaving the watch page ─────────
  // The source / episode / info prefetch maps and the HLS segment buffer can
  // hold a lot of data (the source cache alone keeps every server's master
  // playlist + extracted stream; hls.js buffers up to tens of MB of video).
  // Once the user navigates away from this anime's watch page there's no reason
  // to keep any of it resident — drop every cached entry for this aniId on
  // unmount so memory doesn't accumulate across a browsing session. Vidstack
  // already tears down the hls.js instance (and its buffer) when the player
  // unmounts; this clears the prefetch maps that would otherwise linger.
  const resolvedAniIdRef = useRef(aniId || ssrInfo?.id || null);
  useEffect(() => {
    const id = aniId || ssrInfo?.id;
    if (id) resolvedAniIdRef.current = id;
  }, [aniId, ssrInfo?.id]);
  useEffect(() => {
    return () => {
      const id = resolvedAniIdRef.current;
      if (!id) return;
      try {
        clearPrefetchedSourcesFor(id);
        clearPrefetchedEpisodesFor(id);
        clearPrefetchedInfoFor(id);
      } catch {}
    };
  }, []);

  const {
    theaterMode,
    autoplay,
    setMarked,
    setPlayerState,
    setTrack,
    setSkipTimes,
    aspectRatio,
    setDataMedia,
    ratingModalState,
    setRatingModalState,
  } = useWatchProvider();

  // ── Persist into local Recently Watched immediately ──────────
  // Runs as soon as we know which anime + episode the user opened. We
  // don't wait for the episode list to come back from the API because
  // that fetch can fail (404 on source) and we still want the row in
  // history. We refine it later (image / nextId) once data arrives.
  /* Au changement de fiche, `info` est encore l'ancienne pendant un rendu alors que le numero
     est deja le nouveau : on inscrivait l'episode 4 de la suite sous une fiche d'un episode. */
  const infoPerimee = !!aniId && !!info?.id && String(info.id) !== String(aniId);
  useEffect(() => {
    if (!info?.id || infoPerimee) return;
    try {
      const raw = localStorage.getItem("artplayer_settings");
      const existing = raw ? JSON.parse(raw) : {};
      const entryKey = String(info.id);
      const prev = existing[entryKey] || {};
      existing[entryKey] = {
        ...prev,
        watchId: watchId || entryKey,
        aniId: info.id,
        aniTitle: info?.title?.romaji || info?.title?.english,
        title: `Episode ${epiNumber}`,
        // Never overwrite an existing episode thumbnail with the cover art.
        // The episode effect writes the real 16:9 thumbnail; this mount effect
        // only fills in the image when there is absolutely nothing yet.
        image: prev.image || null,
        // Portrait cover of the anime — used by the home Recently Watched
        // carousel which renders vertical cards (like Trending/Popular).
        cover:
          info?.coverImage?.extraLarge ||
          info?.coverImage?.large ||
          prev.cover ||
          null,
        episode: Number(epiNumber),
        provider,
        dub: !!dub,
        createdAt: new Date().toISOString(),
        /* La dernière ligne vraiment regardée, si cette ouverture n'atteint
           pas la minute (cf. rowBefore, lib/profile/history.ts). */
        before: rowBefore(prev, Number(epiNumber), (ep) => watchedEnough(getProgress(info.id, ep))),
      };
      localStorage.setItem("artplayer_settings", JSON.stringify(existing));
      touchHistory();
    } catch {}
  }, [info?.id, infoPerimee, epiNumber, dub, provider, watchId]);

  // Close a lingering rate popup whenever the anime changes. The rating state
  // lives in the app-wide WatchPageProvider (so it survives client-side nav), so
  // an unanswered popup from anime A would otherwise stay open — and re-bind to
  // anime B's dataMedia — the moment you open another anime. Reset it on id change.
  useEffect(() => {
    setRatingModalState((prev) =>
      prev.isOpen ? { ...prev, isOpen: false } : prev,
    );
  }, [info?.id, setRatingModalState]);

  // ── Reset server verdicts on episode change ──────────────────
  // Keyed EXACTLY like the probe fan-out below ([info.id, epiNumber, dub]) —
  // and nothing else. This used to live at the top of the episode-list effect,
  // whose deps also carry `sessions?.user?.name`. That name arrives async
  // (`useSession()` returns undefined first, then the session object) and
  // next-auth ALSO refetches on window focus, so the reset fired again on a
  // perfectly stable episode. The probe effect, keyed only on the episode, did
  // NOT re-run: its in-memory `cachedConfirmed` still held every server, so
  // every probe returned early and nothing ever repainted. Since all servers in
  // lib/servers.js are type "api", `shouldShow` falls through to
  // `confirmedServers.has(id)` for all of them — an emptied Set wipes the whole
  // selector, leaving only the active chip. That is the "all the players vanish
  // except the selected one" report, and its randomness was the race between
  // session hydration and the probe pool finishing.
  //
  // Reset at the START of the effect, not in the cleanup. In React 18 dev/Strict
  // Mode the cleanup fires between the two mount passes and would clobber probe
  // results that completed in the first pass.
  useEffect(() => {
    setFailedServers(new Map());
    /* Les chips que l'instantane deja en main donne presents s'allument tout
       de suite, sans attendre le GET de l'effet des sondes. */
    const d = epiNumber ? dispoConnue(aniId || info?.id, epiNumber, dub ? "dub" : "sub") : null;
    setConfirmedServers(new Set(d?.ok || []));
    /* Le lecteur actif est connu ABSENT sur ce nouvel episode : on passe au
       suivant tout de suite, sans l'ouvrir pour le voir echouer. Muet — ce
       n'est pas une panne (cf. l'effet d'annonce, qui ne parle que des
       lecteurs tentes). */
    const imposeParUrl = new URLSearchParams(window.location.search).get("server");
    if (d && d.absent.length && !imposeParUrl) {
      setActiveServer((cur) =>
        d.absent.includes(cur) && !d.ok.includes(cur) ? pickNextServer(cur) || cur : cur,
      );
    }
    setDegradedServers(new Set());
    // La memoire de bascule vit le temps d'UN episode : un lecteur mort sur
    // l'episode 3 doit pouvoir etre retente sur le 4.
    triedFailedRef.current = new Set();
    // Meme portee pour le budget de reprises automatiques (cf. `reprendre`) :
    // il borne un episode, pas une session entiere.
    reprisesAutoRef.current = 0;
  }, [info?.id, epiNumber, dub]);

  /* Filet : le lecteur ne doit pas dependre des METADONNEES pour exister.
     `episodeNavigation` n'est pose que par l'effet ci-dessous, qui abandonne
     sur `if (!info) return` ; or `playerNode` rend un <SpinLoader/> tant qu'il
     est nul. Metadonnees absentes (SSR rate + Turso vide + /api/v2/media en
     404, ou AniList en panne) = roue qui ne s'arrete jamais — alors que la
     source, elle, est peut-etre deja resolue : `earlySource` la demande sans
     jamais toucher AniList.
     L'URL porte tout ce dont le lecteur a besoin pour demarrer. On pose donc le
     minimum, et l'effet suivant l'ecrase des que la vraie liste arrive. Jamais
     par-dessus une navigation deja construite : `prev ||`. */
  /* Et ce filet vaut AUSSI quand les metadonnees sont la : le lecteur n'a
     besoin que du NUMERO d'episode, que porte l'URL, alors qu'il attendait
     `/api/v2/episode/{id}` — un effet qui ne part qu'apres l'hydratation, et
     qui scrape quand le cache d'edge manque. Mesure du 20/09/2026 : la source
     etait resolue a 0,47 s, la liste a 0,9 s, et le lecteur n'etait monte qu'a
     1,1 s. Sur un manque de cache, c'est plusieurs secondes de roue devant une
     source deja prete. On pose donc le minimum TOUT DE SUITE ; l'effet suivant
     ecrase avec la vraie liste (titre, vignette, precedent/suivant) des
     qu'elle arrive. */
  useEffect(() => {
    if (!aniId || !epiNumber) return;
    setEpisodeNavigation(
      (prev) => prev || { playing: { number: Number(epiNumber) } },
    );
  }, [aniId, epiNumber]);

  /* Le spinner n'est pas un etat d'arrivee. Passe ce delai, on montre l'erreur
     — qui nomme le lecteur et propose d'en changer — plutot qu'une roue qui
     tourne indefiniment sans rien dire. Signale le 29/08/2026. */
  const [attenteEpuisee, setAttenteEpuisee] = useState(false);
  useEffect(() => {
    setAttenteEpuisee(false);
    if (episodeNavigation && !hlsLoading) return;
    const id = setTimeout(() => setAttenteEpuisee(true), SPINNER_MAX_MS);
    return () => clearTimeout(id);
  }, [activeServer, info?.id, aniId, epiNumber, dub, episodeNavigation, hlsLoading]);

  /* ── Reprise au retour du reseau ────────────────────────────────
     21/09/2026 — « quand on recharge une page apres longtemps, par exemple
     apres redemarrage du PC, parfois les lecteurs ne se rechargent pas ».
     Le reseau revient quelques SECONDES apres l'onglet. A ce moment la page a
     deja conclu — source en erreur, ou spinner epuise — et toutes ses memoires
     d'echec sont TERMINALES : `triedFailedRef` et `failedServers` ne se vident
     qu'au changement d'episode (cf. l'effet plus haut). Plus rien ne bouge
     jusqu'a un rechargement manuel, qui coute un rendu SSR complet.

     Trois bornes, parce que chaque relance est une invocation de fonction :
       — on ne relance QUE si quelque chose est casse. Une micro-coupure
         pendant une lecture qui tourne ne doit RIEN remonter : on perdrait la
         position de lecture, ce qui serait pire que le mal ;
       — 5 s entre deux relances : `online` part plusieurs fois sur un meme
         reveil, le temps que le Wi-Fi s'accroche ;
       — 3 relances automatiques par episode, point final. Au-dela, la carte
         d'erreur porte « Reessayer » et c'est un humain qui decide.
     C'est un EVENEMENT, pas un timer : ni sondage, ni boucle. */
  const [tentative, setTentative] = useState(0);

  /* `episodeNavigation` est volontairement HORS de ce test : le filet plus haut
     pose deja une navigation minimale depuis l'URL, donc il n'est jamais
     durablement nul et le lire ici rendrait la page « en panne » a chaque
     montage. */
  const enPanneRef = useRef(false);
  useEffect(() => {
    enPanneRef.current = !!(hlsData?.error || attenteEpuisee);
  }, [hlsData, attenteEpuisee]);

  const reprendre = useCallback((force = false) => {
    if (!force) {
      if (!enPanneRef.current) return;
      if (reprisesAutoRef.current >= MAX_REPRISES_AUTO) return;
    }
    const now = Date.now();
    if (now - dernierEssaiRef.current < REPRISE_THROTTLE_MS) return;
    dernierEssaiRef.current = now;
    if (!force) reprisesAutoRef.current += 1;

    setFailedServers(new Map());
    setDegradedServers(new Set());
    triedFailedRef.current = new Set();
    setHlsData(null);
    setAttenteEpuisee(false);
    /* SANS CECI, LA REPRISE EST UN LEURRE : `fetchStreamSource` lit d'abord le
       cache memoire des sources (TTL 5 min) et rendrait exactement la meme
       charge utile — donc la meme URL au token mort — sans jamais toucher au
       reseau. C'est precisement la fenetre ou la reprise sert. La fonction
       existe deja pour ce motif, son commentaire dit « a possibly rotated
       token » ; on s'en sert ici pour la meme raison. */
    if (aniId) clearPrefetchedSourcesFor(aniId);
    /* Le nonce : l'effet de resolution ne depend que de [activeServer, …], donc
       rejouer le MEME lecteur est invisible pour lui sans ca. */
    setTentative((n) => n + 1);
  }, [aniId]);

  useEffect(() => {
    const surOnline = () => reprendre();
    /* bfcache : un onglet restaure depuis le cache arriere/avant ne re-execute
       AUCUN effet — son etat d'echec est celui d'il y a des heures. */
    const surPageshow = (e) => {
      if (e.persisted) reprendre();
    };
    window.addEventListener("online", surOnline);
    window.addEventListener("pageshow", surPageshow);
    return () => {
      window.removeEventListener("online", surOnline);
      window.removeEventListener("pageshow", surPageshow);
    };
  }, [reprendre]);

  // ── Episode list + navigation ────────────────────────────────
  /* La navigation ne se vide que si l'episode change. Videe aussi a l'arrivee de la session ou
     a une nouvelle tentative, elle demontait le lecteur en pleine lecture (30/12/2026). */
  useEffect(() => () => setEpisodeNavigation(null), [epiNumber, dub, info?.id]);

  /* LA LISTE QUI NE VIENT PAS (31/12/2026) : un refus laissait son squelette tourner sans fin. Une
     seconde demande part seule, puis la colonne le dit et propose de reessayer. Le lecteur, lui, n'en
     depend pas et n'est pas touche. */
  const [listeKo, setListeKo] = useState(false);
  const [essaiListe, setEssaiListe] = useState(0);
  const listeRetentee = useRef(null);
  const relanceListe = useCallback(() => {
    setListeKo(false);
    setEssaiListe((n) => n + 1);
  }, []);

  useEffect(() => {
    let vivant = true, minuteur;
    async function getInfo() {
      if (!info || infoPerimee) return;
      setDataMedia(info);

      // Fast path: the info page may have already fetched + cached this exact
      // episode list in the background. If so, use it immediately so the player
      // can build `episodeNavigation` and render without waiting on the network.
      let raw = getPrefetchedEpisodes(info.id, !!dub);
      if (!raw) {
        /* Ce fetch n'avait AUCUN try/catch. Une panne reseau — typiquement au
           reveil du PC, l'onglet restaure avant que la connexion soit prete —
           rejetait la promesse de `getInfo()` sans que personne ne l'attrape :
           rejet non gere en console, et surtout toute la suite de l'effet, celle
           qui pose `episodeNavigation` complet, n'etait jamais atteinte. Or
           l'effet ne rejoue que sur [session, epiNumber, dub, info.id] : un seul
           hoquet condamnait le titre, la vignette et precedent/suivant pour
           toute la duree de la page. On avale donc, et le nonce `tentative` le
           rejoue au retour du reseau (21/09/2026). */
        // prefetchEpisodeList rejoint la requete de la page info si elle est
        // encore en vol (map inflight) au lieu d'en lancer une seconde ; il
        // avale deja les pannes reseau (null) et remplit le cache (20/11).
        raw = await prefetchEpisodeList(info.id, {
          releasing: info.status === "RELEASING",
          dub: !!dub,
          priority: "high",
        });
      }

      if (vivant && raw) setListeKo(false);
      else if (vivant && listeRetentee.current === info.id) setListeKo(true);
      else if (vivant) {
        listeRetentee.current = info.id;
        minuteur = setTimeout(relanceListe, 4000);
      }

      const response = Array.isArray(raw) ? raw : [];
      const getMap  = response.find((i) => i?.map === true) || response[0];
      let   episodes = response;

      if (getMap) {
        setMapEpisode(getMap?.episodes);
      }

      if (episodes) {
        const getProvider = episodes?.find((i) => i.providerId === provider)
          || episodes?.[0];
        const episodeList = getProvider?.episodes.slice(
          0,
          getMap?.episodes?.length ?? getProvider?.episodes?.length
        );
        const playingData = getMap?.episodes.find(
          (i) => i.number === Number(epiNumber)
        );

        if (getProvider && episodeList?.length > 0) {
          setepisodesList(episodeList);
          const epNum = parseInt(epiNumber);
          const currentEpisode  = episodeList?.find((i) => i.number === epNum)
            || { id: `${DEFAULT_SERVER_ID}-${info.id}-${epNum}`, number: epNum };
          /* Le fournisseur liste les episodes ANNONCES d'une saison en cours :
             sur une serie hebdomadaire, "l'episode suivant" existe dans la liste
             une semaine avant d'exister tout court. AniList dit lequel est le
             prochain a sortir ; a partir de lui, il n'y a pas de suivant, et
             c'est ce `undefined` qui eteint d'un coup le bouton du lecteur,
             celui de l'ecran de fin (SkipOverlay) et l'enchainement
             automatique — ils testent tous ce meme champ. */
          const premierNonSorti = Number(info?.nextAiringEpisode?.episode);
          const nextEpisode     =
            Number.isFinite(premierNonSorti) && epNum + 1 >= premierNonSorti
              ? undefined
              : episodeList?.find((i) => i.number === epNum + 1);
          const previousEpisode = episodeList?.find((i) => i.number === epNum - 1);
          /* Au bord d'une fiche, la saison reunie continue dans une autre. */
          const ailleurs = (ecart) => {
            const r = voisinAilleurs(info.id, epNum, ecart);
            return r ? { id: `${DEFAULT_SERVER_ID}-${r.id}-${r.num}`, number: r.num, aniId: r.id } : undefined;
          };

          const vidNav = {
            prev: previousEpisode || ailleurs(-1),
            playing: {
              id:          currentEpisode.id,
              title:       playingData?.title || info?.title?.romaji,
              description: playingData?.description,
              img:         playingData?.img   || playingData?.image,
              imgHd:       playingData?.imgHd  || null,
              number:      currentEpisode.number,
            },
            next: nextEpisode || ailleurs(1),
          };
          setEpisodeNavigation(vidNav);

          // Persist this episode into the local "recently watched" history.
          // The Recently Watched page (and the home carousel) reads from
          // `artplayer_settings` in localStorage. We write a row keyed on
          // watchId so opening an episode immediately appears there. The
          // server-side history (Prisma) is updated separately by the
          // logged-in flow but local storage covers the anonymous case.
          try {
            const raw = localStorage.getItem("artplayer_settings");
            const existing = raw ? JSON.parse(raw) : {};
            const entryKey = String(info.id);
            // Only ever store a real episode thumbnail here. Do NOT fall back
            // to bannerImage — a wide banner (≈16:5) doesn't fill the 16:9
            // card and leaves a black band. When there's no thumbnail the
            // card uses `cover` (portrait) which object-cover fills cleanly.
            const episodeImage =
              playingData?.img || playingData?.image || null;
            existing[entryKey] = {
              ...(existing[entryKey] || {}),
              watchId: currentEpisode.id,
              aniId: info.id,
              aniTitle: info?.title?.romaji || info?.title?.english,
              title:
                playingData?.title ||
                `Episode ${currentEpisode.number}`,
              image: episodeImage,
              // Portrait cover for the home carousel's vertical cards.
              cover:
                info?.coverImage?.extraLarge ||
                info?.coverImage?.large ||
                existing[entryKey]?.cover ||
                null,
              episode: currentEpisode.number,
              // `getProvider` is the full provider object — store just the
              // id string so the home / recently-watched UIs can compose
              // a watch URL without serialising "[object Object]".
              provider: getProvider?.providerId || provider,
              nextId: nextEpisode?.id || null,
              nextNumber: nextEpisode?.number || null,
              dub: !!dub,
              createdAt: new Date().toISOString(),
              // Cf. l'écriture à l'ouverture, plus haut.
              before: rowBefore(existing[entryKey], Number(currentEpisode.number), (ep) =>
                watchedEnough(getProgress(info.id, ep)),
              ),
            };
            localStorage.setItem("artplayer_settings", JSON.stringify(existing));
            touchHistory();
          } catch {}
        }
      }
    }

    getInfo();
    return () => {
      vivant = false;
      clearTimeout(minuteur);
    };
    // `info?.id` is a dependency now that `info` is hydrated client-side — on a
    // cold SSR it arrives after mount, and without it here getInfo() would bail
    // early (if (!info) return) and never re-run, leaving the player stuck.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // `tentative` : idem, pour que la liste d'episodes soit retentee elle aussi
    // au retour du reseau (son fetch avale desormais les pannes, cf. plus haut).
  }, [sessions?.user?.name, epiNumber, dub, info?.id, tentative, essaiListe]);

  // ── List sync on episode finish ──────────────────────────────
  // Hands the sync engine the full media context (total episodes, title,
  // cover) so it can update the local list and — when AniList sync is on and
  // connected — push progress/status upstream. Total episodes: prefer the
  // AniList `episodes` count, fall back to the next-airing episode minus one
  // for still-releasing shows (matches the list editor's logic). Called both
  // by the player's natural `ended` (HLS) and on advancing to the next episode
  // (covers iframe servers like Megaplay that have no <video> element).
  /* Episodes dont le lecteur a DECLARE la fin pendant cette visite (ED atteint,
     ou seuil de validation franchi). C'est la preuve que le passage a l'episode
     suivant, lui, n'apporte pas : cf. l'effet d'avancement plus bas. */
  const firedCompleteRef = useRef(new Set());
  const handleEpisodeComplete = useCallback(
    ({ aniListId, episodeNumber }) => {
      firedCompleteRef.current.add(`${aniListId}:${episodeNumber}`);
      const total =
        info?.episodes ??
        (info?.nextAiringEpisode?.episode
          ? info.nextAiringEpisode.episode - 1
          : null);
      // Loaded on the finish rather than with the page: the sync engine is the
      // whole AniList list reconciler, and nothing here needs it until an
      // episode actually ends — minutes after the player started, if ever.
      import("@/lib/list/syncEngine")
        .then(({ onEpisodeFinished }) =>
          onEpisodeFinished({
            aniId: aniListId,
            episode: episodeNumber,
            total,
            finished: animeFinished(info),
            title: info?.title,
            coverImage:
              info?.coverImage?.large || info?.coverImage?.extraLarge || null,
          }),
        )
        .catch(() => {});
      // Count today toward the watch streak (idempotent within a day).
      recordWatchToday();

      /* Les faits que les stores existants ne portent pas.
         Charge differee, comme le moteur de synchro juste au-dessus : rien de
         tout ceci n'est utile avant qu'un episode se termine, ce qui arrive des
         minutes apres l'ouverture de la page -- si tant est que ca arrive. */
      import("@/lib/badges/facts")
        .then((facts) => {
          const host = serverToHost(activeServerRef.current)?.host;
          if (host) facts.recordHost(host);
          /* « Deux voix » : le meme episode vu en VO puis en VF. La trace par
             episode vit en sessionStorage, seule la conclusion est gardee. */
          facts.noteLang(Number(aniListId), episodeNumber, !!dub);
          /* Un OAV rattache a une serie. Le format est celui de l'oeuvre qu'on
             regarde, donc la question se pose ici et nulle part ailleurs. */
          if (info?.format === "OVA" || info?.format === "SPECIAL") {
            facts.recordFlag("oav");
          }
          /* Termine en Watch2Gether. */
          if (partyRoomId) facts.recordFlag("w2g");
          /* « Jour de diffusion ».
             CE BADGE REPOSE SUR UNE APPROXIMATION, ET ELLE EST ASSUMEE.
             AniList ne publie QUE la prochaine diffusion (`nextAiringEpisode`),
             jamais la date de chaque episode passe. On en deduit celle du
             dernier sorti en retirant une semaine -- ce qui suppose une cadence
             hebdomadaire, vraie pour l'ecrasante majorite des series en cours et
             fausse pour une diffusion groupee. La fenetre de 24 h autour de
             cette date bornee est ce qui rend l'erreur inoffensive.
             Corollaire : le badge ne peut pas etre retroactif, il ne se mesure
             qu'a l'instant ou l'episode se termine. */
          const next = info?.nextAiringEpisode;
          if (next?.episode && next?.airingAt && Number(episodeNumber) === next.episode - 1) {
            const airedAt = (next.airingAt - 7 * 86400) * 1000;
            if (Math.abs(Date.now() - airedAt) < 86400_000) {
              facts.bumpCounter("onAirDay");
            }
          }
          /* « Jour J » : terminer un anime le jour meme de sa sortie. Meme
             mesure que ci-dessus, restreinte au DERNIER episode -- terminer
             l'anime, et le faire le jour ou l'episode est tombe. Un anime
             deja termine (`nextAiringEpisode` absent) ne peut plus donner ce
             badge, ce qui est exact : sa derniere sortie est passee. */
          /* (24/11/2026) Plus de drapeau ici : `total` vaut le dernier épisode SORTI
             quand la série est en cours, ce qui donnait le badge à tort. Il se
             calcule depuis les dates de diffusion (lib/badges/airingBackfill.ts). */
        })
        .catch(() => {});
    },
    [info, dub, partyRoomId],
  );

  // Total episodes for the current anime (same derivation as above), so we can
  // tell whether the episode being watched is the FINAL one — used to surface
  // the rate popup a little BEFORE the last episode actually ends.
  const totalEpisodes = useMemo(
    () =>
      info?.episodes ??
      (info?.nextAiringEpisode?.episode ? info.nextAiringEpisode.episode - 1 : null),
    [info],
  );
  /* Le DERNIER episode, et pas le dernier SORTI (20/11/2026, Luc) : pour un
     anime en cours, `totalEpisodes` vaut souvent l'episode le plus recent, et
     la popup de note s'ouvrait a chaque nouvel episode. Rien avant la fin de
     la diffusion (cf. animeFinished). */
  const isFinalEpisode = useMemo(() => {
    const ep = parseInt(epiNumber, 10);
    return (
      animeFinished(info) &&
      !voisinAilleurs(info?.id, ep, 1) &&
      totalEpisodes != null &&
      Number.isFinite(ep) &&
      ep >= totalEpisodes
    );
  }, [epiNumber, totalEpisodes, info]);
  // Single-episode work (film / OVA): the rate popup should wait until the very
  // end rather than fire at 88%, since there's no ED/preview tail.
  const isSingleEpisode = useMemo(
    () => (totalEpisodes === 1 && !fusionDe(info?.id)) || info?.format === "MOVIE",
    [totalEpisodes, info?.format, info?.id],
  );

  // Open the rate popup (once) when the final episode is nearly over, unless the
  // user disabled it in Settings. SkipOverlay calls this from inside the player.
  const handleFinalEpisodeNearEnd = useCallback(() => {
    if (!getPlayerPrefs().rateOnComplete) return;
    setRatingModalState((prev) => (prev.isOpen ? prev : { ...prev, isOpen: true }));
  }, [setRatingModalState]);

  /* ── Valider l'episode quitte, mais seulement s'il a ete REGARDE ──────
   *
   * Avancer d'un episode ne prouve rien : sauter de l'episode 1 a l'episode 2
   * apres dix secondes n'a jamais voulu dire qu'on avait vu le premier. C'est
   * pourtant ce que faisait cet effet — tout mouvement N → N+1 epinglait
   * l'episode precedent a sa fin, donc "vu" dans la liste, sur la page
   * d'accueil et jusque dans le pousse AniList.
   *
   * La validation suit desormais la MEME regle que le lecteur (Reglages →
   * Synchronisation) : l'ED atteint, ou a defaut la fraction de l'episode
   * regardee. Deux chemins mènent au meme verdict :
   *
   *   - le lecteur a deja declare la fin pendant cette visite (`firedComplete`),
   *     ce qui couvre l'ED comme le seuil ;
   *   - sinon on relit la position sauvegardee et on la compare au seuil, ce
   *     qui couvre une visite anterieure ou un onglet rouvert.
   *
   * Sans aucune position enregistree, il n'y a rien a valider : c'est le cas
   * des serveurs en iframe, ou aucun <video> ne nous appartient et ou personne
   * ne peut dire ce qui a ete regarde.
   *
   * Seuls les mouvements EN AVANT sont concernes ; revenir en arriere ne doit
   * pas effacer un point de reprise legitime. */
  const prevEpiRef = useRef(null);
  useEffect(() => {
    const ep = parseInt(epiNumber, 10);
    const id = info?.id;
    const prev = prevEpiRef.current;
    if (
      id != null &&
      prev != null &&
      prev.id === id && // same anime — don't carry across a series switch
      Number.isFinite(ep) &&
      ep === prev.ep + 1
    ) {
      const entry = getProgress(id, prev.ep);
      const threshold = getSyncPrefs().syncThreshold;
      const watchedEnough =
        isCompleted(entry) ||
        (entry?.duration > 0 && entry.time / entry.duration >= threshold);
      if (firedCompleteRef.current.has(`${id}:${prev.ep}`) || watchedEnough) {
        // Epingler la progression a la fin : la reprise repart proprement de 0
        // et "continuer a regarder" pointe le bon episode suivant.
        markComplete(id, prev.ep);
        // La liste (locale, plus le pousse AniList quand il est actif) n'est
        // pilotee d'ici que si le lecteur ne l'a pas deja fait lui-meme.
        if (!firedCompleteRef.current.has(`${id}:${prev.ep}`)) {
          handleEpisodeComplete({ aniListId: id, episodeNumber: prev.ep });
        }
      }
    }
    if (id != null && Number.isFinite(ep)) prevEpiRef.current = { id, ep };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epiNumber, info?.id, handleEpisodeComplete]);

  // ── Auto-next / auto-play + skip data ───────────────────────
  // autoplay/autoNext are now hydrated from localStorage by WatchPageProvider
  // itself (single source of truth + automatic persistence), so we don't read
  // them here anymore.
  useEffect(() => {
    // Clear on episode change; SkipOverlay sets them again.
    setSkipTimes([]);
    setPlayerState({ currentTime: 0, isPlaying: false });
    setMarked(0);
    setTrack(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, watchId, info?.id]);

  // Warm the OP/ED cache as soon as we know the anime + episode — well
  // before the dynamic player chunk (and SkipOverlay inside it) has loaded.
  // By the time the overlay mounts and reads SKIP_MEMO the data is usually
  // already there, so the chapter pills/skip segments appear the moment the
  // video reports its duration instead of waiting on a fetch that only starts
  // after the player JS downloads. Fire-and-forget: the cache is the channel.
  // Gated on `serverResolved` for the same reason the source fetch is: until the
  // saved preference has been read, `activeServer` is still the SSR-safe
  // "megaplay" placeholder, and the cache is per server.
  useEffect(() => {
    if (!serverResolved) return;
    if (!info?.idMal || !epiNumber) return;
    prefetchSkips(info.idMal, Number(epiNumber), activeServer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverResolved, info?.idMal, epiNumber, activeServer]);

  // ── Fetch stream source when server needs backend (hls or api) ──
  // Tracks the latest in-flight request so server-change / navigation aborts it.
  const activeFetchCtrl = useRef(null);
  // Flipped true the moment the ACTIVE server's source settles (cache hit, OK,
  // or error). The background probe fan-out waits on this so the active stream
  // — the request that actually gates the player — gets the connection pool to
  // itself first, instead of competing with ~17 low-priority probes.
  const activeSourceSettledRef = useRef(false);
  /** Duree de la resolution de source du dernier chargement, passee au lecteur
   *  pour l'overlay de mise au point. Une ref : la mesure ne doit rien
   *  re-rendre, et le `setHlsData` qui la suit provoque le rendu de toute
   *  façon. */
  const sourceMsRef = useRef(0);
  /* Tout ce qui precede cette demande : chargement du document, hydratation,
     lecture de la preference de lecteur. Compte depuis le debut de la
     NAVIGATION — `performance.now()` part de la pour un chargement franc, et
     l'evenement de route le recale pour un passage d'episode a episode, ou
     l'horloge du document est deja vieille de plusieurs minutes. */
  const pageMsRef = useRef(0);
  const navAtRef = useRef(0);
  useEffect(() => {
    const mark = () => {
      navAtRef.current = performance.now();
    };
    router.events?.on("routeChangeStart", mark);
    return () => router.events?.off("routeChangeStart", mark);
  }, [router.events]);

  const fetchStreamSource = useCallback(async (serverId, signal) => {
    /* L'identifiant vient de l'URL, pas des metadonnees.
       Cette fonction attendait `info`, qui sur une arrivee directe n'arrive
       qu'apres un aller-retour vers /api/v2/media — la demande de source
       attendait donc une requete dont elle n'a rien a faire. La route ne
       reclame que serveur + anime + episode + langue : elle retrouve le titre
       et le malId elle-meme (cf. `sourceRequestUrl`). */
    const mediaId = info?.id || (aniId ? Number(aniId) : null);
    if (!mediaId) return;
    const server = getServer(serverId);
    if (server.type === "iframe") {
      setHlsData(null);
      return;
    }

    setHlsLoading(true);
    setHlsData(null);
    /* Premier poste du decoupage du demarrage montre dans « stats for nerds » :
       tout ce qui precede le lecteur. Il n'entre pas dans le score des hotes
       (cf. le commentaire du TTFF dans UniversalPlayer) — il est la pour dire
       ou passent les secondes, pas pour juger un lecteur. */
    const sourceAt = performance.now();
    pageMsRef.current = sourceAt - navAtRef.current;
    const markSourceMs = () => {
      sourceMsRef.current = performance.now() - sourceAt;
    };

    // Fast path: the info page may have already resolved this exact source in
    // the background (megaplay, resume episode). If a fresh entry is in the
    // shared prefetch cache, use it immediately — no fetch, no extraction wait.
    const sub = dub ? "dub" : "sub";
    const cleSource = sourceKey(mediaId, parseInt(epiNumber), serverId, sub);
    let prefetched = getPrefetchedSource(cleSource);
    /* Deja demandee (survol du lien, fiche) mais pas encore arrivee : on la
       REJOINT plutot que d'en lancer une seconde, identique (11/12/2026). */
    const enVol = prefetched ? null : sourceEnVol(cleSource);
    if (enVol) {
      prefetched = await enVol.catch(() => null);
      if (signal?.aborted) return;
    }
    /* La carte en vol, 150 ms au plus, avant de lancer /source (15/12/2026,
       diagnostic D) : anizone et vidmoly payaient /source alors que la carte,
       arrivee juste apres, portait deja l'adresse. */
    const carteEnVol = prefetched ? null : dispoDemandee(mediaId, parseInt(epiNumber), sub);
    if (carteEnVol) {
      await Promise.race([carteEnVol.catch(() => null), new Promise((r) => setTimeout(r, 150))]);
      if (signal?.aborted) return;
      prefetched = getPrefetchedSource(cleSource);
    }
    if (prefetched && !signal?.aborted) {
      markSourceMs();
      if (prefetched.carte) noteSourceResolved(mediaId, epiNumber, prefetched);
      warmClientExtract(prefetched, getResumeTime(mediaId, epiNumber));
      prechargeFluxActif(prefetched);
      hlsCleRef.current = cleSource;
      setHlsData(prefetched);
      setHlsLoading(false);
      markConfirmed(serverId);
      activeVerdictRef.current.ok.add(serverId);
      if (prefetched?.degraded) markDegraded(serverId);
      activeSourceSettledRef.current = true;
      return;
    }

    // La carte des lecteurs repond souvent avant /source : le premier des deux.
    const askSource = () => ouCarte(requestSource(
        {
          server: serverId,
          aniId: mediaId,
          episode: parseInt(epiNumber),
          sub: dub ? "dub" : "sub",
        },
        {
          signal,
          // The active server's source is the request the user is actually
          // waiting on (everything else on the page is decoration). Hinting
          // high priority lets the browser bump it ahead of the probe burst
          // and any image / analytics fetches in the connection pool.
          priority: "high",
        },
      ), { aniId: mediaId, episode: parseInt(epiNumber), server: serverId, sub }, (data) => ({ kind: "ok", data }));

    /* LES SUIVANTS PENDANT QUE CELUI-CI REPOND (12/12/2026). Sans instantane
       pour ce lecteur, son ouverture est un pari, et un pari perdu se payait
       lecteur par lecteur : 5 a 7 s de noir sur les animes du heros. Les deux
       suivants partent donc avec lui ; un lecteur connu present part seul.
       Rien de plus au total : sans instantane, les sondes de fond les
       demanderaient tous quelques secondes plus tard. */
    const demande = (server) =>
      resolveSource({ aniId: mediaId, episode: parseInt(epiNumber), server, sub }, { priority: "high" });
    const suivant = pickNextServer(serverId);
    const apres = suivant ? pickNextServer(serverId, { apres: [suivant] }) : null;
    /* La chaine de la fiche ou du survol essaie deja les replis : la page n'en
       demande pas deux de plus (19/12/2026). */
    if (suivant && !chaineActive(mediaId, parseInt(epiNumber)) && !dispoConnue(mediaId, epiNumber, sub)?.ok.includes(serverId)) {
      void demande(suivant);
      if (apres) void demande(apres);
    }

    try {
      let out = await askSource();

      if (signal?.aborted) return;

      // 204 = "source absent" under the soft404 contract. But some scraper
      // hosts (sibnet is the canonical case) serve an anti-bot DECOY on the
      // first cold hit — extraction fails once, then the route's player_map is
      // seeded and the very next call resolves fine (verified: 204 then 200
      // stable). The background probe already retries transient misses before
      // giving up; the on-click path did NOT, so one cold decoy hid a working
      // chip the instant the user selected it.
      //
      // One 800ms retry was not enough: seeding the player_map can outlast it,
      // so a second decoy still concluded "absent" and hid a WORKING chip for
      // the snapshot's TTL (18 h) — the user-visible bug is the chip vanishing at
      // the very moment you click it. Back off over a few attempts instead.
      //
      // A PROVEN absence (`hard`) skips the backoff entirely: the host answered
      // 404 for this upload, and no amount of waiting turns that into a stream.
      // Retrying it cost 3 requests and 5.6 s of spinner before the fallback
      // could even start — that was the "the VF player is dead" wait.
      //
      // Le meme traitement vaut pour un verdict `retry` (503), et il manquait.
      // La route distingue exprès l'ABSENCE, qui est un verdict, du HOQUET, qui
      // n'en est pas un — un scrape lent, un hote qui bafouille. Or la suite
      // marquait les deux « failed », et le filet de securite plus bas bascule
      // sur un serveur confirme des qu'il voit ce marquage : un 503 isolé
      // suffisait donc a reprendre a l'utilisateur le lecteur qu'il venait de
      // choisir, sous ses yeux. On redemande avant de conclure.
      //
      // Seul `retry` se redemande (01/10/2026). Une absence, meme non prouvee,
      // est une reponse GARDEE : 30 s par le navigateur, 5 min au bord, 10 min
      // en Redis. Les deux essais relisaient donc la meme reponse dans le cache
      // du navigateur, en 1 ms chacun (banc player-timeline, ansembed sur
      // Haikyu!!) : 1,7 s de roue avant la bascule, sans qu'aucun des deux
      // puisse rendre autre chose. Un 503, lui, est `no-store`.
      /* Un lecteur CHOISI par la personne est redemande ; un lecteur que la page
         a pris d'elle-meme cede tout de suite la place si le suivant repond. */
      const choisi = preferredServerRef.current === serverId || getAnimeServer(mediaId) === serverId;
      const cede = out.kind === "retry" && !choisi && suivant
        ? !!((await demande(suivant)) || (apres && (await demande(apres))))
        : false;
      if (signal?.aborted) return;
      for (
        let attempt = 0;
        !cede && out.kind === "retry" && attempt < DECOY_RETRIES;
        attempt++
      ) {
        await new Promise((r) => setTimeout(r, DECOY_BACKOFF_MS[attempt]));
        if (signal?.aborted) return;
        out = await askSource();
        if (signal?.aborted) return;
      }

      diag("source", {
        server: serverId,
        kind: out.kind,
        status: out.status,
        hard: out.hard,
        iframe: out.kind === "ok" ? !!out.data?.iframe : undefined,
        flux: out.kind === "ok" ? String(out.data?.streams?.[0]?.url || "").slice(0, 90) : undefined,
      });

      if (out.kind === "absent") {
        setHlsData({ error: true });
        markFailed(serverId, ABSENCE_PROUVEE);
        // Mark the chip failed for THIS session. Publishing is reserved for the
        // proven case: on the click path an ordinary decoy and a genuine soft404
        // are indistinguishable, and guessing wrong loses far more (a working
        // host hidden for 6h, cross-visitor) than it saves (one re-probe). The
        // background probe, which can afford to retry properly, owns those.
        // A `hard` verdict has no such ambiguity — and NOT publishing it is what
        // made a dead chip reappear on every single reload.
        if (out.hard) activeVerdictRef.current.hardAbsent.add(serverId);
      } else if (out.kind === "ok") {
        const data = out.data;
        markSourceMs();
        warmClientExtract(data, getResumeTime(mediaId, epiNumber));
        prechargeFluxActif(data);
        hlsCleRef.current = cleSource;
        setHlsData(data);
        /* Une adresse de la carte n'est PAS rangee : morte, elle serait relue ici
           a la place de /source, en boucle (cf. onError, « carte »). */
        if (data?.carte) noteSourceResolved(mediaId, epiNumber, data);
        else setPrefetchedSource(
          sourceKey(mediaId, parseInt(epiNumber), serverId, sub),
          data,
        );
        markConfirmed(serverId);
        activeVerdictRef.current.ok.add(serverId);
        if (data?.degraded) markDegraded(serverId);
      } else {
        // 5xx / transient — mark failed for the UI but do NOT publish as absent
        // (would wrongly hide a working server in the 18 h snapshot).
        setHlsData({ error: true });
        /* `hostDown` : l'hote refuse TOUT, pas seulement cet episode. La regle
           du 17/08 — un echec passager n'efface pas un chip confirme — vaut
           pour une non-connaissance, pas pour une preuve. Ici on a la preuve :
           le memo d'egress ou le throttle sont poses cote serveur, et le meme
           503 tombe sur tous les animes (mesure du 29/08/2026 sur sibnet).
           Garder le chip peint revient a offrir un choix qui ne peut pas
           aboutir — on le clique, et on se fait deplacer. */
        markFailed(
          serverId,
          out.hostDown
            ? "Host unavailable"
            : out.status
              ? `HTTP ${out.status}`
              : "Source unavailable",
          { hostDown: out.hostDown },
        );
      }
    } catch (e) {
      if (e.name === "AbortError") return;
      setHlsData({ error: true });
      markFailed(serverId, "Network error");
    } finally {
      if (!signal?.aborted) setHlsLoading(false);
      // Unblock the background probe fan-out whatever the outcome (success or
      // failure) so a dead active server never starves the selector forever.
      activeSourceSettledRef.current = true;
    }
    // `aniId` en dependance a cote de `info?.id` : c'est lui qui porte la
    // demande quand les metadonnees ne sont pas encore la.
  }, [info?.id, aniId, epiNumber, dub, markFailed, pickNextServer]);

  useEffect(() => {
    // Hold the first fetch until the saved server preference has been read, so
    // we fetch the user's server first instead of megaplay-then-switch.
    if (!serverResolved) return;
    // Abort any previous in-flight fetch before starting a new one
    activeFetchCtrl.current?.abort();
    const ctrl = new AbortController();
    activeFetchCtrl.current = ctrl;
    activeSourceSettledRef.current = false; // gate the probe fan-out again
    fetchStreamSource(activeServer, ctrl.signal);
    return () => ctrl.abort();
    // `tentative` : le nonce de la reprise sur retour de reseau. Sans lui,
    // rejouer le MEME lecteur ne change aucune dependance et l'effet dort.
  }, [activeServer, fetchStreamSource, serverResolved, tentative]);

  // ── L'EPISODE SUIVANT : sa carte, cinq secondes apres le depart ──────────
  /* Seulement la carte des lecteurs (reponse de bord) : elle porte le plus
     souvent l'adresse. `/api/v2/source` partait ici a CHAQUE ouverture d'episode,
     meme quitte au bout d'une minute (19/12/2026). Il ne part plus qu'a
     l'approche de la fin (`prepareEpisode`) ou au survol, et si la carte n'a pas
     l'adresse. */
  useEffect(() => {
    const nextNum = episodeNavigation?.next?.number;
    if (!serverResolved || !info?.id || nextNum == null) return;
    const t = setTimeout(() => void chargeDispo(episodeNavigation?.next?.aniId ?? info.id, parseInt(nextNum), dub ? "dub" : "sub"), 5000);
    return () => clearTimeout(t);
  }, [serverResolved, info?.id, dub, episodeNavigation?.next?.number, episodeNavigation?.next?.aniId]);

  // ── Pre-check all servers on page load ─────────────────────
  // Probes are batched (max N concurrent) to avoid overwhelming the dev server
  // and to keep navigation snappy. Aborted on episode change / unmount.
  //
  // Probe lifecycle for each server:
  //   1st attempt → 200 with valid streams/iframe         → confirmed
  //                 200 with { error } or empty payload   → retry after 3s
  //                 5xx / network / timeout               → retry after 3s
  //                 404 ("Source not found")              → terminal failed
  //   2nd attempt → 200 with valid streams/iframe         → confirmed
  //                 anything else                         → failed
  //
  // Why retry: anime-sama / fanart.tv / vidmoly occasionally rate-limit or
  // throw transient 503s, especially when 8 probes hit at once. Without retry
  // a perfectly working server gets hidden because it lost a single dice roll.
  useEffect(() => {
    if (!info?.id || !epiNumber) return;

    // Probe every API/HLS server, including the currently active one.
    // (We previously skipped activeServer to save one request, but that
    // meant if the user changed away from the default before the probe
    // completed, the original default never got marked as confirmed and
    // disappeared from the selector.)
    const toProbe = SERVERS.filter(
      (s) => (s.type === "hls" || s.type === "api") && lisibleIci(s) && (!estInterdit(s.id) || s.id === activeServerRef.current),
    );

    const controller = new AbortController();
    // On phones / Save-Data mode the previous 8-way fan-out competes with the
    // active server's stream fetch for the device's small connection pool
    // (Safari iOS caps at 6 simultaneous requests, same origin) and delays
    // playback start by several seconds. Two concurrent probes is enough on
    // mobile to clear the list in <10 s without starving the foreground
    // playback request.
    const isMobileViewport =
      typeof window !== "undefined" &&
      window.matchMedia?.("(max-width: 768px)").matches;
    const saveData =
      typeof navigator !== "undefined" &&
      navigator.connection &&
      navigator.connection.saveData === true;
    // Desktop fans out 4 probes; mobile 3. The browser caps at 6 conns per
    // origin and the ACTIVE server is now probed first, outside this pool and
    // before the start-delay (see below) — so the foreground stream isn't
    // competing with the pool for its slot. That lets us bump mobile from 2→3
    // to clear the selector faster. saveData stays conservative at 2.
    const MAX_CONCURRENT = saveData ? 2 : isMobileViewport ? 3 : 4;
    // Head-start before the BACKGROUND pool starts, so the active stream's
    // source fetch (and the active server's own priority probe) get the
    // connection pool first. Shorter now (700 ms) because the active server is
    // probed immediately and separately — the delay only gates the rest.
    const PROBE_START_DELAY_MS = isMobileViewport ? 700 : 250;
    const RETRY_DELAY_MS = 3000;
    // A server the cross-visitor snapshot already reported `absent` was confirmed
    // dead by a previous visitor (2 attempts). Re-probing it every single visit —
    // ~half the ~17 servers, ×2 attempts each — was by far the biggest /api/v2/source
    // (POST, non-edge-cachable → ≥1 Upstash command each) consumer, and it dwarfed
    // everything the July edge-cache pass optimized. We still re-probe absents to
    // catch a recovered host, but only on a FRACTION of visits: across ~1/p visitors
    // a recovered host is rediscovered well within the snapshot's TTL (18 h), while the
    // per-visit Upstash cost drops ~p×. See DEVLOG 2026-07-30.
    const SNAPSHOT_ABSENT_REPROBE_P = 0.2;
    /* La carte des copies est la (19/12/2026) : la veille des lecteurs
       (tools/sondes/veille.mts) recontrole deja les absents. On ne re-sonde plus
       que les derniers episodes d'une serie en cours, ou un lecteur arrive
       souvent en retard, et une fois sur cinquante. */
    const enCours = info?.status === "RELEASING";
    const sortis = info?.nextAiringEpisode?.episode ? info.nextAiringEpisode.episode - 1 : info?.episodes || 0;
    const recent = enCours && parseInt(epiNumber) >= sortis - 1;
    const chanceAbsent = () =>
      dispoConnue(info.id, epiNumber, dub ? "dub" : "sub")?.carte ? (recent ? 0.02 : 0) : SNAPSHOT_ABSENT_REPROBE_P;
    let cancelled = false;

    // Session-level probe result cache. Hydrate CONFIRMED probes from
    // sessionStorage so the green dots appear at first paint on a reload.
    //
    // The key is PER EPISODE. It used to be per (anime, lang) on the premise
    // that "availability barely changes between episodes of the same anime" —
    // true of catalogue presence, false of the uploads themselves, which die one
    // episode at a time (Clevatess S2: ep1 and ep3 fine, ep2's vidmoly upload
    // deleted). Confirmations from ep1 were rehydrated onto ep2 for the whole
    // 90 s TTL, painting a green chip for a source that does not exist AND —
    // worse — landing in `cachedConfirmed`, which makes the fan-out skip the
    // probe that would have caught it. Every other availability store in this
    // page is keyed by episode; this one was the odd one out.
    // Cross-episode pre-painting is not lost: the cross-visitor snapshot
    // (/api/v2/availability, also per episode) still lights the chips at paint.
    //
    // FAILED probes deliberately don't persist: scrapers like sibnet and
    // vidmoly have intermittent anti-bot rejections that flip to OK on the
    // next request, and a 90-second sessionStorage entry would otherwise
    // hide the chip until the next tab close. Re-probing on reload is the
    // cheaper cost — at most an extra batch of POSTs that already happen
    // in the background. In-memory `cachedFailed` still suppresses re-probes
    // within the SAME mount (episode navigation).
    const PROBE_TTL_MS = 90_000;
    const probeCacheKey = `aniscroll.probes.${info.id}.${parseInt(epiNumber)}.${dub ? "dub" : "sub"}`;
    let cachedProbes = null;
    try {
      const raw = sessionStorage.getItem(probeCacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.ts < PROBE_TTL_MS) {
          cachedProbes = parsed;
          // Re-hydrate UI markers from the cache so the selector dots
          // appear at the same instant the page renders.
          for (const id of parsed.confirmed || []) markConfirmed(id);
        }
      }
    } catch {
      /* sessionStorage may be disabled — fall through to full probe */
    }
    const cachedConfirmed = new Set(cachedProbes?.confirmed || []);
    // cachedFailed stays empty on hydration → every server probes again on
    // reload. Failures we see DURING this mount still get tracked here so
    // episode navigation doesn't re-probe known-failed servers.
    const cachedFailed = new Set();
    // STABLE absences only (server returned a hard 404/204 = no source for this
    // episode). Kept apart from cachedFailed, which also holds TRANSIENT
    // failures (anti-bot rejects that flip to OK next time). Only stable
    // absences are published to the availability snapshot — persisting a
    // transient one would wrongly hide a working host for 18 h (the snapshot TTL).
    const confirmedAbsent = new Set();
    // Servers the cross-visitor snapshot reported as absent. Unlike cachedFailed
    // these are NOT skipped by the probe fan-out — they get RE-PROBED in the
    // background this visit. Reason: an `absent` entry is otherwise self-
    // perpetuating — hidden at paint, skipped by the probe, then re-published as
    // absent → frozen for the snapshot's whole TTL (18 h) even after the host is
    // healthy again (the megaplay / sibnet-vo "chip never comes back" bug). They
    // still stay HIDDEN at first paint (we don't markConfirmed them); the
    // background probe flips them to a green chip + re-publishes `ok` the moment
    // one resolves 200. A genuine 204/404 simply re-confirms the absence.
    const snapshotAbsent = new Set();
    // Ce que l'instantané serveur disait DÉJÀ être disponible. Sert uniquement à
    // savoir, en fin de visite, si on a quelque chose de NOUVEAU à publier.
    const snapshotOk = new Set();
    // Save back to sessionStorage as confirmations come in. Failed probes
    // are intentionally not persisted (see comment above).
    const persistProbeCache = () => {
      try {
        const snapshot = {
          confirmed: Array.from(cachedConfirmed),
          ts: Date.now(),
        };
        sessionStorage.setItem(probeCacheKey, JSON.stringify(snapshot));
      } catch {}
    };

    // Returns: "ok" | "retry" | "fail-404" | "abort"
    // `requestSource` already folds a 200-with-{error} into "retry" for us.
    const attemptProbe = async (s) => {
      try {
        const out = await requestSource(
          {
            server: s.id,
            aniId: info.id,
            episode: parseInt(epiNumber),
            sub: dub ? "dub" : "sub",
            title: info?.title?.romaji || info?.title?.english,
            malId: info?.idMal ?? null,
            // Ce fan-out peint les chips : il paie la verification de liveness
            // que l'ouverture du lecteur ne paie plus.
            probe: true,
          },
          {
            signal: controller.signal,
            // Probes are background work — they fill in the server-selector
            // chips but the user isn't blocked on them. Marking low priority
            // gets them out of the way of the active stream's source fetch
            // (which is priority:"high") in the browser's connection scheduler.
            priority: "low",
          },
        );

        if (out.kind === "absent") return { v: out.provisoire ? "provisoire" : "fail-404" };
        if (out.kind !== "ok") return { v: "retry" };

        // 200 without `error` still isn't proof of a playable source — the
        // payload can come back empty. Validate the shape.
        const body = out.data;
        const hasStream =
          (Array.isArray(body?.streams) && body.streams.length > 0) ||
          (Array.isArray(body?.sources) && body.sources.length > 0) ||
          (typeof body?.iframe === "string" && body.iframe.length > 0);
        if (!hasStream) return { v: "retry" };
        // Return the resolved payload so the caller can seed the prefetch
        // cache — switching to this server then reads it instantly (no second
        // /api/v2/source round-trip + extraction wait).
        return { v: "ok", degraded: !!body?.degraded, data: body };
      } catch (e) {
        if (e?.name === "AbortError") return { v: "abort" };
        return { v: "retry" }; // network / DNS / timeout
      }
    };

    // Seed the shared prefetch cache with a probe's resolved source so that
    // SWITCHING to that server is instant — fetchStreamSource reads this cache
    // first. This is what "prefetch every available server" comes down to: the
    // probes already resolve each server's source to light its chip, so we just
    // keep the payload instead of throwing it away.
    const sub = dub ? "dub" : "sub";
    const seedSourceCache = (serverId, data) => {
      if (!data || data.error) return;
      try {
        setPrefetchedSource(
          sourceKey(info.id, parseInt(epiNumber), serverId, sub),
          data,
        );
      } catch {}
    };

    const probe = async (s) => {
      // Skip probes for servers we already verified in this session — they
      // were marked from the cache above and re-probing would only cost a
      // round-trip without changing the visible UI.
      if (cachedConfirmed.has(s.id) || cachedFailed.has(s.id)) return;
      // Absence prouvee il y a moins de 10 min dans cet onglet : revenir sur
      // l'episode ne la redemande pas.
      const cleAbsence = `${probeCacheKey}.${s.id}`;
      if (Date.now() - (absencesVues.get(cleAbsence) || 0) < ABSENCE_TTL_MS) {
        cachedFailed.add(s.id);
        return markFailed(s.id, ABSENCE_PROUVEE);
      }
      /* Les sondes partent desormais avant la 1re image (ordinateur) : le
         catalogue frembed, charge au repos, a pu arriver depuis la
         construction de la liste — on le relit au dernier moment. */
      if (/^frembed/.test(s.id) && !frembedPossible(info?.id)) return;
      const first = await attemptProbe(s);
      if (first.v === "abort" || cancelled) return;
      if (first.v === "fail-404") absencesVues.set(cleAbsence, Date.now());
      if (first.v === "provisoire") {
        // Pas encore copie : chip eteint pour cette visite, rien de publie.
        cachedFailed.add(s.id);
        return markFailed(s.id, ABSENCE_PROUVEE);
      }
      if (first.v === "ok") {
        cachedConfirmed.add(s.id);
        persistProbeCache();
        seedSourceCache(s.id, first.data);
        if (first.degraded) markDegraded(s.id);
        return markConfirmed(s.id);
      }
      // Snapshot-absent servers were ALREADY confirmed absent cross-visitor (a
      // previous visitor ran the full 2-attempt probe and published the absence).
      // Re-probing here only exists to catch a recovered host, so a SINGLE attempt
      // is enough — the decoy double-retry below is for FRESH unknown chips whose
      // first 204 might be an anti-bot decoy, not for a server another visitor has
      // already verified dead. Skipping the retry halves the /api/v2/source cost of
      // every re-probe (each POST = a non-cachable Upstash command).
      if (snapshotAbsent.has(s.id)) {
        if (first.v === "fail-404") {
          cachedFailed.add(s.id);
          confirmedAbsent.add(s.id);
          persistProbeCache();
          return markFailed(s.id, ABSENCE_PROUVEE);
        }
        // Transient this visit — keep it out of the UI but don't publish absence.
        cachedFailed.add(s.id);
        persistProbeCache();
        return markFailed(s.id, "Source unavailable");
      }

      // NOTE: a FIRST 204/404 is NOT treated as a terminal absence anymore.
      // sibnet (and other scraper hosts) serve an anti-bot decoy on the first
      // cold hit — the route resolves 204 once, then 200 on the very next call
      // (verified: cyberpunk ep2 sibnet-vo 204→200, the compile-cold request
      // even tripping a handler timeout). Concluding "absent" here is what made
      // the sibnet chip appear then vanish. So a first fail-404 falls through to
      // the same wait-and-retry as a transient error; only a SECOND fail-404
      // (below) is published as a genuine absence.

      /* 11/12/2026 : un `absent` arrive en `200 { absent }` mis en cache 30 s
         par le navigateur et 5 min au bord (cacheAbsent, /api/v2/source) — la
         relance 3 s plus tard relisait la MEME reponse, en tenant une place du
         pool pendant 3 s (les autres chips attendaient derriere). Le leurre
         froid de sibnet (204, non mis en cache) justifiait cette relance ;
         sibnet est mort (lib/lecteurs.json). On conclut donc tout de suite,
         exactement comme la seconde tentative l'aurait fait ; la relance ne
         sert plus qu'aux vraies erreurs passageres. */
      if (first.v === "fail-404") {
        cachedFailed.add(s.id);
        confirmedAbsent.add(s.id);
        persistProbeCache();
        return markFailed(s.id, ABSENCE_PROUVEE);
      }

      // Transient — wait, then try once more before giving up.
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      if (cancelled || controller.signal.aborted) return;

      const second = await attemptProbe(s);
      if (second.v === "abort" || cancelled) return;
      if (second.v === "ok") {
        cachedConfirmed.add(s.id);
        persistProbeCache();
        seedSourceCache(s.id, second.data);
        if (second.degraded) markDegraded(s.id);
        return markConfirmed(s.id);
      }
      if (second.v === "fail-404") {
        cachedFailed.add(s.id);
        confirmedAbsent.add(s.id);
        persistProbeCache();
        return markFailed(s.id, ABSENCE_PROUVEE);
      }
      // Two transient failures in a row — call it broken. NOT added to
      // confirmedAbsent: transient anti-bot failures must not be published as a
      // permanent absence (would hide a working host for the snapshot's TTL).
      cachedFailed.add(s.id);
      persistProbeCache();
      markFailed(s.id, "Source unavailable");
    };

    // Sliding-window pool: as soon as one probe settles, the next one starts —
    // instead of waiting for a whole batch (Promise.all) to finish. A single
    // slow server no longer holds up every chip behind it, so the selector
    // fills in continuously rather than in stuttering paquets.
    const runPool = async (servers, concurrency) => {
      let idx = 0;
      const worker = async () => {
        while (!cancelled) {
          const i = idx++;
          if (i >= servers.length) return;
          await probe(servers[i]);
        }
      };
      const n = Math.min(concurrency, servers.length);
      await Promise.all(Array.from({ length: n }, worker));
    };

    // Server-side availability hydration: a cross-visitor snapshot of which
    // servers resolved for this (anime, episode, lang) last time anyone
    // watched it. Pre-marks the chips green at first paint even on a COLD
    // visit (sessionStorage only helps within the same tab). A single Redis
    // GET; failure is silently ignored.
    //
    // CPU WIN: snapshot-confirmed servers are TRUSTED — we add them to
    // cachedConfirmed so the probe fan-out below SKIPS them. /api/v2/source is
    // by far the most CPU-expensive endpoint (multi-provider scrape + cheerio),
    // and re-probing every known-good server on every visit was burning the
    // bulk of our Vercel Fluid budget. The snapshot already tells us the server
    // works; we don't re-scrape just to repaint a chip that's already green.
    //
    // Trade-off: the prefetch source cache isn't seeded for trusted servers, so
    // clicking one fires a single /api/v2/source call (fast — Redis positive
    // cache hit if warm, one scrape if cold). That single on-demand resolve is
    // far cheaper than fan-out re-scraping every server up front. A stale
    // snapshot self-corrects: the on-select fetch flips the chip via markFailed
    // if the server is actually dead now.
    const hydrateFromServer = async () => {
      try {
        /* La requete partagee (lib/watch/dispo.ts) : deja lancee par
           l'intention sur le lien ou par l'episode precedent, elle est reprise
           ici au lieu d'etre refaite. */
        const d = await chargeDispo(info.id, epiNumber, sub);
        if (!d || cancelled) return;
        const servers = d.ok;
        const absent = d.absent;
        if (Array.isArray(servers)) {
          for (const id of servers) {
            // Trust the snapshot: paint the chip AND suppress the re-probe.
            cachedConfirmed.add(id);
            snapshotOk.add(id);
            if (typeof markConfirmed === "function") markConfirmed(id);
          }
        }
        if (Array.isArray(absent)) {
          // Snapshot-absent servers stay HIDDEN at first paint (we don't paint
          // them green), but we do NOT drop them into cachedFailed — that would
          // make the probe fan-out skip them and re-publish the same absence,
          // freezing a since-recovered host for the whole TTL (18 h). Instead they
          // go into snapshotAbsent so they get a background re-probe this visit:
          // a host that now resolves flips its chip green and re-publishes `ok`.
          for (const id of absent) snapshotAbsent.add(id);
        }
      } catch {
        /* offline / aborted — fall through to the normal probe fan-out */
      }
    };

    (async () => {
      // Kick the snapshot GET now but DON'T block on it yet — it overlaps the
      // active-stream wait + start delay below (both run anyway), so the
      // trusted-server set is ready by the time we compute `remaining` without
      // adding any latency in front of the probe burst.
      const hydrated = hydrateFromServer();

      // 1) Hold the background fan-out until the ACTIVE stream's source has
      //    settled, so the player's own request owns the (small) connection
      //    pool first. Poll the ref with a hard ceiling so a hung active
      //    source never blocks the selector indefinitely.
      const waitForActive = async () => {
        const ceil = Date.now() + 4000; // never wait longer than 4s
        while (
          !activeSourceSettledRef.current &&
          !cancelled &&
          Date.now() < ceil
        ) {
          await new Promise((r) => setTimeout(r, 100));
        }
      };
      await waitForActive();
      /* …puis la PREMIERE IMAGE, pas seulement la source resolue.
         Les sondes partaient 250 ms apres que /api/v2/source ait repondu,
         c'est-a-dire en plein pendant l'extraction de l'embed et le
         chargement du manifeste : huit requetes vers notre API disputant le
         pool de connexions au demarrage que l'utilisateur regarde. Elles ne
         servent qu'a peindre les chips — personne ne les attend. Plafond a
         6 s pour qu'un flux qui ne demarre jamais ne gele pas le selecteur.
         Effet de bord utile : le catalogue frembed (charge au repos) a le
         temps d'arriver, donc on cesse aussi de sonder un hote dont on sait
         deja qu'il n'a pas la serie. */
      /* 11/12/2026 : sur ORDINATEUR on n'attend plus l'image. Nos appels
         d'API partagent une seule connexion HTTP/2 (Cloudflare) et la video
         vient d'un autre domaine : quelques petits JSON en priorite basse ne
         lui disputent rien de mesurable, alors que cette attente retardait
         tous les chips de la duree du demarrage (jusqu'a 6 s quand la video
         tarde — precisement quand on a besoin d'un autre lecteur). Le
         telephone et Save-Data, a la connexion etroite, gardent l'attente. */
      const attendImage = isMobileViewport || saveData;
      const plafond = Date.now() + (attendImage ? 6000 : 0);
      while (!premiereImageRef.current && !cancelled && Date.now() < plafond) {
        await new Promise((r) => setTimeout(r, 150));
      }
      if (cancelled) return;
      await new Promise((r) => setTimeout(r, PROBE_START_DELAY_MS));
      if (cancelled) return;

      // Snapshot must be settled before computing `remaining` so trusted
      // servers are excluded from the fan-out — it almost always finished
      // during the waits above, so this await is effectively free.
      await hydrated;
      if (cancelled) return;

      const remaining = toProbe.filter((s) => {
        if (cachedConfirmed.has(s.id) || cachedFailed.has(s.id)) return false;
        /* Frembed est ecarte quand son catalogue — qu'il publie, et qu'on lit
           une fois par jour — ne contient pas cet anime : c'etaient deux
           sondes (VF et VO) par ouverture pour une reponse connue d'avance,
           sur l'immense majorite des series. Le test est fait ICI et non a la
           construction de la liste : le catalogue arrive au repos, donc apres:
           filtrer trop tot le manquait d'une poignee de millisecondes (mesure
           du 20/09). Catalogue inconnu = on sonde comme avant. */
        if (/^frembed/.test(s.id) && !frembedPossible(info?.id)) return false;
        // Snapshot-absent servers are re-probed only on a fraction of visits
        // (SNAPSHOT_ABSENT_REPROBE_P): a recovered host is still rediscovered
        // within ~1/p visitors (well inside the 18 h snapshot TTL), but we stop
        // paying a per-visit /api/v2/source POST (= an Upstash command) to
        // rediscover an absence a previous visitor already confirmed. This is
        // the dominant steady-state Upstash saving. Servers with NO snapshot
        // verdict yet (genuine unknowns) always probe.
        if (snapshotAbsent.has(s.id) && Math.random() >= chanceAbsent()) {
          return false;
        }
        return true;
      });

      // 2) The active server's source is fetched by fetchStreamSource (its own
      //    effect, priority:"high") — that lights its chip via markConfirmed.
      //    We DON'T separately probe it here: that was a duplicate /api/v2/source
      //    round-trip competing with the very request the player waits on.
      //    Read the LIVE active server (ref), not the one captured when this
      //    effect ran — see activeServerRef. The captured value is the pre-
      //    preference "megaplay" placeholder, and skipping it here is what hid
      //    the Megaplay chip on every visit for a user with a saved preference.
      const liveActive = activeServerRef.current;
      const activeIdx = remaining.findIndex((s) => s.id === liveActive);
      if (activeIdx >= 0) remaining.splice(activeIdx, 1);

      /* Quand MyDubList ne connait pas de doublage francais pour cette serie,
         les sondes VF passent en DERNIER — elles ne sont pas supprimees. Elles
         echoueront presque toujours, mais presque n'est pas toujours : ~2 % des
         titres portent une VF non officielle qu'anime-sama heberge quand meme,
         et c'est ce qui allume leur chip. Les repousser ne coute rien (personne
         n'attend une sonde) et libere le pool pour celles qui ont une chance. */
      if (sansVfRef.current) {
        const vf = (s) => (s.lang === "vf" ? 1 : 0);
        remaining.sort((a, b) => vf(a) - vf(b));
      }

      await runPool(remaining, MAX_CONCURRENT);

      // Publish the confirmed-server snapshot so the NEXT visitor's chips
      // light up instantly (server-side availability cache). Fire-and-forget,
      // never blocks anything; the endpoint collapses concurrent writes so a
      // popular episode costs ~1 Redis write regardless of viewer count.
      // Fold in the active-source fast-path verdicts (the active server is
      // resolved outside this pool, so its result isn't in cachedConfirmed /
      // confirmedAbsent). This is what gets `megaplay` (the default active
      // server) and the user's preferred server into the snapshot at all.
      const publishOk = new Set([
        ...cachedConfirmed,
        ...activeVerdictRef.current.ok,
      ]);
      // PROVEN absences from the active-source path join them: the host itself
      // answered 404 for that upload, which is not something a retry or another
      // visitor will see differently. Ambiguous ones still never get here — see
      // activeVerdictRef's contract.
      const publishAbsent = new Set([
        ...confirmedAbsent,
        ...activeVerdictRef.current.hardAbsent,
      ]);
      // A server can't be both — a confirmation always wins over a stale absence.
      for (const id of publishOk) publishAbsent.delete(id);
      // NE PUBLIER QUE DU NOUVEAU (16/09/2026, jour où le quota Upstash a sauté).
      // `publishOk` contient les serveurs que l'instantané nous a DONNÉS : sans
      // ce test, chaque visite renvoyait au serveur ce qu'il venait de lui
      // dire — une invocation Vercel et deux à trois commandes Upstash par page
      // de lecture, pour réécrire la même valeur. On poste seulement si un
      // serveur change de verdict (nouvel ok, nouvelle absence, ou bascule).
      // Le prix : un instantané qui n'apprend plus rien n'est plus prolongé et
      // expire au bout de ses 6 h ; le visiteur suivant le reconstruit.
      const addsInfo =
        [...publishOk].some((id) => !snapshotOk.has(id)) ||
        [...publishAbsent].some((id) => !snapshotAbsent.has(id));
      if (!cancelled && addsInfo) {
        try {
          fetch("/api/v2/availability", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              aniId: info.id,
              episode: parseInt(epiNumber),
              sub,
              servers: Array.from(publishOk),
              // Stable absences too → the next visitor skips probing these
              // entirely instead of re-scraping to rediscover they're empty.
              absent: Array.from(publishAbsent),
            }),
            keepalive: true,
            priority: "low",
          }).catch(() => {});
        } catch {}
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.id, epiNumber, dub]);

  // ── Iframe-type validators ─────────────────────────────────
  // Historically some iframe hosts (Megaplay, 4Animo) served a 200 HTML error
  // page when the episode didn't exist — the iframe loaded fine so our timeout
  // never fired, and a client-side HTML fetch + bad-marker check caught them.
  // Both servers are gone now (Megaplay is type:"api" with its own extractor;
  // 4Animo was retired), so there are no validators to run and the effect was
  // a no-op (empty map). Removed. If a future iframe server needs the same
  // HTML sanity check, reinstate the attempt/validate retry loop here (its
  // semantics mirror the main probe above).

  // ── Server change handler ──────────────────────────────────
  const handleServerChange = useCallback(
    (serverId) => {
      // When the host has blocked our playback, changing the server (lecteur)
      // is also a playback action — refuse it and explain why.
      if (party?.amPlaybackBlocked) {
        notify.error(t("party.blockedBanner"));
        return;
      }
      /* Un clic est une reprise VOLONTAIRE : on oublie que ce lecteur avait
         echoue, sinon la bascule automatique le tiendrait pour condamne et le
         quitterait aussitot. La memoire ne sert qu'a empecher la ronde
         automatique, jamais a interdire un choix a l'utilisateur. */
      triedFailedRef.current.delete(serverId);
      // Un changement VOULU ne s'annonce pas comme une panne : cf. l'effet
      // d'annonce plus bas, qui ne parle que des bascules subies.
      basculeVoulueRef.current = true;
      setActiveServer(serverId);
      // Le choix devient l'exception de CET anime, et rien d'autre.
      //
      // Avant, ce clic ecrasait `preferred_server`, la preference GLOBALE. Ca
      // n'a plus de sens depuis l'ordre de preference des langues : un seul clic
      // sur une serie qui n'a que du VOSTFR aurait epingle ce serveur pour tout
      // le catalogue et rendu le classement inerte partout ailleurs. Le serveur
      // epingle des Reglages redevient donc ce qu'il pretend etre : un choix
      // explicite, que seule la page Reglages modifie.
      /* …sauf pour un lecteur EXTERNE (megaplay, cf. lib/servers.js). Il
         remplace notre lecteur par le sien, avec son habillage et ses
         publicites : c'est un repli, pas une preference. L'epingler faisait
         qu'un SEUL essai — y compris un essai fait juste pour verifier que
         l'hote repond — condamnait la serie a s'ouvrir sur une interface
         etrangere a chaque visite, alors que nos propres lecteurs la
         servaient. On le choisit donc pour la session, et la prochaine
         ouverture repart du classement normal. */
      if (getServer(serverId)?.lecteurExterne) {
        notify.message(t("player.externalForSession"));
      } else {
        setAnimeServer(aniId, serverId);
        notify.success(t("player.rememberedForAnime"));
      }
      // The URL no longer encodes the server — preference lives entirely
      // in localStorage, so shares/bookmarks don't pin a stale server id
      // and switching players doesn't dirty the browser history.
      // Sync the server across the party. Remote-applied changes bypass this
      // handler (they call setActiveServer directly), so reaching here always
      // means a genuine local action worth broadcasting.
      if (party) party.broadcast("server", { server: serverId });
    },
    [party, t, aniId]
  );

  // ── Keyboard shortcut: cycle to the next player/server ──────
  // The player fires `aniscroll:cycleServer` (it doesn't own the server list).
  // We cycle through the servers IN THE EXACT ORDER THEY'RE SHOWN in the
  // selector (multi → vo → vf, each fastest-first) and with the SAME visibility
  // rules (`shouldShow`), so pressing the shortcut walks the chips left→right,
  // top→bottom just like the UI — never a hidden/failed server.
  useEffect(() => {
    const onCycle = () => {
      const { getServersByLang } = require("@/lib/servers");
      const { serverPerfRankFrozen } = require("@/lib/watch/serverPerf");
      const { shouldShowServer } = require("@/lib/watch/serverVisibility");
      // Meme ordre ET meme regle de visibilite que le selecteur — les deux
      // etaient recopies ici et avaient deja diverge, ce qui faisait atterrir
      // le raccourci sur un lecteur qu'aucun chip n'affichait.
      const groups = getServersByLang(serverPerfRankFrozen);
      /* Plus de second filtre « saute les chips en panne » : depuis le
         30/08/2026 un lecteur en echec n'est plus affiche du tout, donc la
         liste visible est deja la liste des lecteurs sains. Le raccourci et la
         barre parcourent litteralement le meme ensemble. */
      const pool = [...groups.multi, ...groups.vo, ...groups.vf].filter((s) =>
        shouldShowServer(s, activeServer, confirmedServers, failedServers),
      );
      if (pool.length < 2) return; // nothing to cycle to
      const idx = pool.findIndex((s) => s.id === activeServer);
      const next = pool[(idx + 1) % pool.length];
      if (next && next.id !== activeServer) {
        handleServerChange(next.id);
        // Unified notice store — same animated stack as every other notice; the
        // global <NoticeStack> portals it into the player when fullscreen.
        notify(t("player.switchedTo", { name: next.name }));
      }
    };
    window.addEventListener("aniscroll:cycleServer", onCycle);
    return () => window.removeEventListener("aniscroll:cycleServer", onCycle);
  }, [confirmedServers, failedServers, activeServer, handleServerChange, t]);

  /* La bascule automatique s'annonce. Elle partait muette : le lecteur changeait
     sous les yeux sans que rien ne dise lequel avait lache ni pourquoi — d'ou
     « il change tout seul de lecteur » lu comme une panne du site plutot que
     comme le repli qu'elle est. Le filet de securite plus haut affirme deja
     qu'« un lecteur arrete, dont l'erreur est lisible » vaut mieux qu'une
     ronde ; encore faut-il que quelque chose la rende lisible.
     On annonce depuis un effet et non depuis `markFailed` : la cible y est
     choisie dans un updater d'etat, que React n'execute pas forcement au moment
     de l'appel. Ici on lit le fait accompli.
     Ne parle que des bascules SUBIES : un clic pose `basculeVoulueRef`, et un
     changement qui ne suit aucun echec (preference, URL, party) n'est pas une
     panne. */
  useEffect(() => {
    const avant = serveurPrecedentRef.current;
    serveurPrecedentRef.current = activeServer;
    if (avant === activeServer) return;
    if (basculeVoulueRef.current) {
      basculeVoulueRef.current = false;
      return;
    }
    if (!triedFailedRef.current.has(avant)) return;
    const nom = (sid) => SERVERS.find((s) => s.id === sid)?.name || sid;
    notify(t("player.autoSwitched", { from: nom(avant), to: nom(activeServer) }));
  }, [activeServer, t]);

  /* Vers ou renvoyer quand le lecteur courant ne repond pas. La carte d'erreur
     proposait « Passer a Megaplay » en dur — ce qui ne mene nulle part quand
     c'est justement Megaplay qui est en panne. On prend le premier lecteur
     AFFICHE autre que l'actif, avec la meme regle de visibilite que la barre. */
  const lecteurDeSecours = useMemo(() => {
    const { getServersByLang } = require("@/lib/servers");
    const { serverPerfRankFrozen } = require("@/lib/watch/serverPerf");
    const { shouldShowServer } = require("@/lib/watch/serverVisibility");
    const groups = getServersByLang(serverPerfRankFrozen);
    return (
      [...groups.multi, ...groups.vo, ...groups.vf].find(
        (s) =>
          s.id !== activeServer &&
          shouldShowServer(s, activeServer, confirmedServers, failedServers),
      ) || null
    );
  }, [activeServer, confirmedServers, failedServers]);

  /** Le lecteur a plante deux fois de suite : un message et une sortie, jamais un trou. */
  const panneLecteur = useCallback(
    (relance) => (
      <Attente>
        <div className="flex flex-col items-center gap-2 px-4 text-center">
          <p>{t("player.crashed")}</p>
          <button type="button" onClick={relance} className="text-sm text-as-accent underline">
            {t("common.retry")}
          </button>
        </div>
      </Attente>
    ),
    [t],
  );

  // ── Media Session (OS-level now playing) ────────────────────
  useEffect(() => {
    const mediaSession = navigator.mediaSession;
    if (!mediaSession) return;

    const now    = episodeNavigation?.playing;
    const title  = now?.title || info?.title?.romaji;

    // Use the portrait cover for the OS "now playing" artwork. Previously we
    // used the episode thumbnail / bannerImage (wide), which iOS letterboxed
    // into the square artwork slot as an ugly banner. The portrait cover fills
    // the slot cleanly. Declare the real (portrait) aspect so iOS doesn't try
    // to fit it into a 1:1 box.
    const cover =
      info?.coverImage?.extraLarge ||
      info?.coverImage?.large ||
      now?.img ||
      info?.bannerImage;

    mediaSession.metadata = new MediaMetadata({
      title,
      artist: `AniScroll ${
        title === info?.title?.romaji
          ? "- Episode " + numeroAffiche(info?.id, Number(epiNumber))
          : `- ${info?.title?.romaji || info?.title?.english}`
      }`,
      artwork: cover
        ? [
            { src: cover, sizes: "600x900", type: "image/jpeg" },
            { src: cover, sizes: "1200x1800", type: "image/jpeg" },
          ]
        : undefined,
    });
  }, [episodeNavigation, info, epiNumber]);

  // ── Share ────────────────────────────────────────────────────
  const handleShareClick = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Watch Now - ${info?.title?.english || info?.title?.romaji || "AniScroll"}`,
          url: window.location.href,
        });
      } else {
        await navigator.clipboard.writeText(window.location.href);
        notify.success(t("anime.linkCopied"));
      }
    } catch (error) {
      // Panneau de partage referme : ce n'est pas une erreur.
      if (error?.name !== "AbortError") console.error("Error sharing:", error);
    }
  };

  // Ouverture / fermeture de l'editeur de liste.
  // (Il retient la page lui-meme : useScrollLock.)
  function handleOpen()  { setOpen(true); }
  function handleClose() { setOpen(false); }

  /* La vignette de l'episode. Connue des que la liste d'episodes est la,
     c'est-a-dire bien avant la source : d'ou le `preload` en <Head> plus bas.
     Sans lui elle ne commencait a se telecharger qu'au montage du lecteur,
     apres la resolution du flux — plusieurs secondes de retard sur une image
     dont tout le role est de couvrir le premier instant. */
  /* Le poster occupe toute la largeur du lecteur (~1300 px) : il prend la
     variante PLEINE DEFINITION quand elle existe, la tuile de liste gardant sa
     version legere. Sans ca on affichait une screencap ani.zip de 640 px
     agrandie deux fois — d'ou le rendu pixelise signale le 26/08/2026. */
  /* La jaquette ferme la chaine, et ce n'est pas du luxe : c'est ce qui
     garantit qu'il y a TOUJOURS quelque chose a poser quand la premiere frame
     est noire ou blanche.
     Un film ou une OVA n'a le plus souvent aucune image d'episode (il n'y a
     qu'un episode, ni ani.zip ni TMDB n'en fabriquent une vignette), et
     `bannerImage` est frequemment nul chez AniList sur ces formats-la. La
     chaine tombait donc a `undefined` : le `<img class="as-poster">` ne
     chargeait jamais, la garde `!img?.complete || !img.naturalWidth` du
     detecteur de premiere frame renoncait, et l'ouverture restait un
     rectangle noir nu — precisement le cas que le detecteur existe pour
     couvrir.
     Elle est PORTRAIT alors que le cadre est en 16/9, et c'est sans
     consequence : `.as-poster` est en `object-fit: cover`, elle remplit en
     recadrant. Meme repli que les cartes « repris recemment », pour la meme
     raison. Elle reste en DERNIER : une image d'episode dit l'episode, une
     jaquette ne dit que l'oeuvre. */
  const posterUrl =
    episodeNavigation?.playing?.imgHd ||
    episodeNavigation?.playing?.img ||
    info?.bannerImage ||
    info?.coverImage?.extraLarge ||
    info?.coverImage?.large;
  /* Ce qu'on PRECHARGE, qui n'est pas tout a fait ce qu'on affiche : la
     banniere en est exclue. Au premier rendu la liste d'episodes n'est pas
     encore la, `posterUrl` retombe donc sur `info.bannerImage` et on emettait
     un <link rel=preload> pour elle ; la liste arrivait une fraction de seconde
     plus tard, le poster devenait l'image de l'episode, et la banniere
     telechargee ne servait jamais — d'ou l'avertissement « preloaded but not
     used » en console, et une image payee pour rien. Seule l'image propre a
     l'episode merite d'etre demandee en avance : c'est elle qui doit couvrir
     l'ouverture. */
  const posterPreload =
    episodeNavigation?.playing?.imgHd || episodeNavigation?.playing?.img || null;

  /* La premiere image preparee par la fiche, pour CE lecteur et CETTE position
     (lib/watch/premiereImage). Avant que le lecteur soit choisi (premier
     rendu), celui que la fiche a retenu. Un lien horodate vise ailleurs. */
  const [versionImage, setVersionImage] = useState(0);
  useEffect(() => {
    const relis = () => setVersionImage((n) => n + 1);
    window.addEventListener(IMAGE_EVENT, relis);
    // Celle du script du <head> (rechargement, lien direct), deja a l'ecran.
    window.addEventListener("aniscroll:image-depart", adopteImageDepart);
    adopteImageDepart();
    return () => {
      window.removeEventListener(IMAGE_EVENT, relis);
      window.removeEventListener("aniscroll:image-depart", adopteImageDepart);
    };
  }, []);
  // Changement d'episode : seule la video cachee de celui-ci est gardee.
  useEffect(() => {
    lacheVideo(`${aniId}:${parseInt(epiNumber)}`);
    abandonneImage();
  }, [aniId, epiNumber]);
  const imagePrete = useMemo(() => {
    if (typeof window === "undefined" || !aniId) return null;
    if (/[?&]tf?=/.test(window.location.search)) return null;
    const lecteur = serverResolved ? activeServer : getPlannedServer(aniId);
    return premiereImage(
      sourceKey(aniId, parseInt(epiNumber), lecteur, dub ? "dub" : "sub"),
      getResumeTime(aniId, epiNumber),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aniId, epiNumber, dub, serverResolved, activeServer, versionImage]);
  if (typeof window !== "undefined") imageDeLaPage = imagePrete;

  // ── Player ───────────────────────────────────────────────────
  // Memoized JSX — recomputes ONLY when player-relevant state changes.
  // Wrapping as a function component (`function Player(){}` defined inside Watch)
  // would create a new function reference each parent render → React would treat
  // it as a different component type and fully unmount/remount the iframe/HLS
  // player on every probe completion, restarting playback. useMemo avoids this.
  const playerNode = useMemo(() => {
    /* Arrivee sans fiche en memoire (« Regarder » de l'accueil) : la source et
       la navigation peuvent etre pretes AVANT l'info. `info.id` y plantait la
       page entiere (12/12/2026) ; l'adresse porte deja l'identifiant. */
    const idAnime = info?.id ?? Number(aniId);
    const server = getServer(activeServer);
    const needsBackend = server.type === "hls" || server.type === "api";
    const cleFlux = sourceKey(idAnime, parseInt(epiNumber), server.id, dub ? "dub" : "sub");
    const fluxDunAutre = !!hlsData && !hlsData.error && hlsCleRef.current !== cleFlux;

    if (!episodeNavigation || (needsBackend && (hlsLoading || fluxDunAutre))) {
      /* Passe le delai, l'erreur remplace la roue : un spinner qui ne s'arrete
         pas ne dit ni ce qui manque ni quoi faire. C'est le « spinner infini »
         signale le 29/08/2026. */
      if (attenteEpuisee) {
        return (
          <CarteIndisponible
            nom={server.name}
            secours={lecteurDeSecours}
            onSwitch={handleServerChange}
            onReessayer={() => reprendre(true)}
            t={t}
          />
        );
      }
      if (imagePrete) return <AttenteImage image={imagePrete} />;
      return (
        <Attente>
          <Roue />
          {/* L'image de depart, posee par le script du <head> avant que React
              arrive (lib/watch/earlySource) : il n'y touche pas. */}
          <div
            data-image-depart=""
            className="absolute inset-0 overflow-hidden"
            style={{ borderRadius: "var(--video-border-radius, 12px)" }}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: "" }}
          />
        </Attente>
      );
    }

    /* Build the canonical "next episode" URL once so SkipOverlay's
       "Next Episode" button can use it. We mirror exactly what the
       episode list does (see components/watch/secondary/episodeLists.tsx)
       so the navigation feels identical to clicking the next thumbnail
       — same query params (id + num + optional dub), same provider. */
    const nextEp = episodeNavigation?.next;
    const prevEp = episodeNavigation?.prev;
    // Clean ?id= form: `{server}-{episode}` (no AniList id in the middle). Keeps
    // the URL bar tidy and matches what the in-page sync writes on server change.
    const nextEpisodeHref = nextEp
      ? `/en/anime/watch/${nextEp.aniId ?? idAnime}?id=${encodeURIComponent(
          `${activeServer}-${nextEp.number}`
        )}&num=${nextEp.number}${dub ? `&dub=${dub}` : ""}`
      : null;
    // Same shape for the previous episode — surfaced to the player so the
    // "previous episode" keyboard shortcut can navigate.
    const prevEpisodeHref = prevEp
      ? `/en/anime/watch/${prevEp.aniId ?? idAnime}?id=${encodeURIComponent(
          `${activeServer}-${prevEp.number}`
        )}&num=${prevEp.number}${dub ? `&dub=${dub}` : ""}`
      : null;

    if (needsBackend) {
      if (hlsData?.error) {
        return (
          <CarteIndisponible
            nom={server.name}
            secours={lecteurDeSecours}
            onSwitch={handleServerChange}
            onReessayer={() => reprendre(true)}
            t={t}
          />
        );
      }

      // Unified player: Vidstack for direct streams (HLS/MP4 with speed /
      // quality / captions / chromecast / PiP / ambient light), iframe chrome
      // for embed-only hosts (vidmoly, voe, streamtape, hianime).
      const playerKey = `${server.id}-${idAnime}-${epiNumber}-${dub ? "dub" : "sub"}`;
      return (
        <PlayerErrorBoundary key={playerKey} resetKey={playerKey} panne={panneLecteur}>
          <UniversalPlayer
            autoplay={!!autoplay}
            streamData={hlsData}
            sourceMs={sourceMsRef.current}
            pageMs={pageMsRef.current}
            poster={posterUrl}
            image={imagePrete}
            imageCle={cleFlux}
            serverId={server.id}
            nextEpisodeHref={nextEpisodeHref}
            prevEpisodeHref={prevEpisodeHref}
            malId={info?.idMal || null}
            aniListId={idAnime || null}
            episodeNumber={parseInt(epiNumber)}
            title={(info?.title && pickTitle(info.title, titlePref)) || undefined}
            subtitle={`${t("common.episode")} ${numeroAffiche(idAnime, Number(epiNumber))}${
              episodeNavigation?.playing?.title ? ` · ${fixApostrophes(episodeNavigation.playing.title)}` : ""
            }`}
            onEpisodeComplete={handleEpisodeComplete}
            isFinalEpisode={isFinalEpisode}
            isSingleEpisode={isSingleEpisode}
            onFinalEpisodeNearEnd={handleFinalEpisodeNearEnd}
            party={party}
            downloadName={`${(info?.title?.romaji || info?.title?.english || "anime").replace(/\s+/g, "_")}_E${numeroAffiche(idAnime, Number(epiNumber))}${dub ? "_DUB" : ""}`}
            onDoubt={(raison) => {
              diag("doute", { server: server.id, raison });
              prewarmNext(server.id);
            }}
            onPrepareNextEpisode={() => prepareEpisode(nextEp?.number, nextEp?.aniId)}
            estRepli={(id) => {
              /* La langue n°1 n'existe pas pour cet episode : le souvenir de ce lecteur vaut. */
              const premiere = langOrderRef.current?.[0];
              if (!premiere || getServer(id)?.lang === premiere) return false;
              if (sansVfRef.current?.includes(premiere)) return true;
              const absents = new Set([...(dispoConnue(aniId, epiNumber, dub ? "dub" : "sub")?.absent || []), ...triedFailedRef.current, ...failedServers.keys()]);
              return SERVERS.filter((s) => s.lang === premiere && lisibleIci(s)).every((s) => absents.has(s.id));
            }}
            onFirstFrame={() => {
              premiereImageRef.current = true;
              const [ani, ep] = episodeCourantRef.current || [];
              const cle = `${ani}:${parseInt(ep)}`;
              if (imageVueRef.current === cle) return;
              imageVueRef.current = cle;
              // Image la : plus de repli a essayer, ni de seconde video cachee.
              if (chaineActive(ani, parseInt(ep))) arreteLecture(Number(ani));
              lacheVideoDe(cle);
            }}
            onError={(reason) => {
              /* L'adresse de nos copies ne rend rien : /source, qui la controle,
                 avant de declarer ce lecteur mort. */
              /* Un flux direct de la carte (frembed : domaine CDN tournant ; anizone)
                 qui ne joue pas : meme traitement, /source une fois (15/12/2026). */
              if (reason === "carte" || (hlsData?.carte && !hlsData?.clientExtract)) {
                if (!hlsData?.carte) return;
                diag("carte", { server: server.id, morte: true });
                ecarteSourceCarte(idAnime, parseInt(epiNumber), server.id, dub ? "dub" : "sub");
                return void fetchStreamSource(server.id, activeFetchCtrl.current?.signal);
              }
              noteEchec(idAnime, parseInt(epiNumber), server.id);
              markFailed(
                server.id,
                reason || (hlsData?.iframe ? "Iframe load timeout" : "Playback failed")
              );
            }}
          />
        </PlayerErrorBoundary>
      );
    }

    // buildSrc-style server (Megaplay): always an iframe → same universal chrome
    const src = server.buildSrc({
      aniId: idAnime,
      episode: epiNumber,
      dub: !!dub,
    });

    const iframeKey = `${server.id}-${idAnime}-${epiNumber}-${dub ? "dub" : "sub"}`;
    return (
      <PlayerErrorBoundary key={iframeKey} resetKey={iframeKey} panne={panneLecteur}>
        <UniversalPlayer
          streamData={{ iframe: src }}
          poster={posterUrl}
          serverId={server.id}
          nextEpisodeHref={nextEpisodeHref}
          prevEpisodeHref={prevEpisodeHref}
          malId={info?.idMal || null}
          aniListId={idAnime || null}
          episodeNumber={parseInt(epiNumber)}
          onEpisodeComplete={handleEpisodeComplete}
          isFinalEpisode={isFinalEpisode}
          isSingleEpisode={isSingleEpisode}
          onFinalEpisodeNearEnd={handleFinalEpisodeNearEnd}
          party={party}
          onError={(reason) => markFailed(server.id, reason || "Iframe load timeout")}
        />
      </PlayerErrorBoundary>
    );
    // Depend on the party's STABLE callbacks, not the whole `party` object
    // (which changes on every chat/presence update) — otherwise the player
    // rebuilds on each message, restarting playback and breaking sync.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeServer, episodeNavigation, hlsLoading, hlsData, info, aniId, epiNumber, dub, markFailed, prewarmNext, prepareEpisode, handleServerChange, autoplay, handleEpisodeComplete, isFinalEpisode, isSingleEpisode, handleFinalEpisodeNearEnd, fetchStreamSource, party?.onRemote, party?.broadcast, party?.amPlaybackBlocked, panneLecteur, attenteEpuisee, lecteurDeSecours, reprendre, t, imagePrete]);

  // ── Render ───────────────────────────────────────────────────
  // The Watch-Party panel. Rendered in two places: on mobile it sits in the
  // primary column directly under the player (`lg:hidden`), on desktop it lives
  // in the secondary column beside the episode list (`hidden lg:block`). Built
  // once here so both placements stay in sync.
  // AniList lists recommendations as edges around a nullable media node.
  const recommendations = useMemo(
    () =>
      (info?.recommendations?.nodes || [])
        .map((n) => n?.mediaRecommendation)
        .filter(Boolean),
    [info?.recommendations],
  );

  // On desktop the panel sits at the TOP of the secondary column and the
  // episode list follows directly under it, taking the remaining height. The
  // panel is a fixed height (the player's), so what the list loses is bounded.
  /* Le chat occupe-t-il VRAIMENT la colonne de droite ? Replie sur son bouton
     « ouvrir le chat », il ne compte pas : la page reste rangee comme s'il
     n'etait pas la. C'est ce booleen qui fait basculer toute la moitie droite
     de la page — liste d'episodes en rangee 1 ou 2, et disposition de la
     fiche. */
  const partyOpen = !!(party || partyUIOpen) && !partyPanelHidden;

  /* La liste d'episodes est montee a DEUX endroits selon `partyOpen`, jamais
     les deux a la fois. Une seule definition, pour que les deux emplacements
     ne se mettent pas a diverger. */
  const episodeListBlock = (
    <EpisodeLists
      info={info}
      session={sessions}
      map={mapEpisode}
      providerId={provider}
      watchId={watchId}
      /* Changement d'anime depuis la lecture : `info` repasse par null, et la liste
         de l'ancien faisait planter la page (24/12/2026). */
      episode={info ? episodesList : undefined}
      relance={listeKo ? relanceListe : undefined}
      track={episodeNavigation}
      dub={dub}
      /* La duree d'un episode depend de l'ENCODAGE, donc du lecteur : la liste
         a besoin de savoir lequel est actif pour afficher la bonne
         (cf. /api/v2/runtimes). */
      server={activeServer}
    />
  );

  /* Film / OVA / one-shot : il n'y a rien a lister. La colonne de droite ne
     portait qu'une liste d'un seul element, qui redisait ce que le titre au
     dessus du lecteur dit deja, et coutait au lecteur les 26rem que le `min()`
     de la grille lui reserve. On la retire, et le lecteur prend toute la
     largeur que la hauteur d'ecran autorise.
     Le chat, lui, garde sa colonne : c'est le seul autre occupant de cette
     place, et une partie a deux sur un film reste une partie. D'ou le test sur
     `partyPanelBlock` plutot que sur `isSingleEpisode` seul. */
  const soloLayout = isSingleEpisode && !(party || partyUIOpen);

  const partyPanelBlock = (party || partyUIOpen) && (
    partyPanelHidden ? (
      <button
        onClick={() => setPartyPanelHidden(false)}
        className="mb-4 flex items-center gap-2 rounded-full bg-action/20 px-3 py-2 text-sm font-medium text-action hover:bg-action/30"
      >
        <UsersIcon className="h-4 w-4" /> {t("party.openChat")}
      </button>
    ) : (
      /* Le panneau calait sa hauteur sur celle du lecteur (une mesure en px
         passee en variable CSS). Ça tenait tant que la colonne de droite
         descendait jusque sous la fiche : il restait de la place dessous pour
         la liste d'episodes. Depuis que cette colonne s'arrete en bas de la
         barre de serveurs, la hauteur du lecteur, c'est TOUTE la colonne — la
         liste tombait a 46 px, reduite a un bandeau. Les deux se partagent
         maintenant la colonne a parts egales (`flex-1` de part et d'autre),
         ce qui n'a plus rien a mesurer. Sur mobile, le `h-[60vh]` interne
         continue de decider. */
      /* `lg:mb-0` : la marge basse servait a separer le panneau de la liste
         d'episodes, du temps ou elle le suivait dans la meme colonne. La liste
         est descendue d'une rangee ; cette marge ne separait donc plus rien et
         empechait le panneau d'aller jusqu'au bas de la barre de serveurs. */
      /* `max-lg:relative max-lg:z-10` : sur telephone le panneau est juste sous
         le lecteur, la ou s'etale le halo de l'ambilight (des canvas plus larges
         que l'ecran, sans pointeur) — il passait par-dessus et floutait
         l'en-tete. La fiche (details.tsx) est en z-10 pour la meme raison. */
      <div className="mb-4 max-lg:relative max-lg:z-10 lg:mb-0 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        <div className="as-party-box h-[60vh] max-h-[520px] lg:h-full lg:max-h-none lg:min-h-0 lg:flex-1">
          <WatchPartyPanel
            party={party}
            lobby={{ aniId: info?.id, epiNumber, dub, server: activeServer }}
            onClose={() => {
              setPartyPanelHidden(true);
              if (!party) setPartyUIOpen(false);
            }}
          />
        </div>
      </div>
    )
  );

  /* Une page -18 est cachee tant que le reglage n'est pas LU comme allume : pas un instant de contenu. */
  if (info?.isAdult && showAdult !== true) return <AdultBlocked />;

  const titreOnglet = info?.title
    ? `${pickTitle(info.title, titlePref)} · ${t("common.episode")} ${numeroAffiche(info.id, Number(epiNumber))}`
    : "AniScroll";

  return (
    <>
      <Head>
        <title>{titreOnglet}</title>
        {/* Warm DNS + TCP + TLS for the hosts the player is most likely to
            hit, in parallel with the rest of the page render. Saves the
            ~100-300 ms handshake when the actual stream/iframe request
            fires. preconnect handles all three; dns-prefetch is a fallback
            for older browsers that ignore preconnect. */}
        {/* ansembed.net : l'embed du lecteur PAR DEFAUT, que le navigateur lit
            lui-meme (clientVidmoly) — le premier aller-retour hors de chez nous
            sur le chemin de la premiere image. sendvid est retire, sibnet
            mort (lib/lecteurs.json) : plus de connexion ouverte pour lui. */}
        <link rel="preconnect" href="https://ansembed.net" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://vidmoly.to" crossOrigin="anonymous" />
        {/* Warm the video proxy Worker unconditionally: the env var is only a
            build-time override, and when it's unset the player still hardcodes
            the same Worker as its fallback — so preconnect must target the
            resolved base, not gate on the env var being present. */}
        <link rel="preconnect" href={PROXY_BASE} crossOrigin="anonymous" />
        <link rel="dns-prefetch" href={PROXY_BASE} />
        <link rel="dns-prefetch" href="https://ansembed.net" />
        <link rel="dns-prefetch" href="https://vidmoly.to" />
        {/* hls.js ne vient plus de jsDelivr mais du bundle, precharge avec le
            chunk du lecteur (preloadPlayerCode, en tete de ce module). */}
        {/* La vignette de l'episode, demandee des qu'on connait son adresse et
            en haute priorite. Elle est bien consommee — c'est le <img
            class="as-poster"> du lecteur, meme URL — donc pas de « preloaded
            but not used ». Elle ne coute rien de plus : le lecteur allait la
            chercher de toute façon, simplement trop tard pour couvrir
            l'ouverture noire qu'elle est censee couvrir. */}
        {posterPreload && (
          <link
            rel="preload"
            as="image"
            href={posterPreload}
            fetchpriority="high"
          />
        )}
        <meta
          name="title"
          data-title-romaji={info?.title?.romaji}
          data-title-english={info?.title?.english}
          data-title-native={info?.title?.native}
        />
        <meta name="twitter:card"    content="summary_large_image" />
        <meta name="description"     content={episodeNavigation?.playing?.description || info?.description} />
        <meta name="keywords"        content="anime, anime streaming, anime streaming website, anime streaming free" />
        <meta name="robots"          content="index, follow" />
        <meta property="og:type"     content="website" />
        <meta property="og:title"    content={titreOnglet} />
        <meta property="og:description" content={episodeNavigation?.playing?.description || info?.description} />
        <meta property="og:image"    content={episodeNavigation?.playing?.img || info?.bannerImage} />
        <meta property="og:site_name" content="AniScroll" />
        <meta name="twitter:image"   content={episodeNavigation?.playing?.img || info?.bannerImage} />
        <meta name="twitter:title"   content={titreOnglet} />
        <meta name="twitter:description" content={episodeNavigation?.playing?.description || info?.description} />
      </Head>

      {/* Classement des langues — affiche une seule fois (tant que rien n'est
          enregistre), puis reglable depuis Reglages > Lecteur. La validation
          rebascule tout de suite sur le meilleur lecteur du nouvel ordre pour
          l'episode en cours, sinon le choix ne prendrait effet qu'a la page
          suivante. */}
      {langModalOpen && (
        <LangPreferenceModal
          open={langModalOpen}
          onSave={(order) => suisLangues(order)}
        />
      )}

      {/* Editeur de liste — le meme que la page d'info, ouvert par le bouton
          de statut de la fiche. Il porte sa propre surcouche plein ecran, d'ou
          l'absence de <Modal> autour. */}
      {open && info && (
        <ListEditor
          animeId={info.id}
          session={sessions}
          stats={listStatus.status || undefined}
          prg={listStatus.progress}
          max={info?.episodes ?? undefined}
          info={info}
          close={handleClose}
          onSaved={(next) => listStatus.apply(next)}
        />
      )}

      {/* The in-page "report" button (down by the share row) opens
          this modal pre-targeted at the current anime + episode so
          users land directly on the structured Anime-bug tab. */}
      {reportEverOpened && (
        <ReportModal
          isOpen={isOpen}
          setIsOpen={setIsOpen}
          animeContext={
            info
              ? {
                  animeId: info.id,
                  animeTitle: pickTitle(info.title, titlePref),
                  episode: parseInt(epiNumber),
                }
              : null
          }
        />
      )}

      <main className="w-screen h-full">
        <RateModal
          toggle={ratingModalState.isOpen}
          setToggle={setRatingModalState}
          session={sessions}
        />

        <Navbar
          info={info}
          scrollP={20}
          withNav={true}
          shrink={true}
          paddingY={`py-2 ${theaterMode ? "" : "lg:py-4"}`}
        />

        <div className={`mx-auto pt-16 ${theaterMode ? "lg:pt-16" : "lg:pt-20"}`}>

          {/* Theater mode player — no parent bg/overflow so ambient glow can extend outside */}
          {theaterMode && (
            <div
              className="w-full max-h-[84dvh] h-full flex-center"
              style={{ aspectRatio }}
            >
              {playerNode}
            </div>
          )}

          {/* Grille, plus une rangee flex. La description ne vit plus dans la
              colonne de gauche : elle passe SOUS les deux colonnes, pleine
              largeur, et c'est elle qui dictait la hauteur de la liste
              d'episodes (la colonne de droite prend la hauteur de sa rangee).
              Desormais la rangee 1 ne contient que le lecteur et le selecteur
              de serveurs, donc la liste s'arrete pile en bas de celui-ci.
              Une grille, et pas un `flex-row` + un bloc en dessous, parce que
              l'ordre MOBILE doit rester lecteur → serveurs → description →
              episodes : en une colonne c'est l'ordre du DOM qui parle, et le
              placement explicite ne s'applique qu'a partir de `lg`.

              La largeur de la colonne du lecteur se calcule depuis la HAUTEUR
              de l'ecran, et non l'inverse. Le lecteur tire sa hauteur de sa
              largeur (16/9) ; pour que le pli tombe pile sous la barre de
              serveurs — sans laisser depasser le haut de la fiche, qui se
              devinait en bas d'ecran — il faut donc partir de la place
              verticale disponible et la reconvertir en largeur :
              `(100dvh - 143px - 1.125rem) * 16/9`, et cette soustraction se lit
              terme a terme. 143px, c'est tout ce que la colonne porte en plus
              du lecteur, MESURE dans Chrome et pas estime (voir
              tools/browser-check/layout-metrics.mjs) : 80 de padding haut, 12
              de gouttiere, 45 de barre de serveurs, et 6 que la boite du
              lecteur prend au-dela de son 16/9. Les 1.125rem qui suivent sont
              donc, par construction, l'air EXACT qui reste sous la barre.
              C'est LE bord de la page : la marge laterale reprend le meme
              nombre (`calc(100% - 2.25rem)`, 1.125rem de chaque cote), de sorte
              que bas, gauche et droite soient a 18px. Ce n'est pas la gouttiere
              interne (`mt-3`, 12px) qui separe le lecteur de la barre — les
              deux se ressemblent mais ne disent pas la meme chose. Rejouer la
              mesure apres tout changement de hauteur dans cette colonne.
              Cette largeur est exposee en variable (`--player-col`) parce que
              la fiche, en dessous, doit savoir ou s'arrete la colonne du
              lecteur pour aligner ses propres colonnes dessus.
              Le `lg:mt-8` de la fiche (2rem) est plus grand que cet ecart :
              c'est ce qui garantit que rien de la fiche ne se devine sous le
              pli. Les deux valeurs vont ensemble. Le `min()` borne l'affaire : la
              liste d'episodes garde au moins 26rem, et sur un ecran trop haut
              pour etre rempli c'est cette borne qui gagne — le lecteur ne
              s'elargit pas indefiniment pour courir apres le pli. */}
          <div
            id="default"
            /* Une seule colonne quand il n'y a ni liste ni chat a mettre a
               droite (cf. `soloLayout`). Le `min()` perd alors sa reserve de
               26rem — c'etait la place de la liste — et ne garde que la borne
               qui compte vraiment : la hauteur disponible reconvertie en
               largeur, pour que le pli tombe toujours sous la barre de
               serveurs. Les 143px et les 1.125rem sont les memes mesures,
               elles ne dependent pas du nombre de colonnes. */
            className={`${
              theaterMode
                ? soloLayout
                  ? "lg:max-w-[95%] xl:max-w-[80%] lg:grid-cols-[minmax(0,1fr)]"
                  : "lg:max-w-[95%] xl:max-w-[80%] lg:grid-cols-[minmax(0,1fr)_25rem] xl:grid-cols-[minmax(0,1fr)_33rem]"
                : soloLayout
                ? "lg:max-w-[calc(100%_-_2.25rem)] [--player-col:min(100%,(100dvh_-_143px_-_1.125rem)_*_16_/_9)] lg:grid-cols-[var(--player-col)] lg:justify-center"
                : "lg:max-w-[calc(100%_-_2.25rem)] [--player-col:min(100%_-_26rem,(100dvh_-_143px_-_1.125rem)_*_16_/_9)] lg:grid-cols-[var(--player-col)_minmax(0,1fr)]"
            } mx-auto flex w-full flex-col lg:grid`}
          >
            {/* ── Primary column ── */}
            {/* Plain block, as it was before the redesign. It briefly became a
                `flex flex-col`, which is the only layout change this column
                took — and the black bands appeared with it. The player box
                sizes itself from its own aspect-ratio, and that only resolves
                predictably while its ancestors leave its height alone.
                `min-w-0` is a different matter and IS needed: this is a flex
                ITEM of the row above, and a flex item defaults to
                `min-width: auto` — it refuses to shrink below its content's
                min-content width. The recommendations rail is a carousel of
                fixed-width cards, so that width is the whole strip; without
                this the column blew past the viewport and shoved the episode
                list off screen. It constrains width only, never height. */}
            <div
              id="primary"
              className="w-full min-w-0 lg:col-start-1 lg:row-start-1"
            >

              {/* Default (non-theater) player — no parent bg/overflow so ambient glow can extend outside */}
              {!theaterMode && (
                <div
                  className={`w-full flex-center max-lg:px-3 max-lg:pt-3 ${
                    aspectRatio === "4/3" ? "aspect-video" : ""
                  }`}
                >
                  {playerNode}
                </div>
              )}

              {/* Watch-Party panel (mobile) — sits directly under the player,
                  above the server picker. Desktop renders it beside the episode
                  list instead (`hidden lg:block` there, `lg:hidden` here). */}
              {partyPanelBlock && (
                <div className="px-3 pt-4 lg:hidden">{partyPanelBlock}</div>
              )}

              {/* Server selector */}

              <div className="mt-3 px-3 lg:px-0">
                <ServerSelector
                  activeServer={activeServer}
                  onChange={handleServerChange}
                  onPrepare={prepareLecteur}
                  failedServers={failedServers}
                  confirmedServers={confirmedServers}
                  degradedServers={degradedServers}
                />
              </div>

            </div>

            {/* Fiche + synopsis — rangee 2. Elle prend les DEUX colonnes tant
                que le chat n'est pas la ; des qu'il l'est, la liste d'episodes
                descend occuper la colonne de droite de cette rangee, et la
                fiche se replie sur celle du lecteur. */}
            <div
              id="details"
              /* `lg:col-span-2` sur une grille A UNE COLONNE (soloLayout) ne
                 s'etendrait pas : il en CREERAIT une seconde, implicite, et la
                 fiche irait se ranger a cote du lecteur. Une colonne, pas de
                 span. */
              className={`mt-4 flex w-full flex-col gap-5 px-3 max-lg:order-2 lg:col-start-1 lg:row-start-2 lg:mt-8 lg:block lg:px-0 ${
                partyOpen || soloLayout ? "" : "lg:col-span-2"
              }`}
            >
              <Details
                info={info}
                description={info?.description}
                epiNumber={epiNumber}
                listStatus={listStatus.status}
                listResolved={listStatus.resolved}
                onOpenListEditor={() => handleOpen()}
                /* Confinee a la colonne du lecteur dans les DEUX cas : le chat
                   occupe la droite, ou il n'y a pas de colonne de droite du
                   tout (film / OVA). */
                confined={partyOpen || soloLayout}
                title={
                  <div className="min-w-0">
                    {/* Pas de line-clamp : le titre s'affiche EN ENTIER,
                        quitte a passer sur deux ou trois lignes. Il etait
                        coupe a une ligne, et les titres a rallonge (« The
                        Misfit of Demon King Academy II: History's Strongest
                        Demon King Reincarnat… ») perdaient justement la
                        partie qui distingue la saison. `leading-snug` resserre
                        l'interligne pour que l'empilement reste compact. */}
                    <Link
                      href={`/en/anime/${info?.id}`}
                      className="block font-outfit text-lg font-semibold leading-snug text-white hover:underline lg:text-2xl"
                    >
                      {(info?.title && pickTitle(info.title, titlePref)) || t("common.loading")}
                    </Link>
                    <h3 className="font-karla text-sm text-white/45 line-clamp-1">
                      {episodeNavigation?.playing?.number ? (
                        <>
                          {t("common.episode")} {numeroAffiche(info?.id, Number(episodeNavigation.playing.number))}
                          {episodeNavigation.playing.title
                            ? ` · ${fixApostrophes(episodeNavigation.playing.title)}`
                            : ""}
                        </>
                      ) : (
                        <Skeleton width={120} height={16} />
                      )}
                    </h3>
                  </div>
                }
                actions={
                  /* Meme forme que le panneau d'actions de la page d'info : un
                     gros bouton porteur — ici le statut de liste, rendu par la
                     fiche — puis UNE rangee d'actions secondaires de meme
                     poids. Elles avaient ete etagees (« regarder ensemble » sur
                     toute la largeur, puis deux demi-boutons) et etirees sur la
                     hauteur de la fiche : ça faisait trois paves demesures.
                     Meme recette d'icones que la page d'info : des traits, pas
                     de glyphes pleins. */
                  <div className={`grid gap-2.5 ${info?.id ? "grid-cols-3" : "grid-cols-2"}`}>
                    {info?.id && (
                      <button
                        type="button"
                        title={t("party.watchTogether")}
                        disabled={partyUIOpen}
                        onClick={() => {
                          setPartyUIOpen(true);
                          setPartyPanelHidden(false);
                        }}
                        className={WATCH_BTN}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                          <circle cx="9" cy="7" r="4" />
                          <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                        </svg>
                        <span>{t("party.watchTogether")}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      title={t("anime.share")}
                      onClick={handleShareClick}
                      className={WATCH_BTN}
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <circle cx="18" cy="5" r="3" />
                        <circle cx="6" cy="12" r="3" />
                        <circle cx="18" cy="19" r="3" />
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                      </svg>
                      <span>{t("anime.share")}</span>
                    </button>
                    <button
                      type="button"
                      title={t("nav.report")}
                      onClick={() => setIsOpen(true)}
                      className={WATCH_BTN}
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                        <line x1="4" y1="22" x2="4" y2="15" />
                      </svg>
                      <span>{t("nav.report")}</span>
                    </button>
                  </div>
                }
              />
            </div>

            {/* ── Secondary column (episode list) ── */}
            {/* At `lg` the column is a fixed-width BOX and its content is taken
                out of flow (absolute inner). That direction matters: a normal
                flex item is sized by its content, so a 24-episode list made the
                whole row that tall and left a hole between the synopsis and the
                recommendations. Out of flow, the column contributes no height
                at all — it takes the primary column's, and the list scrolls
                inside whatever that is. La largeur, elle, est portee par la
                colonne de la grille et non plus par ce bloc : avec un contenu
                hors flux il serait sinon reduit a rien. Elle n'est plus fixe —
                c'est le reste (`1fr`) une fois le lecteur servi, avec un
                plancher de 26rem inscrit dans le `min()` de la grille.
                En mode cinema le lecteur est AU-DESSUS de la grille, donc la
                rangee ne mesure plus que la barre de serveurs : sans plancher
                la liste s'ecraserait a quelques dizaines de pixels. */}
            {/* Rien a mettre a droite sur un film / une OVA : la colonne n'est
                pas seulement videe, elle n'est pas MONTEE. La laisser vide
                aurait garde son `pt-4` sur mobile et sa piste de grille au
                dessus de lg. */}
            {!soloLayout && (
            <div
              id="secondary"
              className={`relative max-lg:order-1 max-lg:px-3 lg:col-start-2 lg:row-start-1 ${
                theaterMode ? "pt-5 lg:min-h-[30rem]" : "pt-4 lg:pt-0"
              }`}
            >
              <div
                className={`lg:absolute lg:left-4 lg:right-0 lg:bottom-0 lg:flex lg:flex-col ${
                  theaterMode ? "lg:top-5" : "lg:top-0"
                }`}
              >
                {/* Desktop placement — above the episode list, not instead of
                    it. On mobile the panel renders in the primary column under
                    the player instead, and this one is hidden. */}
                {partyPanelBlock && (
                  <div
                    className={`hidden px-3 lg:px-0 ${
                      partyPanelHidden
                        ? "lg:block lg:shrink-0"
                        : "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
                    }`}
                  >
                    {partyPanelBlock}
                  </div>
                )}
                {/* Chat ouvert, la liste ne partage plus cette place : elle
                    descend d'une rangee (voir plus bas). Ici elle disparait
                    donc completement, et le chat prend toute la colonne — meme
                    cadre, meme hauteur que la liste qu'il remplace. */}
                {!partyOpen && (
                  <div className="lg:flex lg:min-h-0 lg:flex-1">{episodeListBlock}</div>
                )}
              </div>
            </div>
            )}

            {/* Rangee 2, colonne de droite — la liste d'episodes quand le chat
                lui a pris sa place au-dessus. Meme montage hors-flux que la
                colonne du haut : elle prend la hauteur que la fiche donne a la
                rangee, donc elle descend jusqu'aux recommandations, et c'est sa
                zone de defilement qui absorbe le reste.
                Le `lg:mt-8` est celui de la fiche, et il n'est pas negociable :
                c'est ce qui met le haut de la liste au niveau de la jaquette et
                du bouton de liste, sur une seule ligne d'horizon. Une gouttiere
                plus serree la faisait flotter entre le chat et la fiche, alignee
                sur ni l'un ni l'autre. */}
            {partyOpen && (
              <div className="relative mt-4 max-lg:order-1 max-lg:px-3 lg:col-start-2 lg:row-start-2 lg:mt-8">
                <div className="lg:absolute lg:inset-0 lg:left-4 lg:flex lg:flex-col">
                  {episodeListBlock}
                </div>
              </div>
            )}
          </div>

          {/* Recommendations — the info page's own carousel, moved OUT of the
              details column so the rail spans the whole page width (both
              columns) instead of stopping at the episode list's left edge. */}
          {recommendations.length > 0 && (
            <div
              className={`${
                theaterMode
                  ? "lg:max-w-[95%] xl:max-w-[80%]"
                  : "lg:max-w-[calc(100%_-_2.25rem)]"
              } mx-auto mt-6 w-full min-w-0 px-3 lg:px-0 ${v2Styles.tokens}`}
            >
              <Recommendations
                items={recommendations}
                forTitle={
                  (info?.title && pickTitle(info.title, titlePref)) ||
                  t("anime.thisAnime")
                }
              />
            </div>
          )}
        </div>
      </main>

      {/* La page se terminait sur la rangee de recommandations, sans rien
          derriere : toutes les autres pages du site ferment sur ce pied.
          Il prend la largeur des colonnes du dessus — la meme expression qu'a
          `#default` et que la rangee de recommandations — sans quoi il se
          resserrait a 80 % sous un contenu a 95 %. */}
      <Footer
        widthClass={`w-[90%] ${
          theaterMode ? "lg:w-[95%] xl:w-[80%]" : "lg:w-[calc(100%_-_2.25rem)]"
        }`}
      />
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

// Build a watch URL with the TWO path segments the [...info] route needs
// (`/{aniId}/{provider}`). Pushing a single-segment pathname made Next update
// the URL bar without re-running getServerSideProps, so a party redirect changed
// the address but not the page ("redirigé mais la page ne se met pas à jour").
// Mirrors the form used everywhere else in the app, with ?party preserved.
function buildWatchUrl(aniId, ep, dub, server, roomId) {
  const provider = server || DEFAULT_SERVER_ID;
  const params = new URLSearchParams({
    id: `${provider}-${ep}`,
    num: String(ep),
  });
  if (dub) params.set("dub", "true");
  if (roomId) params.set("party", String(roomId));
  return `/en/anime/watch/${aniId}/${provider}?${params.toString()}`;
}

// Secondary action button, borrowed from the info page's hero so both pages
// look like the same site.
const WATCH_BTN =
  // Fond OPAQUE : ces boutons sont dans la trainee des ambient lights du player,
  // et un rgba(255,255,255,0.04) les laissait completement delaves.
  //
  // Icone ET libelle, et non plus une icone seule : ces boutons occupent
  // desormais une colonne large, ou trois pastilles muettes de 40 px de haut
  // flottaient sans rien dire de ce qu'elles font.
  "flex flex-col items-center justify-center gap-2 rounded-[13px] border border-[#2f3447] bg-[#1a1d29] px-2 py-3.5 text-center text-[11.5px] font-semibold leading-tight text-[#c4c8d4] transition-colors hover:border-[#3d4359] hover:bg-[#242838] hover:text-white disabled:opacity-40";

/* Ce que voit le spectateur quand un lecteur ne repond pas : son nom, et une
   sortie. Elle etait deja ecrite mais INATTEIGNABLE dans les deux cas ou elle
   sert le plus — metadonnees absentes et resolution qui ne revient jamais
   rendaient tous deux un spinner, avant elle. Un seul exemplaire, employe aux
   deux endroits, pour qu'ils ne divergent pas.
   Sans lecteur de secours a proposer, on n'affiche pas de bouton mort. */
function CarteIndisponible({ nom, secours, onSwitch, onReessayer, t }) {
  /* Hors ligne, nommer le lecteur est trompeur : ce n'est pas lui qui est
     indisponible, c'est la connexion. `onLine === false` est le seul sens
     fiable de ce drapeau (il peut mentir dans l'autre). */
  const horsLigne =
    typeof navigator !== "undefined" && navigator.onLine === false;
  return (
    <Attente>
      <div className="flex flex-col items-center gap-2 px-4 text-center">
      <p>
        {horsLigne
          ? t("player.offline")
          : t("player.serverUnavailable", { name: nom })}
      </p>
      <div className="flex items-center gap-4">
        {/* TOUJOURS la, meme sans lecteur de secours. C'etait le seul cas ou
            cette carte devenait un cul-de-sac total : plus aucune sortie hors
            rechargement manuel — qui coute un rendu SSR complet de la page,
            l'operation la plus chere du lot (21/09/2026). */}
        <button
          type="button"
          onClick={onReessayer}
          className="text-as-accent underline text-sm"
        >
          {t("common.retry")}
        </button>
        {secours && (
          <button
            type="button"
            onClick={() => onSwitch(secours.id)}
            className="text-as-accent underline text-sm"
          >
            {t("player.switchTo", { name: secours.name })}
          </button>
        )}
      </div>
      </div>
    </Attente>
  );
}
