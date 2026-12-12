import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
// @ts-ignore — react-dom types not installed but createPortal is exported
import { createPortal } from "react-dom";
import {
  MediaPlayer,
  MediaProvider,
  Track,
  useMediaState,
  isHLSProvider,
  type MediaPlayerInstance,
  type MediaProviderChangeEvent,
} from "@vidstack/react";
import { defaultLayoutIcons } from "@vidstack/react/player/layouts/default";
import HoverPreview from "./HoverPreview";
import StoryboardLayout, { type Storyboard } from "./StoryboardLayout";
import SubtitleSettings from "./SubtitleSettings";
import SkipOverlay from "./SkipOverlay";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
// Overlays that only ever mount behind a condition — kept out of the player
// chunk so they cost nothing to the viewer who never opens them. Each one is
// already guarded at its render site, so deferring the import changes nothing
// about when it appears.
//   ShortcutEditor  — the visual keyboard editor, from the settings menu.
//   VideoStats      — the debug HUD, behind `statsOpen`.
//   FullscreenChat  — watch-party chat, behind `party`; it pulls EmojiButton
//                     and the ~24 kB emoji tables along with it.
const ShortcutEditor = dynamic(() => import("./ShortcutEditor"), { ssr: false });
const VideoStats = dynamic(() => import("./VideoStats"), { ssr: false });
import {
  getKeybindings,
  comboToAction,
  comboFromEvent,
  type ShortcutAction,
} from "@/lib/prefs/keybindings";
const FullscreenChat = dynamic(
  () => import("@/components/watch/party/FullscreenChat"),
  { ssr: false },
);
// @ts-ignore — context module is plain JS, no types
import {
  AMBIENT_BLUR_DEFAULT,
  AMBIENT_BLUR_MIN,
  useWatchProvider,
} from "@/lib/context/watchPageProvider";
import { getServer } from "@/lib/servers";
import {
  beginSession,
  commitSession,
  offSessionEnd,
  onSessionEnd,
  recordSample,
} from "@/lib/watch/serverPerf";
import { useTranslation } from "react-i18next";
import { notify } from "@/lib/notifications/noticeStore";
import {
  setPlayerSurface,
  clearPlayerSurface,
} from "@/lib/notifications/playerSurface";
import type { TFunction } from "i18next";
import { VIDSTACK_FR } from "@/lib/i18n/vidstackFr";
import {
  getResumeTime,
  saveProgress,
  hasWatchedMinute,
  markComplete,
  publishDuration,
} from "@/lib/watch/progress";
import { avecReprise, estMegaplay, ouvrePont } from "@/lib/watch/megaplayBridge";
import { recordWatchToday } from "@/lib/stats/streak";
import { bandwidthKey, FREMBED_BW_KEY, plancherQualite, saveBandwidth, startEstimate } from "@/lib/watch/hlsBandwidth";
import { rememberAnimeHost } from "@/lib/prefs/animeHostMemory";
import { VIDMOLY_HOST_RE } from "@/lib/player/vidmolyDomains";
import { getLoaderMemoire, loadHlsLibrary } from "@/lib/watch/playerCode";
import { FragAvecMemoire } from "@/lib/watch/segmentPreload";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { usePlayerPrefs, setPlayerPrefs, getPlayerPrefs } from "@/lib/prefs/playerPrefs";
import { getSyncPrefs } from "@/lib/prefs/syncPrefs";
import {
  claimEpisodeTransition,
  navigateToEpisode,
} from "@/lib/player/episodeTransition";
import {
  setPlayerFullscreen,
  togglePlayerFullscreen,
  usePlayerFullscreen,
} from "@/lib/player/usePlayerFullscreen";
// Proxy base + URL builder: ONE definition in lib/watch/streamUrl, shared with
// the watch page and the prefetch — they must produce the very same string or
// the warmed cache is not the one playback reads. Defaults to the Cloudflare
// Worker (unmetered + edge cache): an empty NEXT_PUBLIC_PROXY_BASE once fell
// back to /api/v2/proxy/m3u8 and took every proxy-routed server down in prod.
import { PROXY_BASE, proxied } from "@/lib/watch/streamUrl";
import {
  masterUnePiste,
  audioDeDepart,
  activePiste,
  baisseNatif,
  blobMaster,
  renouvelleMaster,
  peutLireHlsNatif,
  pistesNatives,
  type NativeMaster,
} from "@/lib/watch/nativeHls";
import { diag, diagSession } from "@/lib/diag";
import { AmbilightEngine } from "./ambilightEngine";
import PremiereImage, { AttenteImage, ratioImage } from "./PremiereImage";
import { annonceSource, prendsVideo, prete, rejoue, type VideoGardee } from "@/lib/watch/videoGardee";
import { frameLooksReal, gardeImageQuittee, type PremiereImage as ImagePrete } from "@/lib/watch/premiereImage";
import * as clientVidmoly from "@/lib/clientVidmoly";

// Trace logger — off by default. Set NEXT_PUBLIC_DEBUG_SOURCE=1 to surface the
// vidmoly-fallback diagnostics. These are EXPECTED control-flow branches
// (client extraction fails → iframe fallback), not real errors, so they don't
// belong in a production console.
const DEBUG = process.env.NEXT_PUBLIC_DEBUG_SOURCE === "1";
const dwarn = DEBUG ? console.warn.bind(console) : () => {};

type Stream = {
  url: string;
  quality?: string;
  isM3U8?: boolean;
  referer?: string;
  /** Skip our local /api/v2/proxy/m3u8 — URL is already through an external
   *  proxy that handles CORS + segment rewriting (e.g. anime-proxy for vidmoly). */
  directUrl?: boolean;
  /** Origin doesn't send Access-Control-Allow-Origin headers (sibnet's cvn
   *  CDN is the canonical case). The <video> element has to be created
   *  WITHOUT `crossorigin="anonymous"` or every Range fetch is blocked by
   *  the browser. Side effect: the canvas-based LiveAmbient sampler can't
   *  read pixel data for this source (tainted canvas), so it falls back
   *  to StaticGlow — small UX cost for actually playing the video. */
  noCors?: boolean;
  /** The URL is a blob: we built in this document (the merged playlist of a
   *  split episode). It must never be handed to the proxy or the download
   *  Worker — they can't resolve a blob from another origin's memory. */
  localFile?: boolean;
  /** HLS audio rendition to pin, as the manifest's LANGUAGE code ("fr", "ja").
   *  Set by sources whose master carries SEVERAL audio tracks, where the chip
   *  the viewer picked — not hls.js's default — decides which one plays
   *  (frembed's VF/VO chips are one file with both). Absent everywhere else,
   *  which leaves hls.js on its own selection. */
  audioLang?: string;
  /** Which of several same-language subtitle tracks this chip wants when the
   *  master ships both a FORCED (on-screen signs only) and a full one:
   *  "forced" suits a dub, "full" a subtitled original, and "none" leaves them
   *  all OFF by default (a French dub) while keeping them in the menu. Absent =
   *  the historical behaviour, which is the safe default for a track list we
   *  know nothing about. */
  subtitlePref?: "forced" | "full" | "none";
  /** Lecture HLS NATIVE (anizone) : le master demonte, que le navigateur
   *  remonte avec UNE piste son (cf. lib/watch/nativeHls). Present = hls.js
   *  n'est pas utilise, le CDN refusant tout XHR venu d'ailleurs. */
  native?: NativeMaster;
  /** Planche de vignettes de l'hote (anizone) : l'apercu de survol des flux
   *  `noCors`, qui n'ont pas HoverPreview (cf. StoryboardLayout). */
  storyboard?: Storyboard;
};

type Subtitle = {
  file?: string;
  url?: string;
  label?: string;
  kind?: string;
  language?: string;
  default?: boolean;
  /** Format du fichier quand ce n'est pas du WebVTT (anizone : "ass"). Vidstack
   *  lit tout en VTT sans lui, et une piste .ass arrive alors vide. */
  type?: "vtt" | "srt" | "ass" | "ssa";
};

export type UniversalStreamData = {
  streams?: Stream[];
  sources?: Stream[];
  iframe?: string;
  subtitles?: Subtitle[];
  referer?: string;
  error?: boolean;
  /** Server hands the browser an embed URL to fetch itself, so the IP-bound
   *  master.m3u8 token is issued to the user's IP — segments then stream
   *  straight from the host CDN with no proxy. UniversalPlayer runs the
   *  extractor on mount; if it fails, falls back to the iframe field.
   *
   *  `vidmoly-multipart` is the same deal for an episode the host split across
   *  several files (lib/multipartEpisodes.js): every part is extracted, then
   *  their playlists are merged into ONE local blob playlist. Everything below
   *  this component therefore sees a single stream of the full duration. */
  clientExtract?:
    | { type: "vidmoly"; embedUrl: string }
    | { type: "vidmoly-multipart"; embedUrls: string[] };
};

type Props = {
  streamData: UniversalStreamData | null;
  poster?: string;
  /** La premiere image de la video, decodee d'avance par la fiche : affichee
   *  jusqu'a ce que la video ait peint la sienne. Lue au montage seulement. */
  image?: ImagePrete | null;
  /** Sous quelle cle garder l'image de l'episode qu'on quitte (`sourceKey`). */
  imageCle?: string;
  /** Temps qu'a pris la resolution de la source (/api/v2/source), en ms — 0
   *  quand elle sortait deja du cache de prechauffage. Affiche dans l'overlay
   *  « stats for nerds », premier poste du decoupage du demarrage. */
  sourceMs?: number;
  /** Tout ce qui precede la demande de source — navigation, hydratation,
   *  lecture des preferences — en ms. Meme usage que `sourceMs`. */
  pageMs?: number;
  onError?: (reason?: string) => void;
  /** Le « suivant » devient imminent (debut de l'ED, ou fin de l'episode) :
   *  la page prepare le FLUX du prochain episode. Declenche a l'APPARITION du
   *  bouton et non a son survol, sans quoi l'enchainement automatique — qui ne
   *  survole rien — repartirait a froid. */
  onPrepareNextEpisode?: () => void;
  /** La video a decode sa premiere image. La page s'en sert pour lancer ce
   *  qu'elle avait mis en attente derriere le demarrage (les sondes de chips). */
  onFirstFrame?: () => void;
  /** Le lecteur repond encore mais rien n'arrive (extraction qui traine, aucune
   *  premiere image, erreurs de chargement a repetition). La page s'en sert
   *  pour preparer le lecteur SUIVANT pendant que celui-ci finit ses essais —
   *  cf. le bloc « Doute, puis constat de mort ». Jamais plus d'une fois par
   *  source, et sans interrompre la lecture en cours. */
  onDoubt?: (reason: string) => void;
  ambient?: boolean;
  serverId?: string;
  /** Used as the download filename when the user hits the download button. */
  downloadName?: string;
  /** Persisted player preference — defaults to false. */
  autoplay?: boolean;
  /** Pre-computed URL for the next episode. SkipOverlay surfaces a
   *  "Next Episode" button during the outro segment (and in the last
   *  30 s of the episode) when this is non-null. */
  nextEpisodeHref?: string | null;
  /** Pre-computed URL for the previous episode. Used by the "previous
   *  episode" keyboard shortcut. Null on the first episode. */
  prevEpisodeHref?: string | null;
  /** MAL id for the anime — used as the AniSkip fallback key. Null
   *  when MAL doesn't have a matching entry (rare). */
  malId?: number | null;
  /** AniList id — preferred lookup key (our skip proxy hits
   *  Anime-Skip with this via findShowsByExternalId). */
  aniListId?: number | null;
  /** 1-based episode number for the skip-times lookup. */
  episodeNumber?: number;
  /** Fired once when the episode reaches its natural end. The watch page wires
   *  this to the list sync engine (local list + optional AniList push). Kept as
   *  a callback (not called directly here) because the player has no access to
   *  the AniList `info` / session needed to build the sync payload. */
  onEpisodeComplete?: (info: { aniListId: number; episodeNumber: number }) => void;
  /** True when the episode being watched is the FINAL one of the anime. Lets
   *  SkipOverlay surface the rate popup slightly BEFORE it ends. */
  isFinalEpisode?: boolean;
  /** True for single-episode works (film / OVA) — rate popup waits till 95%. */
  isSingleEpisode?: boolean;
  /** Fired once when the final episode is nearly over (a few seconds before the
   *  end). The watch page opens the rate popup from here. */
  onFinalEpisodeNearEnd?: () => void;
  /** Watch 2gether context (from useWatchParty). When present, the player
   *  broadcasts local play/pause/seek/rate and applies remote ones. Optional —
   *  the player works identically when null/undefined. */
  party?: import("@/lib/watch2gether/useWatchParty").PartyContext | null;
};


// hls.js tuning for snappy seeking. The defaults buffer only ~30s ahead and
// keep almost no back-buffer, so every seek forces a fresh network round-trip —
// and each megaplay segment goes through our proxy → CDN. That round-trip is
// fast for popular titles (JJK: edge-cached at the Worker) but slow for less
// popular ones (SnK / Demon Slayer: cache miss → origin fetch). The fix is to
// buffer far MORE aggressively so a seek usually lands in data we already
// fetched, and to prefetch ahead of playback so the buffer stays deep.
//
// (An earlier version cut these buffers + dropped startFragPrefetch to chase
// the "video resets near the end" bug. That bug's real cause was elsewhere —
// the chapters-VTT blob being rebuilt on a sub-second durationchange, since
// fixed by quantizing the duration — so the buffer cuts were unnecessary and
// just made seeking slow. Restored here.)
/* LECTURE PROGRESSIVE (30/10/2026). Sans elle, hls.js attend qu'un segment soit
   ARRIVE EN ENTIER avant d'en donner le moindre octet au decodeur : 5 a 10 Mo en
   1080p chez frembed, soit 1 s sur fibre et plusieurs en 4G avant la premiere
   image, et autant apres chaque saut (mesure : +5 min = 2,5 s). Avec elle, le
   segment est decode AU FIL de son telechargement (FetchLoader en flux) : la
   lecture repart des que le debut est la, dans la meme qualite, et la suite
   arrive pendant qu'on regarde.
   Condition de hls.js : le chargeur des SEGMENTS doit etre le sien. Le chargeur
   a memoire (lib/watch/hlsPreload) ne sert que des manifestes, il est donc pose
   en `pLoader` (playlists) et non plus en `loader`.
   Gain reel seulement sur les segments MPEG-TS (megaplay, vidmoly) : frembed
   livre un seul bloc fMP4 de 5 Mo par segment (verifie le 30/10), qu'aucun
   navigateur ne decode avant la fin.
   ETEINT PAR DEFAUT apres mesure (30/10, megaplay, 3 paires au banc
   player-timeline, segments deja en cache du Worker) : aucun gain lisible — un
   segment de 0,8 Mo servi a 6 Mo/s arrive en 0,15 s, il n'y a rien a gagner a
   le decoder plus tot — et un saut a 10,6 s observe une fois avec, jamais
   sans. Reste a juger sur vidmoly (segments TS de 20 s, ~9 Mo) et sur un
   megaplay froid, la ou le segment met des secondes a arriver.
   Interrupteur : localStorage `aniscroll:hlsProgressive` = "1" l'allume sur un
   navigateur, "0" l'eteint (banc : SEED_LS). */
const HLS_PROGRESSIVE = false;
/* ALLUME pour megaplay et vidmoly (decision de Luc, 30/10) : segments MPEG-TS,
   les seuls que le mode progressif decode avant la fin. Gain mesure sur un
   megaplay au CDN lent (276 Ko/s) : premiere image a 4,2 s au lieu de 15,4 s.
   frembed (un seul bloc fMP4 par segment) n'y gagnerait rien : reste eteint.
   ET ansembed depuis le 27/11/2026 (le serveur par DEFAUT, memes segments TS
   de ~10 Mo en 1080p sur le reseau vmpx) : premiere image a 1,63 s contre
   3,90 s (medianes de 3 passages, player-timeline, Frieren ep1 sur dev), et
   bien plus reguliere (1,57-1,68 s contre 3,3-8,2 s). Le segment n'a plus a
   etre entier pour etre decode. */
const PROGRESSIF_HOTES = (serverId?: string | null) =>
  serverId === "megaplay" || /^(voiranime-vidmoly|animesama-ansembed)/.test(serverId || "");
function progressifActif(serverId?: string | null): boolean {
  try {
    const v = localStorage.getItem("aniscroll:hlsProgressive");
    if (v === "1") return true;
    if (v === "0") return false;
  } catch {
    /* stockage indisponible : le defaut */
  }
  return HLS_PROGRESSIVE || PROGRESSIF_HOTES(serverId);
}

// Default HLS tuning — optimised for PROXIED, edge-cached sources (megaplay).
// The Worker cache absorbs repeated segment fetches, so we can buffer deep and
// aggressively: forward seeks land in already-fetched data, and re-fetches on a
// warm cache are ~free (52 ms edge HIT).
const HLS_CONFIG = {
  lowLatencyMode: false,
  // Buffer well ahead so forward seeks land in already-fetched data. The byte
  // cap (maxBufferSize) is the real ceiling for HD; the seconds caps just let
  // hls.js keep filling when bandwidth is there.
  maxBufferLength: 60,
  maxMaxBufferLength: 240,
  maxBufferSize: 120 * 1000 * 1000, // 120 MB — freed on player unmount
  // Keep a deep back-buffer so rewinds / small back-seeks are instant too.
  backBufferLength: 90,
  // Prefetch the first fragment before playback starts and keep the loader
  // working ahead of the playhead — the biggest win for "click far ahead and it
  // loads fast". Safe now that the end-reset cause is fixed.
  startFragPrefetch: true,
  // Start at max quality immediately (skip the ABR ramp-up) — the edge cache
  // makes even top-rung segments cheap, so there's no reason to start low.
  startLevel: -1,
  // MegaCloud's origin is INTERMITTENTLY slow: a cold segment can dribble in at
  // ~100 KB/s and take 10-14 s (verified — the CDN throttles the odd segment,
  // it's their server, we can't speed it up). The default fragLoadingTimeOut
  // (20 s) is fine, but the OLD short fragLoadingMaxRetryTimeout (10 s) meant
  // hls.js would ABANDON a 14 s segment and re-request it from scratch — making
  // the stall worse. We give it room to finish instead: a long per-fragment
  // timeout, patient retries, and a DEEP buffer (above) so playback rides on the
  // 60-240 s of already-fetched data while one slow segment finishes in the
  // background. Net effect: a slow MegaCloud segment becomes invisible instead
  // of a freeze — the fix for "sometimes megaplay lags, sometimes it's perfect"
  // (perfect = cache HIT / fast segment; lag = cold + throttled segment).
  fragLoadingTimeOut: 40000,
  fragLoadingMaxRetry: 4,
  fragLoadingRetryDelay: 1000,
  fragLoadingMaxRetryTimeout: 60000,
  progressive: HLS_PROGRESSIVE,
  // Don't stall on tiny gaps between segments (some megaplay encodes have a few
  // ms of PTS drift at boundaries); jump them instead of buffering forever.
  maxBufferHole: 0.5,
  nudgeMaxRetry: 10,
};

// HLS tuning for DIRECT, fragile CDNs (vidmoly). These are NOT cached and the
// CDN cuts connections (ERR_EMPTY_RESPONSE) when hammered — so we buffer more
// GENTLY: a smaller working set, fewer/slower retries so a hiccup doesn't burst
// a retry storm, and a bigger nudge tolerance so playback rides over a briefly
// missing segment instead of stalling. The goal is resilience, not depth.
const HLS_CONFIG_DIRECT = {
  lowLatencyMode: false,
  // Buffer DEEP ahead. Vidmoly's ERR_EMPTY_RESPONSE mostly comes from the CDN
  // dropping a keep-alive connection when hls.js re-opens one just-in-time. A
  // deep buffer keeps the loader working far ahead of the playhead, so playback
  // rides on already-fetched data and never waits on the segment that failed —
  // the failed one is simply retried in the background while you keep watching.
  // hls.js still fetches sequentially (no burst), so this doesn't trip a rate
  // cutoff; it just stops the "load a segment right as you need it" pattern that
  // makes a dropped connection visible as a stall.
  maxBufferLength: 60,
  maxMaxBufferLength: 180,
  maxBufferSize: 100 * 1000 * 1000, // 100 MB
  backBufferLength: 60,
  startFragPrefetch: true,
  startLevel: -1,
  // Patient, spaced-out retries: on ERR_EMPTY_RESPONSE the CDN needs a beat
  // before it answers again — retrying instantly just gets cut again. But keep
  // trying a good while (deep buffer buys the time) so a transient cut recovers
  // silently instead of surfacing as an error.
  fragLoadingMaxRetry: 6,
  fragLoadingRetryDelay: 800,
  fragLoadingMaxRetryTimeout: 30000,
  // Jump slightly larger gaps without stalling (direct CDNs drop the odd
  // segment); combined with the error-recovery handler this avoids freezes.
  maxBufferHole: 1,
  nudgeMaxRetry: 10,
  progressive: HLS_PROGRESSIVE,
};

/* Debit memorise et depart du lecteur : cf. lib/watch/hlsBandwidth.ts. */

// Never auto-resume into the last few seconds of an episode — at that point
// the episode is effectively done, so we'd rather start it (or the next one)
// clean than drop the user onto the end card.
const END_GUARD = 15;

/**
 * Ou la lecture doit commencer : le `?t=` d'un lien (s'il vise CE lecteur), ou
 * le point de reprise sauvegarde. UN seul calcul, lu par la reprise (qui pose
 * `currentTime`) ET par hls.js (`startPosition`) — sans ce dernier, hls.js
 * telechargeait d'abord le debut de l'episode, puis sautait. Sur megaplay, dont
 * le CDN livre ~100 Ko/s, ce segment inutile coutait 5 a 15 s et le lecteur
 * abandonnait (journal diag du 29/09/2026 : 4 s en tampon a 0:00, saut a 146,
 * « No first frame » a 12 s).
 */
/** `?tf=<secondes>` : instant dans l'horloge du fichier (cf. cibleDepart). */
function lireTf(): number | null {
  try {
    const v = parseFloat(new URLSearchParams(window.location.search).get("tf") || "");
    return Number.isFinite(v) && v >= 0 ? v : null;
  } catch {
    return null;
  }
}

/* Cible d'un lien (`?t=` / `?tf=`), retenue des qu'elle est LUE et jusqu'a ce
   qu'elle soit ATTEINTE — plus « consommee une fois, oubliee au bout de 30 s ».
   Le lecteur peut naitre tard (vidmoly : extraction dans le navigateur), etre
   remonte (changement de qualite, recuperation d'erreur hls.js) ou ne pas
   connaitre sa duree au premier evenement : chacun de ces cas relit la cible,
   `tf` compris. Avant, l'URL etait nettoyee au premier passage et le souvenir
   ne gardait que la position grossiere (megaplay, Luc, 01/10/2026 : le lien se
   posait sur l'image puis la lecture revenait au minutage sauvegarde). Le
   delai n'est plus qu'un garde-fou contre une cible qui trainerait. */
let cibleLien: { cle: string; at: number; tf: number | null; quand: number; atteinte: boolean } | null = null;
const CIBLE_LIEN_MS = 10 * 60_000;
/* Lecteurs pour lesquels on a deja dit que le minutage du lien ne s'applique
   pas : une fois par (episode, lecteur), pas a chaque remontage. */
const lienSignale = new Set<string>();

/* Reperes `?marks=` du releve OP/ED, gardes pour l'onglet : l'URL est reecrite
   au fil de la lecture (cf. l'effet « Reperes du releve »). */
let reperesLien: { cle: string; marks: number[] } | null = null;

/** Le lien vise un AUTRE lecteur que celui qui joue : son id, sinon null. Un
 *  minutage vaut pour un fichier (frembed ouvre Railgun S avec 16 s de plus
 *  que megaplay) ; quand la page a du basculer, on ne l'applique pas — mais on
 *  le dit, au lieu de demarrer a 0:00 sans un mot (SnK sur voir-anime, que la
 *  table player_map donnait absent : Luc, 02/10/2026). */
function lienPourAutreLecteur(serverId: string | undefined): string | null {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("t") == null && q.get("tf") == null) return null;
    const pour = q.get("server");
    return pour && serverId && pour !== serverId ? pour : null;
  } catch {
    return null;
  }
}

/** Le `tf` de la cible en cours pour cet episode (cf. cibleLien). */
function tfDuLien(
  aniListId: number | string | null | undefined,
  episodeNumber: number | string | null | undefined,
): number | null {
  const c = cibleLien;
  return c && !c.atteinte && c.cle === `${aniListId}:${episodeNumber}` ? c.tf : null;
}

function cibleDepart(
  serverId: string | undefined,
  aniListId: number | string | null | undefined,
  episodeNumber: number | string | null | undefined,
): { at: number; depuisUrl: boolean } {
  let urlAt = 0;
  try {
    const q = new URLSearchParams(window.location.search);
    const p = q.get("t");
    /* Un `t` vaut pour UN fichier. Quand le lien nomme son lecteur (`server=`)
       et que la page a du basculer sur un autre, la meme seconde tombe
       ailleurs : frembed ouvre Railgun S avec 16 s de plus que megaplay
       (28/09/2026). On ne l'applique alors pas. */
    const pourServeur = q.get("server");
    const autreFichier = !!pourServeur && !!serverId && pourServeur !== serverId;
    if (p != null && !autreFichier) urlAt = Math.max(0, parseInt(p, 10) || 0);
    /* `tf` : un instant dans l'horloge du FICHIER (page de releve OP/ED, ligne
       « Flux » des stats), au centieme. On charge 3 s avant ; `resume` se cale
       ensuite a l'image pres une fois le recalage hls.js connu. */
    const f = lireTf();
    if (f != null && !autreFichier) urlAt = Math.max(0, Math.floor(f - 3));
  } catch {}
  const cle = `${aniListId}:${episodeNumber}`;
  if (urlAt > 0) {
    const tf = lireTf();
    if (!cibleLien || cibleLien.cle !== cle || cibleLien.atteinte || cibleLien.at !== urlAt) {
      cibleLien = { cle, at: urlAt, tf, quand: Date.now(), atteinte: false };
    }
    return { at: urlAt, depuisUrl: true };
  }
  if (cibleLien && cibleLien.cle === cle && !cibleLien.atteinte && Date.now() - cibleLien.quand < CIBLE_LIEN_MS) {
    return { at: cibleLien.at, depuisUrl: true };
  }
  if (aniListId == null || episodeNumber == null) return { at: 0, depuisUrl: false };
  return { at: getResumeTime(aniListId, episodeNumber), depuisUrl: false };
}

// An "ed" segment sitting in the first half of an episode is a mis-tagged
// marker (recap, swapped op/ed), not the real ending — trusting it would
// declare the episode watched a few minutes in.
const OUTRO_MIN_FRACTION = 0.5;

/**
 * Start of the episode's ending (ED), or null when there's no usable one.
 * Segments arrive already clamped/sanity-filtered from SkipOverlay; we only
 * add the back-half guard above and take the earliest qualifying ED.
 */
function getOutroStart(
  segments: Array<{ start: number; end: number; type: string }> | undefined,
  duration: number,
): number | null {
  if (!segments?.length || !(duration > 0)) return null;
  let best: number | null = null;
  for (const s of segments) {
    if (s.type !== "ed") continue;
    if (s.start < duration * OUTRO_MIN_FRACTION) continue;
    if (best == null || s.start < best) best = s.start;
  }
  return best;
}

/**
 * LiveAmbient — la lumiere d'ambiance derriere le lecteur.
 *
 * DEPUIS LE 03/10/2026 : LEUR code. Le moteur de rendu de l'extension
 * « Ambient light for YouTube » (WesselKroos/youtube-ambilight, MIT) est copie
 * sans modification dans lib/vendor/youtube-ambilight ; ambilightEngine.ts
 * l'alimente comme leur orchestrateur. WebGL, et leur projecteur 2D en repli
 * (flux cross-origin sans CORS, refuse par texImage2D). Leurs reglages par
 * defaut, sauf le flou : 5 par defaut et minimum (choix de Luc).
 * Le meme jour l'ont precede des reecritures maison (anneaux fins, puis une
 * reecriture en Canvas 2D de leurs formules) : jamais tout a fait leur rendu.
 *
 * Avant : UNE copie de l'image, agrandie au-dela du lecteur, floutee de 72 px,
 * sur-saturee — la structure de la lumiere du survol de carte (TrailerStage).
 *
 * POURQUOI LA PILE EST PARTIE (a l'epoque), mesure a l'appui (meme instrument sur les deux,
 * bande de 30 px juste a l'exterieur, sur une scene orange saturee) :
 *
 *     lecteur, ancienne pile   image s42 l50   ->   halo s82 l39
 *     carte au survol          image s15 l16   ->   halo s27 l18
 *
 * La carte garde la clarte de l'image ; l'ancien lecteur en perdait un
 * cinquieme. La cause est arithmetique et non esthetique : la copie la plus
 * INTERIEURE de la pile (celle qui portait 13 % du resultat) s'arrete
 * exactement au bord du lecteur, donc elle ne participe pas au halo — la ou la
 * lumiere se voit, il manquait toujours une part du total, et ce qui manque
 * est remplace par du noir. D'ou une lumiere plus sombre et plus lourde que
 * l'image, pendant que la sur-saturation, elle, s'appliquait bien. Sombre et
 * sursature : c'est la definition d'une couleur qui n'est pas la bonne.
 *
 * Deuxieme raison, moins visible mais reelle : les cinq echelles pesaient
 * presque autant les unes que les autres (0,13 a 0,25 apres composition), et
 * elles echantillonnent des endroits differents de l'image — a 600 px du
 * centre, les points sources vont de 455 a 600 px. Le halo d'un bord etait
 * donc tire vers le centre du cadre au lieu de dire la couleur de ce bord.
 *
 * Une seule copie n'a ni l'un ni l'autre de ces defauts, et coute cinq fois
 * moins cher au compositeur (un flou de 72 px au lieu de cinq).
 *
 * Le canvas reste petit (320x180) et c'est le `scale()` CSS qui l'agrandit :
 * un <canvas> etire par sa propre taille est reechantillonne au plus proche
 * voisin par la plupart des navigateurs — grille de pixels visible — alors
 * qu'un transform CSS passe par le GPU et son filtrage bilineaire.
 *
 * Z-index : le calque est a -1, derriere le lecteur (z:0), qui masque donc le
 * centre de la lumiere et n'en laisse voir que le debordement.
 *
 * Melange temporel : moitie-moitie avec la frame precedente, pour adoucir les
 * coupes de plan.
 */
/** Attente entre les deux lectures qui doivent s'accorder avant que la
 *  vignette couvre quoi que ce soit — et delai laisse a une frame fraichement
 *  decodee pour etre peinte avant qu'on la lise. */
const CONFIRM_MS = 300;
/** Rythme d'attente tant qu'aucune image n'est decodable. */
const POLL_MS = 250;
/** Au-dela, la copie proxifiee ne repondra pas : pas de mesure, pas de
 *  vignette. */
const PROBE_TIMEOUT_MS = 8000;

/* ── Debit : combien de temps l'hote met-il a prendre de l'avance ? ─────────
 *
 * Le critere qui manquait au classement des lecteurs. Demarrage, stall, seek et
 * qualite ne disent rien du DEBIT SOUTENU, et c'est pourtant lui qui separe le
 * mieux les hotes : sibnet sert un MP4 progressif a 674 Ko/s (mesure du
 * 29/08/2026), ce qui ne produit ni stall (on n'a pas encore lance la lecture)
 * ni mauvais seek (on n'a pas encore saute) — seulement une attente.
 *
 * On mesure le temps mis pour constituer RUNWAY_S secondes d'avance devant la
 * tete de lecture. C'est une grandeur comparable entre HLS et MP4 progressif,
 * sans en-tete a negocier (`transferSize` est a 0 en cross-origin sans
 * Timing-Allow-Origin) et sans requete ajoutee.
 *
 * 20 s et non 30 : le plafond de hls.js est a `maxBufferLength: 60`, il faut
 * rester franchement dessous pour que la cible soit atteignable partout.
 */
const RUNWAY_S = 20;
/** Passe ce delai, l'hote n'a pas su prendre 20 s d'avance. C'est un fait, et
 *  il vaut d'etre enregistre — pas ignore. */
const RUNWAY_TIMEOUT_MS = 45_000;

/* Memoire des verdicts. Une ouverture ne change pas : un fichier deja mesure
   n'a pas a l'etre deux fois, et le second visionnage pose la vignette
   instantanement au lieu de rappeler le proxy pendant deux secondes et demie.
   Garde d'un passage a l'autre (localStorage) et non pour la seule session :
   c'est surtout au retour sur un episode que l'attente se voyait.
   Un seul enregistrement, plafonne, plutot qu'une cle par fichier — pour ne pas
   laisser grossir sans fin le stockage du visiteur. */
/* `:v2` depuis que le fondu au BLANC compte lui aussi comme une image vide :
   les fichiers deja mesures sont memorises "vrai" chez ceux qui les ont
   ouverts, et ce verdict-la ne s'invalide ni par un TTL ni par un deploiement.
   L'ancien enregistrement est efface a la premiere ecriture plutot que laisse
   a trainer dans le stockage du visiteur. */
const MEMO_KEY = "as:firstframe:v2";
const MEMO_KEY_LEGACY = "as:firstframe";
const MEMO_MAX = 300;
const memoRead = (path: string): boolean | null => {
  try {
    const all = JSON.parse(localStorage.getItem(MEMO_KEY) || "{}");
    const seen = all[path];
    return seen === 1 ? true : seen === 0 ? false : null;
  } catch {
    return null;
  }
};
const memoWrite = (path: string, lit: boolean) => {
  try {
    const all = JSON.parse(localStorage.getItem(MEMO_KEY) || "{}");
    delete all[path]; // reinsere en queue : l'ordre des cles fait l'anciennete
    all[path] = lit ? 1 : 0;
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - MEMO_MAX)))
      delete all[old];
    localStorage.setItem(MEMO_KEY, JSON.stringify(all));
    localStorage.removeItem(MEMO_KEY_LEGACY);
  } catch {
    /* stockage refuse (navigation privee, quota) — on mesurera a nouveau. */
  }
};

/** Ce qui est A L'ECRAN avant la lecture, donc ce que la lumiere projette. */
type Ecran = "noir" | "image" | "vignette" | "video";

function LiveAmbient({
  playerRef,
  ecran,
  image,
  sansCors,
  blur,
}: {
  playerRef: React.RefObject<MediaPlayerInstance>;
  /** Flou, sur l'echelle de l'extension (leur `blur2`, 5-100). */
  blur: number;
  ecran: Ecran;
  image: ImagePrete | null;
  /** Flux sans en-tete CORS : WebGL le refusera, on part en 2D. */
  sansCors: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const blurRef = useRef(blur);
  blurRef.current = blur;
  /* Par ref : en dependance de l'effet, chaque changement detruisait le moteur
     et en remontait un — la lumiere s'eteignait puis se rallumait. */
  const vueRef = useRef({ ecran, image, sansCors });
  vueRef.current = { ecran, image, sansCors };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    let disposed = false;
    let engine: AmbilightEngine | null = null;
    /* WebGL d'abord ; leur projecteur 2D si WebGL manque, ou des que le flux
       s'avere cross-origin sans CORS (refuse par texImage2D, pas par le 2D). */
    /* L'ancien moteur reste affiche jusqu'au premier dessin du nouveau : le
       detruire d'abord eteignait la lumiere le temps de la construction. */
    let ancien: AmbilightEngine | null = null;
    const build = async (webGL: boolean) => {
      if (engine) {
        ancien?.destroy();
        ancien = engine;
      }
      engine = null;
      let next = new AmbilightEngine(root, blurRef.current, webGL);
      if (!(await next.init()) && webGL) {
        next.destroy();
        next = new AmbilightEngine(root, blurRef.current, false);
        await next.init();
      }
      if (disposed) next.destroy();
      else engine = next;
    };
    /* La vignette aussi : son CDN n'envoie pas de CORS, WebGL la refuse toujours
       et on construisait deux moteurs pour en garder un. */
    void build(!vueRef.current.sansCors && vueRef.current.ecran !== "vignette");

    let raf = 0;
    let lastFrameTime = -1;
    let lastSampleAt = 0;
    let lastPoster = "";

    // 60 fps : la limite reglee dans l'extension de reference (03/10). A 30,
    // le halo retardait d'une image sur la video aux coupes de plan.
    const SAMPLE_INTERVAL_MS = 1000 / 60;

    // Pause sampling entirely when the tab is hidden OR the player is scrolled
    // out of view. Browsers already throttle rAF in background tabs, but the
    // player is often just off-screen (user scrolled to comments / episode
    // list) while the tab stays foreground — there we'd otherwise keep burning
    // GPU drawing a glow nobody can see. An IntersectionObserver flips this.
    let onScreen = true;
    const playerEl0 = playerRef.current?.el as HTMLElement | undefined;
    let io: IntersectionObserver | null = null;
    if (playerEl0 && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) onScreen = e.isIntersecting;
        },
        { threshold: 0.01 },
      );
      io.observe(playerEl0);
    }

    /* WebGL accepte-t-il cette source ? Une reponse PAR source : la vignette
       vient de CDN sans CORS et se charge sans `crossorigin` — WebGL la refuse
       toujours — alors que la video, servie avec CORS, passe. Un seul verdict
       pour les deux faisait dessiner TOUTE la lecture par leur projecteur 2D
       des que la vignette avait ete refusee (03/10). */
    const webGLFor = { video: !vueRef.current.sansCors, image: !vueRef.current.sansCors, poster: false };
    let building = false;
    const rebuild = (webGL: boolean) => {
      lastFrameTime = -1;
      lastPoster = "";
      building = true;
      void build(webGL).finally(() => {
        building = false;
      });
    };

    const paint = (
      src: CanvasImageSource,
      w: number,
      h: number,
      kind: "video" | "image" | "poster",
    ) => {
      const e = engine;
      if (!e) return;
      // Le moteur courant n'est pas celui que cette source demande : on le
      // remplace, la source sera dessinee au tour suivant.
      if (e.webGL !== webGLFor[kind]) return rebuild(webGLFor[kind]);
      // Avant le dessin : `destroy` efface le filtre que le nouveau va poser.
      ancien?.destroy();
      ancien = null;
      e.setBlur(blurRef.current);
      if (!e.draw(src, w, h) && e.webGL) {
        webGLFor[kind] = false;
        return rebuild(false);
      }
      root.style.opacity = "1"; // fondu a la premiere couleur
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);

      // Skip all work while hidden / off-screen — cheapest possible early-out.
      if (document.hidden || !onScreen || !engine || building) return;
      // Throttle to the ambient sample rate.
      if (now - lastSampleAt < SAMPLE_INTERVAL_MS) return;
      lastSampleAt = now;

      const playerEl = playerRef.current?.el as HTMLElement | undefined;
      const video = playerEl?.querySelector("video") as HTMLVideoElement | null;

      /* LA LUMIERE PROJETTE CE QUI EST A L'ECRAN, et rien d'autre (12/12/2026).
         Tant que la video n'avait pas d'image, elle projetait la vignette de
         l'episode derriere un ecran NOIR : les couleurs changeaient d'un coup
         a l'arrivee de la vraie image (signale par Luc). Donc : l'image
         preparee par la fiche tant qu'elle couvre, la vignette seulement
         quand elle est affichee (ouverture vide), sinon rien. */
      const vue = vueRef.current;
      if (vue.ecran === "image" && vue.image) {
        const c = vue.image.canvas;
        const cleImage = `image|${blurRef.current}`;
        if (cleImage === lastPoster) return;
        lastPoster = cleImage;
        lastFrameTime = -1;
        paint(c, c.width, c.height, "image");
        return;
      }
      const usable =
        !!video && video.readyState >= 2 && video.videoWidth > 0;
      /* « Le spectateur regarde » ne se lit pas a la position : le balayage du
         noir d'ouverture laisse lui aussi la video ailleurs qu'a zero, et une
         position non nulle faisait alors projeter un noir a la place de la
         vignette — page eteinte, exactement ce que la vignette evite.
         `played` ne ment pas : il ne se remplit qu'apres une vraie lecture. */
      const watched = usable && (!video!.paused || video!.played.length > 0);
      const live = usable && (watched || vue.ecran === "video");
      if (!live) {
        if (vue.ecran !== "vignette") return;
        const img = playerEl?.querySelector(
          "img.as-poster",
        ) as HTMLImageElement | null;
        if (!img?.complete || !img.naturalWidth) return;
        // Repeinte quand la vignette change (ouverture, episode) ou le flou.
        const posterKey = `${img.currentSrc}|${blurRef.current}`;
        if (posterKey === lastPoster) return;
        lastPoster = posterKey;
        lastFrameTime = -1;
        paint(img, img.naturalWidth, img.naturalHeight, "poster");
        return;
      }

      // Frame inchangee et meme flou : rien a refaire.
      if (
        video!.currentTime === lastFrameTime &&
        engine.settings.blur2 === blurRef.current
      )
        return;
      lastFrameTime = video!.currentTime;
      paint(video!, video!.videoWidth, video!.videoHeight, "video");
    };

    raf = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      io?.disconnect();
      ancien?.destroy();
      engine?.destroy();
    };
  }, [playerRef]);

  /* Le calque est derriere le lecteur (z:-1) et ne recoit aucun clic : le
     lecteur cache le centre, ce qui deborde EST la lumiere. Leur moteur y
     installe ses canvas (classes `ambientlight__*`, styles dans globals.css). */
  return (
    <div
      ref={rootRef}
      aria-hidden
      className="pointer-events-none absolute inset-0"
      /* L'opacite est pilotee par le moteur (style direct) : React ne la
         reecrit pas, sa valeur ici ne change jamais. */
      style={{ zIndex: -1, opacity: 0, transition: "opacity 0.3s ease-out" }}
    />
  );
}

// Deliberately NO fixed width/height/icon size: `.vds-button` (Vidstack's own
// theme) sizes these to --media-button-size, which grows 40px → 42px in
// fullscreen, and `.vds-icon` on the glyph makes it 80% of that. Hardcoding
// h-10 + h-7 instead left our buttons' icons visibly smaller (28px) than the
// native play / mute / fullscreen ones next to them.
const ICON_BTN_CLS =
  "vds-button moopa-vds-btn group ring-media-focus relative inline-flex cursor-pointer items-center justify-center rounded-md outline-none ring-inset hover:bg-white/20 data-[focus]:ring-4";
const ICON_BTN_STYLE: React.CSSProperties = {
  color: "rgb(var(--media-controls-color, 240 240 240))",
};

function CustomControls({
  downloadUrl,
  downloadFilename,
  downloadExt,
  onSubsClick,
  hasSubtitles,
  subBtnRef,
  castAvailable,
  castConnected,
  onCastClick,
}: {
  downloadUrl: string;
  downloadFilename: string;
  downloadExt: string;
  onSubsClick: () => void;
  hasSubtitles: boolean;
  subBtnRef: React.MutableRefObject<HTMLButtonElement | null>;
  castAvailable: boolean;
  castConnected: boolean;
  onCastClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <a
        href={downloadUrl}
        download={downloadFilename}
        title={
          downloadExt === "m3u8"
            ? t("player.downloadPlaylist")
            : `${t("player.download")} ${downloadExt.toUpperCase()}`
        }
        aria-label={t("player.download")}
        className={ICON_BTN_CLS}
        style={ICON_BTN_STYLE}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="vds-icon">
          <path d="M12 16l-5-5h3V4h4v7h3l-5 5zm-7 2h14v2H5v-2z" />
        </svg>
      </a>

      {hasSubtitles && (
        <button
          ref={subBtnRef}
          type="button"
          onClick={onSubsClick}
          title={t("player.subtitles")}
          aria-label={t("player.subtitles")}
          className={ICON_BTN_CLS}
          style={ICON_BTN_STYLE}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="vds-icon">
            <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-9 11H6v-2h5v2zm7 0h-5v-2h5v2zm0-4H6V9h12v2z" />
          </svg>
        </button>
      )}

      {castAvailable && (
        <button
          type="button"
          onClick={onCastClick}
          title={castConnected ? t("player.casting") : t("player.cast")}
          aria-label={t("player.cast")}
          className={ICON_BTN_CLS}
          style={{
            ...ICON_BTN_STYLE,
            color: castConnected
              ? "#E94560"
              : "rgb(var(--media-controls-color, 240 240 240))",
          }}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="vds-icon">
            <path d="M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm18-7H5v1.63c3.96 1.28 7.09 4.41 8.37 8.37H19V7zM1 10v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm20-7H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
          </svg>
        </button>
      )}
    </>
  );
}

// "Next episode" — the classic skip-next glyph (▶|), sitting right after
// play/pause in the control bar. Only rendered when there IS a next episode.
// Navigation goes through navigateToEpisode so fullscreen is preserved.
function NextEpisodeButton({
  onClick,
  onWarm,
}: {
  onClick: () => void;
  onWarm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      // Warm the next route on hover/focus. Beyond the obvious latency win this
      // keeps the fullscreen handoff inside the browser's user-activation
      // window: the new player can only take the screen back once it mounts.
      onPointerEnter={onWarm}
      onFocus={onWarm}
      title={t("player.nextEpisode")}
      aria-label={t("player.nextEpisode")}
      className={ICON_BTN_CLS}
      style={ICON_BTN_STYLE}
    >
      {/* Material "skip_next". */}
      <svg viewBox="0 0 24 24" fill="currentColor" className="vds-icon">
        <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
      </svg>
    </button>
  );
}

// Fullscreen toggle. Replaces Vidstack's (hidden in globals.css) because the
// screen is taken on <html>, not on the player element — Vidstack's own button
// reads its internal `fullscreen` state and would show "Enter fullscreen" while
// fullscreen. See lib/player/playerFullscreen for why we own this.
function FullscreenToggle({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const label = active ? t("player.exitFullscreen") : t("player.fullscreen");
  return (
    <button
      type="button"
      onClick={togglePlayerFullscreen}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={ICON_BTN_CLS}
      style={ICON_BTN_STYLE}
    >
      {/* Material "fullscreen" / "fullscreen_exit". */}
      <svg viewBox="0 0 24 24" fill="currentColor" className="vds-icon">
        {active ? (
          <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
        ) : (
          <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
        )}
      </svg>
    </button>
  );
}

// Popover listing the available subtitle tracks. Click a row to toggle —
// clicking the active track again disables captions. A pinned "Customize…"
// row at the bottom opens the visual settings panel (font, color, size).
function SubtitleMenu({
  tracks,
  activeIndex,
  onSelect,
  onClose,
  onCustomize,
  anchorEl,
  playerEl,
}: {
  tracks: Array<{ label: string; language: string }>;
  activeIndex: number; // -1 = subtitles off
  onSelect: (index: number) => void;
  onClose: () => void;
  onCustomize: () => void;
  anchorEl: HTMLElement | null;
  // Where to portal the menu. We render INSIDE the player so it stays
  // visible when the player enters fullscreen (in fullscreen mode the
  // top-level <body> tree is hidden).
  playerEl: HTMLElement | null;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (
        ref.current &&
        !ref.current.contains(e.target as Node) &&
        anchorEl &&
        !anchorEl.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose, anchorEl]);

  // Position via `bottom` (anchored above the controls bar) and let the menu
  // size to its content. `maxHeight` is clamped to whatever fits between the
  // bar (bottom anchor) and the top of the player so it can never overflow.
  const [pos, setPos] = useState<{
    right: number;
    bottom: number;
    maxHeight: number;
  } | null>(null);

  useEffect(() => {
    if (!playerEl || !anchorEl) return;

    // Re-measure on every mount AND on a microtask after, since
    // Vidstack may animate the controls bar in/out and the anchor's
    // box can shift in the same frame the menu opens. Two ticks gives
    // us the post-animation resting position.
    const measure = () => {
      // We work in VIEWPORT coordinates (and pair this with `position:
      // fixed` on the menu) because the player root is `position:
      // static`, so `position: absolute` would otherwise resolve
      // against an unrelated ancestor.
      const playerRect = playerEl.getBoundingClientRect();
      const anchorRect = anchorEl.getBoundingClientRect();

      // Anchor the menu's RIGHT edge to the CC button's right edge —
      // matches how Vidstack's Settings menu aligns to its own button.
      const right = Math.max(8, window.innerWidth - anchorRect.right);
      // Anchor the menu's BOTTOM to ~8 px above the button top, same
      // vertical alignment as the native chapters / settings menus.
      const bottom = Math.max(
        8,
        window.innerHeight - anchorRect.top + 8,
      );
      const availableHeight = anchorRect.top - playerRect.top - 16;
      const maxHeight = Math.max(
        120,
        Math.min(Math.floor(playerRect.height * 0.6), availableHeight),
      );
      setPos({ right, bottom, maxHeight });
    };
    measure();
    const r = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(r);
  }, [playerEl, anchorEl]);

  // Vidstack's enter animation: opacity 0→1 + translateY(12px → 0) over 0.3s.
  // Replicate exactly so our menu feels native.
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!pos) return;
    const r = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(r);
  }, [pos]);

  if (!playerEl || !pos) return null;
  const computedMaxHeight = pos.maxHeight;

  const menuNode = (
    <div
      ref={ref}
      role="menu"
      /* Ouvert tant qu'il est monté : la découpe du lecteur se lève
         (globals.css, `.vds-player:not(:has(.vds-menu-items[data-open]))`). */
      data-open=""
      aria-label={t("player.subtitleTrackSelection")}
      // Tag with Vidstack's menu class + aria-hidden="false" so the
      // rest of the layer (notably SkipOverlay's auto-hide observer)
      // treats this popover as a first-class Vidstack menu and the
      // Skip / Next Episode buttons fade out while it's open — same
      // behaviour as the chapters / settings menus.
      className="vds-menu-items"
      aria-hidden="false"
      style={{
        position: "fixed",
        right: pos.right,
        bottom: pos.bottom,
        /* Au-dessus du gros bouton de lecture, qui se peignait PAR-DESSUS le
           menu et barrait deux ou trois lignes de la liste (signale le
           30/08/2026). 50 ne suffisait pas : le bouton central de Vidstack est
           dans son propre contexte d'empilement, peint apres. On reste sous la
           pile de notices (10001), qui doit rester au-dessus de tout. */
        zIndex: 10000,
        minWidth: 200,
        // Match Vidstack: max-height is 60% of player height (already
        // baked into pos.maxHeight via the geometry calc above).
        maxHeight: computedMaxHeight,
        // Match Vidstack's settings menu visual: dark bg, subtle blur, same
        // padding scale, same border radius.
        backgroundColor: "var(--media-menu-bg, rgb(10 10 10 / 0.95))",
        backdropFilter: "blur(4px)",
        border: "var(--media-menu-border, 1px solid rgb(255 255 255 / 0.1))",
        borderRadius: "var(--media-menu-border-radius, 8px)",
        boxShadow: "var(--media-menu-box-shadow, 1px 1px 1px rgb(10 10 10 / 0.5))",
        color: "#fff",
        fontFamily: "var(--media-font-family, sans-serif)",
        fontSize: 14,
        display: "flex",
        flexDirection: "column",
        overscrollBehavior: "contain",
        // Vidstack's exact enter animation: translateY(12px → 0) + fade,
        // 0.3s ease-out. Matches the Settings menu byte-for-byte.
        opacity: entered ? 1 : 0,
        transform: entered ? "translateY(0)" : "translateY(12px)",
        transition: "opacity 0.3s ease-out, transform 0.3s ease-out",
      }}
    >
      {/* Pinned header with the master ON/OFF toggle. Activates the previously
          active track if the user had picked one, otherwise the default. */}
      <div
        style={{
          padding: 6,
          borderBottom: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <SubtitleToggleRow
          enabled={activeIndex >= 0}
          onToggle={(next) => {
            if (next) {
              // Re-enable: persisted lang → French → English → first track.
              // Same priority order as the on-mount sync so the toggle never
              // silently picks an unexpected track.
              let pickedIdx = -1;
              try {
                const wantLang = (localStorage.getItem("moopa.subs.lang") || "").toLowerCase();
                const find = (code: string) =>
                  tracks.findIndex(
                    (t) => (t.language || "").toLowerCase() === code
                  );
                if (wantLang) pickedIdx = find(wantLang);
                if (pickedIdx < 0) pickedIdx = find("fr");
                if (pickedIdx < 0) pickedIdx = find("en");
              } catch {}
              if (pickedIdx < 0) pickedIdx = activeIndex >= 0 ? activeIndex : 0;
              onSelect(pickedIdx);
            } else {
              onSelect(-1);
            }
          }}
        />
        {/* Customize subtitles shortcut sits right under the master
            toggle now (used to live in a pinned footer) — keeps the
            primary "styling" action close to the on/off switch and
            puts the long language list below where it belongs. */}
        <SubMenuRow
          label={t("player.customizeSubtitles")}
          selected={false}
          onClick={() => {
            onCustomize();
            onClose();
          }}
          icon={
            <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 14, height: 14 }}>
              <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
            </svg>
          }
        />
      </div>

      {/* Scrollable language list. We attach a wheel handler that consumes
          the event when the scroller is at its top/bottom edge — `overscroll-
          behavior: contain` alone doesn't always stop overflow scroll on the
          page wrapper because the player root has `overflow: hidden` of its
          own and the wheel still bubbles up to the document. */}
      <div
        onWheel={(e) => {
          const el = e.currentTarget;
          const atTop = el.scrollTop <= 0;
          const atBottom = Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight;
          if ((atTop && e.deltaY < 0) || (atBottom && e.deltaY > 0)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        style={{
          flex: 1,
          overflowY: "auto",
          padding: 6,
          overscrollBehavior: "contain",
          // Disabled state: dim the list when subs are off, but still let the
          // user pick a language (which auto-enables).
          opacity: activeIndex < 0 ? 0.55 : 1,
        }}
      >
        {tracks.map((tr, i) => {
          const isActive = activeIndex === i;
          return (
            <SubMenuRow
              key={`${tr.language}-${i}`}
              label={tr.label || tr.language || t("player.track", { n: i + 1 })}
              selected={isActive}
              onClick={() => {
                // Picking a track always enables subs (and switches if
                // another was active).
                onSelect(i);
                onClose();
              }}
            />
          );
        })}
      </div>

    </div>
  );

  return createPortal(menuNode, playerEl);
}

// Toggle row at the top of the subtitle menu. Visual: label + pill switch
// (same style as the Autoplay item in the Settings menu).
function SubtitleToggleRow({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: (next: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="switch"
      aria-checked={enabled}
      tabIndex={0}
      onClick={() => onToggle(!enabled)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle(!enabled);
        }
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 10px",
        borderRadius: 6,
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      <span style={{ flex: 1, fontWeight: 500 }}>{t("player.subtitles")}</span>
      <span
        aria-hidden
        style={{
          width: 32,
          height: 18,
          borderRadius: 999,
          backgroundColor: enabled ? "#E94560" : "rgba(255,255,255,0.18)",
          position: "relative",
          flexShrink: 0,
          transition: "background-color 120ms ease",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: enabled ? 16 : 2,
            width: 14,
            height: 14,
            borderRadius: "50%",
            backgroundColor: "#fff",
            transition: "left 120ms ease",
          }}
        />
      </span>
    </div>
  );
}

function SubMenuRow({
  label,
  selected,
  onClick,
  icon,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div
      role="menuitemradio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 10px",
        borderRadius: 6,
        cursor: "pointer",
        userSelect: "none",
        color: selected ? "#E94560" : "rgba(255,255,255,0.92)",
        backgroundColor: selected ? "rgba(233,69,96,0.08)" : "transparent",
      }}
      onMouseEnter={(e) => {
        if (!selected) e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.06)";
      }}
      onMouseLeave={(e) => {
        if (!selected) e.currentTarget.style.backgroundColor = "transparent";
      }}
    >
      {/* Leading slot: caller-supplied icon takes precedence; otherwise we
          show the check mark when selected, or an empty placeholder for
          consistent alignment. */}
      <span style={{ width: 14, display: "inline-flex", justifyContent: "center" }}>
        {icon ? (
          icon
        ) : selected ? (
          <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 14, height: 14 }}>
            <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
          </svg>
        ) : null}
      </span>
      <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
    </div>
  );
}

// Action row (vs toggle row): used on small layout to surface Download /
// Subs / Cast as plain Settings-menu items, since the bottom bar is too
// narrow on phones to host them as standalone buttons. Either renders a
// download link OR fires an onClick — exactly one of `href` / `onClick`
// is required.
function SettingsActionRow({
  label,
  iconPath,
  href,
  downloadFilename,
  onClick,
}: {
  label: string;
  iconPath: string;
  href?: string;
  downloadFilename?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        style={{ width: 22, height: 22, marginRight: 6, flexShrink: 0 }}
      >
        <path d={iconPath} />
      </svg>
      <span style={{ flex: 1 }}>{label}</span>
    </>
  );
  const sharedStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    cursor: "pointer",
    userSelect: "none",
    color: "inherit",
    textDecoration: "none",
  };
  if (href) {
    return (
      <a
        role="menuitem"
        tabIndex={0}
        className="vds-menu-button as-menu-row"
        href={href}
        download={downloadFilename}
        style={sharedStyle}
      >
        {content}
      </a>
    );
  }
  return (
    <div
      role="menuitem"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
      className="vds-menu-button as-menu-row"
      style={sharedStyle}
    >
      {content}
    </div>
  );
}

// Row injected into Vidstack's Settings menu (above Speed/Quality/Captions).
// Mirrors the visual style of `.vds-menu-button` so it doesn't look bolted on.
// We render with role=menuitemcheckbox + aria-checked so screen readers announce
// the toggle state correctly.
// Generic toggle row that matches Vidstack's native menu item layout — same
// icon size (22px), same spacing as Speed/Quality. Used for both Autoplay
// and Ambient lights inside the Settings menu.
function SettingsToggleRow({
  label,
  enabled,
  onToggle,
  iconPath,
  iconNode,
}: {
  label: string;
  enabled: boolean;
  onToggle: (next: boolean) => void;
  // Provide EITHER a single-path icon (`iconPath`) or a full SVG body
  // (`iconNode`, for icons that need <rect>/<text>/multiple elements, e.g. the
  // OP/ED badges). `iconNode` wins when both are set.
  iconPath?: string;
  iconNode?: React.ReactNode;
}) {
  return (
    <div
      // `menuitemcheckbox` is the role that actually supports aria-checked (a
      // plain `menuitem` doesn't). The .vds-menu-button class — not the role —
      // drives Vidstack's menu-item styling, so the chrome is unchanged.
      role="menuitemcheckbox"
      aria-checked={enabled}
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(!enabled);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle(!enabled);
        }
      }}
      className="vds-menu-button as-menu-row"
      style={{
        display: "flex",
        alignItems: "center",
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      {/* Match Vidstack's native menuitem icon size. Their CSS sets
          --media-menu-item-icon-size: 22px with a 6px right margin; we
          use those exact numbers so the row chrome stays uniform with
          Speed / Quality. */}
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        style={{ width: 22, height: 22, marginRight: 6, flexShrink: 0 }}
      >
        {iconNode ?? <path d={iconPath} />}
      </svg>
      <span style={{ flex: 1 }}>{label}</span>
      <TogglePill enabled={enabled} />
    </div>
  );
}

// Pill-style switch drawn by the toggle rows (and the submenu row's shortcut).
function TogglePill({ enabled }: { enabled: boolean }) {
  return (
    <span
      aria-hidden
      style={{
        width: 28,
        height: 16,
        borderRadius: 999,
        backgroundColor: enabled ? "#E94560" : "rgba(255,255,255,0.18)",
        position: "relative",
        flexShrink: 0,
        transition: "background-color 120ms ease",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 2,
          left: enabled ? 14 : 2,
          width: 12,
          height: 12,
          borderRadius: "50%",
          backgroundColor: "#fff",
          transition: "left 120ms ease",
        }}
      />
    </span>
  );
}

// Navigational row that opens a sub-panel inside the Settings menu (mirrors how
// Speed / Quality drill into their own panel). Shows a trailing chevron and,
// optionally, the current value as a hint — same chrome as the toggle rows.
function SettingsSubmenuRow({
  label,
  hint,
  toggle,
  onOpen,
  iconPath,
}: {
  label: string;
  hint?: string;
  /** Shortcut switch before the chevron: the pill toggles, the rest of the
   *  row still opens the sub-panel. */
  toggle?: { enabled: boolean; onToggle: (next: boolean) => void; label: string };
  onOpen: () => void;
  iconPath: string;
}) {
  return (
    <div
      role="menuitem"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="vds-menu-button as-menu-row"
      style={{ display: "flex", alignItems: "center", cursor: "pointer", userSelect: "none" }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        style={{ width: 22, height: 22, marginRight: 6, flexShrink: 0 }}
      >
        <path d={iconPath} />
      </svg>
      <span style={{ flex: 1 }}>{label}</span>
      {hint && (
        <span style={{ opacity: 0.6, marginRight: 4, fontSize: "0.92em" }}>{hint}</span>
      )}
      {toggle && (
        <span
          role="switch"
          aria-checked={toggle.enabled}
          aria-label={toggle.label}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            toggle.onToggle(!toggle.enabled);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              toggle.onToggle(!toggle.enabled);
            }
          }}
          // Wider hit area than the 28 px pill, so a near miss doesn't open
          // the sub-panel instead.
          style={{ display: "flex", padding: "6px 4px", margin: "-6px 2px -6px 0" }}
        >
          <TogglePill enabled={toggle.enabled} />
        </span>
      )}
      {/* chevron-right */}
      <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 18, height: 18, flexShrink: 0 }}>
        <path d="M8.59 16.59 13.17 12 8.59 7.41 10 6l6 6-6 6z" />
      </svg>
    </div>
  );
}

// Header row of a sub-panel: a back arrow + title that returns to the main
// Settings list. Matches Vidstack's own submenu back affordance.
function SettingsSubmenuHeader({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <div
      role="menuitem"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onBack();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onBack();
        }
      }}
      className="vds-menu-button as-menu-row"
      style={{
        display: "flex",
        alignItems: "center",
        cursor: "pointer",
        userSelect: "none",
        fontWeight: 600,
      }}
    >
      {/* chevron-left */}
      <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 22, height: 22, marginRight: 6, flexShrink: 0 }}>
        <path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
      </svg>
      <span style={{ flex: 1 }}>{label}</span>
    </div>
  );
}

// Slider row of a sub-panel (ambient blur): icon, label, range and value on
// ONE line, at the height of every other row — a second line made the row
// taller than the box Vidstack sizes the menu for, and it ran into the next
// item. Pointer and key events stop here: Vidstack's menu reads arrow keys for
// its own focus navigation and would steal the slider's.
function SettingsSliderRow({
  label,
  value,
  min,
  max,
  unit = "",
  disabled = false,
  onChange,
  iconPath,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
  onChange: (next: number) => void;
  iconPath: string;
}) {
  return (
    <div
      className="vds-menu-button as-menu-row"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      style={{
        display: "flex",
        alignItems: "center",
        cursor: "default",
        userSelect: "none",
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        style={{ width: 22, height: 22, marginRight: 6, flexShrink: 0 }}
      >
        <path d={iconPath} />
      </svg>
      <span style={{ flexShrink: 0 }}>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          flex: 1,
          minWidth: 0,
          margin: "0 10px",
          accentColor: "#E94560",
          cursor: disabled ? "default" : "pointer",
        }}
      />
      <span
        style={{
          opacity: 0.6,
          fontSize: "0.92em",
          fontVariantNumeric: "tabular-nums",
          minWidth: "3.2em",
          textAlign: "right",
          flexShrink: 0,
        }}
      >
        {value}
        {unit}
      </span>
    </div>
  );
}

/**
 * Big centred play button. Its whole purpose is the MANUAL start path — when
 * the user has NOT enabled autoplay. Its click is a real user gesture, so play()
 * is always allowed and we unmute (unless the user has an intentional saved
 * mute). When autoplay IS enabled the video starts on its own (falling back to
 * muted playback and unmuting on first interaction), so the button would be
 * redundant — it's hidden entirely in that mode.
 */
function CenterPlayButton({
  playerRef,
  autoplay,
  menuOpen,
  inParty,
  couvert,
  onGesture,
}: {
  playerRef: React.RefObject<MediaPlayerInstance>;
  autoplay: boolean;
  menuOpen: boolean;
  /** La premiere image couvre l'attente : pas de roue par-dessus. */
  couvert: boolean;
  /** True while in a Watch-party: the button is the guest's "join playback"
   *  gesture and must be shown even when autoplay is on, until they click it. */
  inParty: boolean;
  /** Called on click to mark the party gesture as taken (unblocks sync-play). */
  onGesture: () => void;
}) {
  const { t } = useTranslation();
  const paused = useMediaState("paused", playerRef);
  const canPlay = useMediaState("canPlay", playerRef);
  /* `canPlay` de Vidstack ne dit PAS que la video peut jouer.
     Sur un flux HLS, il est emis des que la playlist de niveau est lue — un
     `canplay` de synthese, avant qu'un seul segment soit telecharge, donc avec
     un `readyState` qui peut valoir 0. Le bouton s'affichait la : on cliquait,
     il disparaissait (la video n'est plus en pause), et l'ecran restait noir le
     temps que le premier segment arrive. Mesure du 20/09/2026 sur dev, profil
     neuf : bouton a 4,4 s, premiere image a 17,4 s.
     On lit donc l'etat de l'element : HAVE_FUTURE_DATA, et une image decodee. */
  const [pretALire, setPretALire] = useState(false);
  useEffect(() => {
    let mort = false;
    let video: HTMLVideoElement | null = null;
    /* HAVE_FUTURE_DATA, ou une image decodee qui dure : un flux lent peut
       rester longtemps a HAVE_CURRENT_DATA sans que rien soit casse, et cacher
       le bouton pour ca serait remplacer une attente par une autre. Passe deux
       secondes dans cet etat, la video a bel et bien de quoi demarrer. */
    let imageDepuis = 0;
    const relire = () => {
      if (mort) return;
      const rs = video?.readyState ?? 0;
      const image = !!video && rs >= 2 && video.videoWidth > 0;
      if (!image) imageDepuis = 0;
      else if (!imageDepuis) imageDepuis = Date.now();
      setPretALire(image && (rs >= 3 || Date.now() - imageDepuis > 2000));
    };
    const EVENEMENTS = [
      "loadeddata",
      "canplay",
      "canplaythrough",
      "playing",
      "progress",
      "emptied",
      "loadstart",
      "error",
    ];
    /* L'element <video> appartient a Vidstack, qui le REMPLACE a chaque
       changement de source : on le retrouve au lieu de le capturer. */
    const brancher = () => {
      if (mort) return;
      const racine = playerRef.current?.el as HTMLElement | undefined;
      const v = racine?.querySelector("video") || null;
      if (v !== video) {
        for (const e of EVENEMENTS) video?.removeEventListener(e, relire);
        video = v;
        for (const e of EVENEMENTS) video?.addEventListener(e, relire);
      }
      relire();
    };
    brancher();
    const id = setInterval(brancher, 250);
    return () => {
      mort = true;
      clearInterval(id);
      for (const e of EVENEMENTS) video?.removeEventListener(e, relire);
    };
  }, [playerRef]);
  // One-shot: this is purely the INITIAL "start the anime" affordance. Once
  // playback has begun even once, it's gone for good — later manual pauses use
  // the small play/pause control in the bottom-left bar, not this big overlay.
  const [everStarted, setEverStarted] = useState(false);
  useEffect(() => {
    if (!paused) setEverStarted(true);
  }, [paused]);

  // Only ever shown when autoplay is OFF (this is the manual "click to start"
  // affordance). With autoplay ON the video launches itself, so the big button
  // has no reason to appear — EXCEPT in a party, where the guest's sync-play is
  // gated behind this button so a &party= link never auto-launches the anime.
  if (autoplay && !inParty) return null;
  // Gone once playback has ever started; hidden while the media is still
  // loading (Vidstack draws its buffering spinner then).
  if (everStarted) return null;
  if (!paused || !canPlay) return null;
  // Un menu Vidstack ouvert doit rester AU-DESSUS : ni bouton ni roue dessous.
  if (menuOpen) return null;
  /* Pas encore jouable : une roue a la place du bouton. Elle ne double pas
     celle de Vidstack, qui ne s'affiche que TANT QUE `canPlay` est faux —
     c'est-a-dire avant cette fenetre-ci, pas pendant. Sans elle, l'attente du
     premier segment ne montrait rien du tout. Le chien de garde de la page
     (« pas de premiere image ») borne cette roue : elle ne peut pas tourner
     indefiniment sur un flux mort. */
  if (!pretALire) {
    if (couvert) return null;
    return (
      <div
        className="pointer-events-none absolute inset-0 grid place-items-center"
        style={{ zIndex: 15 }}
        aria-label={t("player.loading", { defaultValue: "Loading" })}
        role="status"
      >
        <div
          className="animate-spin rounded-full"
          style={{
            width: 44,
            height: 44,
            border: "3px solid rgba(255,255,255,0.18)",
            borderTopColor: "#E94560",
          }}
        />
      </div>
    );
  }
  const start = () => {
    const player = playerRef.current;
    const video = (player?.el as HTMLElement | undefined)?.querySelector<HTMLVideoElement>("video");
    // Respect an intentional saved mute / "default muted" pref; otherwise the
    // gesture lets us start WITH sound (the whole point of this button).
    let keepMuted = false;
    try {
      keepMuted =
        localStorage.getItem("aniscroll:muted") === "1" ||
        getPlayerPrefs().defaultMuted;
    } catch {}
    try {
      if (video && !keepMuted) video.muted = false;
    } catch {}
    // Mark the party gesture BEFORE play() so the sync engine (which reads the
    // ref live) lets this play through instead of re-pausing the guest.
    onGesture();
    player?.play?.();
  };

  return (
    <div
      className="pointer-events-none absolute inset-0 grid place-items-center"
      style={{ zIndex: 15 }}
    >
      <button
        type="button"
        onClick={start}
        aria-label={t("player.play", { defaultValue: "Play" })}
        className="pointer-events-auto grid place-items-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95"
        style={{
          width: 56,
          height: 56,
          // App accent (#E94560) fill with a soft accent glow — matches the
          // "Regarder" / episode play buttons throughout the app.
          background: "#E94560",
          border: "none",
          boxShadow: "0 6px 22px rgba(233,69,96,0.5)",
          cursor: "pointer",
        }}
      >
        {/* Le MEME triangle a coins arrondis que la vignette de l'episode en
            cours (components/watch/secondary/episodeLists.tsx) : un seul dessin
            de lecture sur la page, pas deux qui se ressemblent.

            Centre par son CENTRE DE GRAVITE, pas par sa boite. Un triangle dont
            la boite est centree parait pousse a gauche : son aire est massee du
            cote de l'arete arriere. Ce trace place ses trois sommets a x = 4, 4
            et 16,6, soit un centre de gravite a 8,2 la ou le viewBox a le sien
            a 10 — d'ou le decalage de 1,8 unite qui l'y ramene.

            Le decalage est dans le TRACE et non en marge, et c'est ce qui reglait
            le saut au survol : une marge rendait la boite de l'element large de
            27 px dans un carre de 56, donc posee a 14,5 par
            `place-items-center`. `scale-105` reechantillonnait cette
            demi-position et l'arrondissait de l'autre cote. La boite mesure ici
            24 et tombe a 16 pile — il n'y a plus rien a arrondir. */}
        <svg viewBox="0 0 20 20" fill="#fff" style={{ width: 24, height: 24 }}>
          <g transform="translate(1.8 0)">
            <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
          </g>
        </svg>
      </button>
    </div>
  );
}

/**
 * Unified player:
 *  - Direct streams → Vidstack MediaPlayer with DefaultVideoLayout
 *    (speed / quality / captions / chromecast / PiP, pink #E94560 accent,
 *     live ambient light sampled from video frames)
 *  - Iframe embeds → same chrome + poster-only ambient glow (can't inject
 *    controls cross-origin)
 */
export default function UniversalPlayer({
  streamData,
  poster,
  image: imageRecue = null,
  imageCle,
  sourceMs,
  pageMs,
  onError,
  onDoubt,
  onPrepareNextEpisode,
  onFirstFrame,
  ambient = true,
  serverId,
  downloadName = "anime.mp4",
  autoplay = false,
  nextEpisodeHref = null,
  prevEpisodeHref = null,
  malId = null,
  aniListId = null,
  episodeNumber,
  onEpisodeComplete,
  isFinalEpisode = false,
  isSingleEpisode = false,
  onFinalEpisodeNearEnd,
  party,
}: Props) {
  const { t, i18n } = useTranslation();
  const playerRef = useRef<MediaPlayerInstance>(null);
  // Latest party object in a ref so the (stable-dep) sync effect can read the
  // live `amPlaybackBlocked` flag without re-binding listeners each render.
  const partyRef = useRef(party);
  partyRef.current = party;
  // Throttle the "you're blocked" toast so reverting playback doesn't spam it.
  const blockedToastAtRef = useRef(0);
  // Set by the sync effect to its `enforceBlocked` fn so the block-transition
  // effect below can fire it the instant we become blocked (covering the race
  // where the user clicked play right as the block landed).
  const enforceBlockedRef = useRef<((showToast?: boolean) => boolean) | null>(null);
  // Live hls.js instance — captured on provider setup so the seek handler can
  // abort in-flight segment loads and re-anchor on the new position.
  const hlsRef = useRef<any>(null);
  // In a Watch-party, a guest joining a room whose host is already playing must
  // NOT have their video auto-started by the incoming snapshot/play — that read
  // as "opening a &party= link launches the anime with no play button". Until
  // the guest makes their first real gesture (the big center play button), the
  // sync engine SEEKS to the live position but stays paused, so the big play
  // button remains and the user chooses when to join playback (with sound).
  // Flipped to true by CenterPlayButton's click. Reset per stream (below) so a
  // navigation to a new episode requires a fresh gesture.
  const partyGestureRef = useRef(false);
  // Whether the CURRENT source plays straight from the host CDN (no proxy).
  // Read inside onProviderSetup (which can't see `bestStream` in scope) to set
  // the <video> referrerPolicy for direct streams.
  const directPlaybackRef = useRef<boolean>(false);
  // Sous quelle cle le debit de la source courante est mesure et relu (le CDN
  // reel pour un flux direct, le Worker sinon). Meme passage de main par ref :
  // onProviderChange ne voit pas `bestStream`.
  const bwKeyRef = useRef<string>("proxied");
  /* La position donnee a hls.js comme `startPosition` (0 = aucune, ou moteur
     autre qu'hls.js). Quand elle vaut la cible, c'est hls.js qui place la tete
     de lecture et `resume` ne doit PAS sauter a son tour — cf. `resume`. */
  const departHlsRef = useRef(0);
  // La source courante est-elle un HLS ? Lu par le chien de garde de la
  // premiere image, qui laisse plus de temps a un MP4 progressif.
  const m3u8Ref = useRef<boolean>(true);
  /* L'alerte « ca sent mauvais », au plus une par source. Le raisonnement est
     avec les deux effets qui l'emettent (« Doute, puis constat de mort »). */
  const douteEmisRef = useRef(false);
  const emettreDoute = useCallback(
    (raison: string) => {
      if (douteEmisRef.current) return;
      douteEmisRef.current = true;
      dwarn("[UniversalPlayer] doute :", raison);
      onDoubt?.(raison);
    },
    [onDoubt],
  );
  // Audio rendition the CURRENT source asked for ("fr", "ja"), when its master
  // holds more than one. Same render-time hand-off as directPlaybackRef, for
  // the same reason: onProviderSetup can't see `bestStream`.
  const audioLangRef = useRef<string | null>(null);
  // Forced-vs-full subtitle preference of the CURRENT source, read by the
  // track-selection pass below. Same render-time hand-off as audioLangRef.
  const subtitlePrefRef = useRef<"forced" | "full" | "none" | null>(null);

  // Keep the latest onEpisodeComplete in a ref so the (episode-scoped) ended
  // listener always calls the current handler without re-binding on every
  // render — the parent passes a fresh closure each time it re-renders.
  const onEpisodeCompleteRef = useRef(onEpisodeComplete);
  useEffect(() => {
    onEpisodeCompleteRef.current = onEpisodeComplete;
  }, [onEpisodeComplete]);

  // Identity-stable caches for the <MediaPlayer> `src` object and the subtitle
  // <Track> list. These MUST keep the same object identity across re-renders
  // that don't change the underlying value — handing Vidstack a new `src` object
  // makes it fire provider-change and reload from 0 (the end-reset bug). We
  // can't use useMemo for them because they're computed AFTER the loading/iframe
  // early-returns below, and a conditionally-called hook breaks rules-of-hooks.
  // A ref-backed memo keyed on a string signature is unconditional and safe.
  const srcMemoRef = useRef<{ key: string; value: { src: string; type: "application/vnd.apple.mpegurl" | "video/mp4" } } | null>(null);
  /* La video cachee de la fiche (lib/watch/videoGardee) : `undefined` tant
     qu'on ne l'a pas demandee, une seule fois par montage. */
  const repriseRef = useRef<VideoGardee | null | undefined>(undefined);
  const repriseSrcRef = useRef("");
  const videoRepriseRef = useRef<HTMLVideoElement | null>(null);
  const subsMemoRef = useRef<{ key: string; value: any[] } | null>(null);

  // Apply our hls.js tuning the moment the HLS provider is created. Setting
  // `provider.config` here (before setup) makes hls.js build its instance with
  // the bigger buffers / fast-fail loading defined in HLS_CONFIG, so seeking
  // is responsive. No-op for the native MP4 provider.
  const onProviderChange = (
    provider: any,
    _event: MediaProviderChangeEvent,
  ) => {
    diag("moteur", {
      hlsjs: isHLSProvider(provider),
      type: provider?.type ?? null,
      mse: typeof window !== "undefined" && "MediaSource" in window,
      mms: typeof window !== "undefined" && "ManagedMediaSource" in window,
    });
    departHlsRef.current = 0;
    const reprise = repriseRef.current;
    if (reprise && provider?.video === reprise.video && srcMemoRef.current?.key === repriseSrcRef.current)
      annonceSource(provider, srcMemoRef.current.value);
    if (isHLSProvider(provider)) {
      // Direct/fragile CDNs (vidmoly) get the gentler, resilience-tuned config;
      // proxied edge-cached sources (megaplay) get the aggressive one. The ref
      // is set in render from bestStream just before the provider is built.
      const cfg = directPlaybackRef.current ? HLS_CONFIG_DIRECT : HLS_CONFIG;
      /* `renderTextTracksNatively: false` est pose ICI, hors des deux profils,
         parce que ce n'est pas un reglage de resilience mais une REGLE de
         l'application : les sous-titres sont toujours des pistes sidecar, la
         seule liste que le menu et l'editeur de style savent voir.
         Laisse a `true` (le defaut d'hls.js), hls.js cree ses PROPRES TextTrack
         natives pour chaque `EXT-X-MEDIA:TYPE=SUBTITLES` du manifeste. Le
         master de frembed en declare deux — dont « FR Forced » en
         `DEFAULT=YES,FORCED=YES` — donc la liste de Vidstack en contenait
         QUATRE la ou le menu n'en montrait que deux. De la, les deux bugs
         signales le 30/08, qui n'en faisaient qu'un :
           - l'index actif pouvait tomber sur une piste fantome (2 ou 3), hors
             de portee du menu : aucune ligne surlignee en rose, alors que des
             sous-titres s'affichaient bien ;
           - et cette piste-la s'affichait quoi qu'on ait decide, y compris sur
             le chip VF qui annonce `subtitlePref: "none"`.
         `hls.subtitleDisplay = false` ne pouvait pas y suffire : il empeche
         l'AFFICHAGE, pas la CREATION des pistes — donc pas le decalage
         d'index. C'est bien la creation qu'il fallait couper. */
      // hls.js du bundle, pas de jsDelivr — cf. lib/watch/playerCode.ts.
      provider.library = loadHlsLibrary;
      /* Le manifeste a peut-etre deja ete telecharge pendant l'extraction (cf.
         lib/watch/hlsPreload) : ce chargeur le sert depuis la memoire au lieu
         de refaire l'aller-retour, et delegue tout le reste. Absent — hls.js
         pas encore la — on s'en passe, le lecteur fait simplement ses requetes
         comme avant. */
      const loaderMemoire = getLoaderMemoire();
      // Partir bas, monter tout de suite — cf. lib/watch/hlsBandwidth.ts.
      const depart = startEstimate(bwKeyRef.current);
      /* Charger LA OU l'on va lire, pas depuis 0:00 (cf. `cibleDepart`). */
      const position = cibleDepart(serverId, aniListId, episodeNumber).at;
      departHlsRef.current = position;
      provider.config = {
        ...provider.config,
        ...cfg,
        renderTextTracksNatively: false,
        testBandwidth: false,
        progressive: progressifActif(serverId),
        ...(depart ? { abrEwmaDefaultEstimate: depart } : null),
        /* `pLoader` et non `loader` : il ne sert que des playlists, et un
           `loader` maison interdit la lecture progressive (cf. HLS_PROGRESSIVE). */
        ...(loaderMemoire ? { pLoader: loaderMemoire } : null),
        /* Le premier segment, deja telecharge par la fiche (10/12/2026,
           lib/watch/segmentPreload) : servi depuis la memoire. Tout autre
           segment passe par le chargeur que hls.js aurait pris (progressif
           compris) — c'est une enveloppe, pas un chargeur maison. */
        fLoader: FragAvecMemoire,
        ...(position > 0 ? { startPosition: position } : null),
        /* Plus de depart en 480p, meme sur Megaplay (~1 Mb/s par connexion) ou
           Vidmoly de voir-anime (segments de 20 s, ~9 Mo en 1080p) : Luc a
           tranche le 01/11/2026 pour la qualite, quitte a attendre la premiere
           image. Depart au niveau max (cf. `startEstimate`), plancher 720p
           pose au manifeste (cf. `plancherQualite`). */
      };
      diag("hls-config", { startPosition: position, startLevel: -1 });
    }
  };

  // Capture the hls.js instance once Vidstack has set the provider up.
  const onProviderSetup = (provider: any) => {
    /* La video de la fiche, reprise telle quelle : Vidstack vient de poser ses
       ecouteurs, il a manque tout le chargement. React a mis `preload=none`. */
    const reprise = repriseRef.current;
    if (reprise && provider?.video === reprise.video) {
      repriseRef.current = null;
      videoRepriseRef.current = reprise.video;
      reprise.video.preload = "auto";
      diag("video-reprise", { rs: reprise.video.readyState, ct: reprise.video.currentTime });
      window.setTimeout(() => rejoue(reprise.video), 0);
    }
    // Fit the box to the video's real shape.
    //
    // The box is 16/9 by default while the hosts' encodes are not: a slightly
    // taller source pillarboxes (black down the right), a slightly wider one
    // letterboxes. Both are bands WE draw, not bands in the file.
    //
    // Measured on the ELEMENT, not through a React media-event prop — the
    // element is the one thing present on every provider path and every
    // Vidstack version, and it is already how this function reaches the video
    // for the Referer policy. `resize` matters as much as `loadedmetadata`:
    // an HLS level switch can change the intrinsic size mid-playback.
    const sizeEl: HTMLVideoElement | undefined =
      provider?.video || provider?.media || undefined;
    if (sizeEl && "videoWidth" in sizeEl) {
      const measure = () => {
        const w = sizeEl.videoWidth;
        const h = sizeEl.videoHeight;
        if (!w || !h) return;
        const r = w / h;
        // Ignore absurd readings (a broken decode reporting 1x1 and the like)
        // — a wrong ratio here would deform every frame.
        if (r < 0.5 || r > 4) return;
        // Within a half-percent of 16/9, leave the box alone: the difference
        // is under a pixel at any realistic width, and reflowing the whole
        // page to chase it would cost more than it buys.
        setVideoRatio(Math.abs(r - 16 / 9) < 0.009 ? null : `${w}/${h}`);
      };
      sizeEl.addEventListener("loadedmetadata", measure);
      sizeEl.addEventListener("resize", measure);
      // Metadata may already be in by the time setup runs.
      measure();
    }


    // Direct-CDN streams (sibnet cvn, sendvid MP4, CORS-open HLS CDNs) are
    // validated server-side to play with an arbitrary Referer. Strip the
    // Referer at the <video>/hls loader level so a CDN that DOES gate on
    // Referer never sees our origin (a mismatched Referer would 403). Proxied
    // streams don't reach here on the direct path — their Referer is carried
    // by the Worker's query param — so this only affects direct playback.
    if (directPlaybackRef.current) {
      const videoEl: HTMLVideoElement | undefined =
        provider?.video || provider?.media || undefined;
      if (videoEl && "referrerPolicy" in videoEl) {
        videoEl.referrerPolicy = "no-referrer";
      }
    }
    if (isHLSProvider(provider)) {
      const hls = provider.instance || null;
      hlsRef.current = hls;
      // Ceinture ET bretelles, la vraie coupure etant `renderTextTracksNatively:
      // false` dans onProviderChange (voir le commentaire la-bas, qui porte le
      // raisonnement). `subtitleDisplay = false` n'empeche que l'affichage de la
      // piste selectionnee ; `subtitleTrack = -1` va plus loin et n'en
      // selectionne aucune, donc hls.js ne telecharge meme pas les segments
      // WebVTT d'un rendition dont nous servons deja la version sidecar.
      // (Proprietes d'INSTANCE, pas des cles de config, en hls.js 1.4.)
      if (hls) {
        try {
          hls.subtitleDisplay = false;
          (hls as any).subtitleTrack = -1;
        } catch {}
      }
      /* Jalons du demarrage — cf. les refs a cote de `ttffMsRef`. Poses ici
         parce que c'est le seul endroit qui tient l'instance hls.js, et seul
         le PREMIER passage compte : les gardes `if (!ref.current)` laissent
         filer les manifestes et segments suivants. Litteraux de chaine plutot
         que l'enum, comme le `pin` juste dessous. */
      if (hls) {
        try {
          (hls as any).on("hlsManifestParsed", () => {
            if (manifestAtRef.current) return;
            manifestAtRef.current = performance.now();
            if (srcCommitAtRef.current)
              manifestMsRef.current =
                manifestAtRef.current - srcCommitAtRef.current;
          });
          // Le debit mesure, pour la prochaine ouverture (cf. hlsBandwidth).
          // Au plus une ecriture toutes les 30 s.
          const bwProfile = bwKeyRef.current;
          let bwSavedAt = 0;
          (hls as any).on("hlsFragLoaded", () => {
            const now = Date.now();
            if (now - bwSavedAt > 30_000) {
              bwSavedAt = now;
              saveBandwidth(bwProfile, (hls as any).bandwidthEstimate);
              // Sous une cle STABLE aussi : le domaine du CDN de frembed tourne,
              // et son classement se lit sur SA mesure (cf. `reculFrembed`).
              if (serverId?.startsWith("frembed"))
                saveBandwidth(FREMBED_BW_KEY, (hls as any).bandwidthEstimate);
            }
          });
          (hls as any).on("hlsFragLoaded", () => {
            if (frag1AtRef.current || !manifestAtRef.current) return;
            frag1AtRef.current = performance.now();
            frag1MsRef.current = frag1AtRef.current - manifestAtRef.current;
          });
          /* Le point de depart (`startPosition`, cf. `cibleDepart`) ne vaut que
             pour le PREMIER depart. hls.js le relit a chaque rattachement du
             media quand le chargement est arrete (`onMediaAttached` ->
             `startLoad(config.startPosition)`) — une rafale d'avances fait
             `stopLoad()`, puis une erreur media fait `recoverMediaError()` — et
             `seekToStartPos` ramenait alors la lecture au point sauvegarde, a
             chaque recuperation : sur megaplay, « quand j'avance, ca me remet en
             continu au timestamp sauvegarde » (30/09/2026). Une fois le premier
             fragment dans le tampon, -1 : tout redemarrage repart de la tete de
             lecture. Le premier saut ne lit que le champ du controleur, pas la
             config : il n'est pas touche. */
          /* Recalage de l'horloge. hls.js cale le temps du lecteur sur le
             PREMIER segment charge, a la place que lui donne la playlist
             (EXTINF). Quand la playlist arrondit (ansembed : 15,000 s pile pour
             des segments qui derivent de 0,1 a 3,1 s), l'heure affichee depend
             donc du point de reprise : Railgun S ep2, meme image a 2:22.3 ou
             a 2:24.2 selon la session (30/09/2026). `initPTS` est ce recalage ;
             temps du fichier = temps lecteur + initPTS. Garde sur l'instance
             pour le panneau de stats (et, a terme, les bornes OP/ED). */
          (hls as any).on("hlsInitPtsFound", (_e: unknown, d: any) => {
            try {
              if (d?.id !== "main" || (hls as any).__initPtsS != null) return;
              const base = typeof d.initPTS === "number" ? d.initPTS : d.initPTS?.baseTime;
              const ts = d.timescale ?? d.initPTS?.timescale;
              if (Number.isFinite(base) && ts > 0) {
                (hls as any).__initPtsS = base / ts;
                // Aussi sur le <video> : SkipOverlay n'a que lui (bornes v2).
                const media = (hls as any).media;
                if (media) {
                  media.__initPtsS = base / ts;
                  media.dispatchEvent(new Event("aniscroll:initpts"));
                }
              }
            } catch {}
          });
          (hls as any).once("hlsFragBuffered", () => {
            try {
              (hls as any).config.startPosition = -1;
              /* PROGRESSIF POUR LA PREMIERE IMAGE SEULEMENT, sur voiranime-vidmoly
                 (CDN vmbox, 5-7 Mo/s). Mesure du 27/11/2026 : sans progressif
                 apres le 1er segment, 0 saut rate sur 15 (1 sur 6 avant : audio
                 indecodable apres un saut arriere, MediaSource recree en boucle,
                 bascule de serveur), saut +5 min 1,4 s au lieu de 2,2 s, et la
                 premiere image garde son gain (0,55 s). ansembed le GARDE : le
                 saut arriere y reste plus rapide en progressif (0,5-0,7 s contre
                 0,9-1 s, 3 passages chacun) et n'a jamais echoue en 15 passages ;
                 le repli sur erreur de tampon (cf. le gestionnaire « hls-error »)
                 le couvre. Megaplay aussi : son CDN lent en profite apres un saut. */
              if (/^voiranime-vidmoly/.test(serverId || "")) {
                (hls as any).config.progressive = false;
              }
            } catch {}
          });
        } catch {}
      }
      // Pin the audio rendition the CHIP stands for. Frembed serves VF and
      // VOSTFR as two renditions of ONE master, so the chip the viewer picked
      // — not hls.js's default, which is simply the manifest's first track —
      // is what decides the language. Both of frembed's tracks are DEFAULT=NO,
      // so without this a VOSTFR pick would play the French dub.
      //
      // Re-applied on `hlsAudioTracksUpdated` as well as at manifest time: the
      // track list isn't populated until the manifest parses, and a level
      // switch can rebuild it. Matching is on the LANGUAGE attribute, falling
      // back to `name` for a manifest that only labels ("fra"/"jpn").
      if (hls && audioLangRef.current) {
        const wanted = audioLangRef.current.toLowerCase();
        const pinAudio = () => {
          try {
            const tracks: any[] = (hls as any).audioTracks || [];
            const i = tracks.findIndex((t) =>
              [t?.lang, t?.language, t?.name]
                .filter(Boolean)
                .some((v: string) => String(v).toLowerCase().startsWith(wanted)),
            );
            // Only ever narrow a real choice: a single-track master (or a
            // language this title doesn't carry) must keep playing rather than
            // be pinned to nothing.
            if (i >= 0 && tracks.length > 1 && (hls as any).audioTrack !== i) {
              (hls as any).audioTrack = i;
            }
          } catch {}
        };
        try {
          (hls as any).on("hlsManifestParsed", pinAudio);
          (hls as any).on("hlsAudioTracksUpdated", pinAudio);
        } catch {}
        pinAudio();
      }
      /* Megaplay : certains maitres melangent deux encodages dont les PTS ne
         partent pas du meme point — `index-f1-v1-a1` (1080p) a 0,1 s,
         `index-new-*` (720p/480p) a 1,4 s. hls.js fixe son horloge sur le
         premier niveau charge et ne recale pas les autres (le depart se faisait
         alors au plus bas ; il se fait desormais au plus haut, cf.
         lib/watch/hlsBandwidth, mais le melange de familles reste) : une fois monte en 1080p, tout s'affichait 1,3 s trop
         tot, et chaque changement de qualite sautait 1,3 s. Mesure sur
         Railgun S ep1 (30/09/2026) : carton « 次回予告 » a 23:29 au lieu de
         23:30.2. On ne garde que la famille `new`, celle du depart. Maitre a
         une seule famille (le cas courant) : rien ne change. */
      if (hls && serverId === "megaplay") {
        const uneFamille = () => {
          try {
            const levels: any[] = (hls as any).levels || [];
            const isNew = (l: any) => /index-new-/.test(String(l?.url?.[0] ?? l?.uri ?? ""));
            if (!levels.some(isNew) || levels.every(isNew)) return;
            for (let i = levels.length - 1; i >= 0; i--) {
              if (!isNew(levels[i])) (hls as any).removeLevel(i);
            }
            diag("megaplay-levels", { kept: (hls as any).levels?.length });
          } catch {}
        };
        try {
          (hls as any).on("hlsManifestParsed", uneFamille);
        } catch {}
        uneFamille();
      }
      /* Plancher de qualite : l'ABR ne descend jamais sous 720p (le niveau max
         si le maitre n'a rien en 720p). Enregistre APRES `uneFamille`, qui
         retire des niveaux ; `minAutoBitrate` est relu a chaque decision. */
      if (hls) {
        const plancher = () => {
          try {
            const levels: any[] = (hls as any).levels || [];
            const min = plancherQualite(levels);
            (hls as any).config.minAutoBitrate = min;
            diag("hls-plancher", { minAutoBitrate: min, niveaux: levels.length });
          } catch {}
        };
        try {
          (hls as any).on("hlsManifestParsed", plancher);
          (hls as any).on("hlsLevelsUpdated", plancher);
        } catch {}
        plancher();
      }
      // Force Maximum Quality: pin hls.js to the top level (a fixed level
      // disables ABR auto-switching). Not from the manifest on: the start level
      // is already the top one (cf. hlsBandwidth, quality first since
      // 01/11/2026), and the pin lands right after the first fragment is
      // buffered — `nextLevel`, so what is already
      // buffered plays out instead of being flushed. When off, hls.js stays on
      // auto (`currentLevel = -1`).
      if (hls && getPlayerPrefs().forceMaxQuality) {
        let started = false;
        const pin = () => {
          if (!started) return;
          try {
            const top = (hls.levels?.length ?? 0) - 1;
            if (top >= 0 && (hls as any).loadLevel !== top) (hls as any).nextLevel = top;
          } catch {}
        };
        const onFirstFrag = () => {
          if (started) return;
          started = true;
          pin();
        };
        try {
          // Hls.Events.FRAG_BUFFERED / LEVELS_UPDATED — string literals avoid
          // importing the enum; cast since the literal types aren't exported.
          (hls as any).on("hlsFragBuffered", onFirstFrag);
          (hls as any).on("hlsLevelsUpdated", pin);
        } catch {}
      }
    }
  };

  const [subMenuOpen, setSubMenuOpen] = useState(false);
  const [subStyleOpen, setSubStyleOpen] = useState(false);
  // Transient notices (e.g. "subs are burned in", "join a party to chat") now
  // go through the unified, app-wide notice store (lib/notifications), so every
  // notice — player OR site (party created, HTTP error, …) — shares ONE animated,
  // hover-expandable stack. The store's renderer (<NoticeStack>) portals INTO
  // this player when it's fullscreen; we publish that surface below.
  const showPlayerNotice = (
    msg: string,
    dur = 5000,
    type: "error" | "success" | "info" | "message" = "message",
  ) => {
    notify(msg, { duration: dur, type });
  };
  // Sub / dub explanatory notices are shown red (error), matching the look the
  // user validated for the "subtitles are burned in" banner.
  const showSubNotice = (msg: string) => showPlayerNotice(msg, 5000, "error");
  // Configurable keyboard shortcuts: the visual editor overlay + the live
  // "stats for nerds" panel are both toggled from the settings menu / hotkeys.
  const [shortcutEditorOpen, setShortcutEditorOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  /* Ecran tactile sans souris : pas de clavier non plus, en pratique. Les
     actions qui n'existent qu'en raccourci (stats, capture, lien horodate,
     rotation) passent alors dans le menu Reglages, et l'editeur de raccourcis en
     sort. Lu apres le montage (le serveur n'en sait rien). */
  const [touchUi, setTouchUi] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: none) and (pointer: coarse)");
    const update = () => setTouchUi(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  // Real shape of the decoded video, once metadata says what it is. Null until
  // then — and null also means "close enough to 16/9 to not bother" — so 16/9
  // holds the layout still during load instead of collapsing the box and
  // snapping back. See the measurement in onProviderSetup.
  const [videoRatio, setVideoRatio] = useState<string | null>(null);

  const router = useRouter();
  // Central keyboard-shortcut listener. Declared here (before any early return)
  // so the hooks run unconditionally on every render path. The dispatcher
  // itself is defined further down (it needs late-bound helpers like
  // subtitle track selection) and published into this ref; until then / on the
  // iframe path the ref is null and the listener no-ops.
  const runActionRef = useRef<((action: ShortcutAction) => void) | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const run = runActionRef.current;
      if (!run) return;
      // Don't drive playback for a host that has blocked us (watch-party
      // guard), mirroring the `keyDisabled` we pass to <MediaPlayer>.
      if (partyRef.current?.amPlaybackBlocked) return;
      // Ignore while the editor overlay is open (it captures keys itself), or
      // while typing in an input / textarea / contenteditable.
      if (shortcutEditorOpen) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el?.isContentEditable
      ) {
        return;
      }
      // Never hijack browser/OS chords (Ctrl+R reload, Cmd+L, Ctrl+T…). Our
      // combos are single physical keys — the editor can't bind a Ctrl/Meta
      // combination — so a Ctrl/Meta press is always the browser's, not ours.
      // Exception: a Ctrl/Meta key pressed ALONE can be a standalone binding
      // (event.code is ControlLeft/MetaLeft, which reads the modifier as down),
      // so only bail when the modifier accompanies a *different* key.
      const code = e.code.toLowerCase();
      const isModifierKey =
        code.startsWith("control") || code.startsWith("meta");
      if ((e.ctrlKey || e.metaKey) && !isModifierKey) return;
      const map = comboToAction(getKeybindings());
      // Same normalization the editor stores (modifier keys included — they
      // are bindable on their own, resolved by `event.code`).
      const combo = comboFromEvent(e);
      const action = combo ? map.get(combo) : undefined;
      if (!action) return;
      // We own this key — stop Vidstack's built-in hotkey (Space/k/arrows/…)
      // from ALSO firing, so our binding is the single source of truth.
      e.preventDefault();
      e.stopPropagation();
      run(action);
    };
    // Capture phase so we run before Vidstack's own key handling.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [shortcutEditorOpen]);
  // Whether the "Automation" sub-panel (auto-skip intro/outro + auto next) is
  // expanded inside the Settings menu. Lives at the player root so closing the
  // whole settings menu (below) can collapse it back to the main list.
  const [automationOpen, setAutomationOpen] = useState(false);
  // Same for the "Ambient lights" sub-panel (toggle + blur slider).
  const [ambientOpen, setAmbientOpen] = useState(false);
  // Lecture native (anizone) : la piste son choisie dans le menu, pour QUEL
  // flux (`for` = son URL) — un autre episode repart du defaut de son chip.
  const [audioOpen, setAudioOpen] = useState(false);
  const [nativeAudio, setNativeAudio] = useState<{ for: string; language: string } | null>(null);
  // Ou reprendre apres un changement de langue (le master est remonte, donc
  // le <video> recharge depuis 0).
  const resumeNatifRef = useRef<{ t: number; play: boolean } | null>(null);
  useEffect(() => {
    const r = resumeNatifRef.current;
    if (!r) return;
    const v = (playerRef.current?.el as HTMLElement | undefined)?.querySelector("video");
    if (!v) return;
    const reprendre = () => {
      resumeNatifRef.current = null;
      try {
        v.currentTime = r.t;
        if (r.play) v.play().catch(() => {});
      } catch {}
    };
    v.addEventListener("loadedmetadata", reprendre, { once: true });
    return () => v.removeEventListener("loadedmetadata", reprendre);
  }, [nativeAudio]);
  // Un flux qui ne se lit qu'en HLS natif, sur un navigateur qui n'en a pas
  // (Firefox) : on le dit tout de suite, la page passe au lecteur suivant.
  const natifImpossible =
    !!(streamData as any)?.streams?.[0]?.native && typeof window !== "undefined" && !peutLireHlsNatif();
  useEffect(() => {
    if (natifImpossible) onError?.("HLS natif indisponible sur ce navigateur");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natifImpossible]);
  // ── Mobile / iOS detection ─────────────────────────────────
  // Touch the platform exactly once so the player can:
  //  - Reroute custom buttons (Download / Subs / Cast) into the Settings
  //    menu on phones — the bottom bar is too narrow to fit them next to
  //    Time + Fullscreen without overflowing.
  //  - Bypass iOS Safari's native fullscreen (which swaps in the system
  //    video player and hides every overlay we draw). Pseudo-fullscreen
  //    via CSS keeps our chrome on screen.
  const [isIOS, setIsIOS] = useState(false);
  const [isSmallLayout, setIsSmallLayout] = useState(false);
  // Touch device: no Escape key and no hover, so fullscreen has to keep its
  // controls (and its exit button) reachable, and landscape is worth locking.
  const isTouch =
    isIOS ||
    (typeof window !== "undefined" &&
      !!window.matchMedia?.("(pointer: coarse)").matches);
  // FULLSCREEN. Not Vidstack's: the screen is taken on <html> and the player
  // fills it via CSS (`aniscroll-player-fs`) — see lib/player/playerFullscreen
  // for why (short version: the player element is remounted per episode, and a
  // remount can never re-enter fullscreen, Chrome demands a fresh gesture).
  // State lives in that module so it survives the remount; this hook just
  // mirrors it into React, seeded from the module so a player mounted mid-
  // transition renders fullscreen on its very first paint.
  const isFullscreen = usePlayerFullscreen();
  // Ref mirror so listeners / the DOM observer that must not re-bind can read
  // it. Assigned in render (like partyRef below) so it's never a frame stale.
  const isFullscreenRef = useRef(false);
  isFullscreenRef.current = isFullscreen;
  // NOTE: releasing fullscreen is deliberately NOT tied to this component's
  // unmount. The player is remounted far more often than "the user left":
  // per episode, per server fallback, and for a beat whenever the router's
  // episode number changes before the new stream data lands (the key holds
  // both). Any of those firing a release turned the *second* episode change
  // into an exit from fullscreen. The watch PAGE owns the release instead —
  // it only unmounts when we actually leave the route.
  useEffect(() => {
    const ua = navigator.userAgent || "";
    // iPadOS 13+ identifies as MacIntel with maxTouchPoints > 1.
    const ios =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && (navigator as any).maxTouchPoints > 1);
    setIsIOS(ios);
    const mq = window.matchMedia("(max-width: 576px)");
    const sync = () => setIsSmallLayout(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  // Index of the active text track in the subtitleTracks list. -1 = subtitles off.
  const [activeTrackIdx, setActiveTrackIdx] = useState(-1);
  // Last track index that was actually showing, so the subtitle shortcut can
  // toggle off → on WITHOUT changing the language (restores the same track).
  const lastShownTrackIdx = useRef(-1);
  /* La piste que NOUS voulons allumee, y compris quand plus rien ne l'est.
     `TextTrackList` de Vidstack n'autorise qu'une seule piste `showing` parmi
     les sous-titres : allumer la piste fantome du manifeste eteint la notre au
     passage (cf. muteGhostTracks). Sans cette memoire, on ne saurait pas quoi
     rallumer une fois la fantome ecartee. Distincte de `lastShownTrackIdx`, qui
     ne retient JAMAIS l'extinction (-1) puisqu'elle sert a restaurer la langue
     apres un aller-retour off/on. */
  const intendedTrackIdx = useRef(-1);
  // ── Client-side extraction state ──
  // When streamData.clientExtract is set, the server is asking the browser to
  // do the embed-page fetch itself so the resulting CDN token IP-binds to the
  // user, not to any proxy. While this runs we render a tiny loading frame;
  // on success we swap in the extracted stream; on failure we fall through
  // to the iframe fallback (streamData.iframe is set in tandem).
  /* Extraction deja terminee pendant que la fiche etait ouverte (10/12/2026) :
     le flux est pris des le PREMIER rendu — jamais de « Chargement… ». Le
     runner plus bas reconnait l'embed deja servi et n'y retouche pas. */
  const extraitAuMontageRef = useRef<string | null>(null);
  const [extraitAuMontage] = useState<{ masterUrl: string } | null>(() => {
    const ce = streamData?.clientExtract;
    if (ce?.type !== "vidmoly" || !ce.embedUrl) return null;
    const r = clientVidmoly.takeWarmVidmolySync(ce.embedUrl);
    if (r?.masterUrl) extraitAuMontageRef.current = ce.embedUrl;
    return r?.masterUrl ? r : null;
  });
  const [clientStream, setClientStream] = useState<Stream | null>(() =>
    extraitAuMontage
      ? { url: extraitAuMontage.masterUrl, quality: "auto", isM3U8: extraitAuMontage.masterUrl.includes(".m3u8"), directUrl: true, localFile: false }
      : null,
  );
  const [clientStatus, setClientStatus] = useState<
    "idle" | "pending" | "ok" | "failed"
  >(() => (extraitAuMontage ? "ok" : "idle"));
  // Ref to the CC button so we can position the popover above it.
  const subBtnRef = useRef<HTMLButtonElement | null>(null);
  // Context-driven autoplay state — provider hydrates from localStorage on
  // mount and persists every change, so toggling here is instantly remembered
  // across every page (other watch sessions, episode navigation, refresh).
  const watchCtx = useWatchProvider() || {};
  const ctxAutoplay: boolean = !!watchCtx.autoplay;
  const setAutoPlayCtx: (v: boolean) => void = watchCtx.setAutoPlay || (() => {});
  // Persistent (localStorage) player automation prefs — auto-skip intro/outro
  // and auto next episode. SkipOverlay reads the same module and performs the
  // actual skips/navigation; here we only render the toggle rows in the menu.
  const playerPrefs = usePlayerPrefs();
  /* Le pas des raccourcis avancer/reculer, tenu dans une ref : le gestionnaire
     de touches est installe une seule fois, il ne doit pas se reinstaller a
     chaque fois qu'un reglage bouge. */
  const pasDeSautRef = useRef(playerPrefs.seekStep);
  useEffect(() => {
    pasDeSautRef.current = playerPrefs.seekStep;
  }, [playerPrefs.seekStep]);

  // ── Live playback-speed measurement ──────────────────────────────────
  // Report the ACTIVE server's real speed (hls.js download throughput vs the
  // stream's own bitrate, plus rebuffering) up to the watch context, so the
  // server selector can draw a DYNAMIC poinçon. megaplay & co. vary wildly per
  // title — a static rank lies; this measures what's actually happening now.
  const setLiveSpeedFor: (id: string, tier: string) => void =
    watchCtx.setLiveSpeedFor || (() => {});
  const resetLiveSpeed: () => void = watchCtx.resetLiveSpeed || (() => {});
  const waitingState = useMediaState("waiting", playerRef);
  const waitingRef = useRef(false);
  const lastStallRef = useRef(0);
  const calagesNatifRef = useRef(0);
  const baisseNatifRef = useRef<((v: HTMLVideoElement) => void) | null>(null);
  useEffect(() => {
    waitingRef.current = !!waitingState;
    if (waitingState) lastStallRef.current = Date.now();
    /* Lecture native en 1080p seul (cf. `natifHaut`, nativeHls) : deux vrais
       calages — plus de 1,5 s, hors depart et hors saut — et on rend toutes les
       variantes, sinon une connexion trop juste resterait bloquee en haut. */
    if (!waitingState || !baisseNatifRef.current) return;
    const id = window.setTimeout(() => {
      const v = (playerRef.current?.el as HTMLElement | undefined)?.querySelector("video");
      if (!v || v.seeking || v.paused || !v.played.length) return;
      if (++calagesNatifRef.current >= 2) baisseNatifRef.current?.(v);
    }, 1500);
    return () => window.clearTimeout(id);
  }, [waitingState]);
  /* LECTURE NATIVE GELEE (12/12/2026, capture de Luc : anizone, episode 11,
     roue sans fin a la reprise). La veille de la premiere image s'arrete des
     qu'une image est la, et le compte des calages ignore un saut en cours : un
     gel a cet instant n'etait rattrape par personne. En lecture, sans donnees
     et sans avancer depuis GEL_MS : on rouvre le flux a la meme position, deux
     fois au plus, puis on rend la main a la bascule de lecteur. */
  const relanceNatifRef = useRef<((v: HTMLVideoElement) => void) | null>(null);
  const erreurRef = useRef(onError);
  erreurRef.current = onError;
  useEffect(() => {
    const GEL_MS = 6000;
    let position = -1;
    let depuis = Date.now();
    let relances = 0;
    const id = window.setInterval(() => {
      const v = (playerRef.current?.el as HTMLElement | undefined)?.querySelector("video");
      const suspect =
        !!v && !!relanceNatifRef.current && !v.paused && !v.ended && v.readyState < 3 && navigator.onLine && !document.hidden;
      if (!suspect || v!.currentTime !== position) {
        position = v ? v.currentTime : -1;
        depuis = Date.now();
        // Une lecture repartie pour de bon rend son credit.
        if (v && v.readyState >= 3 && !v.paused && v.played.length && v.played.end(v.played.length - 1) - v.played.start(v.played.length - 1) > 20) relances = 0;
        return;
      }
      if (Date.now() - depuis < GEL_MS) return;
      depuis = Date.now();
      diag("gel-natif", { relances, at: v!.currentTime, rs: v!.readyState, saut: v!.seeking });
      if (relances++ < 2) relanceNatifRef.current?.(v!);
      else erreurRef.current?.("Playback frozen");
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
  const pausedState = useMediaState("paused", playerRef);
  const pausedRef = useRef(true);
  pausedRef.current = !!pausedState;
  const canPlayState = useMediaState("canPlay", playerRef);
  /** Periode de la boucle de mesure. Sert aussi de pas d'accumulation. */
  const MEASURE_MS = 2500;

  /* ── Mesures persistees par lecteur ────────────────────────────────────
     Quatre criteres nourrissent le classement des chips au chargement
     suivant : demarrage (t), stabilite (s), seek (k), qualite (q). Tout passe
     par lib/watch/serverPerf, qui n'ecrit qu'en localStorage — aucune requete
     ajoutee, la page de lecture est deja le premier consommateur de quota du
     site. Les accumulateurs sont declares ici, la boucle de mesure juste en
     dessous les alimente, et les effets plus bas les posent. */
  const wallMsRef = useRef(0);
  const stalledMsRef = useRef(0);
  const maxHeightRef = useRef(0);
  const srcCommitAtRef = useRef(0);
  const ttffDoneRef = useRef(false);
  /** Derniere valeur mesuree, gardee pour l'overlay « stats for nerds ». */
  const ttffMsRef = useRef(0);
  /* Decoupage du TTFF, pour l'overlay.
     Le total ne dit pas ou passent les secondes, et regler un demarrage a
     l'aveugle revient a deviner. Trois etapes se suivent une fois le flux
     connu : le manifeste, le premier segment, puis le decodage jusqu'a la
     premiere image. Chacune se remet a zero au changement de source, et n'est
     relevee qu'une fois — c'est le PREMIER passage qui interesse, pas la
     moyenne d'une lecture en cours. */
  const manifestMsRef = useRef(0);
  const frag1MsRef = useRef(0);
  const frameMsRef = useRef(0);
  const manifestAtRef = useRef(0);
  const frag1AtRef = useRef(0);
  /* La resolution de la source precede le lecteur — elle se mesure donc dans la
     page et arrive en prop. Recopiee dans une ref pour rejoindre les autres :
     l'overlay lit des refs, jamais du state. */
  const sourceMsRef = useRef(0);
  const pageMsRef = useRef(0);
  useEffect(() => {
    sourceMsRef.current = sourceMs ?? 0;
    pageMsRef.current = pageMs ?? 0;
  }, [sourceMs, pageMs]);
  /* Passe tel quel a VideoStats : ce sont des refs, donc l'overlay lit les
     accumulateurs vivants sans qu'aucune mesure ne declenche de rendu. */
  const perfRefs = useRef({
    wallMs: wallMsRef,
    stalledMs: stalledMsRef,
    maxHeight: maxHeightRef,
    ttffMs: ttffMsRef,
    pageMs: pageMsRef,
    sourceMs: sourceMsRef,
    manifestMs: manifestMsRef,
    frag1Ms: frag1MsRef,
    frameMs: frameMsRef,
  }).current;

  const videoEl = useCallback(
    () =>
      ((playerRef.current?.el as HTMLElement | undefined)?.querySelector(
        "video",
      ) as HTMLVideoElement | null) || null,
    [],
  );
  // Fresh measurements per episode/anime — a server fast on ep 1 can be slow
  // on ep 12, so don't carry stale dots across episodes.
  useEffect(() => {
    resetLiveSpeed();
    lastStallRef.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aniListId, episodeNumber]);
  useEffect(() => {
    if (!serverId) return;
    const measure = () => {
      const hls: any = hlsRef.current;
      let tier: "fast" | "medium" | "slow" | null = null;
      if (
        hls &&
        typeof hls.bandwidthEstimate === "number" &&
        hls.bandwidthEstimate > 0
      ) {
        const lvl = hls.levels?.[hls.currentLevel];
        const bitrate = lvl?.bitrate || 0;
        if (bitrate > 0) {
          const headroom = hls.bandwidthEstimate / bitrate;
          tier = headroom >= 4 ? "fast" : headroom >= 2 ? "medium" : "slow";
        }
      }
      // Rebuffering trumps the estimate: stalled now (or in the last 12s) is
      // never "fast".
      const recentlyStalled = Date.now() - lastStallRef.current < 12000;
      if (waitingRef.current) tier = "slow";
      else if (recentlyStalled && tier === "fast") tier = "medium";
      if (tier) setLiveSpeedFor(serverId, tier);

      // Accumulation pour le score PERSISTE (lib/watch/serverPerf). Le poincon
      // ci-dessus meurt avec la page ; ceci survit et sert a classer les
      // lecteurs au prochain chargement. Deux additions et une lecture de
      // videoHeight — rien qui touche localStorage dans cette boucle.
      if (!pausedRef.current) wallMsRef.current += MEASURE_MS;
      if (waitingRef.current) stalledMsRef.current += MEASURE_MS;
      const h = videoEl()?.videoHeight || 0;
      if (h > maxHeightRef.current) maxHeightRef.current = h;
    };
    measure();
    const id = setInterval(measure, MEASURE_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  // Une session = (lecteur, anime, episode). Un critere n'y depose qu'un seul
  // echantillon, sinon un episode de 24 min empilerait dix lectures du meme
  // stall et le compteur cesserait de signifier « observations independantes ».
  useEffect(() => {
    if (!serverId) return;
    beginSession(serverId, aniListId, episodeNumber);
    wallMsRef.current = 0;
    stalledMsRef.current = 0;
    maxHeightRef.current = 0;
    srcCommitAtRef.current = 0;
    ttffDoneRef.current = false;
    ttffMsRef.current = 0;
    manifestMsRef.current = 0;
    frag1MsRef.current = 0;
    frameMsRef.current = 0;
    manifestAtRef.current = 0;
    frag1AtRef.current = 0;
  }, [serverId, aniListId, episodeNumber]);

  // Stall et qualite sont des ACCUMULATEURS : ils n'ont de valeur qu'a la fin.
  // serverPerf appelle ce finaliseur juste avant de refermer la session, quel
  // que soit le chemin de sortie (episode suivant, onglet cache, page quittee).
  useEffect(() => {
    const flushAccumulators = () => {
      // Sous une minute de lecture reelle, le ratio est domine par le
      // demarrage et ne dit rien de la tenue de l'hote.
      if (wallMsRef.current >= 60_000) {
        recordSample("s", (stalledMsRef.current / wallMsRef.current) * 60);
      }
      if (maxHeightRef.current > 0) recordSample("q", maxHeightRef.current);
      wallMsRef.current = 0;
      stalledMsRef.current = 0;
      maxHeightRef.current = 0;
    };
    onSessionEnd(flushAccumulators);
    return () => {
      // Le lecteur est demonte a CHAQUE changement de serveur : c'est un vrai
      // bout de session, il doit etre pose avant que le finaliseur ne parte.
      flushAccumulators();
      offSessionEnd(flushAccumulators);
      commitSession();
    };
  }, []);

  // TTFF — du moment ou le lecteur recoit REELLEMENT un flux au premier
  // `canPlay`. Le chrono ne part pas au changement d'episode : la resolution
  // /api/v2/source qui precede est indissociable de son etage de cache (Redis,
  // cache negatif, edge, et un suiveur du single-flight enregistre le temps de
  // scrape du meneur), donc elle ne dit rien de l'hote. Ce qui suit, si :
  // extraction cote navigateur incluse, c'est de l'attente que l'hote cause.
  useEffect(() => {
    if (!serverId || !streamData || ttffDoneRef.current) return;
    if (!srcCommitAtRef.current) {
      // Deja pret a l'instant ou le flux arrive : rien a chronometrer, et
      // enregistrer un ~0 ici ferait passer l'hote pour instantane.
      if (canPlayState) ttffDoneRef.current = true;
      else srcCommitAtRef.current = performance.now();
      return;
    }
    if (!canPlayState) return;
    ttffDoneRef.current = true;
    const at = performance.now();
    ttffMsRef.current = at - srcCommitAtRef.current;
    // Ce qui reste apres le premier segment : le decodage jusqu'a l'image. Sur
    // un MP4 direct il n'y a ni manifeste ni segment a chronometrer, et cette
    // derniere etape vaut alors le TTFF entier.
    frameMsRef.current = at - (frag1AtRef.current || srcCommitAtRef.current);
    recordSample("t", ttffMsRef.current);
  }, [serverId, streamData, canPlayState]);

  /* AniSkip chapter cues, populated by SkipOverlay after it fetches
     the API. Each entry: { start, end, type }. We translate them
     into a WebVTT chapters track served via a blob URL so Vidstack
     splits the seek bar into per-pill chapters natively — same
     mechanic Miruro uses (no overlay hacks, no DOM portaling). */
  const skipTimes: Array<{ start: number; end: number; type: string }> =
    watchCtx.skipTimes || [];
  // Latest segments in a ref: the (episode-scoped) progress effect reads the ED
  // start on every timeupdate and must not re-bind when the skip data lands.
  const skipTimesRef = useRef(skipTimes);
  useEffect(() => {
    skipTimesRef.current = skipTimes;
  }, [skipTimes]);
  // Real video duration drives the trailing "Episode" cue. We read
  // `useMediaState("duration")` (the value Vidstack uses for its own
  // seek bar — same denominator the chapter pills are scaled against)
  // rather than the HTML element's `duration` property, otherwise the
  // pills get scaled against one number while the slider geometry
  // uses another, and everything visually drifts.
  const videoDuration = useMediaState("duration", playerRef);
  // Reactive volume + muted — same proven hook as `videoDuration`, reading
  // Vidstack's $state (the actual values). Drive the persistence effect below.
  const volumeState = useMediaState("volume", playerRef);
  const mutedState = useMediaState("muted", playerRef);
  // Reactive playback speed — drives the correction effect below (keeps the
  // Speed MENU in sync, not just the <video>).
  const playbackRateState = useMediaState("playbackRate", playerRef);
  // Target rate we want applied (app-wide saved value, then the user's picks).
  const rateTargetRef = useRef<number>(
    (() => {
      if (typeof window === "undefined") return 1;
      try {
        const r = window.localStorage.getItem("aniscroll:playbackRate");
        const v = r == null ? NaN : parseFloat(r);
        return Number.isFinite(v) ? Math.min(4, Math.max(0.25, v)) : 1;
      } catch {
        return 1;
      }
    })(),
  );
  // Vidstack fires `rate-change` for TWO reasons:
  //   • a genuine user change via the Speed menu/remote — carries a `request`;
  //   • its own reset-to-1× on every media (re)load / server switch — no request.
  // On a user change we adopt + persist the new target. The auto-reset is
  // handled by the correction effect, which re-applies the target through the
  // REMOTE control (the only path that updates Vidstack's $state, hence the menu
  // label — plain `video.playbackRate` left the menu stuck on "Normal").
  const onRateChange = (next: number, event?: any) => {
    if (typeof next !== "number" || next <= 0) return;
    if (!event?.request) return; // auto-reset → leave the target; effect re-applies
    rateTargetRef.current = Math.min(2, Math.max(0.25, next));
    try {
      window.localStorage.setItem(
        "aniscroll:playbackRate",
        String(rateTargetRef.current),
      );
    } catch {}
  };
  // Re-assert the target through the remote whenever Vidstack's reported rate
  // drifts from it (i.e. after its silent reset). Calling changePlaybackRate
  // updates $state → the Speed menu label, and settles to the target so this
  // effect goes quiet (no oscillation). User changes already moved the target,
  // so this never fights them.
  useEffect(() => {
    const want = rateTargetRef.current;
    if (typeof playbackRateState !== "number") return;
    if (Math.abs(playbackRateState - want) < 0.001) return; // already correct
    const remote = (playerRef.current as any)?.remote;
    if (remote?.changePlaybackRate) {
      try {
        remote.changePlaybackRate(want);
      } catch {}
    }
  }, [playbackRateState, streamData]);
  const chaptersTrackUrl = useChaptersVtt(skipTimes, videoDuration);

  /* EN LOCAL SEULEMENT (next dev) : un trait rouge au debut et a la fin de
     chaque generique trouve par NOTRE detecteur (source "v2"), pour controler
     ses bornes a l'oeil. Pose dans le slider de Vidstack (rendu par sa
     disposition, hors de notre arbre React), recale chaque seconde : la barre
     est recreee au passage plein ecran / mobile. */
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const marks = skipTimes.filter((s: any) => s.source === "v2");
    const pose = () => {
      const root = (playerRef.current?.el as HTMLElement | undefined) || null;
      root?.querySelectorAll(".as-oped-marks").forEach((n) => n.remove());
      if (!root || !marks.length || !(videoDuration > 0)) return;
      root.querySelectorAll<HTMLElement>(".vds-time-slider").forEach((slider) => {
        const track = slider.querySelector<HTMLElement>(".vds-slider-chapters, .vds-slider-track");
        if (!track) return;
        const box = document.createElement("div");
        box.className = "as-oped-marks";
        box.style.left = `${track.offsetLeft}px`;
        box.style.width = `${track.offsetWidth}px`;
        for (const s of marks) {
          for (const t of [s.start, s.end]) {
            const tick = document.createElement("span");
            tick.style.left = `${Math.min(100, Math.max(0, (t / videoDuration) * 100))}%`;
            tick.title = `${s.type.toUpperCase()} ${t.toFixed(2)} s`;
            box.appendChild(tick);
          }
        }
        slider.appendChild(box);
      });
    };
    pose();
    const id = window.setInterval(pose, 1000);
    return () => {
      window.clearInterval(id);
      ((playerRef.current?.el as HTMLElement | undefined) || document)
        .querySelectorAll(".as-oped-marks")
        .forEach((n) => n.remove());
    };
  }, [skipTimes, videoDuration]);
  // No JS click-compensation anymore: the chapter pills now use a transparent
  // border (not a margin) for the inter-pill gap, so they keep their full
  // geometric width and Vidstack's native click→time mapping is exact. The old
  // compensation raced Vidstack's own seek and produced a ~1s visible drift.

  // Current chapter title — computed ourselves rather than relying on
  // Vidstack's built-in <ChapterTitle>. Its title comes from a reactive
  // `activeCue` signal that only emits on a value CHANGE; the first cue is
  // active at load but is the signal's initial value, so it's never emitted
  // and the label stays blank until playback transitions into the second cue
  // (confirmed: entering the intro then returning to pill 1 makes it appear).
  // We read the active chapter cue against currentTime directly, so the right
  // title shows from the first frame and on every pill.
  const chapterTitle = useActiveChapterTitle(playerRef, chaptersTrackUrl);

  // Drive Vidstack's native chapter-title element with our computed value.
  // Vidstack's own element only fills in after the first cue transition, so
  // we write the correct title into it directly. The element keeps its
  // existing position/styling in the control bar (next to the time); we only
  // override its text content so the first pill shows a label too.
  useEffect(() => {
    const root = playerRef.current?.el as HTMLElement | undefined;
    if (!root) return;
    const el = root.querySelector<HTMLElement>(".vds-chapter-title");
    if (!el) return;

    // Vidstack writes the active cue's own text into this element on a delay
    // (one transition behind), so a plain textContent assignment races with
    // Vidstack and can leave both labels in the DOM → "ÉpisodeEpisode".
    // We own the element: write our value, then keep it pinned with a
    // MutationObserver that re-applies our text whenever Vidstack mutates it.
    //
    // JAMAIS `el.textContent = …` : cela detache le noeud texte que React a
    // rendu pour Vidstack, et au changement de chapitre suivant React veut le
    // retirer → « removeChild: not a child », deux fois de suite, et
    // PlayerErrorBoundary laisse le lecteur vide. Vu sur un lien pose au debut
    // d'un ED (Railgun S ep2 ansembed, 01/10/2026 ; noeud nomme par
    // TRACE_REMOVE de tools/browser-check/frame-truth.mjs). On ecrit donc DANS
    // les noeuds de React, et seul NOTRE noeud (`__asTitle`) est retire.
    let applying = false;
    const apply = () => {
      if (el.textContent === chapterTitle) return;
      applying = true;
      const mien: Text | undefined = (el as any).__asTitle;
      const autres = Array.from(el.childNodes).filter((n) => n !== mien);
      const textes = autres.filter((n): n is Text => n.nodeType === Node.TEXT_NODE);
      if (textes.length) {
        if (mien && mien.parentNode === el) el.removeChild(mien);
        (el as any).__asTitle = undefined;
        textes.forEach((n, i) => {
          const voulu = i === 0 ? chapterTitle : "";
          if (n.data !== voulu) n.data = voulu;
        });
      } else if (mien && mien.parentNode === el) {
        if (mien.data !== chapterTitle) mien.data = chapterTitle;
      } else {
        (el as any).__asTitle = el.appendChild(document.createTextNode(chapterTitle));
      }
      applying = false;
    };
    apply();
    const obs = new MutationObserver(() => {
      if (!applying) apply();
    });
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    return () => obs.disconnect();
  }, [chapterTitle]);
  // Ambient lights toggle — defaults to true if undefined (older context).
  const ctxAmbient: boolean = watchCtx.ambientLights !== false;
  const setAmbientCtx: (v: boolean) => void = watchCtx.setAmbientLights || (() => {});
  const ctxAmbientBlur: number = watchCtx.ambientBlur ?? AMBIENT_BLUR_DEFAULT;
  const setAmbientBlurCtx: (v: number) => void = watchCtx.setAmbientBlur || (() => {});
  // The user toggle wins over the prop — we leave the prop in place so
  // callers can still force-disable ambient (e.g. an embedded preview),
  // but the user setting overrides "ambient is on by default".
  // Suppress ambient lights in fullscreen — they're invisible anyway (the
  // player covers the whole screen, no room for the glow to extend into)
  // and the per-frame canvas draw + N×CSS blur layers are a measurable GPU
  // hit that's pure waste at that resolution. (`isFullscreen` is declared up
  // top, next to the rest of the fullscreen wiring.)

  // Reactive handle to the player root, so portalled overlays (e.g. the
  // fullscreen party chat) mount as soon as the element exists.
  const [playerElState, setPlayerElState] = useState<HTMLElement | null>(null);

  /* Debit — le temps mis pour constituer RUNWAY_S d'avance. Voir la constante
     pour le pourquoi de ce critere.
     Sur `progress` et non sur la boucle de mesure a 2 500 ms : celle-ci
     quantifierait le bas de l'echelle par pas de 2,5 s, or c'est justement la
     que les bons hotes se departagent. `progress` est emis a chaque arrivee de
     donnees (~350 ms sous Chrome), et il ne coute rien. L'intervalle qui
     l'accompagne ne sert qu'a deux choses : retrouver le <video> que Vidstack
     remplace, et faire tomber le delai quand plus AUCUNE donnee n'arrive —
     c'est-a-dire precisement le cas qu'on veut enregistrer. Il s'arrete des que
     le verdict est pose. */
  useEffect(() => {
    if (!serverId || !streamData || !playerElState) return;
    const racine = playerElState;
    const depart = performance.now();
    let pose = false;
    let video: HTMLVideoElement | null = null;

    /** Secondes deja disponibles DEVANT la tete de lecture. */
    const avance = (v: HTMLVideoElement): number => {
      const t = v.currentTime;
      for (let i = 0; i < v.buffered.length; i++) {
        // `+0.25` : la plage commence rarement pile sur la tete de lecture.
        if (v.buffered.start(i) <= t + 0.25 && v.buffered.end(i) > t) {
          return v.buffered.end(i) - t;
        }
      }
      return 0;
    };

    const juger = () => {
      if (pose || !video) return;
      /* Moins de RUNWAY_S restants dans l'episode : il n'y a pas 20 s d'avance
         a prendre, et l'absence d'avance ne dirait alors rien de l'hote. On
         renonce a mesurer plutot que d'enregistrer une penalite imméritée. */
      if (
        isFinite(video.duration) &&
        video.duration > 0 &&
        video.duration - video.currentTime < RUNWAY_S + 2
      ) {
        pose = true;
        return;
      }
      if (avance(video) >= RUNWAY_S) {
        pose = true;
        recordSample("b", performance.now() - depart);
        return;
      }
      if (performance.now() - depart > RUNWAY_TIMEOUT_MS) {
        pose = true;
        recordSample("b", RUNWAY_TIMEOUT_MS);
      }
    };

    const brancher = () => {
      const v = racine.querySelector("video") as HTMLVideoElement | null;
      if (v !== video) {
        video?.removeEventListener("progress", juger);
        video = v;
        video?.addEventListener("progress", juger);
      }
      juger();
      if (pose) {
        clearInterval(id);
      }
    };
    const id = setInterval(brancher, 500);
    brancher();
    return () => {
      clearInterval(id);
      video?.removeEventListener("progress", juger);
    };
  }, [serverId, streamData, playerElState]);
  useEffect(() => {
    let raf = 0;
    const find = () => {
      const el = (playerRef.current?.el as HTMLElement | undefined) || null;
      if (el) {
        setPlayerElState(el);
        // Coming from an episode change: the player is on screen, so drop the
        // loading host. No-op when no transition is pending.
        claimEpisodeTransition();
        return;
      }
      raf = requestAnimationFrame(find);
    };
    find();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [streamData]);
  // Publish this player as the "notice surface" so the global <NoticeStack>
  // portals its stack INTO the player root while the player covers the screen
  // (a body-level toast is invisible when `.vds-player` is the fullscreen
  // element). When windowed / unmounted it falls back to the screen corner.
  useEffect(() => {
    setPlayerSurface({
      el: playerElState,
      active: isFullscreen && !!playerElState,
    });
  }, [playerElState, isFullscreen]);
  useEffect(() => () => clearPlayerSurface(), []);
  // Data Saver disables the live ambient-light sampling (a constant canvas read
  // + blur, the heaviest visual work the player does).
  const dataSaver = useDataSaver();
  const ambientEnabled =
    ambient && ctxAmbient && !dataSaver && !isFullscreen;

  /* Le flux joue-t-il sans en-tete CORS ? Alors le canvas se teinte et ses
     pixels sont illisibles — voir `noCors`. La question se pose alors a une
     COPIE du meme fichier passee par notre proxy, qui, lui, repond CORS.
     (Le flux joue toujours en direct : le proxy ne sert qu'a la mesure.) */
  const blindStream =
    (streamData?.clientExtract
      ? clientStream
      : streamData?.streams?.[0] || streamData?.sources?.[0]) || null;
  /* Pas pour un flux NATIF (anizone) : son CDN refuse le Worker (403), la
     copie ne serait jamais mesurable — un 410 et une requete pour rien. */
  const blindProbeSrc =
    blindStream?.noCors && !blindStream.localFile && !blindStream.native
      ? proxied(blindStream.url, blindStream.referer || streamData?.referer)
      : null;

  /* L'image d'ouverture montre-t-elle quelque chose ?
     La question decide de deux choses : si la vignette de l'episode reste
     posee sur la video avant le premier play, et si l'ambient l'echantillonne
     elle plutot que la video. Beaucoup d'encodages ouvrent sur un fondu — au
     noir le plus souvent, au blanc parfois, et le second ne cache pas moins
     que le premier. C'est pour ceux-la que la vignette existe. Mais quand la
     premiere frame est une vraie image, la recouvrir cache au spectateur ce
     qu'il s'apprete a regarder.
     La regle est celle-la et pas une autre : premiere frame vide → la vignette
     de l'episode ; premiere frame qui montre quelque chose → elle reste, telle
     quelle. On ne va PAS chercher plus loin dans le fichier une image qui
     ferait l'affaire.
     Mesure : la premiere frame reduite a 16x9, sa luminance moyenne et son
     amplitude — voir `frameLooksReal`.

     QUATRE etats, mais UN SEUL pose la vignette : `false`. `true` et `null`
     (mesure impossible) montrent la video ; `undefined` (la mesure court) est
     du noir, comme l'attente. Voir `ecran` : la vignette n'apparait que sur un
     fait etabli, jamais sur une ignorance.

     UN SEUL passage a `false`, et jamais avant d'en etre sur. C'est le point
     dur : une vignette posee puis retiree est le defaut le plus visible de
     tous, et c'est ce que produisait toute mesure prise trop tot — `readyState
     >= 2` dit qu'une image est decodable, pas qu'elle est peinte. D'ou
     `confirm` : deux lectures noires separees de CONFIRM_MS, et seulement
     alors la vignette. Une lecture claire, elle, tranche du premier coup —
     il n'y a rien a masquer, donc rien a risquer.

     Mesure du 29/08/2026, qui valide ce reglage : sur trois fichiers sans
     rapport (One Piece 3 en HLS, Frieren 2, One Piece 5 en MP4 sibnet), trois
     lectures espacees de 300 ms rendent la MEME valeur, identique a celle
     relevee apres un `play()` puis un retour a `currentTime = 0` — donc sur une
     frame certainement presentee. Les valeurs : 0 / 250,7 / 0,85 de luminance
     moyenne pour 0 / 4 / 0 d'amplitude. Ces episodes ouvrent reellement sur un
     fondu ; le verdict `false` est juste, et la vignette ne couvre rien. */
  const [firstFrameLit, setFirstFrameLit] = useState<boolean | null | undefined>(
    undefined,
  );

  /* L'attente, quand elle se VOIT.
     Le voile noir couvre la mesure, et la vignette reste effacee dessous : ca
     evite le clignotement d'une image d'episode qui bascule vers la video sous
     les yeux. Le raisonnement tient tant que la mesure est breve — il ne tient
     plus des que le flux met plusieurs secondes a livrer sa premiere image,
     puisqu'on troque alors un clignotement de 250 ms contre un rectangle noir
     de plusieurs secondes. Signale le 29/08/2026 : « le lecteur charge mais
     l'image de l'ep met beaucoup de temps a arriver » — elle etait la, montee
     et telechargee, juste tenue invisible.
     Passe ce seuil, on montre la vignette : elle est z-index 1, donc par-dessus
     le voile. En dessous du seuil, rien ne change et le clignotement reste
     evite. */
  /* La video a-t-elle une image A ELLE a montrer ?
     C'est la seule question qui decide si la vignette doit couvrir quelque
     chose, et un delai ne pouvait pas y repondre. Deux essais l'ont montre :
     a 500 ms puis a 3 s, la vignette montait AVANT que la video ait sa
     premiere image, et la recouvrait ensuite — « on doit montrer la premiere
     frame » (29/08/2026). Le temps de premiere image mesure sur dev le meme
     jour : `loadstart` a 3,5 s, `loadeddata` a 5,4 s. Aucun seuil fixe ne peut
     etre a la fois au-dessus de ca et court assez pour couvrir une attente.
     On lit donc l'etat au lieu de le parier, sur les evenements de l'element
     plutot qu'a l'horloge. */
  const [videoAUneImage, setVideoAUneImage] = useState(false);
  useEffect(() => {
    const racine = playerElState;
    if (!racine) {
      setVideoAUneImage(false);
      return;
    }
    let mort = false;
    let video: HTMLVideoElement | null = null;
    const relire = () => {
      if (mort) return;
      setVideoAUneImage(
        !!video && video.readyState >= 2 && video.videoWidth > 0,
      );
    };
    const EVENEMENTS = [
      "loadeddata",
      "canplay",
      "playing",
      "emptied",
      "loadstart",
      "error",
    ];
    /* L'element <video> est monte par Vidstack, pas par nous, et il est
       REMPLACE a chaque changement de source : on le retrouve donc au lieu de
       le capturer une fois. */
    const brancher = () => {
      if (mort) return;
      const v = racine.querySelector("video") as HTMLVideoElement | null;
      if (v !== video) {
        for (const e of EVENEMENTS) video?.removeEventListener(e, relire);
        video = v;
        for (const e of EVENEMENTS) video?.addEventListener(e, relire);
      }
      relire();
    };
    brancher();
    const id = setInterval(brancher, POLL_MS);
    return () => {
      mort = true;
      clearInterval(id);
      for (const e of EVENEMENTS) video?.removeEventListener(e, relire);
    };
  }, [playerElState]);

  /* Journal `?diag=1` (lib/diag.ts) : la chronologie de l'element <video>,
     pour voir sur un VRAI iPhone ce que fait le lecteur natif de Safari —
     charge-t-il, attend-il un toucher, refuse-t-il un segment. Inerte sans
     `?diag=1` : `diag()` ne fait alors rien. */
  useEffect(() => {
    const racine = playerElState;
    if (!racine) return;
    let video: HTMLVideoElement | null = null;
    const EVTS = ["loadstart", "loadedmetadata", "loadeddata", "canplay", "play", "playing", "pause", "waiting", "stalled", "suspend", "seeking", "seeked", "error", "emptied", "abort"];
    const note = (e: Event) => {
      const v = e.target as HTMLVideoElement;
      diag("video:" + e.type, {
        rs: v.readyState,
        ns: v.networkState,
        ct: Math.round(v.currentTime),
        err: v.error?.code,
        src: String(v.currentSrc || "").slice(0, 60),
      });
    };
    const brancher = () => {
      const v = racine.querySelector("video") as HTMLVideoElement | null;
      if (v === video) return;
      for (const e of EVTS) video?.removeEventListener(e, note);
      video = v;
      for (const e of EVTS) video?.addEventListener(e, note);
    };
    brancher();
    const id = window.setInterval(brancher, 500);
    return () => {
      window.clearInterval(id);
      for (const e of EVTS) video?.removeEventListener(e, note);
    };
  }, [playerElState]);

  /* CE QU'ON VOIT avant la lecture. Une seule valeur a trois etats, et non
     plusieurs booleens : deux calques gouvernes separement peuvent se
     contredire, et chaque contradiction etait un defaut visible (quatre
     signalements le 29/08/2026, tous le meme aller-retour).

       noir     → l'attente. Rien a montrer : la video n'a pas encore d'image,
                  ou la mesure de sa premiere frame court encore.
       vignette → la premiere frame est PROUVEE vide. C'est le seul cas ou elle
                  sert, et son role d'origine.
       video    → tout le reste.

     La suite est MONOTONE, et c'est la propriete qui compte : noir precede
     toujours, la vignette ne s'en va jamais une fois posee, la video est
     terminale. Aucun calque ne peut revenir apres etre parti.

     Le noir couvre aussi la mesure, alors que la video a deja une image :
     cette image est justement le fondu qu'on ne veut pas montrer, et la
     decouvrir pour la recouvrir 300 ms plus tard etait le defaut precedent.
     La mesure, elle, est JUSTE — verifiee le 29/08/2026 sur trois fichiers
     sans rapport, voir `firstFrameLit`. */

  /* LA PREMIERE IMAGE PREPAREE PAR LA FICHE (12/12/2026). Elle couvre tout ce
     qui precede la video — plus de noir — et s'en va quand la video a PEINT
     une image a la bonne position : la meme, donc rien ne se voit.
     Retenue au montage : la position de reprise avance pendant la lecture. */
  const [image, setImage] = useState<ImagePrete | null>(imageRecue);
  // Prete apres le montage, la video toujours pas la : on la prend.
  useEffect(() => {
    if (!image && imageRecue && !videoAUneImage) setImage(imageRecue);
  }, [image, imageRecue, videoAUneImage]);
  /* EN PARTANT (autre episode, autre page, rechargement) : la position exacte,
     et l'image qui va avec — la prochaine arrivee reprendra dessus. Les
     sauvegardes sont espacees de 3 s, la derniere ratait donc l'instant du
     depart. `useLayoutEffect` : son nettoyage passe avant celui du <video>. */
  const cadreRef = useRef<HTMLElement | null>(null);
  cadreRef.current = (playerElState as HTMLElement | null) ?? cadreRef.current;
  useLayoutEffect(() => {
    const quitte = (recharge: boolean) => {
      const v = cadreRef.current?.querySelector("video");
      if (!v || !imageCle || aniListId == null || episodeNumber == null || v.readyState < 2 || v.seeking || v.ended) return;
      saveProgress(aniListId, episodeNumber, v.currentTime, v.duration || 0);
      gardeImageQuittee(imageCle, getResumeTime(aniListId, episodeNumber), v, recharge);
    };
    const onHide = () => quitte(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      quitte(false);
    };
  }, [imageCle, aniListId, episodeNumber]);
  // Ouverture vide, lecture manuelle : la vignette, et sans attendre la mesure.
  const imageVide = image?.lit === false && !autoplay;
  const [peinte, setPeinte] = useState(false);
  useEffect(() => {
    if (!image || peinte || !playerElState) return;
    let mort = false;
    let video: any = null;
    let depuis = 0;
    const fini = () => {
      if (!mort) setPeinte(true);
    };
    const suit = (v: any) =>
      v.requestVideoFrameCallback?.((_: number, m: any) => {
        if (mort || v !== video) return;
        if (m.mediaTime >= image.pos - 1.5) fini();
        else suit(v);
      });
    const tour = () => {
      const v: any = playerElState.querySelector("video");
      if (v !== video) {
        video = v;
        depuis = 0;
        if (v) suit(v);
      }
      // Repli : image peinte avant l'abonnement, ou navigateur sans l'API.
      const la = v && v.readyState >= 2 && !v.seeking && v.videoWidth && v.currentTime >= image.pos - 1.5;
      if (!la) depuis = 0;
      else if (!depuis) depuis = Date.now();
      // Reprise de la fiche : deja decodee, deux images d'ecran suffisent.
      else if (Date.now() - depuis > (v === videoRepriseRef.current ? 50 : 400)) fini();
    };
    tour();
    const id = window.setInterval(tour, 60);
    // Un flux qui ne vient pas ne laisse pas une image figee sans fin.
    const plafond = window.setTimeout(fini, 15_000);
    return () => {
      mort = true;
      window.clearInterval(id);
      window.clearTimeout(plafond);
    };
  }, [image, peinte, playerElState]);

  const ecran: Ecran = imageVide
    ? "vignette"
    : image && !peinte
      ? "image"
      : image
        ? "video"
        : !videoAUneImage || firstFrameLit === undefined
          ? "noir"
          : firstFrameLit === false
            ? "vignette"
            : "video";

  /* Chemin 1 — le flux est illisible d'avance (`noCors`).
     La question part DES QUE l'adresse du flux est connue : ni le lecteur ni sa
     premiere image n'y changeraient quoi que ce soit, et attendre l'un ou
     l'autre ajoutait les ~2,5 s de la sonde APRES le chargement au lieu de les
     faire courir pendant. On mesure la meme premiere frame sur une COPIE
     proxifiee — le flux, lui, joue toujours en direct — dans un <video> jamais
     attache au document. Le cout est une lecture partielle du fichier (le
     navigateur s'arrete des qu'il a de quoi decoder une image, on le coupe
     aussitot) sur une reponse que le Worker met en cache d'edge un jour.
     Sans copie mesurable, `null` : on ne couvre pas au pari — parier posait la
     vignette sur de vraies images, ce qui se voit tout de suite. */
  useEffect(() => {
    if (!blindProbeSrc) return;
    setFirstFrameLit(undefined);
    // Pas de vignette a poser, pas de raison de tirer des octets : le verdict
    // ne servirait a rien.
    if (!poster) return;
    /* En lecture automatique non plus : le voile tombe sur `data-started`, donc
       ce verdict n'est jamais lu — et cette sonde tire une COPIE du debut du
       fichier par le Worker en meme temps que le vrai flux telecharge son
       premier segment. Deux lectures de la meme video sur le meme lien, au
       moment precis ou la premiere image se joue. */
    if (autoplay) return;
    /* Ni quand on n'ouvre pas au debut (lien `?t=`, reprise) : le verdict porte
       sur l'image de 0:00, qu'on ne montrera pas, et la sonde tirerait le debut
       du fichier pendant que le lecteur charge le minutage. `null` = « pas de
       mesure » : on montre la video. */
    if (cibleDepart(serverId, aniListId, episodeNumber).at > 0) {
      setFirstFrameLit(null);
      return;
    }
    /* Sous le CHEMIN du fichier, pas son URL : la query est signee et change a
       chaque resolution. Deja mesure = verdict immediat, zero octet. */
    const path = blindStream!.url.split("?")[0];
    const seen = memoRead(path);
    if (seen !== null) {
      setFirstFrameLit(seen);
      return;
    }

    let dead = false;
    let settled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(setTimeout(fn, ms));
    };
    const stopTimers = () => {
      while (timers.length) clearTimeout(timers.pop()!);
    };

    const v = document.createElement("video");
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.preload = "auto";
    v.playsInline = true;
    const stop = (verdict: boolean | null) => {
      stopTimers();
      v.removeAttribute("src");
      v.load();
      if (dead || settled) return;
      settled = true;
      if (verdict !== null) memoWrite(path, verdict);
      setFirstFrameLit(verdict);
    };
    v.addEventListener("loadeddata", () => {
      if (dead || settled) return;
      // `loadeddata` dit qu'une image est decodee ; on lui laisse le temps
      // d'exister avant de la lire, comme sur le lecteur lui-meme.
      at(CONFIRM_MS, () => stop(frameLooksReal(v)));
    });
    v.addEventListener("error", () => stop(null));
    at(PROBE_TIMEOUT_MS, () => stop(null));
    v.src = blindProbeSrc;

    return () => {
      dead = true;
      stopTimers();
      v.removeAttribute("src");
      v.load();
    };
    // `blindStream` ne bouge pas sans `blindProbeSrc`, qui en derive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blindProbeSrc, poster, autoplay]);

  /* Chemin 2 — le flux est lisible : on lit sa premiere image directement.
     Rien a decider avant qu'une image existe, d'ou l'attente ; et un canvas
     teinte ici (un flux non signale `noCors` mais servi sans en-tete) n'a pas
     de copie a interroger, donc pas de verdict — voir `frameStats`. */
  useEffect(() => {
    if (blindProbeSrc) return; // la sonde ci-dessus tranche pour ce flux
    setFirstFrameLit(undefined);
    const el = playerElState;
    if (!el) return;
    let dead = false;
    let settled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(setTimeout(fn, ms));
    };
    const settle = (verdict: boolean | null) => {
      if (dead || settled) return;
      settled = true;
      setFirstFrameLit(verdict);
    };
    const depart = Date.now();
    const look = () => {
      const video = el.querySelector("video") as HTMLVideoElement | null;
      // Rien a decider tant qu'aucune image n'est decodable.
      if (!video || video.readyState < 2 || !video.videoWidth) {
        /* Mais on n'attend pas indefiniment. Cette boucle n'avait AUCUNE
           echeance, la ou la sonde aveugle en a une (PROBE_TIMEOUT_MS) : un
           flux dont aucun segment n'arrive laisse donc `firstFrameLit` a
           `undefined` pour toujours, et dans cet etat le voile reste noir ET la
           vignette reste masquee. Resultat vu le 29/08/2026 sur dev : un bouton
           play sur un rectangle noir, alors que l'image de l'episode etait la,
           chargee, prete a couvrir l'attente. (Cote spectateur : les manifestes
           HLS arrivaient, aucun `seg-*.ts` ne partait, `readyState` restait a 0
           pendant que le temps avancait.)
           Passe le delai, le verdict est « vide » et non « indecidable » : c'est
           le seul des deux qui MONTRE la vignette. Elle repartira d'elle-meme au
           premier play, sur le `data-started` du lecteur, comme sur un fondu au
           noir ordinaire. */
        if (Date.now() - depart > PROBE_TIMEOUT_MS) return settle(false);
        return at(POLL_MS, look);
      }
      // Une lecture commencee, ou une position choisie par le spectateur :
      // ce qu'il regarde n'a pas a etre recouvert.
      if (!video.paused || video.played.length > 0 || video.currentTime > 0.01)
        return settle(true);
      const value = frameLooksReal(video);
      if (value === null) return settle(null);
      if (value) return settle(true);
      // Vide (noir ou blanc) — mais pas encore la vignette : une seconde lecture
      // doit dire la meme chose. Voir le commentaire du bloc.
      at(CONFIRM_MS, () => {
        if (!video.paused || video.played.length > 0) return settle(true);
        settle(frameLooksReal(video));
      });
    };
    look();
    return () => {
      dead = true;
      while (timers.length) clearTimeout(timers.pop()!);
    };
  }, [playerElState, blindProbeSrc]);
  const [castAvailable, setCastAvailable] = useState(false);
  const [castConnected, setCastConnected] = useState(false);

  // STABLE portal hosts. We portal our custom buttons / settings rows into
  // these divs (whose children ONLY React manages) and then position the divs
  // inside Vidstack's controls group / settings menu imperatively. Vidstack
  // rebuilding its own subtree (it does so even on a benign `durationchange`
  // near the end of playback) detaches our host as a single unit but never
  // touches React's children inside it — so React never has to remove a node
  // that Vidstack already removed. That `removeChild` throw was what tripped the
  // PlayerErrorBoundary → player remount → HLS reload from 0 ("video resets to
  // the start near the end"). Stable containers eliminate it at the source.
  const controlsHostRef = useRef<HTMLDivElement | null>(null);
  const settingsHostRef = useRef<HTMLDivElement | null>(null);
  // Third host, for the "next episode" button only: it belongs at the LEFT of
  // the bar (right after play/pause, the classic placement) rather than with
  // the Download / Subs / Cast group, and it stays on the small layout too —
  // one 40px button always fits.
  const navHostRef = useRef<HTMLDivElement | null>(null);
  // Fourth host, for OUR fullscreen button. Vidstack's own is hidden (CSS): its
  // icon and label come from Vidstack's `fullscreen` state, which stays false
  // because the screen is taken on <html>, so it would read "Enter fullscreen"
  // while fullscreen. Ours renders from the real mode.
  const fsHostRef = useRef<HTMLDivElement | null>(null);
  if (typeof document !== "undefined") {
    if (!controlsHostRef.current) {
      const d = document.createElement("div");
      d.dataset.slot = "moopa-custom-controls-host";
      d.style.display = "contents";
      controlsHostRef.current = d;
    }
    if (!settingsHostRef.current) {
      const d = document.createElement("div");
      d.dataset.slot = "moopa-settings-host";
      d.style.display = "contents";
      settingsHostRef.current = d;
    }
    if (!navHostRef.current) {
      const d = document.createElement("div");
      d.dataset.slot = "moopa-nav-controls-host";
      d.style.display = "contents";
      navHostRef.current = d;
    }
    if (!fsHostRef.current) {
      const d = document.createElement("div");
      d.dataset.slot = "moopa-fullscreen-host";
      d.style.display = "contents";
      fsHostRef.current = d;
    }
  }
  // Whether each host is currently attached into the live Vidstack subtree.
  // Drives the conditional portal render; flipping these never unmounts the
  // <video>, only re-targets our injected chrome.
  const [controlsHostAttached, setControlsHostAttached] = useState(false);
  const [settingsHostAttached, setSettingsHostAttached] = useState(false);
  const [navHostAttached, setNavHostAttached] = useState(false);
  const [fsHostAttached, setFsHostAttached] = useState(false);
  // True while ANY Vidstack menu (settings, chapters, quality, and the native
  // captions menu) is open — tracked from the `data-open` attribute the same
  // observer already watches. Used to hide the fullscreen party chat so it
  // never sits over an open menu.
  const [vdsMenuOpen, setVdsMenuOpen] = useState(false);

  // Collapse the Automation sub-panel back to the main list whenever the
  // Settings menu closes, so reopening always lands on the top-level list.
  useEffect(() => {
    if (!settingsHostAttached) {
      setAutomationOpen(false);
      setAmbientOpen(false);
      setAudioOpen(false);
    }
  }, [settingsHostAttached]);

  // Locate (and re-locate) Vidstack's bottom controls group + Settings menu
  // anchor. Vidstack remounts its layout in several situations — viewport
  // resize crossing the small/large breakpoint, fullscreen toggle, source
  // change — and any DOM nodes we cached become orphans (still in memory but
  // no longer in the document, so our portaled buttons disappear).
  //
  // A MutationObserver watching the player's subtree re-runs the lookup
  // whenever children are added or removed. Cheap to keep alive — Vidstack
  // doesn't churn on every frame.
  useEffect(() => {
    let cancelled = false;
    let obs: MutationObserver | null = null;

    const setup = () => {
      if (cancelled) return;
      const playerEl = playerRef.current?.el as HTMLElement | undefined;
      if (!playerEl) {
        // playerRef hasn't been attached yet — try again next tick.
        setTimeout(setup, 100);
        return;
      }
      sync(playerEl);
      // Re-read the live root on every callback instead of syncing the node
      // captured at setup time. A <MediaPlayer> that unmounted and came back
      // (see the `playerElState` dep below) leaves this closure holding an
      // orphan, and syncing an orphan DETACHES every host — which is precisely
      // how the buttons went missing. The `document.body` observer below still
      // fires for the new subtree, so this alone re-attaches them.
      obs = new MutationObserver(() => {
        const live = (playerRef.current?.el as HTMLElement | undefined) || null;
        if (live) sync(live);
      });
      // childList: catches the controls bar / menu being mounted/unmounted.
      // attributes: catches Vidstack toggling data-open on the settings menu
      //   (open/close fires no childList event, just an attribute flip).
      // attributeFilter: keep observer cheap by only watching the attrs that
      //   actually drive our injection logic.
      obs.observe(playerEl, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-open", "class"],
      });
      // The settings menu may be portaled to <body> on mobile / fullscreen, so
      // also observe the document root for those mutations.
      obs.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-open"],
      });
    };

    const sync = (playerEl: HTMLElement) => {
      // Suppress Chrome's native cast overlay (top-left badge) every time —
      // when Vidstack remounts the <video> element this attribute is lost.
      const video = playerEl.querySelector<HTMLVideoElement>("video");
      if (video && !video.hasAttribute("disableremoteplayback")) {
        video.setAttribute("disableremoteplayback", "");
      }
      // iOS Safari only honours inline playback when BOTH `playsinline` and
      // the legacy `webkit-playsinline` attribute are present at the time of
      // first play. The React `playsInline` prop only writes the modern one,
      // so older iOS builds fall back to the native fullscreen player on tap.
      if (video) {
        if (!video.hasAttribute("playsinline")) video.setAttribute("playsinline", "");
        if (!video.hasAttribute("webkit-playsinline"))
          video.setAttribute("webkit-playsinline", "");
        // Tell Safari we'll handle remote playback ourselves so it doesn't
        // pop the AirPlay picker the moment the user enters fullscreen.
        if (!video.hasAttribute("x-webkit-airplay"))
          video.setAttribute("x-webkit-airplay", "allow");
      }

      // Bottom controls group — last vds-controls-group attached to the document.
      const groups = playerEl.querySelectorAll<HTMLElement>(".vds-controls-group");
      let bottom: HTMLElement | null = null;
      for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i].isConnected) {
          bottom = groups[i];
          break;
        }
      }

      // Position the STABLE controls host inside the live group, before the
      // Settings menu. We move the host node (a single unit) — React's content
      // inside it is never disturbed, so no portal teardown / removeChild.
      const controlsHost = controlsHostRef.current;
      if (bottom && controlsHost && !isSmallLayout) {
        const anchor =
          bottom.querySelector<HTMLElement>(".vds-settings-menu") ||
          bottom.querySelector<HTMLElement>("media-menu.vds-menu") ||
          bottom.querySelector<HTMLElement>("[data-class*='settings']") ||
          bottom.querySelector<HTMLElement>(".vds-pip-button") ||
          null;
        // Re-insert only if the host isn't already correctly placed (avoids
        // needless DOM churn on every observer callback).
        if (anchor) {
          if (controlsHost.parentElement !== bottom || controlsHost.nextSibling !== anchor) {
            bottom.insertBefore(controlsHost, anchor);
          }
        } else if (controlsHost.parentElement !== bottom) {
          bottom.appendChild(controlsHost);
        }
        setControlsHostAttached((p) => (p ? p : true));
      } else {
        // No group (or small layout) — detach the host. React content survives
        // in the orphaned node; flipping the flag just hides the chrome.
        if (controlsHost?.parentElement) controlsHost.remove();
        setControlsHostAttached((p) => (p ? false : p));
      }

      // "Next episode" host — classic placement: immediately AFTER the
      // play/pause button, on BOTH layouts. We locate the group by CONTENT
      // rather than position: the play button lives in the last group on the
      // large layout, but in a centered group of its own on the small one
      // (where the last group is the seek bar).
      const navHost = navHostRef.current;
      let playBtn: HTMLElement | null = null;
      for (let i = 0; i < groups.length; i++) {
        if (!groups[i].isConnected) continue;
        const found = groups[i].querySelector<HTMLElement>(
          ".vds-play-button, [data-media-play-button]",
        );
        if (found) {
          playBtn = found;
          break;
        }
      }
      // Idempotent: only touch the DOM when the host isn't already in place, or
      // our own insertion would re-trigger this observer forever.
      if (playBtn?.parentElement && navHost) {
        if (playBtn.nextSibling !== navHost) {
          playBtn.parentElement.insertBefore(navHost, playBtn.nextSibling);
        }
        setNavHostAttached((p) => (p ? p : true));
      } else {
        if (navHost?.parentElement) navHost.remove();
        setNavHostAttached((p) => (p ? false : p));
      }

      // Our fullscreen button goes where Vidstack's is (last in that group,
      // right after the hidden native one — which is still in the DOM, so it
      // stays a reliable anchor on both layouts).
      const fsHost = fsHostRef.current;
      const nativeFsBtn = playerEl.querySelector<HTMLElement>(
        ".vds-fullscreen-button",
      );
      const fsGroup = nativeFsBtn?.parentElement || null;
      if (fsGroup && fsHost) {
        if (fsGroup.lastChild !== fsHost) fsGroup.appendChild(fsHost);
        setFsHostAttached((p) => (p ? p : true));
      } else {
        if (fsHost?.parentElement) fsHost.remove();
        setFsHostAttached((p) => (p ? false : p));
      }

      // Vidstack's `fullscreen` state can't see our mode (the screen is taken on
      // <html>), so mirror it onto the player root by hand: every
      // `[data-fullscreen]` rule — Vidstack's theme AND ours in globals.css —
      // keys off this attribute for sizing, radius and caption scale. Vidstack
      // only writes the attribute when its own state changes, which never
      // happens now, so it won't fight us; re-asserted here on every rebuild.
      if (isFullscreenRef.current) {
        if (!playerEl.hasAttribute("data-fullscreen")) {
          playerEl.setAttribute("data-fullscreen", "");
        }
      } else if (playerEl.hasAttribute("data-fullscreen")) {
        playerEl.removeAttribute("data-fullscreen");
      }

      // The Settings menu is opened/closed dynamically. Vidstack tags the
      // root menu list with BOTH `vds-settings-menu-items` and `vds-menu-items`;
      // submenus (Speed, Quality, Audio) only get `vds-menu-items`. So we
      // target the more specific class to avoid landing in a submenu.
      // Vidstack also portals the menu OUT of the player subtree on mobile —
      // search the document root, not just the player.
      let itemsEl: HTMLElement | null =
        playerEl.querySelector<HTMLElement>(".vds-settings-menu-items") ||
        document.querySelector<HTMLElement>(".vds-settings-menu-items");
      // Only inject when the menu is actually visible (Vidstack toggles
      // [data-open] on the parent menu wrapper). Avoids portaling into a
      // hidden tree.
      if (itemsEl) {
        const menuRoot = itemsEl.closest<HTMLElement>(".vds-settings-menu");
        const isOpen =
          menuRoot?.hasAttribute("data-open") ||
          itemsEl.offsetParent !== null;
        if (!isOpen) itemsEl = null;
      }
      // Position the STABLE settings host as the first child of the menu list.
      const settingsHost = settingsHostRef.current;
      if (itemsEl && settingsHost) {
        if (settingsHost.parentElement !== itemsEl || itemsEl.firstChild !== settingsHost) {
          itemsEl.insertBefore(settingsHost, itemsEl.firstChild);
        }
        setSettingsHostAttached((p) => (p ? p : true));
      } else {
        if (settingsHost?.parentElement) settingsHost.remove();
        setSettingsHostAttached((p) => (p ? false : p));
      }

      // Track whether ANY Vidstack menu is open (settings, chapters, quality,
      // captions…) — they all carry `data-open` when open. Search the player AND
      // the document (menus can portal to <body> in fullscreen/mobile).
      const anyMenuOpen =
        !!playerEl.querySelector(".vds-menu[data-open]") ||
        !!document.querySelector(".vds-menu[data-open]");
      setVdsMenuOpen((p) => (p === anyMenuOpen ? p : anyMenuOpen));
    };

    setup();

    return () => {
      cancelled = true;
      obs?.disconnect();
    };
    // `isSmallLayout` gates whether the controls host attaches to the bar, so
    // re-run the locator when the breakpoint flips.
    //
    // `playerElState` is what makes a SERVER CHANGE work. Switching host clears
    // `streamData`, so the render falls into the "loading" / "Source
    // unavailable" early-return above and <MediaPlayer> UNMOUNTS; the new
    // stream then mounts a BRAND NEW player root. Without this dep the effect
    // never re-ran: the observer stayed bound to the dead element and every
    // sync detached our hosts, so the fullscreen / next-episode / download
    // buttons vanished until a full remount. Reported after switching away
    // from Uqload, which hits it every time — ranked last (speed 5) with an
    // IP-bound single-use token, its resolution is slow enough (and fails
    // often enough) that the early-return always renders. Every other effect
    // that touches the player root already depends on `playerElState`; this
    // one was the exception.
  }, [isSmallLayout, playerElState]);

  // Toggling fullscreen mutates no DOM the observer above watches, so drive the
  // faked `data-fullscreen` attribute from the state as well (the observer only
  // re-asserts it when Vidstack rebuilds its layout).
  useEffect(() => {
    const playerEl = playerRef.current?.el as HTMLElement | undefined;
    if (!playerEl) return;
    if (isFullscreen) playerEl.setAttribute("data-fullscreen", "");
    else playerEl.removeAttribute("data-fullscreen");
  }, [isFullscreen, playerElState]);

  // Latence de SEEK — le critere `k` du score persiste (lib/watch/serverPerf).
  //
  // C'est l'observation d'origine : uqload sert ses vignettes de survol bien
  // plus densement que les autres, ce qui trahit un acces aleatoire rapide,
  // alors que lib/servers.js le classe DERNIER. On ne mesure pas depuis
  // HoverPreview pour autant : ses six decodeurs paralleles se concurrencent,
  // ce qui gonfle le ms/seek precisement sur les hotes qui en recoivent six,
  // et le composant n'est pas monte du tout pour les flux noCors (sibnet,
  // sendvid). La video principale est non-contendue et universelle.
  //
  // Seuls les seeks RESEAU comptent : sauter dans une zone deja bufferisee est
  // instantane partout et ne dit rien de l'hote.
  useEffect(() => {
    const playerEl = playerElState;
    if (!playerEl || !serverId) return;
    const video = playerEl.querySelector<HTMLVideoElement>("video");
    if (!video) return;

    let startedAt = 0;
    const buffered = (t: number) => {
      try {
        const b = video.buffered;
        for (let i = 0; i < b.length; i++) {
          if (t >= b.start(i) && t <= b.end(i)) return true;
        }
      } catch {
        /* certains providers refusent l'acces avant les metadonnees */
      }
      return false;
    };
    const onSeeking = () => {
      startedAt = buffered(video.currentTime) ? 0 : performance.now();
    };
    const onSeeked = () => {
      if (!startedAt) return;
      recordSample("k", performance.now() - startedAt);
      startedAt = 0;
    };
    video.addEventListener("seeking", onSeeking);
    video.addEventListener("seeked", onSeeked);
    return () => {
      video.removeEventListener("seeking", onSeeking);
      video.removeEventListener("seeked", onSeeked);
    };
  }, [playerElState, serverId]);

  // Double-click toggles fullscreen — but OURS. Vidstack's default layout ships
  // a `toggle:fullscreen` gesture that would enter ITS fullscreen (on the player
  // element), which an episode change then destroys. Veto it at capture phase,
  // before the gesture handler sees the event, and run our toggle instead. The
  // dblclick is a user gesture, so the root request is authorised.
  useEffect(() => {
    const playerEl = playerElState;
    if (!playerEl) return;
    const onDblClick = (e: Event) => {
      const t = e.target as HTMLElement | null;
      // Only the video surface — never the control bar, menus or our buttons
      // (double-clicking those must not throw the user into fullscreen).
      if (
        t?.closest(
          ".vds-controls, .vds-menu, .vds-menu-items, [data-slot], button, a, input",
        )
      ) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      togglePlayerFullscreen();
    };
    playerEl.addEventListener("dblclick", onDblClick, { capture: true });
    return () =>
      playerEl.removeEventListener("dblclick", onDblClick, { capture: true });
  }, [playerElState]);

  // ── Click the time readout → copy the timestamped link ──
  // Same action as the `copyTimestamp` shortcut, on the one bit of chrome that
  // already shows the current time. Vidstack owns that markup (`.vds-time-group`
  // is re-rendered on its own schedule), so we DELEGATE from the player root
  // instead of binding the node: no re-binding when it re-renders, no observer.
  // `pointerover` is where we stamp the affordance attributes (tooltip, role,
  // focusability) — it can only fire on a node that exists, and it precedes any
  // click. The hover styling itself lives in globals.css (`.vds-time-group`).
  useEffect(() => {
    const playerEl = playerElState;
    if (!playerEl) return;
    const label = t("shortcuts.actions.copyTimestamp");

    const timeGroup = (e: Event) =>
      (e.target as HTMLElement | null)?.closest<HTMLElement>(".vds-time-group") || null;

    const onPointerOver = (e: Event) => {
      const el = timeGroup(e);
      if (!el || el.dataset.asCopyTs) return;
      el.dataset.asCopyTs = "1";
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.setAttribute("title", label);
      el.setAttribute("aria-label", label);
    };

    const onClick = (e: Event) => {
      if (!timeGroup(e)) return;
      e.preventDefault();
      e.stopPropagation();
      runActionRef.current?.("copyTimestamp");
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (!timeGroup(e)) return;
      e.preventDefault();
      e.stopPropagation();
      runActionRef.current?.("copyTimestamp");
    };

    playerEl.addEventListener("pointerover", onPointerOver);
    playerEl.addEventListener("click", onClick);
    playerEl.addEventListener("keydown", onKeyDown);
    return () => {
      playerEl.removeEventListener("pointerover", onPointerOver);
      playerEl.removeEventListener("click", onClick);
      playerEl.removeEventListener("keydown", onKeyDown);
    };
  }, [playerElState, t]);

  // ── Volume bar: drop the focus a click leaves behind ──
  // The bar is only meant to be open while you're pointing at it, but Vidstack
  // expands it on `data-active` = dragging || focused || pointing. Setting the
  // volume with the mouse focuses the slider, so `focused` stayed true and the
  // bar never closed again. Blur on pointerup — the pointer is done with it by
  // then, and keyboard users (who tab, never click) keep their focus ring.
  useEffect(() => {
    const playerEl = playerElState;
    if (!playerEl) return;
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const slider = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        ".vds-volume-slider",
      );
      if (!slider) return;
      // One frame later: Vidstack finishes its own pointerup work (which can
      // re-focus the slider) before we take the focus away.
      requestAnimationFrame(() => {
        const active = document.activeElement as HTMLElement | null;
        if (active && slider.contains(active)) active.blur();
      });
    };
    playerEl.addEventListener("pointerup", onPointerUp);
    return () => playerEl.removeEventListener("pointerup", onPointerUp);
  }, [playerElState]);

  // ── iOS native-player interception ──
  // Safari on iPhone/iPad responds to a fullscreen <video> by handing it off to
  // the system player, which hides every overlay we draw (Skip / Next / custom
  // buttons). Our own fullscreen never asks the <video> for anything, but iOS
  // still pushes it into the system player through other paths (tap-to-play on
  // some versions, the native mini-controls, AirPlay handoff…), each firing
  // `webkitbeginfullscreen`. Catch it, bail out of the native player, and use
  // our CSS fullscreen instead so the chrome stays ours.
  useEffect(() => {
    if (!isIOS) return;
    const playerEl = playerRef.current?.el as HTMLElement | undefined;
    if (!playerEl) return;

    let boundVideo: HTMLVideoElement | null = null;
    const onBeginFs = () => {
      try {
        (boundVideo as any)?.webkitExitFullscreen?.();
      } catch {}
      setPlayerFullscreen(true);
    };
    // The <video> is created by the provider slightly after this effect runs,
    // so poll a few frames until it exists, then bind the listener once.
    let raf = 0;
    const bind = () => {
      const v = playerEl.querySelector<HTMLVideoElement>("video");
      if (!v) {
        raf = requestAnimationFrame(bind);
        return;
      }
      boundVideo = v;
      v.addEventListener("webkitbeginfullscreen", onBeginFs);
    };
    bind();

    return () => {
      cancelAnimationFrame(raf);
      boundVideo?.removeEventListener("webkitbeginfullscreen", onBeginFs);
    };
  }, [isIOS]);

  // While fullscreen: lock body scroll, and on touch devices try landscape —
  // same UX as a native player. Escape is handled by the browser when it granted
  // real fullscreen on <html>; this listener covers the case where it refused
  // and only our CSS mode is up (and iOS, which has no real fullscreen).
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const coarse = isTouch;
    if (coarse) {
      try {
        (screen.orientation as any)?.lock?.("landscape").catch(() => {});
      } catch {}
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlayerFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      if (coarse) {
        try {
          (screen.orientation as any)?.unlock?.();
        } catch {}
      }
      window.removeEventListener("keydown", onKey);
    };
  }, [isFullscreen, isTouch]);

  // ── Keep controls visible while subtitle menu is open ──
  // Vidstack auto-hides the controls bar after 2s of mouse idle. The CC
  // popover lives outside the bar, so the user's mouse leaving the bar to
  // hover the menu would normally trigger the hide. `controls.pause()` is
  // Vidstack's official way to suspend idle tracking; pair it with
  // `controls.resume()` when the menu closes.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (subMenuOpen) {
      try { (player as any).controls?.pause?.(); } catch {}
      return () => {
        try { (player as any).controls?.resume?.(); } catch {}
      };
    }
  }, [subMenuOpen]);

  /* PLUS D'ÉPINGLAGE DES COMMANDES EN PLEIN ÉCRAN TACTILE (24/10/2026, Luc).
     Un `controls.pause()` les gardait affichées pour que le bouton de sortie
     reste joignable — résultat : sur téléphone, la barre, les réglages et toute
     l'interface ne disparaissaient JAMAIS par-dessus l'épisode. Le geste de
     YouTube suffit : un toucher fait revenir la barre, le suivant (dans les
     ~2 s) sort du plein écran. */

  // ── Keep controls visible while hovering custom buttons ──
  // Vidstack auto-hides its controls after ~2 s of mouse inactivity. Our
  // custom buttons (Download / Subs / Cast) are portaled into Vidstack's
  // control group so they LOOK like part of the bar, but their hover does
  // NOT reset Vidstack's idle timer — it only listens for pointermove on
  // the player root. Result: hover too long and the whole bar disappears
  // out from under the user's cursor.
  //
  // Fix: forward any pointermove that hits our portaled buttons up to the
  // player root by re-dispatching it. We catch on `pointermove` with
  // capture at the document level and check whether the target lives
  // inside our custom-controls slot.
  useEffect(() => {
    const player = playerRef.current;
    const playerEl = player?.el as HTMLElement | undefined;
    if (!playerEl) return;

    const onMove = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      // Only forward when the cursor is over a button we injected (any
      // child of [data-slot] wrappers, which is where our portals live).
      if (!t.closest("[data-slot]")) return;
      playerEl.dispatchEvent(
        new PointerEvent("pointermove", {
          clientX: e.clientX,
          clientY: e.clientY,
          bubbles: true,
        })
      );
    };

    document.addEventListener("pointermove", onMove, { capture: true });
    return () =>
      document.removeEventListener("pointermove", onMove, { capture: true });
  }, []);

  // ── Subtitle track sync ──
  // Vidstack manages text tracks via `playerRef.current.textTracks`. We mirror
  // the active track index into React state so the CC button can show whether
  // captions are on, and let the user pick a track from our custom popover.
  // selectSubtitleTrack(-1) disables captions; >=0 activates the matching one.
  //
  // Persistence: we remember the user's last chosen language in localStorage
  // and re-apply it across episodes / animes. If that language isn't in the
  // new stream's track list we fall back to English, then to the first
  // available track. "Off" is also remembered (user explicitly disabled subs).
  const SUB_PREF_LANG_KEY = "moopa.subs.lang";
  /* Renommee, et c'est le point : l'ancienne cle (`moopa.subs.enabled`) porte,
     dans le navigateur de tous ceux qui ont deja regarde un episode, un « 1 »
     que PERSONNE n'a choisi — la passe automatique l'ecrivait elle-meme (voir
     `selectSubtitleTrack`). La lire encore, ce serait faire primer un bug sur
     le defaut de la source. On repart donc d'une ardoise vierge : tant que le
     spectateur n'a pas touche au menu, c'est la source qui decide.
     La cle de LANGUE n'a pas besoin du meme traitement : elle n'enregistrait
     rien de faux, et une valeur devenue introuvable retombe proprement sur les
     replis (`fr`, puis `en`, puis la premiere piste). */
  const SUB_PREF_ENABLED_KEY = "aniscroll:subs.enabled";

  const readPrefLang = (): string | null => {
    try { return localStorage.getItem(SUB_PREF_LANG_KEY); } catch { return null; }
  };
  const readPrefEnabled = (): boolean => {
    try {
      const v = localStorage.getItem(SUB_PREF_ENABLED_KEY);
      // Sans choix explicite du spectateur, c'est la SOURCE qui donne le
      // defaut. Un doublage francais se regarde sans sous-titres : le chip VF
      // de frembed annonce `none` et arrive donc eteint, ses deux pistes
      // restant dans le menu pour qui veut les allumer. Des que quelqu'un
      // tranche — dans un sens ou dans l'autre — sa decision est enregistree
      // ici et prime sur ce defaut.
      if (v === null) return subtitlePrefRef.current !== "none";
      return v === "1";
    } catch { return true; }
  };

  /* `persist` distingue un CHOIX du spectateur d'une simple application de nos
     regles. Sans lui, la passe automatique ci-dessous ecrivait
     `moopa.subs.enabled = "1"` des le tout premier episode jamais regarde — et
     ce faux « choix » primait ensuite pour toujours sur le defaut annonce par
     la source. C'est pour ca que le chip VF de frembed continuait d'arriver
     sous-titre malgre son `subtitlePref: "none"` : la preference etait deja
     gravee, par nous, au nom d'un utilisateur qui n'avait rien demande.
     On n'enregistre donc plus que ce qui vient d'un geste : le menu, la
     bascule, le raccourci clavier. */
  /* Les pistes que le menu connait, et elles seules.
     `renderTextTracksNatively: false` (cf. onProviderChange) empeche hls.js de
     creer ses TextTrack NATIVES, mais pas Vidstack de les recreer : il ecoute
     `NON_NATIVE_TEXT_TRACKS_FOUND` et ajoute chaque rendition du manifeste a
     `player.textTracks` sous l'id `hls-subtitles<n>` — en allumant d'office
     celle qui porte `DEFAULT=YES` (le « FR Forced » de frembed). La liste en
     contenait donc toujours QUATRE la ou le menu n'en montre deux, et l'index
     actif retombait sur une piste fantome, hors de portee du menu : des
     sous-titres a l'ecran, aucune ligne surlignee (signale le 30/08/2026).
     La regle de l'application n'a pas change — les sous-titres sont des pistes
     sidecar, la seule liste que le menu et l'editeur de style savent voir — donc
     ce qui vient du manifeste ne compte pas, et ne s'affiche pas. */
  const isMenuTrack = (t: any) =>
    (t.kind === "subtitles" || t.kind === "captions") &&
    !String(t.id || "").startsWith("hls-");

  // Eteint les pistes issues du manifeste HLS. Rejouee a chaque passe de sync
  // parce qu'elles arrivent APRES le montage (au parse du master) et qu'une
  // piste `DEFAULT=YES` s'ajoute deja en mode "showing".
  const muteGhostTracks = (tracks: any) => {
    if (!tracks) return;
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t || isMenuTrack(t)) continue;
      if (t.kind !== "subtitles" && t.kind !== "captions") continue;
      if (t.mode !== "disabled") t.mode = "disabled";
    }
  };

  /* La liste du MENU : seule reference d'ordre et d'identite.
     Ce qu'un index de menu designe se lit ICI, et se retrouve dans
     `player.textTracks` par SRC — jamais par position. Les deux listes ne sont
     pas dans le meme ordre, et ne peuvent pas l'etre :

       const track = React.useMemo(() => new TextTrack(init), Object.values(init));
       useEffect(() => { textTracks.add(track); return () => textTracks.remove(track); }, [track]);

     C'est le <Track> de Vidstack. Changer une seule prop RECREE la piste :
     retiree, puis rajoutee EN FIN de liste. Les chips VF et VOSTFR de frembed
     servent les deux memes .vtt et ne different que par l'ordre et le `default`,
     donc au retour sur la VOSTFR seule « FR Subs » est recreee et repasse
     derriere « FR Forced » : le menu affichait [Subs, Forced] pendant que le
     lecteur tenait [Forced, Subs]. Compter les positions allumait la piste
     forcee — quelques panneaux, aucun dialogue : des sous-titres « manquants »
     (signale le 31/08/2026). */
  const menuTracks = (): Array<{ src: string; language?: string }> =>
    subsMemoRef.current?.value || [];

  // Index MENU de la piste actuellement allumee, -1 si aucune.
  const showingMenuIdx = (tracks: any): number => {
    const list = menuTracks();
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t || !isMenuTrack(t) || t.mode !== "showing") continue;
      const idx = list.findIndex((s) => s.src === t.src);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  // La piste du lecteur que la ligne `idx` du menu designe, si elle est deja
  // enregistree (elles arrivent une par une lors d'un changement de source).
  const trackAt = (tracks: any, idx: number): any => {
    const want = menuTracks()[idx]?.src;
    if (!want) return null;
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i]?.src === want) return tracks[i];
    }
    return null;
  };

  const selectSubtitleTrack = (idx: number, { persist = true } = {}) => {
    setActiveTrackIdx(idx);
    intendedTrackIdx.current = idx;
    // Remember the last real track so the on/off shortcut restores this exact
    // language instead of advancing to the next one.
    if (idx >= 0) lastShownTrackIdx.current = idx;
    const tracks = playerRef.current?.textTracks;
    if (!tracks) return;
    muteGhostTracks(tracks);
    const want = menuTracks()[idx]?.src || null;
    let selectedLang: string | null = null;
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t || !isMenuTrack(t)) continue;
      const showing = !!want && t.src === want;
      t.mode = showing ? "showing" : "disabled";
      if (showing) selectedLang = t.language || (t as any).label || null;
    }
    // Persist the choice so the next episode / anime restores it.
    if (!persist) return;
    try {
      localStorage.setItem(SUB_PREF_ENABLED_KEY, idx >= 0 ? "1" : "0");
      if (selectedLang) localStorage.setItem(SUB_PREF_LANG_KEY, selectedLang);
    } catch {}
  };

  /* LES REPLIQUES EN DOUBLE (06/12/2026, Luc, frembed) : certains .vtt
     repetent la meme replique, memes bornes et meme texte (frembed, mesure sur
     Tensei Shitara Ken Deshita : une sur deux ou presque) — deux lignes
     identiques empilees a l'ecran. Une fois la piste lue, on retire chaque
     repetition exacte ; une replique differente au meme instant reste. */
  useEffect(() => {
    const tracks: any = playerRef.current?.textTracks;
    if (!tracks?.addEventListener) return;
    const dedupe = (track: any) => {
      const seen = new Set<string>();
      for (const c of [...(track.cues || [])]) {
        const k = `${c.startTime}|${c.endTime}|${c.text}`;
        if (seen.has(k)) track.removeCue(c);
        else seen.add(k);
      }
    };
    const watched = new Set<any>();
    const watch = (track: any) => {
      if (!track || watched.has(track) || (track.kind !== "subtitles" && track.kind !== "captions")) return;
      watched.add(track);
      if (track.readyState === 2) dedupe(track);
      track.addEventListener("load", () => dedupe(track));
    };
    for (const t of tracks.toArray?.() ?? []) watch(t);
    const onAdd = (e: any) => watch(e.detail);
    tracks.addEventListener("add", onAdd);
    return () => tracks.removeEventListener("add", onAdd);
  }, [streamData]);

  // Tracks the site language across renders so we can tell a genuine
  // language SWITCH (user flipped FR↔EN mid-session) from a normal mount.
  // On a switch we force the subtitle to the new site language even over a
  // previously saved manual pick; on a plain mount the saved pick wins.
  const prevLangRef = useRef(i18n.language);

  // Sync state when tracks are added/changed (e.g. after Vidstack mounts).
  // Also auto-apply the persisted language preference whenever a new track
  // list arrives (episode change, anime change).
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const tracks = player.textTracks;
    if (!tracks) return;

    // Did the SITE language just change (vs a re-run from a source change)?
    const langSwitched = prevLangRef.current !== i18n.language;
    prevLangRef.current = i18n.language;

    // Returns the (caption-only) index of the track whose language best
    // matches `pref`, or -1 if none. Exact match wins; case-insensitive.
    //
    // Volontairement laissee TELLE QUELLE. Elle avait ete reecrite le
    // 30/08/2026 (repli des codes ISO 639-2, preference pour la piste non
    // forcee) et le dropdown a ete signale casse dans la foulee : la reecriture
    // est revenue. Ce que frembed avait besoin de corriger se fait desormais en
    // AMONT, cote API — les pistes arrivent deja dans le bon ordre et avec le
    // bon code a deux lettres (cf. frembedSubtitles), donc « la premiere qui
    // correspond a la langue » redevient la bonne reponse sans toucher a ce
    // selecteur.
    const findByLang = (pref: string | null): number => {
      if (!pref) return -1;
      const want = pref.toLowerCase();
      // Cherchee dans la liste du MENU, qui porte le contrat d'ordre etabli par
      // l'API (cf. frembedSubtitles) — la liste du lecteur, elle, se reordonne
      // toute seule au gre des recreations de <Track> (cf. menuTracks).
      return menuTracks().findIndex(
        (s) => (s.language || "").toLowerCase() === want,
      );
    };

    // Apply our language preference exactly once per source. Crucially we do
    // this EVEN when a track is already "showing" — megaplay ships its English
    // track with `default: true`, so Vidstack auto-shows it before we run, and
    // gating on "nothing showing yet" meant we never overrode it. After this
    // first authoritative pass we step back and only mirror manual changes.
    let prefApplied = false;

    const sync = () => {
      muteGhostTracks(tracks);
      const activeIdx = showingMenuIdx(tracks);
      const hasAnyShowing = activeIdx >= 0;
      // « Il y a de quoi choisir » = au moins une piste du menu deja
      // enregistree chez le lecteur. Sans cette condition la passe de
      // preference tournerait a vide au montage, avant l'arrivee des <Track>,
      // et se croirait faite.
      const firstAvailable = trackAt(tracks, 0) ? 0 : -1;

      // First authoritative pass for this source: pick the track that matches
      // the user's saved language, else the SITE language default:
      //   - site FR → French, then English, then first track.
      //   - site EN → English, then first track.
      if (!prefApplied && firstAvailable >= 0) {
        const enabled = readPrefEnabled();
        if (enabled) {
          const siteIsFrench = i18n.language === "fr";
          // On a site-language switch, force the new language and IGNORE the
          // saved manual pick (the user just expressed a stronger preference
          // by switching the whole site). On a normal mount the saved pick wins.
          const pref = langSwitched ? null : readPrefLang();
          const byPref = findByLang(pref);
          let resolved = byPref;
          if (resolved < 0 && siteIsFrench) resolved = findByLang("fr");
          if (resolved < 0) resolved = findByLang("en");
          if (resolved < 0 && siteIsFrench) resolved = findByLang("fr");
          const target = resolved >= 0 ? resolved : firstAvailable;
          prefApplied = true;
          // Only re-select if it isn't already the showing track — avoids a
          // redundant mode-change event loop.
          if (target !== activeIdx) {
            selectSubtitleTrack(target, { persist: false });
            return;
          }
          setActiveTrackIdx(target);
          intendedTrackIdx.current = target;
          return;
        }
        // Subtitles disabled by preference → turn everything off once.
        // L'intention est remise a « rien » AVANT tout : la source precedente
        // en avait laisse une, et la reaffirmation plus bas la rallumerait
        // contre la preference qu'on vient justement de lire.
        intendedTrackIdx.current = -1;
        if (hasAnyShowing) {
          prefApplied = true;
          selectSubtitleTrack(-1, { persist: false });
          return;
        }
        prefApplied = true;
      }

      /* On rallume ce que la piste fantome a eteint.
         `TextTrackList` n'autorise qu'un seul `showing` parmi les sous-titres :
         quand la rendition `DEFAULT=YES` du manifeste s'ajoute (au parse du
         master, donc APRES notre passe de preference), elle eteint la notre au
         passage — et `muteGhostTracks` vient d'eteindre la fantome a son tour.
         Plus rien ne s'affichait : le menu cochait bien « FR Subs » mais
         l'ecran restait nu (signale le 31/08/2026).
         Une seule reaffirmation suffit et la boucle se ferme : la selection
         reveille `sync`, qui trouve cette fois `activeIdx` sur la bonne piste et
         ne repasse plus par ici. */
      if (
        activeIdx < 0 &&
        intendedTrackIdx.current >= 0 &&
        trackAt(tracks, intendedTrackIdx.current)
      ) {
        selectSubtitleTrack(intendedTrackIdx.current, { persist: false });
        return;
      }
      setActiveTrackIdx(activeIdx);
    };

    sync();
    const onChange = () => sync();
    tracks.addEventListener("add", onChange);
    tracks.addEventListener("remove", onChange);
    tracks.addEventListener("mode-change", onChange);
    return () => {
      tracks.removeEventListener("add", onChange);
      tracks.removeEventListener("remove", onChange);
      tracks.removeEventListener("mode-change", onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamData, i18n.language]);

  // ── HLS error handler ──
  // hls.js fires `hls-error` on the player element for every load failure.
  // Most are transient (single segment timeout) and HLS retries on its own.
  // We handle three tiers:
  //   1. FATAL + a real "stream gone" HTTP status (401/403/404/410): token
  //      expired or file removed — looping won't help, so bubble to onError and
  //      let the watch page fall back to another server.
  //   2. FATAL network/media WITHOUT such a status (the classic case: a direct
  //      CDN like Vidmoly answering ERR_EMPTY_RESPONSE when hls.js hammers it
  //      after a seek-spam — detail.response has no code). hls.js does NOT
  //      auto-recover these and the player FREEZES forever. We actively recover:
  //      startLoad() for network errors, recoverMediaError() for media/buffer
  //      errors. A short cap on consecutive recoveries prevents an infinite
  //      recover loop on a genuinely dead CDN → then we bubble to onError.
  //   3. Non-fatal: ignore, hls.js handles it.
  /* Accroche sur `playerElState` et NON sur `playerRef.current?.el` : un ref lu
     dans un effet ne redeclenche rien quand il se remplit. Sur le chemin
     d'extraction navigateur (ansembed, vidmoly — le lecteur PAR DEFAUT), le
     premier rendu avec ce `streamData` est le « Loading… », donc il n'y a
     aucun <MediaPlayer> a ce moment-la ; quand l'extraction aboutit et que le
     lecteur monte, `streamData` n'a pas bouge et cet effet ne repassait pas.
     Resultat : sur l'hote le plus utilise du site, ni la detection « flux
     disparu » (401/403/404/410) ni la reprise (`startLoad` /
     `recoverMediaError`) n'etaient jamais posees — les pannes n'arrivaient
     qu'au bout des retries d'hls.js, en ecran noir. */
  useEffect(() => {
    const playerEl = playerElState;
    if (!playerEl) return;

    let recoveries = 0;
    let recoverWindowResetTimer = 0;
    const MAX_RECOVERIES = 4; // within the rolling window before giving up

    let nonFatales = 0;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;
      /* Hors ligne, hls.js emet une RAFALE d'erreurs fatales : le budget de
         MAX_RECOVERIES ci-dessus se consomme en moins d'une seconde, on conclut
         « Playback stalled », et la page bascule de lecteur — donc UNE REQUETE
         /api/v2/source PAR LECTEUR ESSAYE, jusqu'a les avoir tous brules, pour
         une coupure de trois secondes. C'est une des causes du « au reveil du
         PC, une page d'erreur au lieu de la video » (21/09/2026).
         `onLine === false` est le seul sens fiable de ce drapeau : il peut se
         croire en ligne a tort, jamais hors ligne a tort. On ne conclut donc
         rien et on ne depense rien ; la reprise sur `online` de la page de
         visionnage relance proprement une fois la connexion revenue. */
      if (navigator.onLine === false) return;
      diag("hls-erreur", {
        fatal: !!detail.fatal,
        type: detail.type,
        details: detail.details,
        code: detail.response?.code || detail.response?.status,
        url: String(detail.frag?.url || detail.url || "").slice(0, 120),
      });
      /* LE MODE PROGRESSIF SE RETIRE A LA PREMIERE ERREUR DE TAMPON (27/11/2026).
         Trace d'un saut -2 min sur voiranime-vidmoly (1 sur 6) : l'audio ajoute
         apres le saut ne se decode pas (« audio SourceBuffer error. MediaSource
         readyState: ended »), hls.js recree le MediaSource, retombe dessus en
         reculant de segment en segment (11, 9, 7, 6…), et apres 4 reprises le
         lecteur bascule de serveur — image jamais revue. Le decoupage au fil de
         l'eau des segments TS est le suspect : on le coupe pour CETTE lecture
         (hls.js relit `config.progressive` a chaque segment) et la reprise
         ci-dessous recharge des segments entiers. Le gain de premiere image est
         deja acquis a ce stade. */
      const hlsTampon = hlsRef.current as any;
      if (
        hlsTampon?.config?.progressive &&
        detail.type === "mediaError" &&
        /bufferAppendingError|mediaSourceRequiresReset|bufferAppendNoProgress|fragParsingError/.test(
          String(detail.details),
        )
      ) {
        hlsTampon.config.progressive = false;
        diag("progressif-coupe", { details: detail.details });
      }
      /* Non fatal : hls.js s'en occupe, on ne touche a rien. Mais deux de ces
         hoquets sur le chemin de la premiere image disent deja que ce CDN ne
         suit pas — on prepare le suivant sans rien interrompre. */
      if (!detail.fatal) {
        if (++nonFatales >= 2) emettreDoute("erreurs de chargement repetees");
        return;
      }
      const status = detail.response?.code || detail.response?.status;

      // Tier 1 — genuine "stream gone": don't try to recover, fall back.
      if (status === 401 || status === 403 || status === 404 || status === 410) {
        onError?.(`Stream HTTP ${status}`);
        return;
      }

      // Tier 2 — fatal but recoverable (no dead-stream status). This is the
      // seek-spam freeze on direct CDNs. Try to unstick hls.js in place.
      const hls = hlsRef.current;
      if (!hls) {
        // No hls handle (native playback) — nothing to recover; bubble so the
        // page can fall back rather than sit frozen.
        onError?.("Playback stalled");
        return;
      }
      if (recoveries >= MAX_RECOVERIES) {
        // Too many recoveries in the window → the CDN is genuinely refusing us.
        onError?.("Playback stalled");
        return;
      }
      recoveries += 1;
      // Reset the recovery budget after a calm period so a later, unrelated
      // hiccup gets its own fresh set of attempts.
      window.clearTimeout(recoverWindowResetTimer);
      recoverWindowResetTimer = window.setTimeout(() => {
        recoveries = 0;
      }, 12000);
      const type = detail.type; // "networkError" | "mediaError" (hls.js enums)
      try {
        if (type === "mediaError") {
          hls.recoverMediaError();
        } else {
          // networkError (ERR_EMPTY_RESPONSE, timeout, etc.): re-arm the loader
          // at the current playhead so it stops waiting on the killed request.
          const video = playerEl.querySelector<HTMLVideoElement>("video");
          hls.startLoad(video ? video.currentTime : -1);
        }
      } catch {
        onError?.("Playback stalled");
      }
    };

    playerEl.addEventListener("hls-error", handler as EventListener);
    return () => {
      window.clearTimeout(recoverWindowResetTimer);
      playerEl.removeEventListener("hls-error", handler as EventListener);
    };
  }, [onError, streamData, playerElState, emettreDoute]);

  // NOTE: the earlier "end-reset guard" (watching for seek/reload to 0 near the
  // end) was removed. A full event trace proved the real cause was NOT the
  // HLS/media layer: a benign `durationchange` near the end made Vidstack
  // rebuild its controls subtree, which threw `removeChild` from a React portal
  // whose container Vidstack had just destroyed. The PlayerErrorBoundary caught
  // that and REMOUNTED the player → the HLS source reloaded from currentTime 0.
  // Fixed at the source by portaling our chrome into stable host nodes we own
  // (see controlsHostRef / settingsHostRef), so Vidstack rebuilds no longer
  // tear down our portals and the boundary never fires.

  // ── Spam-seek coalescing ──
  // A single seek is handled fine by hls.js natively, so we leave it alone.
  // But when the user SPAMS the scrub bar, every click lands on an unbuffered
  // spot and kicks off a fresh segment fetch; on a slow/cache-miss CDN those
  // stack up and the player appears to "load for a long time" before it settles
  // on the last position. We detect rapid consecutive seeks and, on the 2nd+
  // one, immediately `stopLoad()` (which aborts the in-flight fragment request
  // — closing its connection so we stop waiting on a fetch the user already
  // skipped past) and then, once the user stops moving for ~180ms, `startLoad()`
  // at the FINAL position. Net effect: only the position you land on gets
  // fetched, instead of every spot you flew over. We never touch the isolated
  // single-seek path, so normal seeking keeps hls.js's native (no-extra-latency)
  // behaviour.
  // Meme accroche que le gestionnaire d'erreurs ci-dessus, et pour la meme
  // raison : sur le chemin d'extraction navigateur, le lecteur n'existe pas
  // encore au rendu ou `streamData` change.
  useEffect(() => {
    const playerEl = playerElState;
    if (!playerEl) return;

    let video: HTMLVideoElement | null = null;
    let seekCount = 0;
    let lastSeekAt = 0;
    let settleTimer = 0;
    let hardResumeTimer = 0;

    const resumeAtCurrent = () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(hardResumeTimer);
      try { hlsRef.current?.startLoad(video!.currentTime); } catch {}
      seekCount = 0;
    };

    const onSeeking = () => {
      const hls = hlsRef.current;
      if (!hls || !video) return;
      const now = performance.now();
      seekCount = now - lastSeekAt < 450 ? seekCount + 1 : 1;
      lastSeekAt = now;
      if (seekCount < 2) return; // isolated seek → let hls.js handle it natively

      // Spam: drop whatever fragment is mid-flight right now so we stop hammering
      // the CDN with fetches for spots the user is already flying past — this is
      // what keeps a fragile direct CDN (Vidmoly) from cutting us off with
      // ERR_EMPTY_RESPONSE and freezing playback.
      try { hls.stopLoad(); } catch {}
      window.clearTimeout(settleTimer);
      // …and resume loading only once the user settles, at the final spot.
      settleTimer = window.setTimeout(resumeAtCurrent, 180);
      // Safety: under CONTINUOUS spamming the settle timer keeps getting pushed
      // and startLoad would never fire, leaving the player stuck in stopLoad.
      // A hard ceiling guarantees we re-arm the loader at least ~1.2s after the
      // spam began, whatever happens next.
      if (!hardResumeTimer) {
        hardResumeTimer = window.setTimeout(resumeAtCurrent, 1200);
      }
    };

    let pollId = 0;
    const bind = () => {
      video = playerEl.querySelector<HTMLVideoElement>("video");
      if (!video) return false;
      video.addEventListener("seeking", onSeeking);
      return true;
    };
    if (!bind()) {
      let tries = 0;
      pollId = window.setInterval(() => {
        if (bind() || ++tries > 40) window.clearInterval(pollId);
      }, 250);
    }

    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(hardResumeTimer);
      window.clearInterval(pollId);
      video?.removeEventListener("seeking", onSeeking);
    };
  }, [streamData, playerElState]);

  // ── Hover pre-warm ──
  // The server pre-warms only a SPARSE sample of segments, so a first-time seek
  // to a cold spot still pays the ~3 s origin fetch. This closes that gap: while
  // the user hovers the scrubber (before they even click), we find the HLS
  // fragment under the cursor and fire a fire-and-forget fetch of its URL — that
  // URL is already proxied (hls.js loaded the rewritten manifest), so the fetch
  // lands in the Worker and warms the edge cache. By the time the user clicks,
  // the target segment is HIT. Non-interfering: it's a plain fetch, it never
  // touches hls.js's loader or the playing <video>. HLS only (native MP4 has no
  // fragment list); throttled + deduped so a slow drag can't spam the CDN.
  useEffect(() => {
    const playerEl = playerRef.current?.el as HTMLElement | undefined;
    if (!playerEl) return;
    const hls = hlsRef.current;
    if (!hls) return; // native MP4 / not ready — nothing to map time→segment

    let slider: HTMLElement | null = null;
    let hoverTimer = 0;
    const warmed = new Set<string>(); // dedupe by fragment URL this session
    let lastFireAt = 0;
    /* Plafond par episode sur les sources DIRECTES seulement. Un segment pese
       ~6 Mo : quatre chauffes non suivies d'un clic coutent ~26 Mo, ce qui est
       le prix qu'on accepte de payer pour des sauts instantanes. Les sources
       proxifiees n'ont pas ce plafond — le cache edge est partage entre
       visiteurs, donc une chauffe y sert a quelqu'un meme si celui qui l'a
       declenchee ne clique pas. */
    const MAX_CHAUFFES_DIRECTES = 4;
    let chauffesDirectes = 0;

    // Map a timestamp to the fragment covering it, using the level hls.js is
    // actually playing (its details hold the fragment list once parsed).
    const fragmentAt = (timeSec: number): string | null => {
      try {
        const lvls = hls.levels || [];
        const li = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel;
        const frags = lvls[li]?.details?.fragments;
        if (!frags || !frags.length) return null;
        // Linear scan is fine (a few hundred frags); binary search not worth it.
        for (const f of frags) {
          if (timeSec >= f.start && timeSec < f.start + f.duration) {
            return f.url || null;
          }
        }
      } catch {}
      return null;
    };

    const warmAt = (timeSec: number) => {
      /* Les flux DIRECTS (vidmoly / ansembed) chauffent aussi, mais avec
         parcimonie — et il a fallu mesurer pour le savoir.
         Ce garde-fou refusait tout flux direct, au motif que « chauffer n'aide
         que les sources proxifiees, ou la requete peuple le cache edge ». La
         moitie etait vraie, l'autre non : mesure du 20/09/2026, un segment
         vidmoly repond `cache-control: max-age=8640000, public` avec un `etag`
         — cent jours. Le CDN autorise donc le cache du NAVIGATEUR, et une
         chauffe y atterrit sans que le Worker ait rien a faire. (Le Worker, lui,
         est definitivement hors jeu : le meme segment rend 200 en direct et 403
         a travers Cloudflare, le jeton etant lie a l'IP.)
         Ce qui reste vrai, c'est le reste du commentaire : marteler ce CDN
         declenche l'ERR_EMPTY_RESPONSE. D'ou trois freins qui ne s'appliquent
         qu'a ce chemin — un repos plus long, un plafond par episode, et rien du
         tout sur une connexion menagee. Un segment pese ~6 Mo : on chauffe
         l'endroit ou le curseur s'arrete, jamais ceux qu'il survole. */
      if (directPlaybackRef.current) {
        if (chauffesDirectes >= MAX_CHAUFFES_DIRECTES) return;
        const co = (navigator as any)?.connection;
        if (co?.saveData) return;
        if (/(^|-)2g$/.test(String(co?.effectiveType || ""))) return;
      }
      const url = fragmentAt(timeSec);
      if (!url || warmed.has(url)) return;
      // If it's already buffered we don't need to warm it.
      try {
        const v = playerEl.querySelector<HTMLVideoElement>("video");
        const buffered = v?.buffered;
        if (buffered) {
          for (let i = 0; i < buffered.length; i++) {
            if (timeSec >= buffered.start(i) && timeSec <= buffered.end(i)) return;
          }
        }
      } catch {}
      warmed.add(url);
      if (directPlaybackRef.current) chauffesDirectes++;
      /* Chauffe a basse priorite, sans identifiants, corps jete. Source
         proxifiee : le Worker la range sous la cle que la vraie requete ira
         chercher. Source directe : c'est le cache HTTP du navigateur qui la
         garde, le CDN l'y autorisant pour cent jours.
         Le corps DOIT etre lu ou annule, sinon la connexion reste ouverte —
         `cancel()` suffit, l'entree de cache est deja posee.
         `priority` n'est pas encore dans le type RequestInit, d'ou le cast. */
      try {
        fetch(url, { credentials: "omit", priority: "low" } as RequestInit)
          .then((r) => r.body?.cancel?.())
          .catch(() => {});
      } catch {}
    };

    const onMove = (e: PointerEvent) => {
      const v = playerEl.querySelector<HTMLVideoElement>("video");
      const dur = v?.duration || 0;
      if (!dur || !isFinite(dur) || !slider) return;
      const rect = slider.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const t = ratio * dur;
      // Debounce: only warm after the cursor rests ~120ms on a spot, and never
      // more than ~5 warms/sec, so dragging across the bar doesn't fire hundreds.
      // Sur une source DIRECTE on attend nettement plus : un repos de 400 ms
      // distingue « ou est-ce que je saute ? » d'un simple balayage, et c'est
      // ce qui evite de reclamer 6 Mo au CDN pour chaque endroit survole.
      const direct = directPlaybackRef.current;
      window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => {
        const now = performance.now();
        if (now - lastFireAt < (direct ? 600 : 180)) return;
        lastFireAt = now;
        warmAt(t);
      }, direct ? 400 : 120);
    };

    let pollId = 0;
    const bind = () => {
      slider = playerEl.querySelector<HTMLElement>(
        'media-time-slider, [data-media-time-slider], .vds-time-slider',
      );
      if (!slider) return false;
      slider.addEventListener("pointermove", onMove as EventListener);
      return true;
    };
    if (!bind()) {
      let tries = 0;
      pollId = window.setInterval(() => {
        if (bind() || ++tries > 40) window.clearInterval(pollId);
      }, 250);
    }

    return () => {
      window.clearTimeout(hoverTimer);
      window.clearInterval(pollId);
      slider?.removeEventListener("pointermove", onMove as EventListener);
    };
  }, [streamData]);

  // ── Client-side extraction runner ──
  // Vidmoly's master.m3u8 token is bound to whichever IP fetched the embed
  // page. Doing that fetch from the browser (instead of any server-side
  // proxy) means the token authorises the user's IP — segments then stream
  // direct from the vidmoly CDN, no Worker / Fly / Vercel FOT in the path.
  // We trigger the dynamic import only when this codepath is needed so the
  // extractor module isn't shipped to users of every other server.
  useEffect(() => {
    const ce = streamData?.clientExtract;
    const multipart = ce?.type === "vidmoly-multipart";
    if (!ce || (ce.type !== "vidmoly" && !multipart)) {
      setClientStatus("idle");
      setClientStream(null);
      return;
    }
    if (!multipart && extraitAuMontageRef.current === ce.embedUrl) {
      // Deja servi au premier rendu (voir `extraitAuMontage`).
      extraitAuMontageRef.current = null;
      return;
    }
    /* La source est arrivee apres le montage, mais l'extraction prechauffee
       est deja terminee : meme raccourci, sans passer par « pending ». */
    const dejaFaite = multipart ? null : clientVidmoly.takeWarmVidmolySync(ce.embedUrl);
    if (dejaFaite?.masterUrl) {
      setClientStream({
        url: dejaFaite.masterUrl,
        quality: "auto",
        isM3U8: dejaFaite.masterUrl.includes(".m3u8"),
        directUrl: true,
        localFile: false,
      });
      setClientStatus("ok");
      return;
    }
    setClientStatus("pending");
    setClientStream(null);
    const ac = new AbortController();
    // Blob playlists built by the multipart merge stay alive until revoked;
    // this holds the revoker so the cleanup below can free them.
    let revokeMerged: (() => void) | null = null;
    // Hard timeout: the browser fetch to vidmoly can hang on iOS (slow/blocked
    // CORS preflight with no fast rejection), leaving us stuck on "Loading…"
    // forever with no iframe fallback. After 6s we give up and mark the client
    // extraction failed so the iframe path takes over. We track the timeout
    // abort separately from the cleanup abort: only the former should flip to
    // "failed" (a cleanup abort means the component/source went away).
    //
    // A split episode does the same work once per part and then reads both
    // playlists, so its budget scales with the part count instead of firing
    // mid-merge on a connection that was going to make it.
    let timedOut = false;
    /* Lien horodate : 15 s au lieu de 6. Le repli en <iframe> ne peut pas etre
       positionne ; mieux vaut attendre le vrai flux que d'ouvrir a 0:00. */
    const patience = cibleDepart(serverId, aniListId, episodeNumber).depuisUrl ? 15000 : 6000;
    const budget = multipart ? patience * ce.embedUrls.length : patience;
    const timeout = setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, budget);
    (async () => {
      try {
        /* Import STATIQUE (27/10/2026) : le module est deja dans la page (la page de
           lecture l'importe), et sous Turbopack le meme module charge aussi par
           import() levait « module factory is not available » — l'extraction
           echouait a chaque fois en local et le lecteur tombait sur l'iframe. */
        const mod = clientVidmoly;
        // Deja lancee par la page de lecture des la reponse de /source (cf.
        // warmVidmolyClient) : on la reprend, sous le meme delai de 6 s.
        const warm = multipart ? null : mod.takeWarmVidmoly(ce.embedUrl);
        const res = multipart
          ? await mod.extractVidmolyMultipartClient(ce.embedUrls, {
              signal: ac.signal,
            })
          : warm
            ? await Promise.race([
                warm,
                new Promise<{ error: string }>((resolve) =>
                  ac.signal.addEventListener("abort", () => resolve({ error: "aborted" }), {
                    once: true,
                  }),
                ),
              ])
            : await mod.extractVidmolyClient(ce.embedUrl, {
                signal: ac.signal,
              });
        // Timeout fired: the extractor resolves with {error:"aborted"} (it
        // swallows the AbortError internally), so we must flip to "failed"
        // HERE — before the generic aborted-guard below — or we'd stay stuck
        // on "pending" and never reach the iframe fallback.
        if (timedOut) {
          dwarn("[UniversalPlayer] client vidmoly timed out → iframe");
          (res as any)?.revoke?.();
          setClientStatus("failed");
          return;
        }
        // Cleanup abort (unmount / source change): drop the result silently.
        if (ac.signal.aborted) {
          (res as any)?.revoke?.();
          return;
        }
        clearTimeout(timeout);
        if (res.masterUrl) {
          revokeMerged = (res as any).revoke ?? null;
          setClientStream({
            url: res.masterUrl,
            quality: "auto",
            // A merged playlist lives at a blob: URL, whose name says nothing
            // about its content — assert HLS rather than sniffing for ".m3u8".
            isM3U8: multipart || res.masterUrl.includes(".m3u8"),
            // The URL is the raw CDN m3u8 (or our own blob) — no wrapping.
            directUrl: true,
            localFile: multipart,
          });
          setClientStatus("ok");
        } else {
          dwarn(
            "[UniversalPlayer] client vidmoly extraction failed:",
            res.error,
          );
          setClientStatus("failed");
        }
      } catch (e: any) {
        // Timeout abort → fall through to the iframe. Cleanup abort → ignore.
        if (timedOut) {
          dwarn("[UniversalPlayer] client vidmoly timed out → iframe");
          setClientStatus("failed");
        } else if (!ac.signal.aborted) {
          dwarn(
            "[UniversalPlayer] client vidmoly threw:",
            e?.message || e,
          );
          setClientStatus("failed");
        }
      }
    })();
    return () => {
      clearTimeout(timeout);
      ac.abort();
      revokeMerged?.();
    };
  }, [streamData]);

  /* ── Doute, puis constat de mort ─────────────────────────────────────────
     Entre « tout va bien » et « erreur », il y a un etat qu'on ne nommait pas :
     le lecteur repond encore, mais rien n'arrive. Il n'existait AUCUN chien de
     garde sur la premiere image — un flux dont les segments ne viennent jamais
     restait noir le temps des retries d'hls.js (jusqu'a 30 s par segment) puis
     des 5 s de Vidstack avant de tomber en erreur.
     On emet donc deux choses :
       `onDoubt` — la page prepare le lecteur suivant EN PARALLELE, sans rien
                   interrompre ici : si ca repart, le prechauffage est perdu et
                   ce n'est pas grave ; sinon la bascule est instantanee ;
       `onError` — passe le delai, le lecteur est declare mort et la page
                   bascule. C'est la seule chose qui sorte de l'ecran noir.
     Une seule alerte par source : la reprise d'hls.js a le droit de reussir.
     (`emettreDoute` est declare plus haut, avec les refs : le gestionnaire
     d'erreurs hls.js s'en sert avant ce point du fichier.) */
  useEffect(() => {
    douteEmisRef.current = false;
  }, [streamData, clientStream]);

  // L'extraction navigateur traine : l'embed vidmoly met parfois plus de 2 s a
  // repondre, et l'abandon n'est prononce qu'a 6 s. Autant chauffer le suivant
  // pendant qu'on finit d'attendre celui-ci.
  useEffect(() => {
    if (clientStatus !== "pending") return;
    const id = window.setTimeout(
      () => emettreDoute("extraction > 2,5 s"),
      2500,
    );
    return () => window.clearTimeout(id);
  }, [clientStatus, emettreDoute]);

  /* Une image est arrivee : on retient QUEL lecteur l'a rendue, pour cette
     serie. C'est la seule preuve qui vaille — pas « le chip est vert », pas
     « la source a resolu » — et c'est ce qui evite de rejouer la meme panne a
     chaque ouverture sur les series ou le lecteur le mieux classe n'existe
     pas. Lecture au chargement suivant : lib/prefs/animeHostMemory. */
  useEffect(() => {
    if (!videoAUneImage) return;
    if (serverId && aniListId != null) rememberAnimeHost(aniListId, serverId);
    // …et on le DIT a la page : elle retient sa rafale de sondes jusque-la,
    // pour ne pas disputer la bande passante au demarrage qu'on mesure.
    onFirstFrame?.();
  }, [videoAUneImage, serverId, aniListId, onFirstFrame]);

  useEffect(() => {
    if (!playerElState) return;
    if (videoAUneImage) return; // une image est la : plus rien a surveiller
    /* Un MP4 progressif (sibnet sert a ~670 Ko/s) met legitimement plus
       longtemps qu'un HLS a livrer de quoi decoder : le constat de mort lui
       laisse donc plus de temps. Le doute, lui, est le meme pour tous — il ne
       coute qu'un prechauffage. */
    const progressif = !m3u8Ref.current;
    const etatVideo = () => {
      const v = playerElState.querySelector("video") as HTMLVideoElement | null;
      return {
        readyState: v?.readyState,
        networkState: v?.networkState,
        paused: v?.paused,
        currentTime: v ? Math.round(v.currentTime) : null,
        duration: v ? Math.round(v.duration || 0) : null,
        buffered: v && v.buffered.length ? Math.round(v.buffered.end(v.buffered.length - 1)) : 0,
        moteur: hlsRef.current ? "hls.js" : "natif",
        erreur: v?.error?.code,
      };
    };
    const doute = window.setTimeout(() => {
      diag("sans-image-3s", etatVideo());
      emettreDoute("aucune image apres 3,5 s");
    }, 3500);

    /* Le constat de mort regarde l'ACTIVITE, pas seulement l'horloge (29/09/2026).
       Il coupait a 10 s sans image, meme quand un segment etait EN TRAIN
       d'arriver : megaplay livre ~100 Ko/s, un premier segment prend 5-25 s,
       et la page basculait sur un lecteur qui marchait (journal diag : 4 s en
       tampon, saut a 146, bascule a 12 s — « au reload c'est bon »).
       Trois cas :
         - des octets arrivent (fragment en chargement, tampon qui grandit) :
           on attend, jusqu'a PLAFOND ;
         - la video est prete mais en pause, sans que la lecture ait jamais ete
           demandee (autoplay refuse par iOS) : ce n'est pas une panne, on
           attend le toucher ;
         - rien ne bouge depuis CALME : la, et seulement la, on abandonne. */
    const DELAI = progressif ? 15000 : 10000;
    const CALME = 8000;
    /* 40 s seulement pour le lecteur que l'URL IMPOSE (`?server=`) : la, c'est
       celui-la qu'on veut voir. Ailleurs un autre lecteur attend, deja chaud. */
    let impose = false;
    try {
      impose = new URLSearchParams(window.location.search).get("server") === serverId;
    } catch {}
    const PLAFOND = impose ? 40000 : 20000;
    const debut = Date.now();
    let activite = debut;
    let lectureDemandee = false;
    let autoplayRefuse = false;
    let tamponVu = -1;
    const refus = () => {
      autoplayRefuse = true;
      diag("autoplay-refuse", {});
    };
    playerElState.addEventListener("autoplay-fail", refus);
    let video: HTMLVideoElement | null = null;
    let hlsSuivi: any = null;
    const bouge = () => {
      activite = Date.now();
    };
    const demande = () => {
      lectureDemandee = true;
      activite = Date.now();
    };
    /* Un segment qu'on REDEMANDE n'est pas une activite : hls.js reemet
       `hlsFragLoading` a chaque nouvel essai, donc un CDN mort n'etait jamais
       « calme » et l'ecran restait noir jusqu'au plafond (01/10/2026). Seul un
       segment nouveau compte. */
    let fragVu = "";
    const fragDemande = (_e: unknown, d: any) => {
      const cle = `${d?.frag?.level}:${d?.frag?.sn}`;
      if (cle === fragVu) return;
      fragVu = cle;
      bouge();
    };
    const EVTS_ACTIVITE = ["progress", "loadedmetadata", "loadeddata", "seeked", "timeupdate", "canplay"];
    const brancherVideo = () => {
      const v = playerElState.querySelector("video") as HTMLVideoElement | null;
      if (v === video) return;
      for (const e of EVTS_ACTIVITE) video?.removeEventListener(e, bouge);
      video?.removeEventListener("play", demande);
      video = v;
      for (const e of EVTS_ACTIVITE) video?.addEventListener(e, bouge);
      video?.addEventListener("play", demande);
    };
    const brancherHls = () => {
      const h = hlsRef.current;
      if (!h || h === hlsSuivi) return;
      try {
        hlsSuivi?.off?.("hlsFragLoading", fragDemande);
        hlsSuivi?.off?.("hlsFragLoaded", bouge);
        h.on("hlsFragLoading", fragDemande);
        h.on("hlsFragLoaded", bouge);
        hlsSuivi = h;
      } catch {
        /* sans ces evenements, le tampon et la video suffisent */
      }
    };
    /* LES OCTETS QUI ARRIVENT SONT UNE ACTIVITE (27/10/2026). Vidmoly (CDN
       vmbox) sert des segments de 20 s, ~9 Mo en 1080p, et en livre parfois le
       premier en plus de 10 s : aucun segment TERMINE, aucun tampon, donc
       « calme » — et le lecteur etait declare mort en plein telechargement
       (journal diag : calmeMs 8999, bascule vers ansembed). hls.js tient a jour
       les octets recus du segment en cours (`stats.loaded`) : leur croissance
       compte, et laisse aller jusqu'a PLAFOND_FLUX. Un CDN mort, lui, ne livre
       rien et reste calme. */
    let octetsVus = -1;
    let fluxVu = 0;
    const PLAFOND_FLUX = Math.max(PLAFOND, 40000);
    const veille = window.setInterval(() => {
      brancherVideo();
      brancherHls();
      const v = video;
      const fin = v && v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0;
      if (fin !== tamponVu) {
        tamponVu = fin;
        bouge();
      }
      try {
        const octets = Number((hlsSuivi as any)?.streamController?.fragCurrent?.stats?.loaded) || 0;
        if (octets > 0 && octets !== octetsVus) {
          octetsVus = octets;
          fluxVu = Date.now();
          bouge();
        }
      } catch {
        /* interne a hls.js : sans lui, on garde l'ancienne mesure */
      }
      const maintenant = Date.now();
      const ecoule = maintenant - debut;
      if (ecoule < DELAI) return;
      // Attendre un toucher n'a de sens que si personne ne lancera la lecture
      // a sa place : autoplay coupe, ou refuse par le navigateur (iOS).
      const attendToucher =
        !!v && v.paused && !lectureDemandee && v.readyState >= 1 && (!autoplay || autoplayRefuse);
      if (attendToucher) return;
      const calme = maintenant - activite >= CALME;
      const fluxRecent = fluxVu > 0 && maintenant - fluxVu < CALME;
      if (!calme && ecoule < (fluxRecent ? PLAFOND_FLUX : PLAFOND)) return;
      window.clearInterval(veille);
      diag("sans-image-fin", { ...etatVideo(), calmeMs: maintenant - activite, ecouleMs: ecoule, lectureDemandee });
      onError?.("No first frame");
    }, 1000);
    return () => {
      window.clearTimeout(doute);
      window.clearInterval(veille);
      playerElState.removeEventListener("autoplay-fail", refus);
      for (const e of EVTS_ACTIVITE) video?.removeEventListener(e, bouge);
      video?.removeEventListener("play", demande);
      try {
        hlsSuivi?.off?.("hlsFragLoading", fragDemande);
        hlsSuivi?.off?.("hlsFragLoaded", bouge);
      } catch {}
    };
  }, [playerElState, videoAUneImage, streamData, clientStream, emettreDoute, onError, autoplay, serverId]);

  // ── Persistent volume (app-wide, shared across every player) ──
  // One value in localStorage, restored onto every player instance and every
  // episode/anime/session. Restore goes through Vidstack's `player.volume`
  // setter (which queues onto the canPlay queue and survives init); saving reads
  // the reactive `volumeState` (above). `volumePersistArmedRef` gates saving
  // until ~0.5s after restore settles, so the default (1) → restore churn can't
  // overwrite the saved value before we've applied it.
  // Persistence is GATED on real user interaction (this latch), never on the
  // mount lifecycle. The player re-mounts several times during server fallback;
  // an earlier "arm 0.5s after restore" gate kept getting reset to false and its
  // timer cleared by the next re-mount, so the latch never opened and nothing
  // ever saved (the [VOL] trace showed every change with `armed:false`). A
  // one-way latch set on the first pointer/keyboard interaction can't be undone
  // by re-mounts, and it naturally excludes the autoplay-mute + restore churn
  // (those happen with no user input). useRef so it survives every re-mount.
  const volArmedRef = useRef(false);

  // ── Restore saved volume/mute + arm persistence ──
  useEffect(() => {
    let el: HTMLElement | null = null;
    let player: any = null;
    let pollId = 0;

    const readNum = (k: string): number | null => {
      try {
        const raw = localStorage.getItem(k);
        const v = raw == null ? NaN : parseFloat(raw);
        return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null;
      } catch {
        return null;
      }
    };
    const savedVol = readNum("aniscroll:volume");
    let savedMuted: boolean | null = null;
    try {
      const m = localStorage.getItem("aniscroll:muted");
      savedMuted = m == null ? null : m === "1";
    } catch {}
    const apply = () => {
      if (!player) return;
      try {
        if (savedVol != null) player.volume = savedVol;
        // Only ever restore an intentional MUTE. Don't force unmute — autoplay
        // owns the muted-to-start behaviour and would fight us. The "Default
        // muted" pref also forces a mute at start (the user can unmute via the
        // controls; we never auto-unmute).
        if (savedMuted === true || getPlayerPrefs().defaultMuted) player.muted = true;
      } catch {}
    };
    const arm = () => {
      volArmedRef.current = true;
    };

    const bind = () => {
      player = playerRef.current;
      el = (player?.el as HTMLElement) || null;
      if (!player || !el) return false;
      apply();
      el.addEventListener("can-play", apply);
      // Capture phase so we latch before the click's own handlers run.
      el.addEventListener("pointerdown", arm, true);
      el.addEventListener("keydown", arm, true);
      return true;
    };
    if (!bind()) {
      let tries = 0;
      pollId = window.setInterval(() => {
        if (bind() || ++tries > 40) window.clearInterval(pollId);
      }, 250);
    }

    return () => {
      window.clearInterval(pollId);
      el?.removeEventListener("can-play", apply);
      el?.removeEventListener("pointerdown", arm, true);
      el?.removeEventListener("keydown", arm, true);
    };
  }, [streamData]);

  // Persist the level + mute, but only after the user has actually touched the
  // player (so autoplay-mute and the restore don't overwrite the saved value).
  useEffect(() => {
    if (!volArmedRef.current) return;
    try {
      if (typeof volumeState === "number") {
        localStorage.setItem(
          "aniscroll:volume",
          String(Math.min(1, Math.max(0, volumeState))),
        );
      }
      localStorage.setItem("aniscroll:muted", mutedState ? "1" : "0");
    } catch {}
  }, [volumeState, mutedState]);

  // ── Resume + auto-save playback progress (continue where you left off) ──
  // Progress is keyed on aniId+episode (NOT the server), so the position is
  // shared across every player: stop at 10 min on one server, switch servers,
  // resume at 10 min. We seek once when the media can play, then save the
  // position on a throttle while watching, and mark the episode complete on its
  // natural end. See lib/watch/progress.ts for the storage model.
  useEffect(() => {
    if (aniListId == null || episodeNumber == null) return;

    let el: HTMLElement | null = null;
    let video: HTMLVideoElement | null = null;
    let pollId = 0;
    let lastSavedAt = 0;
    let resumeApplied = false;
    // Fire the "episode counts as watched" callback at most once per mount —
    // when the ending (ED) starts, or, without ED data, when playback crosses
    // the Sync Threshold (e.g. 80%) / reaches the natural end.
    let completeFired = false;
    const fireComplete = () => {
      if (completeFired) return;
      /* Le suivi de liste (et AniList) non plus ne part pas avant une minute
         reellement regardee : un saut au bout de la barre ne termine rien. */
      if (!hasWatchedMinute(aniListId, episodeNumber)) return;
      completeFired = true;
      onEpisodeCompleteRef.current?.({ aniListId, episodeNumber });
    };

    /* Viser puis VERIFIER. Avant : un seul saut, au premier evenement venu,
       sur le premier <video> trouve — et plus jamais ensuite. Trois facons de
       rater sans que rien ne le dise : duree pas encore connue a cet instant,
       saut ecrase par le moteur (hls.js se replace, MP4 qui n'a pas encore son
       index), <video> remplace apres coup. Ici la cible reste due tant qu'elle
       n'est pas CONSTATEE : a chaque evenement de chargement, si la tete de
       lecture n'y est pas, on y retourne. Valable pour tous les moteurs
       (hls.js, HLS natif, MP4), puisqu'on ne regarde que `currentTime`.
       Bornes : 8 sauts ou 15 s, puis abandon signale ; un saut de
       l'utilisateur AILLEURS que vers la cible rend la main tout de suite. */
    const ESSAIS_MAX = 8;
    const DELAI_MS = 15_000;
    let debutVisee = 0;
    let essais = 0;
    let minuterie = 0;
    let viseA = 0;
    let viseGros = 0;
    let borneFinDite = false;
    const terminer = (issue: string, at = 0) => {
      resumeApplied = true;
      window.clearInterval(minuterie);
      diag("minutage", { issue, essais, at: Math.round(at * 1000) / 1000, ct: video ? Math.round(video.currentTime * 1000) / 1000 : null });
    };
    const resume = () => {
      if (resumeApplied || !video) return;
      // A shared timestamped link (`?t=<seconds>`, from the copyTimestamp
      // shortcut) wins over the saved resume point — the sharer picked that
      // exact moment on purpose. Removed from the URL once read (the target
      // lives on in `cibleLien`) so a later manual seek + reload doesn't snap
      // back.
      const cible = cibleDepart(serverId, aniListId, episodeNumber);
      const lien = cible.depuisUrl;
      const tf = lien ? tfDuLien(aniListId, episodeNumber) : null;
      if (lien) {
        try {
          const u = new URL(window.location.href);
          if (u.searchParams.has("t") || u.searchParams.has("tf")) {
            u.searchParams.delete("t");
            u.searchParams.delete("tf");
            window.history.replaceState(null, "", u.toString());
          }
        } catch {}
      }
      // Rien a reprendre : on ne visera plus, jamais contre un saut ulterieur.
      if (!(cible.at > 0)) return terminer("rien");
      // Duree inconnue : trop tot pour juger, `durationchange` nous rappellera.
      const dur = video.duration;
      if (!Number.isFinite(dur) || dur <= 0) return;
      if (!debutVisee) {
        debutVisee = performance.now();
        // Filet : certains moteurs n'emettent plus rien une fois poses.
        minuterie = window.setInterval(resume, 1000);
      }
      const depuis = performance.now() - debutVisee;
      /* `tf` : instant dans l'horloge du FICHIER. temps lecteur = tf - initPTS,
         le recalage que hls.js pose sur le premier segment charge (0,1 a 3,1 s
         chez ansembed selon le point de reprise). Tant qu'il n'est pas connu on
         tient la position grossiere (3 s avant, cf. cibleDepart) ; sans hls.js,
         ou s'il ne vient pas en 5 s, tf tel quel. */
      const ip = typeof (video as any).__initPtsS === "number" ? ((video as any).__initPtsS as number) : null;
      const fin = tf == null || ip != null || departHlsRef.current === 0 || depuis > 5000;
      let at = tf != null && fin ? Math.max(0, tf - (ip ?? 0)) : cible.at;
      /* La garde de fin vaut pour une REPRISE automatique, pas pour un lien
         horodate : celui-la vise un instant precis, souvent la fin d'un ED a
         quelques secondes du carton final (Railgun S ep 1 : t=1411 sur 1422 s
         repartait de 0). On le suit jusqu'au bout — et quand il vise la
         derniere demi-seconde, voire la fin du fichier (un ED qui finit avec
         l'episode : SnK ep1 frembed, tf=1535,45 sur 1535,45), on le RAMENE a
         0,5 s de la fin au lieu d'abandonner. Avant, « hors-duree » laissait
         la lecture sur la position grossiere, 3 s avant la borne (Luc,
         02/10/2026 : « la fin de l'ED est un peu avant la fin de la
         musique », lecteur a 25:32 sur 25:35). Pas pile la fin : le saut
         declencherait `ended`, donc l'episode suivant. */
      if (lien) {
        if (at > dur - 0.5) {
          if (!borneFinDite) {
            borneFinDite = true;
            diag("minutage", { issue: "borne-fin", vise: Math.round(at * 1000) / 1000, dur: Math.round(dur * 1000) / 1000 });
          }
          at = Math.max(0, dur - 0.5);
        }
      } else if (at >= dur - END_GUARD) return terminer("hors-duree", at);
      viseA = at;
      viseGros = cible.at;
      const tol = tf != null && fin ? 0.25 : 0.5;
      if (Math.abs(video.currentTime - at) <= tol && !video.seeking) {
        if (!fin) return; // position grossiere tenue : on attend le recalage
        if (tf != null) {
          try {
            video.pause();
          } catch {}
        }
        if (lien) {
          if (cibleLien) cibleLien = { ...cibleLien, atteinte: true };
          // Le point de reprise suit le lien, meme en pause.
          try { saveProgress(aniListId, episodeNumber, at, dur, { force: true }); } catch {}
        }
        /* « Reprise » : un episode repris la ou on l'avait laisse. Le drapeau
           est pose ICI parce que c'est la seule ligne qui prouve qu'il y avait
           REELLEMENT un point de reprise, et qu'on y est. Un lien horodate
           partage (`?t=`) compte aussi. */
        import("@/lib/badges/facts")
          .then((f) => f.recordFlag("resume"))
          .catch(() => {});
        return terminer("atteint", at);
      }
      if (video.seeking) return; // un saut est en cours : `seeked` nous rappellera
      /* hls.js a recu cette position comme `startPosition` : il s'y place seul,
         au premier segment. On le laisse faire tant qu'il n'a rien affiche ; un
         saut de plus ici ferait recharger le segment. */
      if (essais === 0 && departHlsRef.current > 0 && departHlsRef.current === at && video.readyState < 2 && depuis < 5000) return;
      if (essais >= ESSAIS_MAX || depuis > DELAI_MS) {
        if (lien) showPlayerNotice(t("stats.timestampUnreachable"), 6000, "error");
        return terminer("abandon", at);
      }
      essais++;
      diag("minutage", { issue: "saut", essais, at: Math.round(at * 1000) / 1000, ct: Math.round(video.currentTime * 1000) / 1000 });
      try {
        video.currentTime = at;
      } catch {}
      viseVidstack(at);
    };
    /* Un saut qui ne va NI vers la cible NI vers le debut vient de
       l'utilisateur (barre de progression, fleches) : on ne vise plus. Les
       sauts du moteur, eux, vont vers la cible (`startPosition`) ou restent
       pres de 0. Un clic « lecture » pendant le chargement ne compte donc pas :
       la reprise doit survivre a quelqu'un qui appuie sur play trop tot.
       « Vers la cible » compte AUSSI la position grossiere (3 s avant un `tf`),
       celle que hls.js recoit en `startPosition` : quand le recalage est connu
       avant les metadonnees, la cible fine est deja 3 s plus loin au moment ou
       le moteur se place, et ce placement passait pour un saut de l'utilisateur
       (frembed, 02/10/2026 : `utilisateur` a 1,1 s, lecture figee a 41 s pour
       44,286 demande). */
    const lacher = () => {
      if (resumeApplied || !debutVisee || !video) return;
      const ct = video.currentTime;
      if (ct > 1.5 && Math.abs(ct - viseA) > 1.5 && Math.abs(ct - viseGros) > 1.5) terminer("utilisateur");
    };
    const recale = () => window.setTimeout(resume, 300);
    /* Vidstack met sa propre position (0) en file et l'applique a son
       `can-play`, sauf si son compteur vaut encore 0. Segment en memoire ou en
       cache : la lecture est DEJA a la reprise a cet instant, et il la ramenait
       a 0:00,1 — reprise perdue, debut de l'episode retelecharge (trace CDP du
       12/12/2026, frembed et anizone). On remplace la valeur en file ; apres
       `can-play` il n'y a plus de file, et rien a faire. */
    const viseVidstack = (t: number) => {
      const p = playerRef.current;
      try {
        if (p && !p.state.canPlay) p.currentTime = t;
      } catch {}
    };

    const onTimeUpdate = () => {
      if (!video) return;
      const now = performance.now();
      if (now - lastSavedAt < 3000) return; // throttle writes to ~every 3s
      lastSavedAt = now;
      saveProgress(aniListId, episodeNumber, video.currentTime, video.duration || 0);
      // Count toward the watch streak once the user has genuinely watched a bit
      // (≥2 min) — more reliable than waiting for a full finish. Idempotent/day.
      if (video.currentTime >= 120) recordWatchToday();
      // "Watched" trigger. Preferred signal: the ENDING itself — once the ED
      // starts the episode's story is over, so it counts as finished there
      // (credits + next-episode preview don't need watching). Only when no ED
      // is known for this episode do we fall back to the configured Sync
      // Threshold fraction (default 80%).
      const dur = video.duration || 0;
      if (!completeFired && dur > 0) {
        const outroStart = getOutroStart(skipTimesRef.current, dur);
        if (outroStart != null) {
          if (video.currentTime >= outroStart) fireComplete();
        } else if (video.currentTime / dur >= getSyncPrefs().syncThreshold) {
          fireComplete();
        }
      }
    };

    /* « Sans une pause » : un episode entier sans jamais mettre pause.
       Observe ICI plutot que par un etat React : le lecteur fenetre re-rend en
       continu sur les mouvements de souris, et un drapeau pose dans un state
       traverserait ces re-rendus sans qu'on sache pourquoi il a bouge.

       La pause de DEPART ne compte pas -- une video demarre pausee, et l'evenement
       `pause` part aussi a la fin naturelle du fichier. On ne retient donc que
       les pauses survenues EN COURS de lecture. */
    let paused = false;
    const onPause = () => {
      if (!video) return;
      if (video.ended) return;                    // fin naturelle, pas une pause
      if (video.currentTime < 1) return;          // l'arret initial
      paused = true;
    };

    const onEnded = () => {
      if (!video) return;
      markComplete(aniListId, episodeNumber, video.duration || 0);
      if (!paused) {
        import("@/lib/badges/facts")
          .then((f) => f.recordNoPause(aniListId, episodeNumber))
          .catch(() => {});
      }
      // Notify the list sync engine (local list + optional AniList push). The
      // watch page owns the actual sync logic since it has `info` + session.
      fireComplete();
    };

    // La duree du fichier est connue des le chargement des metadonnees. La
    // liste d'episodes affiche jusque-la une duree estimee ; la publier tout de
    // suite lui evite d'attendre la premiere sauvegarde de position (3 s de
    // lecture) pour corriger l'episode qu'on a sous les yeux.
    const onMeta = () => {
      if (video?.duration) publishDuration(aniListId, episodeNumber, video.duration);
    };

    const bind = () => {
      const player = playerRef.current;
      el = (player?.el as HTMLElement) || null;
      video = el?.querySelector<HTMLVideoElement>("video") || null;
      if (!video) return false;
      // can-play fires once metadata + first frames are ready → safe to seek.
      el!.addEventListener("can-play", resume);
      video.addEventListener("seeking", lacher);
      video.addEventListener("loadeddata", resume);
      /* Des les metadonnees : la duree suffit pour sauter. Attendre
         `loadeddata`, c'etait laisser un MP4 (ou le HLS natif d'iOS) decoder et
         montrer l'image de 0:00 avant de partir au minutage. */
      video.addEventListener("loadedmetadata", resume);
      video.addEventListener("durationchange", resume);
      video.addEventListener("seeked", resume);
      video.addEventListener("aniscroll:initpts", recale);
      /* Le lien visait un autre lecteur que celui qui joue : on le dit. Ici et
         pas plus tot, parce que c'est le moment ou l'on SAIT quel lecteur a
         reellement rendu un <video>. */
      const autre = lienPourAutreLecteur(serverId);
      const cleSignal = `${aniListId}:${episodeNumber}:${serverId}`;
      if (autre && !lienSignale.has(cleSignal)) {
        lienSignale.add(cleSignal);
        diag("minutage", { issue: "autre-lecteur", vise: autre, joue: serverId });
        showPlayerNotice(t("stats.timestampOtherServer", { server: getServer(autre)?.name || autre }), 8000, "error");
      }
      /* La position posee AVANT toute donnee (`readyState` 0) devient la
         position de depart du navigateur, qui s'y rend de lui-meme a l'arrivee
         des metadonnees : sur un MP4, le debut du fichier n'est ni telecharge
         au-dela de l'index, ni affiche.
         NE PAS envoyer de `timeupdate` de synthese pour faire lire cette
         position au compteur de Vidstack (essaye le 01/10/2026, au `can-play`) :
         la lecture repartait de 0:00 sur megaplay, frembed et ansembed. Le
         compteur reste donc a 0:00 le temps du premier segment, ~0,5 s. */
      if (video.readyState === 0) {
        const depart = cibleDepart(serverId, aniListId, episodeNumber).at;
        if (depart > 0) {
          try {
            video.currentTime = depart;
          } catch {}
          viseVidstack(depart);
        }
      }
      /* PAS DE SAUT SUR PLACE AU DEPART (12/12/2026). La position que Vidstack
         garde en file (cf. `viseVidstack`) est appliquee a `can-play` meme
         quand la lecture y est DEJA : le navigateur vidait son tampon et
         rechargeait, une roue de plus a chaque reprise. On ignore un saut vers
         la position courante jusqu'a ce que cette file soit passee. */
      const natif = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "currentTime");
      if (natif?.get && natif.set) {
        const v = video;
        Object.defineProperty(v, "currentTime", {
          configurable: true,
          get: () => natif.get!.call(v),
          set: (t: number) => {
            if (v.readyState >= 2 && !v.seeking && Math.abs(natif.get!.call(v) - t) < 0.05) return;
            natif.set!.call(v, t);
          },
        });
        v.addEventListener("canplay", () => window.setTimeout(() => delete (v as any).currentTime, 1000), { once: true });
      }
      video.addEventListener("loadedmetadata", onMeta);
      video.addEventListener("durationchange", onMeta);
      video.addEventListener("timeupdate", onTimeUpdate);
      video.addEventListener("ended", onEnded);
      video.addEventListener("pause", onPause);
      onMeta();
      // Last-chance save when the user navigates away / closes the tab.
      window.addEventListener("pagehide", onTimeUpdate);
      /* Et on vise TOUT DE SUITE. Quand l'effet se relance sur un <video> deja
         charge (`streamData` change d'identite sans changer de flux), plus
         aucun evenement de chargement ne viendra : sans cet appel la cible
         restait a mi-chemin — frembed, 02/10/2026 : pose a 41 s (position
         grossiere) et jamais affine a 44,286. */
      resume();
      return true;
    };

    /* Un lecteur en <iframe> ne se pilote pas : aucun minutage possible. On le
       dit, au lieu de laisser le lien ouvrir a 0:00. Meme condition que le
       rendu : un flux vidmoly en cours d'extraction n'est PAS un iframe. */
    const enIframe =
      !!streamData?.iframe && !(streamData?.clientExtract && clientStatus !== "failed");
    if (enIframe && cibleDepart(serverId, aniListId, episodeNumber).depuisUrl) {
      const cleSignal = `${aniListId}:${episodeNumber}:${serverId}:iframe`;
      if (!lienSignale.has(cleSignal)) {
        lienSignale.add(cleSignal);
        diag("minutage", { issue: "iframe", joue: serverId });
        showPlayerNotice(t("stats.timestampUnreachable"), 8000, "error");
      }
    }

    if (!bind()) {
      /* 30 s et non 10 : le <video> de vidmoly n'existe qu'apres l'extraction
         faite dans le navigateur. */
      let tries = 0;
      pollId = window.setInterval(() => {
        if (bind() || ++tries > 120) window.clearInterval(pollId);
      }, 250);
    }

    return () => {
      window.clearInterval(pollId);
      window.clearInterval(minuterie);
      el?.removeEventListener("can-play", resume);
      video?.removeEventListener("seeking", lacher);
      video?.removeEventListener("loadeddata", resume);
      video?.removeEventListener("loadedmetadata", resume);
      video?.removeEventListener("durationchange", resume);
      video?.removeEventListener("seeked", resume);
      video?.removeEventListener("aniscroll:initpts", recale);
      video?.removeEventListener("loadedmetadata", onMeta);
      video?.removeEventListener("durationchange", onMeta);
      video?.removeEventListener("timeupdate", onTimeUpdate);
      video?.removeEventListener("ended", onEnded);
      video?.removeEventListener("pause", onPause);
      window.removeEventListener("pagehide", onTimeUpdate);
    };
    // Re-bind per episode/anime and whenever the stream (server) changes so the
    // resume seek runs on the freshly-loaded source. `clientStream` aussi : le
    // flux de vidmoly arrive APRES `streamData`, avec un nouveau <video>.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aniListId, episodeNumber, streamData, serverId, clientStream, clientStatus]);

  /* Reperes du releve OP/ED : `?marks=<s>,<s>,…` (instants dans l'horloge du
     FICHIER, comme `tf`) dessine un trait rouge par instant par-dessus la
     barre de progression. Luc, 02/10/2026 : plutot que d'ouvrir le lecteur SUR
     une borne, voir ou les bornes de la page tombent et s'y rendre soi-meme.
     Mode diagnostic seulement (`?diag=1`) ; rien en base, rien pour les
     visiteurs. Comme `tf`, les reperes valent pour UN fichier : ignores quand
     la page a bascule sur un autre lecteur que `server=`.
     La barre appartient au layout de Vidstack, qui la reconstruit a sa guise :
     on y repose la boite chaque seconde plutot que de compter sur un montage. */
  useEffect(() => {
    if (typeof window === "undefined" || !diagSession()) return;
    const cle = `${aniListId}:${episodeNumber}:${serverId}`;
    try {
      const q = new URLSearchParams(window.location.search);
      const pour = q.get("server");
      const lus = (q.get("marks") || "")
        .split(",")
        .map((v) => parseFloat(v))
        .filter((v) => Number.isFinite(v) && v >= 0)
        .slice(0, 12);
      if (lus.length && (!pour || !serverId || pour === serverId)) reperesLien = { cle, marks: lus };
    } catch {}
    if (!reperesLien || reperesLien.cle !== cle) return;
    const marks = reperesLien.marks;
    let boite: HTMLDivElement | null = null;
    const poser = () => {
      const racine = playerRef.current?.el as HTMLElement | undefined;
      const video = racine?.querySelector<HTMLVideoElement>("video");
      const barre = racine?.querySelector<HTMLElement>(
        "media-time-slider, [data-media-time-slider], .vds-time-slider",
      );
      const dur = video?.duration ?? 0;
      if (!video || !barre || !Number.isFinite(dur) || dur <= 0) return;
      if (!boite || boite.parentElement !== barre) {
        boite?.remove();
        boite = document.createElement("div");
        boite.setAttribute("data-releve-marks", "");
        boite.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:6";
        barre.appendChild(boite);
      }
      // temps lecteur = temps fichier - initPTS (cf. `resume`) ; 0 hors hls.js.
      const ip = typeof (video as any).__initPtsS === "number" ? ((video as any).__initPtsS as number) : 0;
      const parts = marks.map((m) => Math.min(1, Math.max(0, (m - ip) / dur)));
      const empreinte = parts.map((v) => v.toFixed(5)).join(",");
      if (boite.dataset.empreinte === empreinte) return;
      boite.dataset.empreinte = empreinte;
      boite.replaceChildren(
        ...parts.map((part) => {
          const trait = document.createElement("div");
          trait.style.cssText =
            `position:absolute;left:${(part * 100).toFixed(3)}%;top:50%;width:2px;height:20px;` +
            "transform:translate(-50%,-50%);background:#ff1f1f;box-shadow:0 0 0 1px rgba(0,0,0,.65)";
          return trait;
        }),
      );
    };
    poser();
    const id = window.setInterval(poser, 1000);
    return () => {
      window.clearInterval(id);
      boite?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aniListId, episodeNumber, serverId, streamData, clientStream]);

  // ── TEMP DEBUG: trace who resets currentTime to ~0 (add ?w2gdebug to URL) ──
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!new URLSearchParams(window.location.search).has("w2gdebug")) return;
    const proto = HTMLMediaElement.prototype as any;
    if (proto.__w2gTrapped) return;
    const desc = Object.getOwnPropertyDescriptor(proto, "currentTime");
    if (!desc?.set || !desc?.get) return;
    proto.__w2gTrapped = true;
    Object.defineProperty(proto, "currentTime", {
      configurable: true,
      enumerable: desc.enumerable,
      get() {
        return desc.get!.call(this);
      },
      set(v: number) {
        const from = desc.get!.call(this);
        if (v <= 1 && from > 2) {
          // eslint-disable-next-line no-console
          console.warn(`[w2gdebug] currentTime ${from.toFixed(2)} -> ${v}`, new Error().stack);
        }
        desc.set!.call(this, v);
      },
    });
    // eslint-disable-next-line no-console
    console.warn("[w2gdebug] currentTime trap installed");
  }, []);

  // ── TEMP DEBUG: log source-reload signals (distinguishes reload-to-0 from a
  // JS seek-to-0). Binds to whatever <video> is live and re-binds via a poll. ──
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!new URLSearchParams(window.location.search).has("w2gdebug")) return;
    let bound: HTMLVideoElement | null = null;
    const log = (name: string) => () =>
      // eslint-disable-next-line no-console
      console.warn(`[w2gdebug] media event: ${name} (ct=${bound?.currentTime?.toFixed(2)})`);
    const evs = ["emptied", "loadstart", "abort", "loadedmetadata", "durationchange"];
    const handlers = evs.map((e) => log(e));
    const bind = () => {
      const v =
        (playerRef.current?.el as HTMLElement | undefined)?.querySelector<HTMLVideoElement>("video") ||
        null;
      if (!v || v === bound) return;
      if (bound) evs.forEach((e, i) => bound!.removeEventListener(e, handlers[i]));
      bound = v;
      // eslint-disable-next-line no-console
      console.warn("[w2gdebug] bound to a NEW <video> element");
      evs.forEach((e, i) => v.addEventListener(e, handlers[i]));
    };
    const iv = window.setInterval(bind, 200);
    bind();
    return () => {
      window.clearInterval(iv);
      if (bound) evs.forEach((e, i) => bound!.removeEventListener(e, handlers[i]));
    };
  }, []);

  // ── Watch 2gether sync ──
  // When a `party` is present, mirror play/pause/seek/rate across participants.
  // Everyone can control, so we guard against feedback loops two ways:
  //  • applyingRemoteRef — set while we apply a remote action, to skip the
  //    local listener's re-broadcast of the change we just made.
  //  • a seek tolerance window — ignore remote seeks within ~0.75s of where we
  //    already are (avoids timeupdate jitter triggering seek-wars).
  useEffect(() => {
    if (!party) return;

    // A fresh source (new episode / server switch) means the guest must make a
    // new "join playback" gesture before sync auto-plays them again — otherwise
    // a party-driven episode change would silently auto-launch the next one.
    partyGestureRef.current = false;

    // Tolerance for accepting a remote position as "already here" (avoids
    // seek-wars from timeupdate jitter). Drift beyond DRIFT_TOLERANCE while
    // playing is silently nudged by the reconciliation loop below.
    const SEEK_TOLERANCE = 0.75;
    const DRIFT_TOLERANCE = 1.25;
    let el: HTMLElement | null = null;
    let video: HTMLVideoElement | null = null;
    let pollId = 0;
    let reconcileId = 0;
    // Whether we've already forced the host's local player to pause on the very
    // first snapshot of a freshly created room. One-shot per effect (re)mount.
    let didInitialHostPause = false;
    const applying = party.applyingRemoteRef;

    type Target = { position: number; paused: boolean; rate: number; at: number; known: boolean };
    const mkTarget = (): Target => ({ position: 0, paused: true, rate: 1, at: Date.now(), known: false });

    // `target` — drift reference for EVERYONE. Updated by remote events AND our
    // own broadcasts, so the drift-nudge loop knows where the group should be.
    const target = mkTarget();
    // `remoteTarget` — the AUTHORITATIVE group state, updated ONLY by remote
    // events (never by our own local actions). Block enforcement uses this so a
    // blocked user's own play/seek (which can sneak in during the block race)
    // can NEVER poison what they're forced back to. This is the core fix for
    // "blocked user hit play and stayed desynced / couldn't stop it".
    const remoteTarget = mkTarget();

    const writeTarget = (tg: Target, pos: number, paused: boolean, rate?: number) => {
      if (Number.isFinite(pos)) tg.position = pos;
      tg.paused = paused;
      if (typeof rate === "number" && rate > 0) tg.rate = rate;
      tg.at = Date.now();
      tg.known = true;
    };
    // Local (our own) action → only the shared drift target.
    const setTarget = (pos: number, paused: boolean, rate?: number) =>
      writeTarget(target, pos, paused, rate);
    // Remote (authoritative) event → both targets.
    const setRemoteTarget = (pos: number, paused: boolean, rate?: number) => {
      writeTarget(target, pos, paused, rate);
      writeTarget(remoteTarget, pos, paused, rate);
    };
    // Where a target's playhead should be *now* (position + elapsed if playing).
    const project = (tg: Target): number =>
      tg.paused ? tg.position : tg.position + ((Date.now() - tg.at) / 1000) * tg.rate;
    const projectedTarget = (): number => project(target);

    const withGuard = (fn: () => void) => {
      applying.current = true;
      try {
        fn();
      } catch {}
      // Release after the resulting media events have fired.
      window.setTimeout(() => {
        applying.current = false;
      }, 120);
    };

    // When the host has blocked our playback, revert any local play/pause/seek
    // to the authoritative snapshot WITHOUT ever broadcasting. We must NOT use
    // the 120ms withGuard window: the revert's `currentTime=` fires a `seeked`
    // event asynchronously, which could land after the guard expired and get
    // re-broadcast — that desynced the host ("inversé avec l'hôte"). Instead a
    // dedicated, longer suppression window covers the whole revert, and every
    // handler bails up-front when blocked so nothing ever goes out.
    const enforceBlocked = (showToast = true): boolean => {
      if (!partyRef.current?.amPlaybackBlocked || !video) return false;
      // Use ONLY the remote-authoritative target (never our own local actions,
      // which is what made a blocked user stick on "playing"). Fall back to the
      // server snapshot for the first frames before any remote event has arrived.
      const snap = partyRef.current.snapshot;
      const haveTarget = remoteTarget.known;
      const wantPaused = haveTarget ? remoteTarget.paused : snap ? !!snap.paused : true;
      const wantPos = haveTarget
        ? project(remoteTarget)
        : snap
          ? Number(snap.position)
          : NaN;
      const wantRate = haveTarget ? remoteTarget.rate : snap ? Number(snap.rate) : 1;
      applying.current = true;
      try {
        const v = video!;
        if (Number.isFinite(wantPos) && Math.abs(v.currentTime - wantPos) > SEEK_TOLERANCE) {
          v.currentTime = wantPos;
        }
        if (typeof wantRate === "number" && wantRate > 0 && v.playbackRate !== wantRate) {
          v.playbackRate = wantRate;
        }
        if (wantPaused) v.pause();
        else void v.play()?.catch?.(() => {});
      } catch {}
      // Hold the suppression long enough to swallow the async media events the
      // revert above triggers (seeked/play/pause), so none re-broadcast.
      window.setTimeout(() => {
        applying.current = false;
      }, 500);
      if (showToast) {
        const now = Date.now();
        if (now - blockedToastAtRef.current > 2500) {
          blockedToastAtRef.current = now;
          notify.error(t("party.blockedBanner"));
        }
      }
      return true;
    };
    // Expose to the block-transition effect so it can enforce the instant we
    // become blocked (before the periodic loop's first tick).
    enforceBlockedRef.current = enforceBlocked;

    // Local player → broadcast. Bail when applying a remote action OR when our
    // playback is blocked (enforceBlocked reverts and never lets us broadcast).
    const onPlay = () => {
      if (applying.current || !video) return;
      if (partyRef.current?.amPlaybackBlocked) return void enforceBlocked();
      setTarget(video.currentTime, false, video.playbackRate);
      party.broadcast("play", { position: video.currentTime });
    };
    const onPause = () => {
      if (applying.current || !video) return;
      if (partyRef.current?.amPlaybackBlocked) return void enforceBlocked();
      setTarget(video.currentTime, true, video.playbackRate);
      party.broadcast("pause", { position: video.currentTime });
    };
    const onSeeked = () => {
      if (applying.current || !video) return;
      if (partyRef.current?.amPlaybackBlocked) return void enforceBlocked();
      setTarget(video.currentTime, video.paused, video.playbackRate);
      party.broadcast("seek", { position: video.currentTime });
    };
    const onRate = () => {
      if (applying.current || !video) return;
      if (partyRef.current?.amPlaybackBlocked) return void enforceBlocked();
      setTarget(video.currentTime, video.paused, video.playbackRate);
      party.broadcast("rate", { rate: video.playbackRate, position: video.currentTime });
    };

    // Remote events → drive the player.
    const applyRemote = (e: {
      type: string;
      ts?: number;
      payload?: any;
    }) => {
      if (!video) return;
      const pos = Number(e.payload?.position);
      const player = playerRef.current;

      // Latency compensation: the position in a remote event was sampled when the
      // sender broadcast it (e.ts). By the time we apply it, that much wall-time
      // has passed, so a *playing* peer has advanced. Project the position
      // forward by the transit delay (clamped to 5s to ignore a bad clock) so we
      // land where they ACTUALLY are, not where they were when they clicked.
      const latency =
        typeof e.ts === "number" ? Math.min(5, Math.max(0, (Date.now() - e.ts) / 1000)) : 0;
      const compensate = (p: number, playing: boolean) =>
        playing ? p + latency * remoteTarget.rate : p;

      const seekTo = (t: number) => {
        if (!Number.isFinite(t)) return;
        if (Math.abs(video!.currentTime - t) <= SEEK_TOLERANCE) return;
        video!.currentTime = t;
      };

      switch (e.type) {
        case "snapshot": {
          const s = e.payload?.snapshot;
          if (!s) return;
          const rate = typeof s.rate === "number" ? s.rate : remoteTarget.rate;
          const p = compensate(Number(s.position), !s.paused);
          setRemoteTarget(p, !!s.paused, rate);
          // The host is the source of truth for the room's state — a freshly
          // created room is seeded at position 0 / paused, so driving the host's
          // player from that snapshot yanked them back to the start (and the
          // resulting play()/pause() churn read as "creating a party launches the
          // anime"). Record the target for drift/others, but never force the
          // host's own player from a snapshot.
          // Prefer the authoritative `selfIsHost` flag the party hook computes
          // synchronously from the server response — on the FIRST snapshot after
          // create/join, `partyRef.current.isHost` (React-derived) is still stale
          // `false` because setHostId hasn't re-rendered yet, which let the seeded
          // snapshot drive the host's own player ("creating a party launches the
          // anime"). Fall back to the derived value for wire snapshots that don't
          // carry the flag.
          const selfIsHost =
            typeof e.payload?.selfIsHost === "boolean"
              ? e.payload.selfIsHost
              : partyRef.current?.isHost;
          if (selfIsHost) {
            // The host's own player is authoritative — we never seek/rewind it
            // from the seeded snapshot (that's what rewound an in-progress
            // episode to 0 on create). The room is now seeded at the host's LIVE
            // position (see WatchPartyPanel.create), so the host simply keeps
            // playing from where they were. The ONLY thing we still do is a
            // one-shot pause when the room was seeded at pos-0 AND paused — i.e.
            // the host hadn't actually started watching — so a party created
            // before playback doesn't auto-launch the anime.
            // ...but ONLY when position 0 is a REAL playhead. For iframe embeds
            // (no readable <video>) the room is seeded at 0 as "unknown", not
            // "the start" — pausing there rewound/froze an in-progress iframe on
            // create. `positionKnown === false` marks that case; absent = native
            // = known.
            if (
              !didInitialHostPause &&
              s.paused &&
              Number(s.position) === 0 &&
              s.positionKnown !== false
            ) {
              didInitialHostPause = true;
              withGuard(() => player?.pause?.());
            }
            return;
          }
          withGuard(() => {
            seekTo(p);
            video!.playbackRate = rate;
            // Guest hasn't made their initial gesture yet: align to the live
            // position but stay PAUSED so the big center play button remains and
            // the anime doesn't auto-launch from a &party= link. They join
            // playback (with sound) by clicking it.
            if (s.paused || !partyGestureRef.current) player?.pause?.();
            else player?.play?.()?.catch?.(() => {});
          });
          return;
        }
        case "play": {
          const p = compensate(pos, true);
          setRemoteTarget(p, false);
          withGuard(() => {
            seekTo(p);
            // Same gate as the snapshot above: a host `play` must not auto-start
            // a guest who hasn't clicked to join yet (seek only, stay paused).
            if (partyGestureRef.current) player?.play?.()?.catch?.(() => {});
            else player?.pause?.();
          });
          return;
        }
        case "pause":
          setRemoteTarget(pos, true);
          withGuard(() => {
            seekTo(pos);
            player?.pause?.();
          });
          return;
        case "seek": {
          // A seek lands the playhead somewhere; if the peer is still playing
          // they've drifted past it during transit, so compensate too.
          const p = compensate(pos, !remoteTarget.paused);
          setRemoteTarget(p, remoteTarget.paused);
          withGuard(() => seekTo(p));
          return;
        }
        case "rate":
          withGuard(() => {
            if (typeof e.payload?.rate === "number") {
              video!.playbackRate = e.payload.rate;
              setRemoteTarget(video!.currentTime, remoteTarget.paused, e.payload.rate);
            }
          });
          return;
        // "episode" is handled by the watch page (navigation), not here.
        default:
          return;
      }
    };

    // Snapshot replayed by onRemote for a late subscriber (create/join). If it
    // arrives before the <video> is bound, applyRemote bails on `!video`; we
    // stash it here and re-apply the moment bind() succeeds so the host still
    // gets aligned to the room's paused state.
    let pendingSnapshot: { type: string; ts?: number; payload?: any } | null = null;

    const applyRemoteOrDefer = (e: {
      type: string;
      ts?: number;
      payload?: any;
    }) => {
      if (!video && e.type === "snapshot") {
        pendingSnapshot = e;
        return;
      }
      applyRemote(e);
    };

    const bind = () => {
      const player = playerRef.current;
      el = (player?.el as HTMLElement) || null;
      video = el?.querySelector<HTMLVideoElement>("video") || null;
      if (!video) return false;
      video.addEventListener("play", onPlay);
      video.addEventListener("pause", onPause);
      video.addEventListener("seeked", onSeeked);
      video.addEventListener("ratechange", onRate);
      // Flush a snapshot that landed before the video was ready.
      if (pendingSnapshot) {
        const s = pendingSnapshot;
        pendingSnapshot = null;
        applyRemote(s);
      }
      return true;
    };

    if (!bind()) {
      let tries = 0;
      pollId = window.setInterval(() => {
        if (bind() || ++tries > 40) window.clearInterval(pollId);
      }, 250);
    }

    // Subscribe AFTER bind() so a synchronous snapshot replay (onRemote replays
    // the last snapshot to late subscribers) sees a bound `video`; if the video
    // wasn't ready yet, applyRemoteOrDefer stashes it for the bind() flush above.
    const unsub = party.onRemote(applyRemoteOrDefer);

    // ── Continuous reconciliation ──
    // Event-only sync leaves two holes:
    //  1. A blocked user who hits play at the exact moment they're blocked can
    //     slip through the event race (server 403s the broadcast, but the local
    //     <video> keeps playing) — they end up desynced with no way back.
    //  2. Even unblocked, clients drift slowly (decode timing, a missed event).
    // A 500ms tick closes both: blocked users are hard-snapped to the
    // authoritative target every tick (so they can NEVER stay out of sync), and
    // everyone else gets a gentle nudge when they've drifted past
    // DRIFT_TOLERANCE while playing. 500ms is reactive enough for the block case
    // while staying client-side (zero server Active-CPU cost).
    reconcileId = window.setInterval(() => {
      if (!video) return;
      if (partyRef.current?.amPlaybackBlocked) {
        // Re-assert the target without re-toasting every tick. Note: we do NOT
        // bail on `applying.current` here — a blocked user must be corrected
        // even mid-guard, otherwise a stuck guard could leave them playing.
        enforceBlocked(false);
        return;
      }
      if (applying.current) return;
      if (!target.known || target.paused) return;
      if (video.paused) return; // a local pause is the user's intent — leave it
      const want = projectedTarget();
      if (Number.isFinite(want) && Math.abs(video.currentTime - want) > DRIFT_TOLERANCE) {
        // Snap quietly; the guard suppresses the resulting `seeked` broadcast so
        // this correction never echoes back out as a user seek.
        withGuard(() => {
          video!.currentTime = want;
        });
      }
    }, 500);

    return () => {
      window.clearInterval(pollId);
      window.clearInterval(reconcileId);
      enforceBlockedRef.current = null;
      unsub();
      video?.removeEventListener("play", onPlay);
      video?.removeEventListener("pause", onPause);
      video?.removeEventListener("seeked", onSeeked);
      video?.removeEventListener("ratechange", onRate);
    };
    // Depend only on the STABLE party callbacks (not the whole `party` object,
    // which changes on every chat/presence update) so we don't thrash the
    // play/pause/seek listeners and drop live sync events. Re-bind on a new
    // <video> (stream change) and when joining/leaving a party.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [party?.broadcast, party?.onRemote, party?.applyingRemoteRef, streamData]);

  // ── Block transition: enforce immediately on the rising edge ──
  // The periodic loop above catches a blocked user within 500ms, but the user
  // asked that the correct play/pause state be enforced the *instant* the block
  // lands — both BEFORE and AFTER the lockout UI applies — so a play click made
  // in that exact window can't slip through. When `amPlaybackBlocked` flips to
  // true we fire enforceBlocked right away and a short burst over ~1.2s to cover
  // any media event (seeked/play) that resolves a few frames later.
  useEffect(() => {
    if (!party?.amPlaybackBlocked) return;
    const run = () => enforceBlockedRef.current?.(false);
    run(); // immediate
    // Burst: re-assert a few times to swallow the late async play/seeked events.
    const timers = [80, 250, 600, 1200].map((d) => window.setTimeout(run, d));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [party?.amPlaybackBlocked]);

  // ── Chapters button: find it robustly, then grey + disable when blocked ──
  // We can't rely on a single Vidstack class name (they drift between versions)
  // or an English aria-label (it's localized: "Chapters" / "Chapitres"). So we
  // SCAN every control button and identify the chapters one by ANY identifying
  // text on it or its tooltip — aria-label, title, data-tooltip, or descendant
  // tooltip text — matching chapter/chapitre case-insensitively. The match is
  // re-run via a MutationObserver because Vidstack rebuilds the controls bar
  // (resize / fullscreen), which would otherwise drop our marker. We tag it with
  // `.w2g-chapters-btn`; the CSS greys + disables it under `.w2g-playback-blocked`.
  useEffect(() => {
    const playerEl = playerRef.current?.el as HTMLElement | undefined;
    if (!playerEl) return;

    // True only for the actual button element (has its OWN chapter aria-label /
    // title), not an ancestor that merely CONTAINS the tooltip text — so we dim
    // the button itself, not a big wrapper.
    const isChaptersButton = (el: HTMLElement): boolean => {
      const hay = (
        (el.getAttribute("aria-label") || "") +
        " " +
        (el.getAttribute("title") || "") +
        " " +
        (el.getAttribute("data-tooltip") || "")
      ).toLowerCase();
      return hay.includes("chapter") || hay.includes("chapitre");
    };

    const blocked = () => !!partyRef.current?.amPlaybackBlocked;

    const tagChaptersBtn = () => {
      // Candidate buttons: anything with a label, INCLUDING Vidstack's custom
      // element <media-menu-button> (the chapters button is one of these — it's
      // not a <button>, which is why earlier selectors missed it).
      const candidates = playerEl.querySelectorAll<HTMLElement>(
        "button, [role='button'], [data-media-menu-button], media-menu-button, [aria-label], [title]",
      );
      let found = false;
      candidates.forEach((el) => {
        if (!isChaptersButton(el)) return;
        found = true;
        el.classList.add("w2g-chapters-btn");
        // Dim it inline (independent of CSS cascade / Vidstack's own styles), to
        // visually match the greyed-out play button. Cleared when unblocked.
        if (blocked()) {
          el.style.opacity = "0.5";
          el.style.filter = "grayscale(1)";
          el.style.cursor = "not-allowed";
          el.style.pointerEvents = "none";
        } else {
          el.style.opacity = "";
          el.style.filter = "";
          el.style.cursor = "";
          el.style.pointerEvents = "";
        }
      });
      return found;
    };

    tagChaptersBtn();
    // Re-tag whenever the controls DOM changes (bar rebuild, menu open/close).
    const obs = new MutationObserver(() => tagChaptersBtn());
    obs.observe(playerEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-label", "title"] });
    // Belt-and-suspenders: a few delayed passes for the initial async build.
    const timers = [250, 600, 1500].map((d) => window.setTimeout(tagChaptersBtn, d));
    return () => {
      obs.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
    };
    // Re-run on block toggle too, so the inline dim is applied/cleared (a React
    // state change doesn't trip the MutationObserver).
  }, [streamData, party?.amPlaybackBlocked]);

  // Close the chapters menu the instant we become blocked (covers a menu left
  // open from before the block). Robust close: find any OPEN menu whose button
  // or content mentions chapters, and dispatch Escape (not a click — the capture
  // veto would swallow that). Several targets cover where the listener lives.
  useEffect(() => {
    if (!party?.amPlaybackBlocked) return;
    const playerEl = playerRef.current?.el as HTMLElement | undefined;
    if (!playerEl) return;

    const esc = (t: EventTarget) =>
      t.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));

    const closeChapters = () => {
      // The tagged chapters button, if expanded → close its menu.
      const btn = playerEl.querySelector<HTMLElement>(".w2g-chapters-btn[aria-expanded='true']");
      // Any visibly-open menu (chapters popups can portal anywhere).
      const openMenus = document.querySelectorAll<HTMLElement>(
        "[role='menu'][aria-hidden='false'], .vds-menu-items[aria-hidden='false']",
      );
      if (btn) {
        esc(btn);
        // Some Vidstack builds expose imperative close on the menu element.
        const menuEl = btn.closest<any>("media-menu") || (btn as any);
        try { menuEl?.close?.(); } catch {}
        setTimeout(() => btn.blur(), 0);
      }
      openMenus.forEach(esc);
      esc(document);
      // Outside-pointer close: Vidstack dismisses an open menu on a pointerdown
      // outside it. Our veto only blocks chapters targets, so a player-root
      // pointerdown passes through and triggers the dismiss.
      playerEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    };

    // Run now and a couple of follow-ups (the menu may finish opening a frame
    // after the block lands).
    closeChapters();
    const timers = [60, 200].map((d) => window.setTimeout(closeChapters, d));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [party?.amPlaybackBlocked]);

  // ── Blocked: veto playback-control clicks at capture phase ──
  // The CSS lockout (`.w2g-playback-blocked`) dims + disables the seek bar / play
  // button / chapters affordance, but a couple of things slip through it: the
  // chapters MENU popup can portal outside the player root (so the class doesn't
  // reach it), and class names can drift between Vidstack versions. Catching the
  // event in the CAPTURE phase — before Vidstack's own handlers run — is the
  // robust fix: a blocked user simply can't open the chapters menu, scrub, or
  // toggle play through the UI. (Keyboard is already handled via `keyDisabled`,
  // and the <video> guard reverts anything that still gets through.)
  useEffect(() => {
    // An element is a "playback control" if it (or an ancestor) is the seek bar,
    // the play button, or the chapters menu button / chapter title. Matched by
    // several stable selectors so a class rename doesn't silently re-open a hole.
    const isBlockedTarget = (el: HTMLElement | null): boolean => {
      if (!el) return false;
      return !!el.closest(
        [
          ".vds-time-slider",
          "[data-media-time-slider]",
          ".vds-play-button",
          "[data-media-play-button]",
          ".vds-chapter-title",
          // Our runtime-tagged chapters button — the reliable signal (covers any
          // language / Vidstack class drift). The tagging effect above sets it.
          ".w2g-chapters-btn",
        ].join(","),
      );
    };

    // Tag-agnostic fallback: walk UP from the target and match ANY ancestor
    // whose aria-label / title mentions chapters — regardless of element type.
    // Vidstack's chapters button is a custom <media-menu-button> element (no
    // role=button, no data-media-menu-button), so a `closest("button,...")`
    // missed it entirely — that's why the menu still opened. Walking ancestors
    // by attribute catches it whatever the tag is.
    const looksLikeChaptersBtn = (el: HTMLElement | null): boolean => {
      let node: HTMLElement | null = el;
      for (let i = 0; node && i < 8; i++) {
        const hay = (
          (node.getAttribute?.("aria-label") || "") +
          " " +
          (node.getAttribute?.("title") || "")
        ).toLowerCase();
        if (hay.includes("chapter") || hay.includes("chapitre")) return true;
        node = node.parentElement;
      }
      return false;
    };

    // The chapters menu popup may portal outside the player root, so we also
    // listen on document (capture) and veto clicks anywhere inside an open
    // chapters menu container (its items jump the playhead = a disguised seek).
    const isChapterListItem = (el: HTMLElement | null): boolean => {
      if (!el) return false;
      return !!el.closest(
        ".vds-chapters-menu-items, .vds-chapters-radio-group, [data-media-chapters-radio-group], [role='menu'][aria-label*='hapter'], [role='menu'][aria-label*='hapitre']",
      );
    };

    const veto = (e: Event) => {
      if (!partyRef.current?.amPlaybackBlocked) return;
      const target = e.target as HTMLElement | null;
      if (isBlockedTarget(target) || looksLikeChaptersBtn(target) || isChapterListItem(target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const now = Date.now();
        if (now - blockedToastAtRef.current > 2500) {
          blockedToastAtRef.current = now;
          notify.error(t("party.blockedBanner"));
        }
      }
    };

    // Capture phase, on document, across the events Vidstack acts on
    // (pointerdown opens menus on some builds; click on others). Document-level
    // covers the player AND any menu popup portaled to <body>; it works even
    // before the player element exists and reads the live block flag from
    // partyRef, so nothing slips through during stream load.
    // Cover pointerup too: Vidstack opens menus on different events across
    // builds/devices (touch fires pointerup; mouse may use click). Vetoing all
    // three in capture guarantees the menu never opens for a blocked user.
    const opts = { capture: true } as AddEventListenerOptions;
    const types = ["pointerdown", "pointerup", "click"] as const;
    for (const type of types) {
      document.addEventListener(type, veto, opts);
    }
    return () => {
      for (const type of types) {
        document.removeEventListener(type, veto, opts);
      }
    };
    // Bound once; reads the live block flag + translation via refs/closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Autoplay ──
  // Goal: the video must ALWAYS start on its own, and with sound whenever the
  // browser permits. Browsers only allow UNMUTED autoplay when the origin's
  // Media Engagement Index is high (built up after a few sessions of watching
  // with sound) or right after a user gesture — no client code can force it.
  // So:
  //   1. Try UNMUTED play() first. High-MEI users get instant sound.
  //   2. If blocked (NotAllowedError), fall back to MUTED play() — that's always
  //      allowed, so the episode still auto-starts (never a dead paused player).
  //   3. Having started muted, UNMUTE on the very first user interaction anywhere
  //      (pointer / key / touch) — the gesture grants activation, so unmuting is
  //      permitted and won't trip Chrome's "unmute → pause" mitigation.
  // An intentional saved mute / "default muted" pref keeps it muted throughout.
  //
  // The player element is resolved LIVE on every call, never captured once: when
  // the user switches server/source/episode, streamData changes and Vidstack
  // re-mounts its element. An element captured at effect-setup time would be the
  // old detached node (or null if the ref hadn't re-attached yet), so autoplay
  // silently died on the 2nd+ video. The attach-retry poll below covers the case
  // where this effect runs before Vidstack has re-attached its element.
  useEffect(() => {
    if (!autoplay) return;
    // Iframe/embed sources render an <iframe> instead of a <video> (see the
    // early return in the render below). There is no media element we can drive
    // — autoplay is entirely up to the cross-origin embed and its `allow` attr —
    // so don't spin a poll that can never find a <video>. Mirror the SAME
    // condition the render uses to decide iframe-vs-video: a vidmoly
    // clientExtract source becomes a real <video> once extraction succeeds, so
    // it must NOT be treated as a pure iframe here.
    const wantsClientExtractAP =
      !!streamData?.clientExtract && clientStatus !== "failed";
    const isIframeSource = !wantsClientExtractAP && !!streamData?.iframe;
    if (isIframeSource) return;

    let cancelled = false;
    let started = false; // playback has begun (muted or unmuted) — stop retrying
    let unmutePending = false; // started muted, still owe the user sound
    let inFlight = false; // a play() attempt is awaiting — don't overlap
    let boundVideo: HTMLVideoElement | null = null; // element our events sit on

    // ── Never start an episode behind the user's back ──
    // Autoplay means "start when I get here", not "start while I'm reading
    // something else". Opening episodes in background tabs (middle-click from a
    // season list) or alt-tabbing away during the ~10s a source takes to resolve
    // both used to end with an episode playing — and burning progress — in a tab
    // the user wasn't looking at. Chrome mutes background media instead of
    // blocking it, so the browser will NOT stop this for us.
    //
    // Both conditions, not just `hidden`: a visible tab in an unfocused window
    // is still not somewhere the user is watching, and that's the case a
    // second-monitor layout hits constantly.
    const pageActive = () => !document.hidden && document.hasFocus();

    const getPlayerEl = () =>
      (playerRef.current?.el as HTMLElement | undefined) || undefined;
    const getVideo = () =>
      getPlayerEl()?.querySelector<HTMLVideoElement>("video") || null;

    const keepMuted = () => {
      try {
        return (
          localStorage.getItem("aniscroll:muted") === "1" ||
          getPlayerPrefs().defaultMuted
        );
      } catch {
        return false;
      }
    };

    const tryPlay = async () => {
      if (cancelled || started || inFlight) return;
      // In a Watch-party, playback state is AUTHORITATIVE from the room, not the
      // local autoplay pref. A freshly created room is seeded paused/pos 0, so
      // the host must NOT auto-start (that read as "creating a party launches
      // the anime"); a guest joining a playing room is started by the remote
      // `play`/`snapshot` sync instead. So skip local autoplay entirely while in
      // a party — the sync engine (applyRemote) owns play/pause here.
      if (partyRef.current) return;
      // Nothing is latched here: `started` stays false, so coming back to the
      // tab resumes the normal path instead of needing its own start logic.
      if (!pageActive()) return;
      const video = getVideo();
      if (!video) return;
      // Consider playback truly started ONLY if the element is unpaused AND
      // actually advancing. A play() that's still in flight on a not-yet-ready
      // element (readyState 0) also reports paused=false for a moment — marking
      // `started` there was the Sibnet bug: the effect re-ran mid-load, saw
      // paused=false, latched started=true, then the original play() aborted and
      // nothing ever retried. Require readyState >= 2 (has current frame) so a
      // pending/aborting load can't fake "already playing".
      if (!video.paused && video.readyState >= 2) {
        started = true;
        return;
      }
      if (video.ended) return;
      // The `currentTime > 1` guard exists to avoid hijacking a video the user
      // is ALREADY WATCHING (re-buffer events, near-end resets — the "jump to
      // start" bug). But it must NOT block the legitimate case where the user
      // just enabled autoplay on a PAUSED video sitting past 1s: there we DO
      // want to start it. So only skip on ct>1 when the video is actually
      // playing (or mid-load) — a paused video past 1s is a start request.
      if (video.currentTime > 1 && !video.paused) return;

      const wantMuted = keepMuted();
      video.setAttribute("playsinline", "");
      inFlight = true;

      // CRITICAL ordering: start MUTED first, then opportunistically unmute.
      //
      // The naive "unmuted first, catch NotAllowedError, fall back to muted"
      // does NOT work reliably: when the page has no user activation, Chrome's
      // "unmuting mitigation" doesn't reject play() — it lets play() RESOLVE and
      // then silently PAUSES the element ("Unmuting failed and the element was
      // paused because the user didn't interact with the document before").
      // Because play() resolved, our catch never fires, so we'd think we were
      // playing while the video sat paused. That's exactly the Sibnet-fallback
      // "autoplay didn't start on its own" bug.
      //
      // Muted play() is ALWAYS allowed and never triggers the mitigation, so we
      // do that first — playback is guaranteed. Then, if the user didn't ask for
      // muted, we TRY to unmute in place; if that trips the mitigation and pauses
      // us, we revert to muted, resume, and defer sound to the first gesture.
      try {
        video.muted = true;
        await video.play();
      } catch (err: any) {
        // Muted play rejected. AbortError = "play() interrupted by a new load"
        // (hls.js swapped the source, e.g. the Sibnet→fallback path). This is
        // transient: DON'T latch anything — just let the poll's next tick and
        // the canplay/loadstart events retry against the new source. `started`
        // stays false, `inFlight` clears, so a retry is guaranteed.
        inFlight = false;
        return;
      }
      if (cancelled) {
        inFlight = false;
        return;
      }
      // A muted play() that resolved but left us paused (rare fallback state) is
      // NOT a real start — clear inFlight and let the poll retry.
      if (video.paused) {
        inFlight = false;
        return;
      }
      started = true;

      if (wantMuted) {
        // User wants muted — done, nothing owed.
        inFlight = false;
        return;
      }

      // Opportunistically go for sound. On an MEI-promoted origin this sticks;
      // on a cold origin Chrome pauses us, so detect that and recover.
      try {
        video.muted = false;
        // Chrome applies the "unmuting mitigation" (pause) ASYNCHRONOUSLY, not
        // synchronously after setting .muted — so give it a couple of frames to
        // land before checking whether we got paused.
        await new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        );
        if (cancelled) {
          inFlight = false;
          return;
        }
        // If unmuting paused us (the mitigation), a muted resume + deferred
        // unmute-on-gesture is the correct recovery.
        if (video.paused) {
          video.muted = true;
          await video.play().catch(() => {});
          unmutePending = true; // owe the user sound on first interaction
        }
      } catch {
        // Anything unexpected: stay muted-but-playing, unmute on first gesture.
        try {
          video.muted = true;
        } catch {}
        unmutePending = true;
      } finally {
        inFlight = false;
      }
    };

    // Unmute on the first genuine user gesture anywhere on the page. Passive +
    // capture so we never interfere with the click's own handling (Vidstack's
    // play toggle still runs); we only flip mute. Reads the player element live
    // so a source switch mid-wait can't leave us pointing at a detached node.
    const unmuteOnGesture = () => {
      if (cancelled || !unmutePending) return;
      unmutePending = false;
      const video = getVideo();
      try {
        if (video) video.muted = false;
      } catch {}
      teardownGestures();
    };
    const GESTURES = ["pointerdown", "keydown", "touchstart"] as const;
    const setupGestures = () => {
      for (const e of GESTURES)
        window.addEventListener(e, unmuteOnGesture, { capture: true, passive: true });
    };
    const teardownGestures = () => {
      for (const e of GESTURES)
        window.removeEventListener(e, unmuteOnGesture, { capture: true } as any);
    };
    setupGestures();

    const onReady = () => tryPlay();

    // A single self-healing poll drives everything until playback starts. It
    // must NOT stop at "the player container exists" — Vidstack mounts its
    // container first and swaps in the real <video> a beat later, and on a
    // server switch it replaces the <video> node entirely. So each tick:
    //   • (re)binds our ready-events to whatever the CURRENT <video> is, and
    //   • calls tryPlay().
    // This closes the race that killed autoplay on the 2nd+ source: if the
    // <video> was recreated, or the can-play/loadstart events fired before we
    // were listening, the poll still gets us there. It self-terminates the
    // moment playback begins, and is bounded (~10s) so it can't run forever on
    // a source that simply never yields a video.
    const bindEvents = (video: HTMLVideoElement) => {
      if (video === boundVideo) return;
      if (boundVideo) {
        boundVideo.removeEventListener("canplay", onReady);
        boundVideo.removeEventListener("loadeddata", onReady);
        boundVideo.removeEventListener("loadstart", onReady);
      }
      boundVideo = video;
      video.addEventListener("canplay", onReady);
      video.addEventListener("loadeddata", onReady);
      video.addEventListener("loadstart", onReady);
    };

    let ticks = 0;
    let pollId = 0;
    const tick = () => {
      if (cancelled || started) {
        window.clearInterval(pollId);
        return;
      }
      const video = getVideo();
      if (video) bindEvents(video);
      void tryPlay();
      // ~10s ceiling (100 ticks @ 100ms). By then either playback started, the
      // source genuinely can't autoplay, or the user has taken over.
      if (++ticks > 100) window.clearInterval(pollId);
    };
    const startPoll = () => {
      window.clearInterval(pollId);
      ticks = 0;
      pollId = window.setInterval(tick, 100);
      tick(); // run once immediately, don't wait 100ms
    };
    startPoll();

    // Coming back to the tab restarts the poll from zero rather than just
    // calling tryPlay() once: the 10s ceiling has almost certainly expired
    // while we were away, and the <video> may have been swapped since (a
    // source fallback keeps running in a hidden tab). One shot would land on
    // a detached node and stay paused for good.
    const onPageActive = () => {
      if (cancelled || started || !pageActive()) return;
      startPoll();
    };
    document.addEventListener("visibilitychange", onPageActive);
    window.addEventListener("focus", onPageActive);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      document.removeEventListener("visibilitychange", onPageActive);
      window.removeEventListener("focus", onPageActive);
      teardownGestures();
      if (boundVideo) {
        boundVideo.removeEventListener("canplay", onReady);
        boundVideo.removeEventListener("loadeddata", onReady);
        boundVideo.removeEventListener("loadstart", onReady);
      }
    };
  }, [autoplay, streamData, clientStatus]);

  // ── Chromecast (Chrome / Edge / Opera) ──
  // Lazy-load the Cast SDK once, then expose the button as soon as the
  // framework is ready (matches YouTube/Netflix behavior — button visible
  // even without a receiver on the network; clicking it triggers Chrome's
  // device picker which handles the "no devices" case natively).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as any;

    let cleanup: (() => void) | null = null;
    let pollCancelled = false;

    const init = () => {
      try {
        const ctx = w.cast?.framework?.CastContext?.getInstance?.();
        if (!ctx) return false;
        ctx.setOptions({
          receiverApplicationId: w.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
          autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
        });
        // SDK is ready → show the button regardless of current device state.
        setCastAvailable(true);
        const onState = (e: any) => {
          setCastConnected(e.value === w.cast.framework.CastState.CONNECTED);
        };
        ctx.addEventListener(
          w.cast.framework.CastContextEventType.CAST_STATE_CHANGED,
          onState
        );
        setCastConnected(ctx.getCastState() === w.cast.framework.CastState.CONNECTED);
        cleanup = () =>
          ctx.removeEventListener(
            w.cast.framework.CastContextEventType.CAST_STATE_CHANGED,
            onState
          );
        return true;
      } catch {
        return false;
      }
    };

    // Try immediately — SDK might already be loaded from a prior page.
    if (init()) return () => cleanup?.();

    // Subscribe to the SDK's ready callback. We chain (don't overwrite) any
    // existing handler so multiple players on the same page coexist.
    const prev = w.__onGCastApiAvailable;
    w.__onGCastApiAvailable = (isAvailable: boolean) => {
      if (typeof prev === "function") prev(isAvailable);
      if (isAvailable) init();
    };

    // Inject the SDK if no other player has already done so.
    if (!document.querySelector('script[src*="cast_sender.js"]')) {
      const s = document.createElement("script");
      s.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
      s.async = true;
      document.head.appendChild(s);
    }

    // Some browsers (Edge, hardened Chrome) don't fire __onGCastApiAvailable
    // even after the script loads. Poll for window.cast.framework as a backup.
    const poll = () => {
      if (pollCancelled) return;
      if (init()) return;
      setTimeout(poll, 500);
    };
    setTimeout(poll, 500);

    return () => {
      pollCancelled = true;
      if (cleanup) cleanup();
    };
  }, []);

  const requestCast = () => {
    const w = window as any;
    try {
      const ctx = w.cast?.framework?.CastContext?.getInstance?.();
      if (!ctx) return;
      ctx.requestSession().catch(() => {});
    } catch {}
  };

  // ── Picture-in-Picture (native browser PiP) ──────────────────────
  // Pops the actual <video> out into the browser's floating window, which
  // survives navigating the site / switching tabs. Only available on direct
  // streams (a real <video> element) and browsers that support the API — iframe
  // servers have no element we can reach, so the button hides for those.
  const pipSupported =
    typeof document !== "undefined" &&
    (document as any).pictureInPictureEnabled === true;
  const togglePip = () => {
    try {
      const doc = document as any;
      if (doc.pictureInPictureElement) {
        doc.exitPictureInPicture?.();
        return;
      }
      const video = playerRef.current?.el?.querySelector(
        "video",
      ) as HTMLVideoElement | null;
      if (video && typeof video.requestPictureInPicture === "function") {
        video.requestPictureInPicture().catch(() => {});
      }
    } catch {
      /* PiP rejected (no user gesture / unsupported) — harmless */
    }
  };

  // Browser-extraction path: suppress the iframe fallback until extraction
  // settles, so the player doesn't briefly mount vidmoly's own embed before
  // the m3u8 URL is ready. `idle` covers the first render before our effect
  // has fired; `pending` while it's fetching; `ok` once we have the URL.
  // Only `failed` falls through to the iframe.
  const wantsClientExtract =
    !!streamData?.clientExtract && clientStatus !== "failed";

  const bestStream = wantsClientExtract
    ? clientStatus === "ok"
      ? clientStream
      : null
    : streamData?.streams?.[0] || streamData?.sources?.[0] || null;
  /* LE REPLI VIDMOLY S'OUVRE SUR voembed.net, PLUS SUR vidmoly.* (26/10/2026).
     vidmoly.to redirige vers une arnaque au sondage (cf. finalizeAnimeSamaIframe,
     pages/api/v2/source) : les antivirus classent la marque entière comme
     indésirable, et ESET remplaçait le lecteur par sa page de blocage. Les liens
     de voir-anime arrivaient ici en vidmoly.to, sans la réécriture d'anime-sama.
     voembed.net est la marque blanche du même service — même page, même slug
     (mesuré le 08/08/2026, cf. lib/clientVidmoly.js) — sur un autre réseau,
     absent de ces listes. ansembed.net garde son hôte (slugs non partagés). */
  const iframeRaw = wantsClientExtract ? null : streamData?.iframe || null;
  const iframeSrc = iframeRaw
    ? iframeRaw.replace(/^(https?:\/\/)(?:www\.)?vidmoly\.(?:to|biz|net)\//i, "$1voembed.net/")
    : null;

  /* Extraction en cours, ou source pas encore posee : la premiere image si la
     fiche l'a preparee, sinon le texte. */
  if (image && !streamData?.error && (wantsClientExtract ? clientStatus !== "ok" : !streamData)) {
    return <AttenteImage image={image} />;
  }

  if (wantsClientExtract && clientStatus !== "ok") {
    return (
      <div className="flex-center aspect-video w-full h-full bg-black text-white/40 font-karla">
        {t("player.loading")}
      </div>
    );
  }

  if (streamData?.error || (!bestStream && !iframeSrc)) {
    return (
      <div className="flex-center aspect-video w-full h-full bg-black text-white/50 font-karla">
        Source unavailable
      </div>
    );
  }

  // ── Iframe embeds ──
  if (iframeSrc) {
    // Vidmoly is anti-embed for non-whitelisted domains. Sending no referer
    // sometimes bypasses the check; sandbox grants the JS-redirect chain
    // permissions to actually load the player.
    // …including the white-label domains of the same backend (ansembed for
    // anime-sama, voembed for voir-anime's myTV panel) — they embed-gate the
    // same way, so they need the same no-referrer treatment.
    // Cinquieme copie de cette regex avant le 20/09/2026 : elle vit desormais
    // dans lib/player/vidmolyDomains.js, derivee de la liste des domaines.
    const isVidmoly = VIDMOLY_HOST_RE.test(iframeSrc);
    return (
      <div
        className={`relative h-full w-full${
          isFullscreen ? " aniscroll-player-fs" : ""
        }`}
      >
        {/* No ambient glow behind iframe embeds — the poster-based gradient was
            distracting and added nothing for an embed we can't sample frames
            from. (Removed per request.) */}
        <IframeEmbed
          src={iframeSrc}
          serverId={serverId}
          onError={onError}
          referrerPolicy={isVidmoly ? "no-referrer" : "origin"}
          /* Megaplay seul s'en sert (les autres iframes n'ont pas de pont) :
             reprise de lecture, progression enregistree, saut d'OP/ED. Passe
             inconditionnellement — c'est `estMegaplay` qui decide, pour qu'un
             futur hote dote du meme pont n'ait rien a rebrancher ici. */
          aniListId={aniListId}
          episodeNumber={episodeNumber}
          segments={skipTimes}
          autoSaut={playerPrefs.autoSkipIntro || playerPrefs.autoSkipOutro}
          surFin={() =>
            aniListId != null && episodeNumber != null && hasWatchedMinute(aniListId, episodeNumber)
              ? onEpisodeCompleteRef.current?.({ aniListId, episodeNumber })
              : undefined
          }
        />
        {/* No explicit exit-fullscreen cross: re-tapping the fullscreen
            button toggles pseudo-fullscreen off. */}
      </div>
    );
  }

  // If the extractor pre-wrapped the URL through an external proxy (vidmoly →
  // anime-proxy), use it as-is. Otherwise wrap through our local proxy.
  const nativeM = bestStream!.native && peutLireHlsNatif() ? bestStream!.native : null;
  const nativeLang = nativeM
    ? nativeAudio?.for === bestStream!.url
      ? nativeAudio.language
      : audioDeDepart(nativeM, bestStream!.audioLang)
    : null;
  /* Safari / iOS : le master d'origine (un blob: y est refuse), langue choisie
     par `audioTracks` ; Chrome : le master remonte a une piste, en blob:. */
  const natifParPistes = !!nativeM && pistesNatives();
  const src = nativeM
    ? natifParPistes
      ? bestStream!.url
      : blobMaster(nativeM, nativeLang)
    : bestStream!.directUrl
    ? bestStream!.url
    : proxied(bestStream!.url, bestStream!.referer || streamData?.referer);
  // Record whether the current source plays straight from the host CDN so
  // onProviderSetup (which runs after this render and can't see bestStream in
  // scope) knows to strip the Referer on the underlying <video>. Only direct
  // streams need it — proxied ones carry their Referer via the Worker query.
  directPlaybackRef.current = bestStream!.directUrl === true;
  bwKeyRef.current = bandwidthKey(bestStream!.url, directPlaybackRef.current);
  audioLangRef.current = bestStream!.audioLang || null;
  subtitlePrefRef.current = bestStream!.subtitlePref || null;
  const isM3U8 =
    bestStream!.isM3U8 === true ||
    (bestStream!.isM3U8 !== false && bestStream!.url.includes(".m3u8"));
  m3u8Ref.current = isM3U8;

  // CRITICAL: memoize the src object handed to <MediaPlayer>. Passing an inline
  // object literal `src={{ src, type }}` minted a NEW identity on EVERY render,
  // and Vidstack treats a new `src` object as a source change — it fires
  // `provider-change`, DESTROYS the hls.js instance and reloads from currentTime
  // 0. Our MutationObserver calls setState (host attach flags) whenever Vidstack
  // rebuilds its controls bar, which it does on a benign `durationchange` near
  // the end. That re-render + fresh src object = the "video resets to the start"
  // bug (confirmed by the JUMP-TO-0 trace: provider-change → load → hlsDestroying
  // → emptied → ct 0). A stable src identity stops the reload entirely.
  const srcKey = `${src}|${isM3U8 ? 1 : 0}`;
  if (!srcMemoRef.current || srcMemoRef.current.key !== srcKey) {
    srcMemoRef.current = {
      key: srcKey,
      value: {
        src,
        type: isM3U8 ? "application/vnd.apple.mpegurl" : "video/mp4",
      },
    };
  }
  const playerSrc = srcMemoRef.current.value;
  if (repriseRef.current === undefined) {
    const depart = cibleDepart(serverId, aniListId, episodeNumber).at;
    const g =
      nativeM && !natifParPistes && imageCle
        ? prendsVideo(imageCle, depart, masterUnePiste(nativeM, nativeLang))
        : null;
    repriseRef.current = g;
    repriseSrcRef.current = srcKey;
    if (g) {
      prete(g.video, () => {
        repriseRef.current = null;
        g.video.removeAttribute("src");
        g.video.load();
      });
    }
  }

  // Download URL — same-origin endpoint that streams the actual video.
  // For HLS, we use /api/v2/download-stream which fetches m3u8 + concatenates
  // every segment into one .ts file (browser saves it as a single playable
  // video, not a useless playlist file). For MP4, /api/v2/download streams
  // the file directly.
  const safeName = downloadName.replace(/[^\w.-]/g, "_") || "anime";
  const refererParam = bestStream!.referer || streamData?.referer;
  // The stream URL is the raw CDN URL now (the anime-proxy that used to wrap
  // some of these was retired), so it's used as-is for the download.
  const innerUrl = bestStream!.url;
  // Output extension:
  //   - MP4 streams download as .mp4 directly (single binary file)
  //   - HLS streams download as .m3u8 playlists (no server-side concat —
  //     keeps every byte of segment data off Vercel; user opens the file
  //     in VLC / mpv / yt-dlp / ffmpeg which then pulls segments directly
  //     from Cloudflare). See worker/src/index.js for the download mode.
  const ext = isM3U8 ? "m3u8" : "mp4";
  // Download endpoint: when NEXT_PUBLIC_PROXY_BASE is configured we route
  // downloads through the Cloudflare Worker (unmetered bandwidth, free).
  // Otherwise we fall back to the in-tree Vercel endpoints — these still
  // work but eat Fast Origin Transfer like before.
  const proxyConfigured = PROXY_BASE !== "/api/v2/proxy/m3u8";
  // A merged split episode is already a local blob playlist whose segment URIs
  // are absolute CDN URLs, so the blob IS the download: handing it to the
  // Worker instead would ask it to fetch a blob: URL that only exists in this
  // tab. Opened in VLC/mpv/ffmpeg it plays the whole episode, both parts.
  const downloadUrl = bestStream!.localFile
    ? innerUrl
    : proxyConfigured
    ? `${PROXY_BASE}?url=${encodeURIComponent(innerUrl)}` +
      `&dl=1&filename=${encodeURIComponent(safeName + "." + ext)}` +
      (refererParam ? `&referer=${encodeURIComponent(refererParam)}` : "")
    : isM3U8
      ? `/api/v2/download-stream?url=${encodeURIComponent(innerUrl)}` +
        `&filename=${encodeURIComponent(safeName + ".ts")}` +
        (refererParam ? `&referer=${encodeURIComponent(refererParam)}` : "")
      : `/api/v2/download?url=${encodeURIComponent(innerUrl)}` +
        `&filename=${encodeURIComponent(safeName + ".mp4")}` +
        (refererParam ? `&referer=${encodeURIComponent(refererParam)}` : "");

  // Identity-stable for the same reason as playerSrc: a fresh array each render
  // makes the <Track> children reconcile, and Vidstack tears down / re-adds text
  // tracks (the `set mode`/`add` + subtitle-blob ERR_FILE_NOT_FOUND seen in the
  // trace). Keyed by the subtitle source list so it only rebuilds when the
  // stream's subtitles actually change.
  const subsKey = JSON.stringify(
    (streamData?.subtitles || []).map((s) => [s.file || s.url, s.label, s.language, s.kind, s.default, s.type]),
  );
  if (!subsMemoRef.current || subsMemoRef.current.key !== subsKey) {
    subsMemoRef.current = {
      key: subsKey,
      value: (streamData?.subtitles || [])
        .map((s) => {
          const url = s.file || s.url;
          if (!url) return null;
          return {
            // A direct source's subtitles go straight to the CDN too. Routing
            // them through the Worker isn't merely a wasted hop: it refuses
            // hosts outside its allowlist (410), so proxying frembed's
            // CORS-open .vtt would turn a working track into a dead one.
            src: bestStream!.directUrl
              ? url
              : proxied(url, bestStream!.referer || streamData?.referer),
            label: s.label || s.language || "Subtitle",
            language: s.language || "en",
            kind: (s.kind as any) || "subtitles",
            default: s.default,
            type: s.type,
          };
        })
        .filter(Boolean),
    };
  }
  const subtitleTracks = subsMemoRef.current.value as Array<{
    src: string;
    label: string;
    language: string;
    kind: any;
    default?: boolean;
    type?: Subtitle["type"];
  }>;

  // Subtitle mode of the CURRENT server, derived from its definition:
  //   - "soft" (Megaplay, lang "multi"): separate subtitle tracks → togglable.
  //   - "none" (VF dubs, lang "vf"): dubbed audio, NO subtitles at all.
  //   - "hard" (VOSTFR, lang "vo"): subtitles are BURNED into the video and
  //     cannot be turned off.
  // Used to (a) still show the Subs button on hard/none servers and (b) explain,
  // via a fullscreen-safe notice, why toggling subs does nothing there.
  //
  // The `lang` shorthand held only while VO meant "anime-sama-style burned-in
  // subs". Frembed broke that: it is a `vo` server whose subtitles are real,
  // selectable tracks, and the shorthand declared them hard-burned — so the
  // button explained there was nothing to toggle while two perfectly good
  // tracks sat unused. Actual tracks now decide; `lang` only answers for a
  // source that shipped none, exactly as before.
  const serverLang = serverId ? getServer(serverId)?.lang : "multi";
  const subMode: "soft" | "hard" | "none" = subtitleTracks.length
    ? "soft"
    : serverLang === "vf"
    ? "none"
    : serverLang === "vo"
    ? "hard"
    : "soft";

  // The subtitles button/shortcut: on a soft-sub server open the track menu;
  // on a hard-sub or dub server there's nothing to toggle, so explain why with a
  // fullscreen-safe notice instead of silently doing nothing.
  const openSubtitles = () => {
    if (subMode === "hard") {
      showSubNotice(t("player.subsHardBurned"));
      return;
    }
    if (subMode === "none" || subtitleTracks.length === 0) {
      showSubNotice(t("player.subsNoneDub"));
      return;
    }
    setSubMenuOpen((v) => !v);
  };

  // ── Configurable keyboard shortcuts ───────────────────────────────────────
  // A single data-driven dispatcher: each ShortcutAction maps to a small
  // imperative op on the live <video> / player / hls instance. The keydown
  // listener (below) looks up the pressed combo in the user's bindings and runs
  // the matching action. Kept in refs where needed so the listener stays stable.
  const getVideo = () =>
    (playerRef.current?.el as HTMLElement | undefined)?.querySelector<HTMLVideoElement>(
      "video",
    ) || null;

  // Skip to the end of the active op/ed segment, mirroring SkipOverlay's Skip
  // button. `skipTimes` is populated by SkipOverlay via the watch context.
  const skipSegment = (type: "op" | "ed") => {
    const video = getVideo();
    if (!video) return;
    const skips: Array<{ start: number; end: number; type: string }> =
      (watchCtx as any)?.skipTimes || [];
    const seg = skips.find(
      (s) => s.type === type && video.currentTime >= s.start - 1 && video.currentTime < s.end,
    );
    // If we're not inside it yet, fall back to the first segment of that type.
    const target = seg || skips.find((s) => s.type === type);
    if (target) video.currentTime = target.end;
  };

  const runAction = (action: ShortcutAction) => {
    const player = playerRef.current;
    const video = getVideo();
    switch (action) {
      case "playPause": {
        if (!video) return;
        if (video.paused) player?.play?.();
        else player?.pause?.();
        break;
      }
      // Both go through navigateToEpisode, which raises the loading host over
      // the fullscreen player (see lib/player/episodeTransition.ts).
      case "prevEpisode":
        navigateToEpisode(router, prevEpisodeHref, isFullscreenRef.current);
        break;
      case "nextEpisode":
        navigateToEpisode(router, nextEpisodeHref, isFullscreenRef.current);
        break;
      case "mute":
        if (video) video.muted = !video.muted;
        break;
      /* Le pas vient des reglages (1 a 30 s, 5 par defaut). Lu ici et non
         capture dans une dependance : ce gestionnaire est installe une fois
         pour toutes, et le relire a chaque pression coute une lecture d'objet
         deja en memoire — bien moins qu'un reinstallation du handler a chaque
         changement de reglage. */
      case "seekBackward":
        if (video) video.currentTime = Math.max(0, video.currentTime - pasDeSautRef.current);
        break;
      case "seekForward":
        if (video)
          video.currentTime = Math.min(
            video.duration || Infinity,
            video.currentTime + pasDeSautRef.current,
          );
        break;
      case "frameBackward":
        if (video) {
          video.pause();
          video.currentTime = Math.max(0, video.currentTime - 1 / 24);
        }
        break;
      case "frameForward":
        if (video) {
          video.pause();
          video.currentTime = video.currentTime + 1 / 24;
        }
        break;
      case "restart":
        if (video) video.currentTime = 0;
        break;
      case "volumeUp":
        if (video) {
          video.muted = false;
          video.volume = Math.min(1, +(video.volume + 0.1).toFixed(2));
        }
        break;
      case "volumeDown":
        if (video) video.volume = Math.max(0, +(video.volume - 0.1).toFixed(2));
        break;
      case "rateDown":
        if (video) {
          const r = Math.max(0.25, +(video.playbackRate - 0.25).toFixed(2));
          video.playbackRate = r; // immediate
          onRateChange(r, { request: true }); // persist + keep Vidstack in sync
        }
        break;
      case "rateUp":
        if (video) {
          const r = Math.min(2, +(video.playbackRate + 0.25).toFixed(2));
          video.playbackRate = r;
          onRateChange(r, { request: true });
        }
        break;
      case "rateReset":
        if (video) {
          video.playbackRate = 1;
          onRateChange(1, { request: true });
        }
        break;
      case "toggleAmbient":
        setAmbientCtx(!ctxAmbient);
        break;
      case "skipIntro":
        skipSegment("op");
        break;
      case "skipOutro":
        skipSegment("ed");
        break;
      case "chromecast":
        if (castAvailable) requestCast();
        break;
      case "fullscreen":
        // A keydown is a user gesture, so the root fullscreen request is allowed.
        togglePlayerFullscreen();
        break;
      case "pictureInPicture":
        if (pipSupported) togglePip();
        break;
      case "rotate":
        if (video) {
          // Cycle the video rotation 0 → 90 → 180 → 270 → 0. transform is
          // otherwise unused on the <video>.
          const m = video.style.transform.match(/rotate\((\d+)deg\)/);
          const next = ((m ? parseInt(m[1], 10) : 0) + 90) % 360;
          video.style.transform = next ? `rotate(${next}deg)` : "";
        }
        break;
      case "seekPct10":
      case "seekPct20":
      case "seekPct30":
      case "seekPct40":
      case "seekPct50":
      case "seekPct60":
      case "seekPct70":
      case "seekPct80":
      case "seekPct90":
        if (video && isFinite(video.duration) && video.duration > 0) {
          const pct = Number(action.replace("seekPct", "")) / 100;
          video.currentTime = video.duration * pct;
        }
        break;
      case "subtitles":
        if (subMode === "soft" && subtitleTracks.length) {
          // Pure on/off toggle — never changes the language. When turning back
          // on, restore the last shown track (or fall back to the first one).
          if (activeTrackIdx >= 0) {
            selectSubtitleTrack(-1);
          } else {
            const restore =
              lastShownTrackIdx.current >= 0 &&
              lastShownTrackIdx.current < subtitleTracks.length
                ? lastShownTrackIdx.current
                : 0;
            selectSubtitleTrack(restore);
          }
        } else {
          // Hard-sub / dub: explain why there's nothing to cycle.
          showSubNotice(
            subMode === "hard" ? t("player.subsHardBurned") : t("player.subsNoneDub"),
          );
        }
        break;
      case "toggleStats":
        setStatsOpen((v) => !v);
        break;
      case "screenshot":
        void captureScreenshot();
        break;
      case "cycleServer":
        // The player doesn't own the server list — ask the watch page to
        // advance to the next confirmed server (same pattern as theater).
        window.dispatchEvent(new CustomEvent("aniscroll:cycleServer"));
        break;
      case "copyTimestamp":
        void copyTimestampLink();
        break;
      case "partyChat": {
        // Only meaningful in a watch-together party (the chat lives there).
        if (!party) {
          // Windowed → sonner toast (matches the site). Fullscreen → in-player
          // stack. Same routing/stacking as the subtitle notices.
          showPlayerNotice(
            t("party.chatNeedsParty", {
              defaultValue: "Rejoins une party pour discuter.",
            }),
            5000,
          );
          break;
        }
        // Focus the chat WHERE THE USER IS — never force fullscreen. In
        // fullscreen the FullscreenChat overlay opens + focuses; windowed, the
        // WatchPartyPanel composer focuses. Both listen for this one event.
        window.dispatchEvent(new CustomEvent("aniscroll:openPartyChat"));
        break;
      }
    }
  };

  // Copy the current page URL with a `?t=<seconds>` fragment so a shared link
  // resumes at the exact moment ("share at 12:34").
  const copyTimestampLink = async () => {
    const video = getVideo();
    if (!video) return;
    const seconds = Math.floor(video.currentTime || 0);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("t", String(seconds));
      await navigator.clipboard.writeText(url.toString());
      /* Le meme badge que le bouton « partager » de la fiche : copier le lien
         d'un anime. L'horodatage en plus ne change pas le geste. */
      import("@/lib/badges/facts")
        .then((f) => f.recordFlag("copyLink"))
        .catch(() => {});
      const mm = Math.floor(seconds / 60);
      const ss = String(seconds % 60).padStart(2, "0");
      showPlayerNotice(t("stats.timestampCopied", { time: `${mm}:${ss}` }), 5000, "success");
    } catch {
      showPlayerNotice(t("stats.timestampFailed"), 5000, "error");
    }
  };

  // Grab the current frame → PNG → clipboard (falls back to a download if the
  // Clipboard image API is unavailable). Only works on CORS-clean sources; a
  // tainted canvas throws on toBlob and we surface a toast.
  const captureScreenshot = async () => {
    const video = getVideo();
    if (!video || !video.videoWidth) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob: Blob | null = await new Promise((res) =>
        canvas.toBlob((b) => res(b), "image/png"),
      );
      if (!blob) throw new Error("no blob");
      try {
        // Clipboard image write (Chrome/Edge/Safari 13.1+).
        const item = new (window as any).ClipboardItem({ "image/png": blob });
        await (navigator.clipboard as any).write([item]);
        showPlayerNotice(t("stats.screenshotCopied"), 5000, "success");
      } catch {
        // No clipboard-image support → download instead.
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${downloadName || "screenshot"}.png`;
        a.click();
        URL.revokeObjectURL(url);
        showPlayerNotice(t("stats.screenshotSaved"), 5000, "success");
      }
    } catch {
      // Tainted canvas (noCors source) — can't read pixels.
      showPlayerNotice(t("stats.screenshotFailed"), 5000, "error");
    }
  };

  // Publish the dispatcher to the ref declared up top (before the early
  // returns). On the iframe path this assignment never runs, so the ref stays
  // null and the (unconditionally-mounted) keydown listener no-ops — correct,
  // since iframe embeds have no <video> to drive.
  runActionRef.current = runAction;

  // "Stats for nerds" — live playback telemetry, toggled by the `toggleStats`
  // shortcut or the settings-menu row. Built once here because it renders in
  // two positions (see the render site below) and the props were duplicated
  // verbatim between them.
  const statsHud = statsOpen ? (
    <VideoStats
      playerRef={playerRef}
      hlsRef={hlsRef}
      serverName={serverId}
      perf={perfRefs}
      onClose={() => setStatsOpen(false)}
    />
  ) : null;

  // The two drill-in rows of the Settings menu. Each sub-panel shows the
  // OTHER's row too, so opening one never hides the rest of the menu.
  // Ambient lights: the switch toggles on the spot, the rest of the row drills
  // into the sub-panel (toggle + blur).
  const ambientMenuRow = (
    <SettingsSubmenuRow
      label={t("player.ambientLights")}
      toggle={{
        enabled: ctxAmbient,
        onToggle: setAmbientCtx,
        label: t("player.ambientEnable"),
      }}
      onOpen={() => {
        setAutomationOpen(false);
        setAmbientOpen(true);
      }}
      // Material "lightbulb_outline" icon.
      iconPath="M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7zm2.85 11.1-.85.6V16h-4v-2.3l-.85-.6C7.8 12.16 7 10.63 7 9c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.63-.8 3.16-2.15 4.1z"
    />
  );
  // Langue audio des flux lus en natif (anizone) : Chrome n'expose pas les
  // pistes du master, on le remonte avec celle qu'on choisit.
  const audioNatifCourant = nativeM?.audios.find((a) => a.language === nativeLang) || null;
  const choisirAudio = (language: string) => {
    setAudioOpen(false);
    if (!nativeM || language === nativeLang) return;
    const v = (playerRef.current?.el as HTMLElement | undefined)?.querySelector("video");
    if (natifParPistes) {
      // Safari : on change de piste sur place, sans recharger.
      activePiste(v, language, nativeM.audios.find((a) => a.language === language)?.name);
    } else {
      resumeNatifRef.current = v ? { t: v.currentTime, play: !v.paused } : null;
    }
    setNativeAudio({ for: bestStream!.url, language });
  };
  baisseNatifRef.current =
    nativeM && !natifParPistes && nativeLang
      ? (v) => {
          if (!baisseNatif()) return;
          // Meme remontage qu'un changement de langue : position gardee.
          resumeNatifRef.current = { t: v.currentTime, play: true };
          setNativeAudio({ for: bestStream!.url, language: nativeLang });
        }
      : null;
  relanceNatifRef.current =
    nativeM && !natifParPistes && nativeLang
      ? (v) => {
          baisseNatif(); // rend aussi les variantes plus legeres
          renouvelleMaster();
          resumeNatifRef.current = { t: v.currentTime, play: true };
          setNativeAudio({ for: bestStream!.url, language: nativeLang });
        }
      : null;
  const audioMenuRow =
    nativeM && nativeM.audios.length > 1 ? (
      <SettingsSubmenuRow
        label={t("player.audioLanguage")}
        hint={audioNatifCourant?.name}
        onOpen={() => {
          setAmbientOpen(false);
          setAutomationOpen(false);
          setAudioOpen(true);
        }}
        // Material "record_voice_over".
        iconPath="M9 13c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0-6c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm0 8c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4zm-6 4c.22-.72 3.31-2 6-2 2.7 0 5.8 1.29 6 2H3zM15.08 7.05c.84 1.18.84 2.71 0 3.89l1.68 1.69c2.02-2.02 2.02-5.07 0-7.27l-1.68 1.69zM20.07 2l-1.63 1.63c2.77 3.02 2.77 7.56 0 10.74L20.07 16c3.9-3.89 3.91-9.95 0-14z"
      />
    ) : null;
  // Automation toggles (autoplay, auto-skip intro/outro, auto next episode),
  // grouped to keep the main menu compact.
  const automationMenuRow = (
    <SettingsSubmenuRow
      label={t("player.automation")}
      onOpen={() => {
        setAmbientOpen(false);
        setAutomationOpen(true);
      }}
      // Material "fast_forward" icon.
      iconPath="M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z"
    />
  );

  return (
    // `isolation: isolate` creates a new stacking context here. Without it,
    // the ambient's z-index:-1 would slip behind elements OUTSIDE this
    // component (Servers list, episode buttons, etc.) and cover them via
    // the ambient's transform:scale() overflow. With isolate, z-index:-1
    // is clamped to "behind this component but not behind its siblings".
    <div
      className={`relative h-full w-full${
        isFullscreen ? " aniscroll-player-fs" : ""
      }${party?.amPlaybackBlocked ? " w2g-playback-blocked" : ""}${ecran === "image" || (imageVide && !videoAUneImage) ? " as-image-couvre" : ""}`}
      style={{ isolation: "isolate" }}
    >
      {ambientEnabled && (
        <LiveAmbient
          playerRef={playerRef}
          ecran={ecran}
          image={image}
          sansCors={!!bestStream!.noCors}
          blur={ctxAmbientBlur}
        />
      )}

      <MediaPlayer
        ref={playerRef}
        // Note: overflow-visible (not hidden) so portaled menus (subtitles
        // settings, etc.) can extend slightly past the bottom edge of the
        // player without being clipped.
        //
        // No bg-black here, deliberately — see the `.vds-player` background
        // rule in globals.css. The picture already paints its own black box;
        // a second one behind it only showed through the rounded corners.
        className="vds-player relative z-10 h-full w-full overflow-visible"
        src={playerSrc}
        // Lecture native (anizone) : hls.js ne peut rien lire sur ce CDN.
        preferNativeHLS={!!nativeM}
        /* Sans hls.js, Vidstack ne sait pas deviner le type de flux d'un
           master en blob: et le laisse a « unknown » — et la mise en page par
           defaut ne rend alors RIEN : ni commandes, ni sous-titres (mesure le
           25/11/2026). Tout ce qu'on lit en natif est de la VOD. */
        {...(nativeM ? { streamType: "on-demand" as const } : {})}
        // Bigger buffers + fast-fail segment loading so seeking lands in
        // already-buffered data instead of a slow proxy→CDN round-trip.
        // Applied to the hls.js instance via provider-change (HLS only).
        onProviderChange={onProviderChange}
        onProviderSetup={onProviderSetup}
        poster={poster}
        load="eager"
        /* `preload` n'etait pas pose, donc « metadata » : sur un MP4 progressif
           (sibnet), le navigateur s'arretait apres l'entete et n'allait pas
           chercher d'image. Un flux HLS ne s'en apercevait pas (hls.js remplit
           son tampon tout seul), mais le bouton de lecture attend desormais une
           image DECODEE — et le chien de garde la surveille. On demande donc
           les donnees tout de suite, comme pour l'HLS. */
        preload="auto"
        playsinline
        // Playback speed is restored app-wide via the remote (see the rate
        // correction effect). We only listen for changes here; we don't pass it
        // as a controlled prop, since that updated <video> but not Vidstack's
        // $state (the Speed menu stayed on "Normal").
        onRateChange={(detail: number, event?: any) => onRateChange(detail, event)}
        // We deliberately don't pass `autoplay` to Vidstack — its internal
        // autoplay implementation fires before our source is necessarily
        // ready and triggers Chrome's "Unmuting failed" mitigation, which
        // can leave the player paused. We drive autoplay ourselves in the
        // effect below (muted-first, then opportunistic unmute).
        // We also don't pass `muted` — Vidstack treats it as controlled and
        // would constantly reset our manual unmute back to true on every
        // render. The effect sets `video.muted = true` directly at mount
        // (to satisfy autoplay policy) and flips to false on first user
        // activity, with no React-level reconciliation fighting back.
        // `volume` is likewise NOT passed as a controlled prop (it would reset
        // the user's level on every render). We restore the app-wide saved
        // volume and persist changes imperatively — see the effect below.
        // Skip crossorigin for streams hosted on CDNs that don't send CORS
        // headers (sibnet's cvn CDN, …). Setting crossorigin would force
        // CORS preflight on every Range request, which sibnet rejects with
        // no Access-Control-Allow-Origin — blocks playback entirely. The
        // trade-off: LiveAmbient canvas sampling tainted, falls back to
        // StaticGlow on these sources.
        {...(bestStream!.noCors ? {} : { crossorigin: "anonymous" })}
        aspectRatio={videoRatio || ratioImage(image) || "16/9"}
        // A new stream can be a different shape — drop the previous
        // measurement so we never stretch the new video into the old box.
        onSourceChange={() => setVideoRatio(null)}
        /* Safari : la langue de depart du chip, une fois les pistes connues
           (et une seconde fois un peu apres : WebKit peut les publier apres
           `loadedmetadata`). */
        onLoadedMetadata={() => {
          if (!natifParPistes) return;
          const v = (playerRef.current?.el as HTMLElement | undefined)?.querySelector("video");
          const nom = nativeM?.audios.find((a) => a.language === nativeLang)?.name;
          if (!activePiste(v, nativeLang, nom)) setTimeout(() => activePiste(v, nativeLang, nom), 600);
        }}
        // Disable Vidstack's built-in keyboard shortcuts ENTIRELY: our central
        // window-level handler (see the keydown effect) is the single source of
        // truth for every shortcut, driven by the user's keybindings. Leaving
        // Vidstack's defaults on meant an UNBOUND key still triggered Vidstack's
        // own action — e.g. in fullscreen, pressing "i" fired Vidstack's default
        // PiP even though the user's PiP is on "o" (our handler no-ops an unbound
        // key without preventing Vidstack's default). It also double-fired bound
        // keys. Always off — playback-block is enforced by the <video> guard.
        keyDisabled
        onError={() => {
          const v = playerElState?.querySelector("video") as HTMLVideoElement | null;
          diag("erreur-lecteur", {
            code: v?.error?.code,
            message: v?.error?.message,
            readyState: v?.readyState,
            networkState: v?.networkState,
          });
          onError?.("Playback error");
        }}
      >
        <MediaProvider>
          {/* L'image de l'episode, tant que rien n'est lance. Le `poster` passe
              a <MediaPlayer> ne fait que renseigner l'etat : rien ne l'affiche
              sans un element a elle, d'ou le rectangle noir — la premiere frame
              de la plupart des encodages — et, faute de couleurs a
              echantillonner, l'absence d'ambient light avant le premier play.

              Une <img> a nous plutot que le <Poster> de Vidstack : ce dernier
              herite du `crossorigin` du lecteur, or les vignettes viennent de
              des CDN qui ne repondent pas d'en-tete CORS — la requete partait donc
              en mode CORS et se faisait refuser. Nous n'avons aucun besoin de
              ce mode : l'ambient DESSINE cette image, il n'en relit jamais les
              pixels, et seule la relecture demande le CORS.
              L'effacement au demarrage est laisse au CSS, sur le `data-started`
              que Vidstack pose sur le lecteur. */}
          {/* UN SEUL calque d'ouverture, pas deux : un fond noir qui porte la
              vignette. Les trois etats de `ecran` sont donc deux opacites
              tirees de la MEME valeur — elles ne peuvent pas se contredire,
              alors que deux elements gouvernes separement le pouvaient, et
              c'etait tout le defaut.
                noir     → le fond seul (vignette effacee dessous, mais deja
                           telechargee : elle doit etre prete a l'instant du
                           verdict, pas commencer a se charger a ce moment-la) ;
                vignette → le fond porte l'image de l'episode ;
                video    → le calque entier s'efface.
              Par l'opacite et non par le montage : sans element dans le DOM,
              pas de transition — or le seul instant ou elle compte est
              justement celui ou le calque s'en va. */}
          {poster && (
            <div
              className={`as-cover${ecran === "video" || ecran === "image" ? " as-cover-off" : ""}`}
              aria-hidden
            >
              <img
                className={`as-poster${ecran === "vignette" ? "" : " as-poster-off"}`}
                src={poster}
                alt=""
                /* Hors du fondu d'arrivee du site (lib/ui/imageFade) : sur cette
                   image il faisait un clignotement (visible, 0, visible). */
                data-no-fade
                /* `decoding="sync"` et la priorite haute : elle doit etre
                   PEINTE au moment ou le verdict tombe. La page la precharge
                   deja en <Head> des que son adresse est connue. */
                // @ts-expect-error fetchpriority n'est pas encore dans lib.dom
                fetchpriority="high"
                decoding="sync"
              />
            </div>
          )}
          {image && !imageVide && <PremiereImage image={image} off={peinte} />}
          {subtitleTracks.map((t, i) => (
            <Track
              key={t.src}
              src={t.src}
              kind={t.kind}
              label={t.label}
              language={t.language}
              type={t.type as any}
              /* Le repli « a defaut, la premiere piste » ne vaut que pour une
                 source qui ne s'est pas prononcee. Quand elle dit `none` — le
                 chip VF de frembed : on regarde un doublage francais, pas
                 besoin de le sous-titrer — ce repli rallumait la piste 0 au
                 niveau de Vidstack, avant meme que notre preference ait son
                 mot a dire. Les pistes restent dans le menu, simplement
                 aucune n'arrive allumee. */
              default={t.default || (i === 0 && subtitlePrefRef.current !== "none")}
            />
          ))}
          {/* Chapters track: a synthesised WebVTT from AniSkip's
              op/ed segments. Vidstack reads this and renders the
              seek bar as N pill-shaped <vds-slider-chapter> slots
              (styled in globals.css), matching the Miruro look. */}
          {chaptersTrackUrl && (
            <Track
              key={chaptersTrackUrl}
              src={chaptersTrackUrl}
              kind="chapters"
              default
            />
          )}
        </MediaProvider>

        <StoryboardLayout
          storyboard={bestStream!.noCors ? bestStream!.storyboard : undefined}
          icons={defaultLayoutIcons}
          translations={i18n.language === "fr" ? (VIDSTACK_FR as any) : undefined}
        />
      </MediaPlayer>

      {/* Custom buttons portaled INTO Vidstack's bottom control group, BEFORE
          the Settings menu so the visual order is:
            [time] ...spacer... [Download] [Subs] [Cast] | [Settings] [PiP] [Fullscreen]
          The portal target is our STABLE host div (controlsHostRef), which the
          MutationObserver positions before the Settings menu inside the live
          controls group. Because the host's identity never changes across
          renders, React never tears the portal down when Vidstack rebuilds its
          bar — which is what used to throw `removeChild` and trigger a player
          remount (HLS reload to 0). On small (mobile) layout the host isn't
          attached to the bar; those actions surface in the Settings menu. */}
      {!isSmallLayout && controlsHostAttached && controlsHostRef.current && createPortal(
        <CustomControls
          downloadUrl={downloadUrl}
          downloadFilename={`${safeName}.${ext}`}
          downloadExt={ext}
          onSubsClick={openSubtitles}
          // Only Megaplay (soft subs) gets the Subs button — hard-sub (VOSTFR)
          // and VF servers have nothing to toggle. The keyboard shortcut still
          // surfaces the explanatory notice on those servers.
          hasSubtitles={subMode === "soft" && subtitleTracks.length > 0}
          subBtnRef={subBtnRef}
          castAvailable={castAvailable}
          castConnected={castConnected}
          onCastClick={requestCast}
        />,
        controlsHostRef.current,
      )}

      {/* "Next episode" button, portaled into the STABLE navHost the observer
          parks right after the play/pause button. Same stable-container
          rationale as the group above. Hidden on the last episode (no href). */}
      {nextEpisodeHref && navHostAttached && navHostRef.current && createPortal(
        <NextEpisodeButton
          onClick={() =>
            navigateToEpisode(router, nextEpisodeHref, isFullscreen)
          }
          onWarm={() => {
            try {
              // JS bundle only — a getServerSideProps route isn't data-prefetched
              // by the Pages Router, so this costs no function invocation.
              router.prefetch(nextEpisodeHref, undefined, { priority: true });
            } catch {
              /* prefetch unsupported — the click still works, just colder */
            }
          }}
        />,
        navHostRef.current,
      )}

      {/* Our fullscreen button, where Vidstack's hidden one sits. */}
      {fsHostAttached && fsHostRef.current && createPortal(
        <FullscreenToggle active={isFullscreen} />,
        fsHostRef.current,
      )}

      {/* Custom toggles injected at the top of Vidstack's Settings menu, via the
          STABLE settingsHostRef the observer parks at the top of the open menu
          list. Same rationale as above: stable container → no portal teardown. */}
      {settingsHostAttached && settingsHostRef.current && createPortal(
        audioOpen && nativeM ? (
          <>
            <SettingsSubmenuHeader
              label={t("player.audioLanguage")}
              onBack={() => setAudioOpen(false)}
            />
            {nativeM.audios.map((a) => (
              <SettingsToggleRow
                key={a.language + a.uri}
                label={a.name}
                enabled={a.language === nativeLang}
                onToggle={() => choisirAudio(a.language)}
                iconPath="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"
              />
            ))}
          </>
        ) : automationOpen ? (
          /* ── Automation sub-panel ───────────────────────────────────
             Drilled into from the "Automation" row below. SkipOverlay
             reads playerPrefs and performs the actual skips / next-ep.
             The Ambient lights row stays pinned above it, and the
             Automation row below the ambient sub-panel: each sub-panel
             keeps the other's row where the main list had it, instead of
             hiding the rest of the menu. */
          <>
            {ambientMenuRow}
            <SettingsSubmenuHeader
              label={t("player.automation")}
              onBack={() => setAutomationOpen(false)}
            />
            <SettingsToggleRow
              label={t("player.autoplay")}
              enabled={ctxAutoplay}
              onToggle={setAutoPlayCtx}
              // Material "play_arrow" icon.
              iconPath="M8 5v14l11-7z"
            />
            <SettingsToggleRow
              label={t("player.autoSkipIntro")}
              enabled={playerPrefs.autoSkipIntro}
              onToggle={(v) => setPlayerPrefs({ autoSkipIntro: v })}
              // "OP" badge — rounded outline frame with the opening monogram.
              iconNode={
                <>
                  <rect
                    x="2.5"
                    y="6"
                    width="19"
                    height="12"
                    rx="3.2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                  <text
                    x="12"
                    y="15.4"
                    textAnchor="middle"
                    fontFamily="Space Grotesk, system-ui, sans-serif"
                    fontSize="8.2"
                    fontWeight="700"
                    letterSpacing="0.3"
                    fill="currentColor"
                  >
                    OP
                  </text>
                </>
              }
            />
            <SettingsToggleRow
              label={t("player.autoSkipOutro")}
              enabled={playerPrefs.autoSkipOutro}
              onToggle={(v) => setPlayerPrefs({ autoSkipOutro: v })}
              // "ED" badge — same frame with the ending monogram.
              iconNode={
                <>
                  <rect
                    x="2.5"
                    y="6"
                    width="19"
                    height="12"
                    rx="3.2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                  <text
                    x="12"
                    y="15.4"
                    textAnchor="middle"
                    fontFamily="Space Grotesk, system-ui, sans-serif"
                    fontSize="8.2"
                    fontWeight="700"
                    letterSpacing="0.3"
                    fill="currentColor"
                  >
                    ED
                  </text>
                </>
              }
            />
            <SettingsToggleRow
              label={t("player.autoNextEpisode")}
              enabled={playerPrefs.autoNextEpisode}
              onToggle={(v) => setPlayerPrefs({ autoNextEpisode: v })}
              // Material "skip_next" icon.
              iconPath="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"
            />
          </>
        ) : ambientOpen ? (
          /* ── Ambient lights sub-panel ───────────────────────────────
             Drilled into from the "Ambient lights" row below: the on/off
             toggle and the blur (same value as Settings › Video player). */
          <>
            <SettingsSubmenuHeader
              label={t("player.ambientLights")}
              onBack={() => setAmbientOpen(false)}
            />
            <SettingsToggleRow
              label={t("player.ambientEnable")}
              enabled={ctxAmbient}
              onToggle={setAmbientCtx}
              // Material "lightbulb_outline" icon.
              iconPath="M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7zm2.85 11.1-.85.6V16h-4v-2.3l-.85-.6C7.8 12.16 7 10.63 7 9c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.63-.8 3.16-2.15 4.1z"
            />
            <SettingsSliderRow
              label={t("player.ambientBlur")}
              value={ctxAmbientBlur}
              min={AMBIENT_BLUR_MIN}
              max={100}
              unit=" %"
              disabled={!ctxAmbient}
              onChange={setAmbientBlurCtx}
              // Material "blur_on" icon.
              iconPath="M6 13c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm0 4c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm0-8c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm-3 .5c-.28 0-.5.22-.5.5s.22.5.5.5.5-.22.5-.5-.22-.5-.5-.5zM6 5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm15 5.5c.28 0 .5-.22.5-.5s-.22-.5-.5-.5-.5.22-.5.5.22.5.5.5zM14 7c.55 0 1-.45 1-1s-.45-1-1-1-1 .45-1 1 .45 1 1 1zm0-3.5c.28 0 .5-.22.5-.5s-.22-.5-.5-.5-.5.22-.5.5.22.5.5.5zm-11 10c-.28 0-.5.22-.5.5s.22.5.5.5.5-.22.5-.5-.22-.5-.5-.5zm7 7c-.28 0-.5.22-.5.5s.22.5.5.5.5-.22.5-.5-.22-.5-.5-.5zm0-17c.28 0 .5-.22.5-.5s-.22-.5-.5-.5-.5.22-.5.5.22.5.5.5zM10 7c.55 0 1-.45 1-1s-.45-1-1-1-1 .45-1 1 .45 1 1 1zm0 5.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm8 .5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm0 4c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm0-8c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm0-4c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm3 8.5c-.28 0-.5.22-.5.5s.22.5.5.5.5-.22.5-.5-.22-.5-.5-.5zM14 17c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm0 3.5c-.28 0-.5.22-.5.5s.22.5.5.5.5-.22.5-.5-.22-.5-.5-.5zm-4-12c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm0 8.5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1zm4-4.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm0-4c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5z"
            />
            {automationMenuRow}
          </>
        ) : (
          <>
            {isSmallLayout && (
              <>
                <SettingsActionRow
                  label={
                    ext === "m3u8"
                      ? t("player.downloadM3u8")
                      : `${t("player.download")} ${ext.toUpperCase()}`
                  }
                  href={downloadUrl}
                  downloadFilename={`${safeName}.${ext}`}
                  iconPath="M12 16l-5-5h3V4h4v7h3l-5 5zm-7 2h14v2H5v-2z"
                />
                {subMode === "soft" && subtitleTracks.length > 0 && (
                  <SettingsActionRow
                    label={t("player.subtitles")}
                    onClick={openSubtitles}
                    iconPath="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-9 11H6v-2h5v2zm7 0h-5v-2h5v2zm0-4H6V9h12v2z"
                  />
                )}
                {castAvailable && (
                  <SettingsActionRow
                    label={castConnected ? t("player.casting") : t("player.cast")}
                    onClick={requestCast}
                    iconPath="M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm18-7H5v1.63c3.96 1.28 7.09 4.41 8.37 8.37H19V7zM1 10v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm20-7H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"
                  />
                )}
                {pipSupported && (
                  <SettingsActionRow
                    label={t("player.pip")}
                    onClick={togglePip}
                    iconPath="M19 7h-8v6h8V7zm-2 4h-4V9h4v2zm4-8H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z"
                  />
                )}
              </>
            )}
            {audioMenuRow}
            {ambientMenuRow}
            {automationMenuRow}
            {/* No stats row here — the video-stats overlay is reachable via its
                keyboard shortcut (toggleStats), not a menu toggle (per request). */}
            {touchUi ? (
              /* Tactile : les actions que le PC n'offre qu'au clavier. */
              <>
                <SettingsActionRow
                  label={t("shortcuts.actions.toggleStats")}
                  onClick={() => runAction("toggleStats")}
                  // Material "query_stats".
                  iconPath="M19.88 18.47c.44-.7.7-1.51.7-2.39 0-2.49-2.01-4.5-4.5-4.5s-4.5 2.01-4.5 4.5 2.01 4.5 4.49 4.5c.88 0 1.7-.26 2.39-.7L21.58 23 23 21.58l-3.12-3.11zm-3.8.11c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5zM3 13h3v8H3zm5-4h3v12H8zm5 .5h3v2.39c-1.15.25-2.17.84-2.96 1.66H13V9.5zM18 3h3v7.47c-.86-.6-1.88-.96-3-.96V3z"
                />
                <SettingsActionRow
                  label={t("shortcuts.actions.screenshot")}
                  onClick={() => runAction("screenshot")}
                  // Material "photo_camera".
                  iconPath="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"
                />
                <SettingsActionRow
                  label={t("shortcuts.actions.copyTimestamp")}
                  onClick={() => runAction("copyTimestamp")}
                  // Material "link".
                  iconPath="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"
                />
                <SettingsActionRow
                  label={t("shortcuts.actions.rotate")}
                  onClick={() => runAction("rotate")}
                  // Material "rotate_right".
                  iconPath="M15.55 5.55 11 1v3.07C7.06 4.56 4 7.92 4 12s3.05 7.44 7 7.93v-2.02c-2.84-.48-5-2.94-5-5.91s2.16-5.43 5-5.91V10l4.55-4.45zM19.93 11c-.17-1.39-.72-2.73-1.62-3.89l-1.42 1.42c.54.75.88 1.6 1.02 2.47h2.02zM13 17.9v2.02c1.39-.17 2.74-.71 3.9-1.61l-1.44-1.44c-.75.54-1.59.89-2.46 1.03zm3.89-2.42 1.42 1.41c.9-1.16 1.45-2.5 1.62-3.89h-2.02c-.14.87-.48 1.72-1.02 2.48z"
                />
              </>
            ) : (
              /* Opens the visual keyboard shortcut editor overlay. */
              <SettingsActionRow
                label={t("shortcuts.configure")}
                onClick={() => setShortcutEditorOpen(true)}
                // Material "keyboard" icon.
                iconPath="M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z"
              />
            )}
          </>
        ),
        settingsHostRef.current,
      )}

      {/* No exit cross: the fullscreen button itself toggles pseudo-fullscreen
          off. The bar auto-hides like everywhere else (24/10/2026): a first tap
          brings it back, a second one on the button exits. */}

      {/* Hover preview — actual video frame at the cursor position on the
          scrubber. DISABLED for noCors direct streams (sendvid, sibnet cvn):
          the preview's hidden <video> must run in CORS mode (frames drawn to a
          canvas taint on a no-cors source), and routing the preview through the
          proxy to add CORS DOESN'T work either — sendvid throttles to 250k AND a
          mid-file Range through the proxy stalls (returns 206 but 0 bytes / 15s
          timeout, verified), so a seek to mid-episode never decodes a frame.
          Playback of these stays direct & fast; they simply have no scrubber
          preview (same trade-off as sibnet). CORS streams (megaplay HLS) keep it. */}
      {!bestStream!.noCors && (
        <HoverPreview
          playerRef={playerRef}
          src={src}
          isM3U8={isM3U8}
          // Direct CDN (vidmoly & co): keep the preview on ONE decoder. Same
          // reason warmAt() bails on these — concurrent hits are what trigger
          // their ERR_EMPTY_RESPONSE cutoff, and killing playback to fill a
          // thumbnail strip is a terrible trade.
          direct={bestStream!.directUrl === true}
        />
      )}

      {/* Big centred play button — the MANUAL start affordance, shown only when
          autoplay is OFF. One click plays WITH sound. With autoplay ON the video
          starts itself, so the button is hidden (see CenterPlayButton). */}
      <CenterPlayButton
        playerRef={playerRef}
        autoplay={autoplay}
        menuOpen={vdsMenuOpen}
        inParty={!!party}
        couvert={ecran === "image" || (imageVide && !videoAUneImage)}
        onGesture={() => {
          partyGestureRef.current = true;
        }}
      />

      {/* AniSkip segment overlay + Skip button. Renders null when no
          skip data exists for the current episode AND there's no next
          episode to surface, so the chrome is unchanged for series
          AniSkip doesn't cover and one-off OVAs. */}
      <SkipOverlay
        playerRef={playerRef}
        malId={malId}
        aniListId={aniListId}
        episode={episodeNumber}
        server={serverId}
        nextEpisodeHref={nextEpisodeHref}
        onPrepareNext={onPrepareNextEpisode}
        externalMenuOpen={subMenuOpen || subStyleOpen}
        isFinalEpisode={isFinalEpisode}
        isSingleEpisode={isSingleEpisode}
        onFinalEpisodeNearEnd={onFinalEpisodeNearEnd}
      />

      {/* Watch-party chat overlay — phone-style bubbles + composer, only while
          fullscreen, portalled into the player so it stays visible. */}
      {party && (
        <FullscreenChat
          onRemote={party.onRemote}
          sendChat={party.sendChat}
          myId={party.myId}
          playerEl={playerElState}
          active={isFullscreen}
          // Hide the chat while any player menu/overlay is open so it never
          // overlaps them in fullscreen: our custom subtitle menu / styling /
          // stats, the Vidstack settings host, AND any native Vidstack menu
          // (chapters, quality, captions…) via `vdsMenuOpen`.
          suppressed={
            settingsHostAttached ||
            vdsMenuOpen ||
            subMenuOpen ||
            subStyleOpen ||
            statsOpen
          }
        />
      )}

      {/* Subtitle picker. Mounted globally (not inside the player) so it can
          float above the controls without being clipped by the player's
          `overflow: hidden`. */}
      {subMenuOpen && subtitleTracks.length > 0 && (
        <SubtitleMenu
          tracks={subtitleTracks.map((t) => ({ label: t.label, language: t.language }))}
          activeIndex={activeTrackIdx}
          onSelect={(idx) => selectSubtitleTrack(idx)}
          onClose={() => setSubMenuOpen(false)}
          onCustomize={() => setSubStyleOpen(true)}
          anchorEl={subBtnRef.current}
          playerEl={(playerRef.current?.el as HTMLElement | undefined) || null}
        />
      )}

      <SubtitleSettings open={subStyleOpen} onClose={() => setSubStyleOpen(false)} />

      {/* Player notices (subs burned-in / "join a party to chat" / screenshots)
          now render through the global <NoticeStack> (lib/notifications). It
          portals its stack INTO this player root while we're fullscreen (see the
          setPlayerSurface effect above), so player notices and site notices
          (party created, HTTP errors, …) share ONE animated, hover-expandable
          stack. Nothing to render here anymore. */}

      {/* Portalled INTO the player root (playerElState) — the fullscreen
          element is `.vds-player`, so a plain sibling here would be outside the
          fullscreen subtree and invisible in fullscreen (the bug). Falls back
          to a normal sibling before the element is ready. */}
      {statsHud && (playerElState ? createPortal(statsHud, playerElState) : statsHud)}

      {/* Visual keyboard shortcut editor — opened from the settings menu. */}
      {shortcutEditorOpen && (
        <ShortcutEditor onClose={() => setShortcutEditorOpen(false)} />
      )}
    </div>
  );
}

function IframeEmbed({
  src,
  serverId,
  onError,
  referrerPolicy = "origin",
  aniListId = null,
  episodeNumber = null,
  segments,
  autoSaut = false,
  surFin,
}: {
  src: string;
  serverId?: string;
  onError?: (reason?: string) => void;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
  aniListId?: number | null;
  episodeNumber?: number | null;
  segments?: Array<{ start: number; end: number; type: string }>;
  autoSaut?: boolean;
  surFin?: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [failed, setFailed] = useState(false);
  const { t } = useTranslation();
  /* Nonce de relance manuelle. Il sert DEUX fois : en `key` de l'<iframe>, pour
     forcer un element neuf (changer le `src` ne suffirait pas, il est fige), et
     en dependance de l'effet du chrono, sans quoi celui-ci ne se rearmerait
     pas et le nouvel essai n'aurait plus de garde-fou. */
  const [cleRecharge, setCleRecharge] = useState(0);
  const chronoRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Megaplay : reprise de lecture ──
     Fige a l'ouverture, et surtout PAS recalcule a chaque rendu : ce `src`
     est celui de l'iframe, donc le recalculer au fil de la progression
     rechargerait le lecteur en boucle. Les dependances sont exactement ce qui
     doit provoquer un rechargement (l'episode change, la source change). */
  const srcFige = useMemo(
    () => avecReprise(src, aniListId, episodeNumber),
    [src, aniListId, episodeNumber],
  );

  /* La signature des segments plutot que le tableau : son identite change a
     chaque rendu du parent, et le pont serait alors rebati sans arret. */
  const signatureSegments = useMemo(
    () => (segments || []).map((s) => `${s.type}:${s.start}-${s.end}`).join("|"),
    [segments],
  );
  const segmentsRef = useRef(segments);
  const surFinRef = useRef(surFin);
  useEffect(() => {
    segmentsRef.current = segments;
    surFinRef.current = surFin;
  });

  // The embed is on screen — drop the episode-transition loading host. No-op
  // unless a transition is pending.
  useEffect(() => {
    claimEpisodeTransition();
  }, []);

  /* ── Megaplay : progression, duree, « vu », saut d'OP/ED ──
     Tout ce que l'encadrement nous avait coute et que leur propre pont rend.
     Voir lib/watch/megaplayBridge.ts, qui documente le protocole ET ce qui a
     ete essaye sans succes (le `sandbox`, qu'ils detectent et refusent). */
  useEffect(() => {
    const el = iframeRef.current;
    if (!el || !estMegaplay(srcFige)) return;
    return ouvrePont(el, srcFige, {
      aniListId,
      episodeNumber,
      segments: segmentsRef.current || [],
      autoSaut,
      surFin: () => surFinRef.current?.(),
    });
  }, [srcFige, aniListId, episodeNumber, autoSaut, signatureSegments]);

  useEffect(() => {
    setFailed(false);
    // Cellular networks and low-end phones routinely take more than 10 s to
    // finish the first iframe handshake (extractor host + ad blockers +
    // worker scripts). 30 s gives a real stream a chance to land before we
    // mark the server failed — the previous 20 s cap was the #1 source of
    // "this server doesn't work on my phone" reports.
    const timeout = setTimeout(() => {
      setFailed(true);
      onError?.("Iframe didn't load within 30s");
    }, 30000);
    /* Le chrono est desarme par le prop `onLoad` de l'<iframe>, et non plus par
       un `addEventListener` sur `iframeRef.current`. Raison : quand on relance
       depuis l'ecran d'echec, cet effet rejoue ALORS QUE l'ecran d'erreur est
       encore monte — `iframeRef.current` vaut donc null, aucun ecouteur n'est
       pose, et l'<iframe> qui apparait au rendu suivant ne re-declenche pas
       l'effet (ses dependances n'ont pas bouge). Le chrono repartait alors sans
       jamais pouvoir etre desarme : un lecteur parfaitement charge retombait en
       erreur trente secondes plus tard. Le prop, lui, part avec l'element.
       21/09/2026. */
    chronoRef.current = timeout;
    return () => {
      clearTimeout(timeout);
      chronoRef.current = null;
    };
  }, [src, serverId, cleRecharge]);

  if (failed) {
    /* Etait un « Failed to load player » en dur, en anglais, hors i18n et SANS
       AUCUNE ACTION : la personne lisait une phrase qu'elle ne comprenait
       peut-etre pas, et n'avait que F5. Cet ecran n'est atteint que pour le
       DERNIER lecteur disponible — sinon la bascule a deja eu lieu au `onError`
       du chrono — c'est-a-dire exactement le cas desespere (21/09/2026). */
    const horsLigne =
      typeof navigator !== "undefined" && navigator.onLine === false;
    return (
      <div className="flex-center aspect-video w-full h-full bg-black text-white/50 font-karla flex-col gap-2">
        <p>{horsLigne ? t("player.offline") : t("player.loadFailed")}</p>
        <button
          type="button"
          onClick={() => setCleRecharge((n) => n + 1)}
          className="text-as-accent underline text-sm"
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  return (
    <iframe
      // Element NEUF a chaque relance manuelle : le `src` est fige, le changer
      // n'est pas une option, et sans nouvelle cle le navigateur ne retenterait
      // rien du tout.
      key={cleRecharge}
      ref={iframeRef}
      onLoad={() => {
        if (chronoRef.current) clearTimeout(chronoRef.current);
      }}
      src={srcFige}
      className="relative z-10 aspect-video h-full w-full bg-black"
      frameBorder="0"
      scrolling="no"
      allowFullScreen
      referrerPolicy={referrerPolicy}
      // `accelerometer` + `gyroscope` keep some extractors (Vidmoly) from
      // throwing permission errors on phones. `clipboard-write` is what the
      // hianime player needs for its "copy stream link" button. The extra
      // grants are harmless when the host doesn't use them.
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture; accelerometer; gyroscope; clipboard-write"
      // Eager loading + high fetch priority: the iframe IS the page's main
      // content, so it should win the network race against background
      // requests (probes, analytics, ads in the loaded extractor).
      // `fetchpriority` isn't in the React iframe types yet (Next 14 / React
      // 18) but the attribute is honoured at runtime by Chromium/WebKit.
      loading="eager"
      {...({ fetchpriority: "high" } as any)}
    />
  );
}

/* Turns an AniSkip-shaped skip list into a WebVTT chapters string
   and exposes it as a blob URL. Vidstack accepts text-track sources
   as URLs only (no inline data), so we materialise the VTT as a
   short-lived blob and revoke it on change.

   Each kept segment becomes one cue; the gaps BETWEEN segments
   become implicit "Episode" cues so Vidstack creates N+1 chapter
   slots and the seek bar splits into per-segment pills. */
const SEGMENT_NAME_KEY: Record<string, string> = {
  op: "player.chapterIntro",
  ed: "player.chapterOutro",
  recap: "player.chapterRecap",
};
// Any slack ≤ this many seconds on either end of the episode gets
// absorbed into the adjacent skip segment, so the seek bar never
// shows a sliver-thin "Episode" pill that's too small to be useful.
// Anything longer (preview / next-ep promo) gets its own dedicated
// Episode pill so the outro pill aligns with the actual on-screen
// outro and doesn't visually start ahead of the credits song.
const EDGE_SNAP_START_SECONDS = 5;
const EDGE_SNAP_END_SECONDS = 5;

function buildChaptersVtt(
  segments: Array<{ start: number; end: number; type: string }>,
  duration: number,
  t: TFunction,
): string | null {
  if (!segments.length || duration <= 0) return null;
  // Sort + clamp so we can synthesise the "Episode" cues between
  // them. We also drop overlaps (defensive: AniSkip can occasionally
  // ship overlapping op/recap on the same episode).
  const sorted = [...segments]
    .filter((s) => s.end > s.start && s.start < duration)
    .map((s) => ({ ...s, end: Math.min(s.end, duration) }))
    .sort((a, b) => a.start - b.start);
  // Snap segments to the episode edges when they sit within
  // EDGE_SNAP_SECONDS, so the seek bar doesn't render a useless
  // sliver pill at the start/end. First segment that starts close
  // to 0 gets pulled back to 0; last segment that ends close to
  // `duration` gets pushed out to `duration`.
  if (sorted.length) {
    const first = sorted[0];
    if (first.start > 0 && first.start <= EDGE_SNAP_START_SECONDS) {
      first.start = 0;
    }
    const last = sorted[sorted.length - 1];
    if (last.end < duration && duration - last.end <= EDGE_SNAP_END_SECONDS) {
      last.end = duration;
    }
  }
  const cues: Array<{ start: number; end: number; name: string }> = [];
  let cursor = 0;
  for (const s of sorted) {
    if (s.start > cursor + 0.5) {
      cues.push({ start: cursor, end: s.start, name: t("player.chapterEpisode") });
    }
    cues.push({
      start: Math.max(s.start, cursor),
      end: s.end,
      name: SEGMENT_NAME_KEY[s.type] ? t(SEGMENT_NAME_KEY[s.type]) : s.type,
    });
    cursor = s.end;
  }
  if (cursor < duration - 0.5) {
    cues.push({ start: cursor, end: duration, name: t("player.chapterEpisode") });
  }
  if (cues.length < 2) return null;
  const fmt = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = (sec % 60).toFixed(3);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s
      .padStart(6, "0")}`;
  };
  const body = cues
    .map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.name}`)
    .join("\n\n");
  return `WEBVTT\n\n${body}\n`;
}

function useChaptersVtt(
  segments: Array<{ start: number; end: number; type: string }>,
  videoDuration: number,
): string | null {
  const { t } = useTranslation();
  // Anything past `videoDuration` is treated as if it doesn't exist:
  // segments are clamped, and the trailing Episode cue stops at
  // `videoDuration`. The trailing cue only renders if there's a real
  // post-outro gap (> 1 s of grace) — if the outro already runs to
  // the end, the outro pill itself extends to the bar's right edge.
  // Only build the VTT once we have the REAL duration. Previously we shipped
  // a fallback VTT (duration = lastSkipEnd + 60) on first render, then rebuilt
  // it when the true duration arrived. Each rebuild created a new blob URL,
  // which changed the <Track> `key` and forced Vidstack to remount + reparse
  // the chapters track — during that window `activeChapter` was empty, so the
  // "• Intro/Episode" label next to the time was missing at the start of
  // playback. Waiting for the true duration means a single blob, a single
  // mount, and the label is present from the first frame the bar shows pills.
  //
  // CRITICAL: quantize the duration to whole seconds before building the VTT.
  // hls.js refines `duration` by a few hundredths near the end (e.g. 1435.02 →
  // 1435.11), which fires `durationchange`. If the VTT text tracked that, every
  // refinement minted a NEW blob URL → new <Track> key → Vidstack remounts the
  // chapters track → its teardown threw `removeChild` → PlayerErrorBoundary →
  // player remount → HLS reload from 0. THIS was the real "video resets to the
  // start near the end" cause (the JUMP-TO-0 trace shows provider-change/load
  // fired from a ref re-mount right after a durationchange). Rounding means a
  // sub-second drift yields the SAME VTT → same blob → no track remount, no
  // reset.
  const quantizedDuration = videoDuration > 0 ? Math.round(videoDuration) : 0;
  const vtt =
    quantizedDuration > 0 ? buildChaptersVtt(segments, quantizedDuration, t) : null;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!vtt) {
      setUrl(null);
      return;
    }
    const blob = new Blob([vtt], { type: "text/vtt" });
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vtt]);
  return url;
}

/**
 * Returns the title of the chapter cue covering the current playback time.
 *
 * We compute this ourselves instead of using Vidstack's <ChapterTitle>: that
 * component reads a reactive `activeCue` signal which only emits on a value
 * CHANGE, so the FIRST cue (active from load) never gets emitted and its
 * title is missing until playback transitions into the second cue. Reading
 * the cue list directly against currentTime sidesteps that entirely — the
 * correct title shows from the first frame and for every pill.
 */
function useActiveChapterTitle(
  playerRef: React.RefObject<MediaPlayerInstance>,
  chaptersTrackUrl: string | null,
): string {
  const [title, setTitle] = useState("");

  useEffect(() => {
    if (!chaptersTrackUrl) {
      setTitle("");
      return;
    }
    const player = playerRef.current;
    if (!player) return;

    // The underlying <video> element — same access pattern the rest of this
    // file uses (playerRef.current.el). We listen to its native timeupdate.
    const videoEl =
      ((player as any).el as HTMLElement | undefined)?.querySelector?.(
        "video",
      ) || null;
    if (!videoEl) {
      // Provider not mounted yet — bail; the effect re-runs when the track
      // url changes, and the track only exists once the provider is up.
      setTitle("");
    }

    let cues: Array<{ startTime: number; endTime: number; text: string }> = [];
    let raf = 0;
    let disposed = false;

    const findCues = () => {
      const tracks: any = (player as any).textTracks;
      if (!tracks) return null;
      const list =
        typeof tracks.toArray === "function"
          ? tracks.toArray()
          : Array.from(tracks as Iterable<any>);
      const chapters = list.find((t: any) => t.kind === "chapters");
      if (chapters?.cues && chapters.cues.length > 0) {
        return Array.from(chapters.cues) as any[];
      }
      return null;
    };

    const update = () => {
      if (disposed || cues.length === 0) return;
      const t = player.currentTime;
      const cue = cues.find((c) => t >= c.startTime && t < c.endTime);
      setTitle(cue?.text || "");
    };

    // Poll until the track's cues are parsed, then compute once.
    const waitForCues = () => {
      if (disposed) return;
      const found = findCues();
      if (!found) {
        raf = requestAnimationFrame(waitForCues);
        return;
      }
      cues = found;
      update();
    };
    waitForCues();

    // Recompute the title on every timeupdate (continuous during playback)
    // and on seeked (so a manual seek while paused updates it immediately).
    const onTime = () => update();
    videoEl?.addEventListener("timeupdate", onTime);
    videoEl?.addEventListener("seeked", onTime);
    videoEl?.addEventListener("loadedmetadata", onTime);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      videoEl?.removeEventListener("timeupdate", onTime);
      videoEl?.removeEventListener("seeked", onTime);
      videoEl?.removeEventListener("loadedmetadata", onTime);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaptersTrackUrl]);

  return title;
}


