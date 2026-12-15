/**
 * LA CONFIGURATION HLS.JS DU LECTEUR, partagee avec la video preparee par la
 * fiche (lib/watch/hlsGarde) : les deux doivent etre la MEME, sans quoi la
 * reprise changerait de qualite ou d'horloge. Deplacee telle quelle depuis
 * UniversalPlayer le 12/12/2026.
 */

import { plancherQualite, startEstimate } from "./hlsBandwidth";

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
export function progressifActif(serverId?: string | null): boolean {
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

export function configHls(o: {
  serveur?: string | null;
  direct: boolean;
  position: number;
  pLoader?: any;
  fLoader: any;
}): any {
  // Partir bas, monter tout de suite — cf. lib/watch/hlsBandwidth.ts.
  const depart = startEstimate("");
  return {
    ...(o.direct ? HLS_CONFIG_DIRECT : HLS_CONFIG),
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
    renderTextTracksNatively: false,
    testBandwidth: false,
    progressive: progressifActif(o.serveur),
    ...(depart ? { abrEwmaDefaultEstimate: depart } : null),
    /* `pLoader` et non `loader` : il ne sert que des playlists, et un
       `loader` maison interdit la lecture progressive (cf. HLS_PROGRESSIVE). */
    ...(o.pLoader ? { pLoader: o.pLoader } : null),
    /* Le premier segment, deja telecharge par la fiche (10/12/2026,
       lib/watch/segmentPreload) : servi depuis la memoire. Tout autre
       segment passe par le chargeur que hls.js aurait pris (progressif
       compris) — c'est une enveloppe, pas un chargeur maison. */
    fLoader: o.fLoader,
    /* Charger LA OU l'on va lire, pas depuis 0:00. */
    ...(o.position > 0 ? { startPosition: o.position } : null),
    /* Plus de depart en 480p, meme sur Megaplay (~1 Mb/s par connexion) ou
       Vidmoly de voir-anime (segments de 20 s, ~9 Mo en 1080p) : Luc a
       tranche le 01/11/2026 pour la qualite, quitte a attendre la premiere
       image. Depart au niveau max (cf. `startEstimate`), plancher 720p
       pose au manifeste (cf. `plancherQualite`). */
  };
}

/* Les reglages poses sur l'INSTANCE. Le pourquoi de chacun est a son point
   d'appel, dans `onProviderSetup` (UniversalPlayer). */

/** Coupe le mode progressif, mais ENTRE deux segments. hls.js relit
    `config.progressive` a chaque MORCEAU : coupe pendant qu'un segment arrive,
    il jette la fin de chaque morceau, la suite devient illisible (« TS packets
    do not start with 0x47 ») et la lecture repartait ~1 s apres la premiere
    image (trace du 12/12/2026). `hlsFragLoaded` : tous ses morceaux sont lus. */
export function coupeProgressif(hls: any): void {
  if (!hls?.config?.progressive || hls.__coupeProgressif) return;
  hls.__coupeProgressif = true;
  const coupe = (_e: unknown, d: any) => {
    if (d?.frag?.type !== "main") return;
    hls.off("hlsFragLoaded", coupe);
    hls.__coupeProgressif = false;
    hls.config.progressive = false;
  };
  hls.on("hlsFragLoaded", coupe);
}

/** Recalage de l'horloge du lecteur sur celle du fichier, garde sur l'instance
    et sur le <video> (SkipOverlay n'a que lui). */
export function noteInitPts(hls: any, d: any): void {
  try {
    if (d?.id !== "main" || hls.__initPtsS != null) return;
    const base = typeof d.initPTS === "number" ? d.initPTS : d.initPTS?.baseTime;
    const ts = d.timescale ?? d.initPTS?.timescale;
    if (Number.isFinite(base) && ts > 0) {
      hls.__initPtsS = base / ts;
      const media = hls.media;
      if (media) {
        media.__initPtsS = base / ts;
        media.dispatchEvent(new Event("aniscroll:initpts"));
      }
    }
  } catch {}
}

/** La piste son de la langue voulue ; une seule piste ou langue absente : rien. */
export function choisisPisteSon(hls: any, langue: string): void {
  const voulue = langue.toLowerCase();
  try {
    const tracks: any[] = hls.audioTracks || [];
    const i = tracks.findIndex((t) =>
      [t?.lang, t?.language, t?.name].filter(Boolean).some((v: string) => String(v).toLowerCase().startsWith(voulue)),
    );
    if (i >= 0 && tracks.length > 1 && hls.audioTrack !== i) hls.audioTrack = i;
  } catch {}
}

/** Megaplay : ne garde que la famille `index-new-`. Vrai si des niveaux partent. */
export function gardeUneFamille(hls: any): boolean {
  try {
    const levels: any[] = hls.levels || [];
    const isNew = (l: any) => /index-new-/.test(String(l?.url?.[0] ?? l?.uri ?? ""));
    if (!levels.some(isNew) || levels.every(isNew)) return false;
    for (let i = levels.length - 1; i >= 0; i--) {
      if (!isNew(levels[i])) hls.removeLevel(i);
    }
    return true;
  } catch {
    return false;
  }
}

/** Plancher 720p de l'ABR ; rend le debit pose. */
export function poseePlancher(hls: any): number {
  try {
    return (hls.config.minAutoBitrate = plancherQualite(hls.levels || []));
  } catch {
    return 0;
  }
}
