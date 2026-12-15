// Client-side Vidmoly extractor.
//
// Why this exists: Vidmoly issues a per-IP master.m3u8 token. When the
// extraction runs server-side, that token is bound to the server IP — so
// playback HAS to go through a same-IP proxy (CF Worker / Fly anime-proxy /
// Vercel FOT). All three eat bandwidth budget. Pulling the embed page from
// the user's browser instead binds the token to the browser's IP, so the
// player can fetch master.m3u8 + segments directly from the vidmoly CDN with
// no intermediate.
//
// CORS: vidmoly.biz reflects any Origin in Access-Control-Allow-Origin, so
// fetch() from our origin succeeds. The CDN (vmwesa) is unverified — if it
// refuses CORS, hls.js will fail with `manifestLoadError` and the caller
// should fall back to the iframe.
//
// Returns { masterUrl } on success or { error } on failure.

// Trace logger — off by default. Set NEXT_PUBLIC_DEBUG_SOURCE=1 to surface
// the `[client-vidmoly] HIT …` lines in the browser console during debugging.
// Mirrors DEBUG_SOURCE on the server side (pages/api/v2/source).
const DEBUG = process.env.NEXT_PUBLIC_DEBUG_SOURCE === "1";
const dlog = DEBUG ? console.log.bind(console) : () => {};

import {
  VIDMOLY_CORE_DOMAINS,
  VIDMOLY_WHITE_LABEL_DOMAINS,
  VIDMOLY_HOST_RE,
} from "@/lib/player/vidmolyDomains";
import { preconnectOrigin, retiensCdn } from "@/lib/watch/streamUrl";
import { prechargeManifeste } from "@/lib/watch/hlsPreload";

// ansembed.net (anime-sama) and voembed.net (voir-anime's "LECTEUR myTV" since
// ~2026-08) are the same Vidmoly backend on white-label domains (see
// VIDMOLY_DOMAINS in lib/extractors.js). It matters twice here: such an embed
// must be recognised at all, and its slug may not exist under the vidmoly.*
// namespace. So we try the embed on the host it came from FIRST and only then
// walk the mirrors, instead of rewriting the domain blindly and 404-ing on a
// slug that was never there.
// Les noms vivent dans lib/player/vidmolyDomains.js (ils etaient recopies en
// cinq endroits). L'ORDRE, lui, reste celui decrit plus bas : les vidmoly.*
// d'abord pour un embed vidmoly, les marques blanches en dernier recours.
const VIDMOLY_DOMAINS = VIDMOLY_CORE_DOMAINS;

/* The white-label mirrors are also the LAST RESORT for a plain vidmoly.* embed,
   and that direction had been left out. Measured 2026-08-08 on
   `embed-i99c72o1gozg.html` (Frieren ep22 VF, voir-anime): vidmoly.biz,
   vidmoly.net, voembed.net and ansembed.net all return the identical 35,373-byte
   page with a working m3u8, and all four reflect our Origin in
   Access-Control-Allow-Origin — the slug namespace is shared, so a vidmoly slug
   is a voembed/ansembed slug.

   Why it matters: the vidmoly.* names are the ones that get blocked. From Luc's
   browser the exact same embed gives ERR_CONNECTION_REFUSED on vidmoly.biz and
   ERR_FAILED on .net/.to (the "No Access-Control-Allow-Origin" line Chrome
   prints alongside is a symptom of the failed request, not a CORS decision by
   the host — the server sees the header arrive normally). Blocklists and
   resolvers key on the recognisable name; `voembed.net` / `ansembed.net` resolve
   to a different network entirely and survive. This is the same reason ansembed
   sits FIRST in VIDMOLY_DOMAINS in lib/extractors.js — the reasoning existed,
   it just was never applied to the client's own list.

   Order is deliberately unchanged for everyone it already works for: the host
   the embed came on stays first, the mirrors are appended. A blocked vidmoly.*
   fails instantly (connection refused), so the extra hops cost nothing. */
/* voembed avant ansembed, deliberement : un slug voembed se retrouve sur les
   vidmoly.*, l'inverse n'est pas garanti. Ecrit en toutes lettres plutot que
   derive de la liste partagee — un ordre qui compte ne doit pas dependre de
   l'ordre d'un AUTRE fichier, qui n'a pas les memes raisons. Le garde ci-dessous
   crie si l'un de ces noms sort de la famille. */
const WHITE_LABEL_MIRRORS = ["voembed.net", "ansembed.net"];
if (
  process.env.NODE_ENV !== "production" &&
  WHITE_LABEL_MIRRORS.some((d) => !VIDMOLY_WHITE_LABEL_DOMAINS.includes(d))
) {
  console.warn(
    "[client-vidmoly] WHITE_LABEL_MIRRORS diverge de lib/player/vidmolyDomains",
  );
}

function domainCandidates(embedUrl) {
  if (/ansembed\.net/i.test(embedUrl)) return ["ansembed.net"];
  // voembed slugs DO resolve on the vidmoly.* mirrors (verified), so unlike
  // ansembed we keep them as fallbacks after its own host.
  if (/voembed\.net/i.test(embedUrl)) return ["voembed.net", ...VIDMOLY_DOMAINS];
  return [...VIDMOLY_DOMAINS, ...WHITE_LABEL_MIRRORS];
}

const M3U8_PATTERNS = [
  /file:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/,
  /sources:\s*\[\s*\{[^}]*file:\s*['"]([^'"]+)['"]/,
  /<source\s+src=['"]([^'"]+\.m3u8[^'"]*)['"]/,
  /['"](https?:\/\/[^'"\s]+\.m3u8[^'"\s]*)['"]/,
  /file:\s*['"]([^'"]+)['"]/,
];

function findMasterUrl(html) {
  for (const p of M3U8_PATTERNS) {
    const m = html.match(p);
    if (m && m[1] && m[1].startsWith("http")) return m[1];
  }
  return null;
}

async function fetchEmbed(url, signal) {
  // Browser fetch — we can't set User-Agent or Referer (forbidden headers
  // for cross-origin). Browser sends our own origin as Referer, which is
  // fine: vidmoly.biz reflects any Origin and doesn't appear to validate
  // Referer on the HTML embed page itself (the CDN token does the real
  // anti-leech). credentials:"omit" keeps third-party cookies out of the
  // request (we don't have any vidmoly cookies and sending them would
  // disable CORS reflection on some setups).
  /* Deja demandee par le script du <head> (lib/watch/earlySource.ts), avant
     meme ce bundle : on la reprend. Une fois, et seulement fraiche. */
  const tot = globalThis.__asEmbed;
  if (tot?.url === url) {
    delete globalThis.__asEmbed;
    const html = Date.now() - tot.at < 30_000 ? await tot.p : null;
    if (html) return { html, status: 200 };
  }
  const res = await fetch(url, {
    method: "GET",
    credentials: "omit",
    redirect: "follow",
    signal,
  });
  if (!res.ok) return { html: null, status: res.status };
  return { html: await res.text(), status: res.status };
}

/* Le domaine n°2 ne doit pas attendre que le n°1 ait fini.
   Les candidats etaient essayes strictement l'un apres l'autre : un domaine qui
   met 2 s a repondre — ou qui ne repond pas — repoussait tout le reste d'autant,
   alors que c'est le poste le plus lent du demarrage (2,2 s mesurees le
   20/09/2026 sur ansembed). On garde donc l'ORDRE (le premier qui aboutit
   gagne, et l'ordre porte un raisonnement : cf. domainCandidates) mais on
   arrete d'attendre : passe ce delai, le suivant part en parallele.
   Un echec immediat (connexion refusee sur un vidmoly.* bloque) enchaine tout
   de suite, sans attendre le delai. */
const RELANCE_MS = 700;

async function essayeDomaine(embedUrl, domain, signal, t0, refus = {}) {
  const url = embedUrl.replace(VIDMOLY_HOST_RE, domain);
  let html, status;
  try {
    ({ html, status } = await fetchEmbed(url, signal));
  } catch (e) {
    if (signal?.aborted) return null;
    // CORS rejection surfaces as a TypeError in fetch — keep trying other
    // domains before giving up so we don't bail on a single hop.
    dlog(`[client-vidmoly] ${domain} fetch threw: ${e.message}`);
    return null;
  }
  if (!html) {
    dlog(`[client-vidmoly] ${domain} HTTP ${status}`);
    refus[domain] = status;
    return null;
  }
  if (html.length < 500) {
    dlog(`[client-vidmoly] ${domain} body too short (${html.length}b)`);
    return null;
  }
  const masterUrl = findMasterUrl(html);
  if (masterUrl) {
    dlog(
      `[client-vidmoly] HIT ${domain} (${Date.now() - t0}ms) → ${masterUrl.slice(0, 90)}…`
    );
    /* Le CDN du flux est une AUTRE origine que l'embed, et on vient seulement
       d'apprendre son nom : il tourne (prx-am-o-1.vmpx.online,
       prx-1546-ant.vmpx.online…), donc aucun preconnect ecrit dans la page ne
       peut le couvrir. On ouvre la connexion ici, pendant que le lecteur finit
       de monter — sinon son DNS + TCP + TLS se paient au moment ou hls.js
       demande le manifeste. */
    preconnectOrigin(masterUrl);
    retiensCdn(masterUrl); // le prochain survol l'ouvrira d'avance
    // …et on va chercher le manifeste tout de suite : hls.js le lira en memoire
    // au lieu d'un aller-retour (cf. lib/watch/hlsPreload).
    prechargeManifeste(masterUrl);
    return { masterUrl };
  }
  dlog(`[client-vidmoly] ${domain} no m3u8 in ${html.length}b body`);
  return null;
}

/** La premiere tentative qui ABOUTIT, sans attendre les autres. */
function premierSucces(essais) {
  return new Promise((resolve) => {
    let restants = essais.length;
    if (!restants) return resolve(null);
    essais.forEach((p) =>
      p.then((r) => {
        if (r) resolve(r);
        else if (--restants === 0) resolve(null);
      }),
    );
  });
}

export async function extractVidmolyClient(embedUrl, { signal } = {}) {
  const t0 = Date.now();
  const domaines = domainCandidates(embedUrl);
  const enCours = new Map(); // domaine -> promesse en vol
  const reglees = new Set(); // ceux qui ont deja rendu leur verdict
  const attends = (ms) => new Promise((r) => setTimeout(r, ms));
  const refus = {}; // domaine -> statut HTTP d'un refus LU (pas une panne reseau)
  const lance = (domain) =>
    essayeDomaine(embedUrl, domain, signal, t0, refus)
      .catch(() => null)
      .then((r) => (reglees.add(domain), r));

  for (const domain of domaines) {
    const essai = lance(domain);
    enCours.set(domain, essai);
    // Soit un candidat aboutit, soit celui-ci s'avoue vaincu, soit le delai
    // tombe — dans les trois cas on passe au suivant (le premier cas sort).
    const gagnant = await Promise.race([
      ...[...enCours.values()].map((p) => p.then((r) => (r ? r : new Promise(() => {})))),
      essai.then(() => null),
      attends(RELANCE_MS).then(() => null),
    ]);
    if (gagnant) return gagnant;
    if (signal?.aborted) return { error: "aborted" };
  }
  /* Plus de candidat a lancer. Mais pour ansembed la liste n'en contenait qu'UN
     (cf. domainCandidates) : `RELANCE_MS` n'a donc jamais rien relance, et si
     cette unique requete PEND, rien ne repart — on attend l'abandon a 6 s
     (UniversalPlayer) pour un hote qui aurait tres bien repondu a la seconde
     tentative. C'est le pire cas du poste le plus lent du demarrage.
     On en relance donc une, la meme, et seulement si la premiere n'a pas encore
     rendu son verdict : un echec franc n'a aucune raison d'etre rejoue. La
     boucle ci-dessus a deja laisse passer RELANCE_MS, le delai est donc deja
     ecoule ici. */
  const encore = [...enCours.values()];
  if (domaines.length === 1 && !reglees.has(domaines[0]) && !signal?.aborted) {
    dlog(`[client-vidmoly] relance ${domaines[0]} (${Date.now() - t0}ms)`);
    encore.push(lance(domaines[0]));
  }
  /* La PREMIERE qui aboutit, pas la derniere qui finit : un `Promise.all` ici
     laissait une requete pendante annuler le benefice de sa propre relance. */
  const gagnant = await premierSucces(encore);
  if (gagnant) return gagnant;
  if (signal?.aborted) return { error: "aborted" };
  /* `refus` : l'hote d'origine a REPONDU non (404 supprimee, 503 « Video
     Processing » pendant un reencodage). Son <iframe> montrerait la meme page :
     le lecteur bascule au lieu de l'ouvrir (Beyond the Boundary ep. 1 restait
     sans image, 12/12/2026). */
  return { error: "no source found on any vidmoly domain", refus: refus[domaines[0]] };
}

/* ── Extraction anticipee ──────────────────────────────────────────────────
   La page de lecture connait l'URL de l'embed des la reponse de
   /api/v2/source ; le lecteur, lui, ne la lance qu'une fois son propre code
   telecharge et monte, puis ce module importe a son tour. Mesure du
   18/09/2026 (ansembed, One Piece) : l'embed partait a 1,29 s alors que
   /source avait repondu a 0,4 s. La page lance donc l'extraction tout de
   suite (warmVidmolyClient) et le lecteur reprend la promesse
   (takeWarmVidmoly).

   A usage UNIQUE et 60 s au plus : le jeton du master est lie a l'IP et a
   l'instant ; un retour sur le meme lecteur plus tard refait une extraction
   fraiche, comme avant. Jamais d'abort ici — le lecteur garde son propre
   delai de 6 s par-dessus. */
const warmExtractions = new Map();
const warmAt = new Map();
/* Le resultat d'une extraction deja TERMINEE, lisible sans attendre : le
   lecteur le prend des son premier rendu, sans passer par « Chargement… »
   (10/12/2026). */
const warmResolved = new Map();
/* Celle que le lecteur vient de prendre (12/12/2026). Il la prend des son premier
   rendu ; la page relancait alors, dans ses effets, une extraction identique que
   plus personne n'attendait. */
const PRISE_MS = 5_000;
const prises = new Map();
const priseRecente = (embedUrl) => {
  const e = prises.get(embedUrl);
  return e && Date.now() - e.at < PRISE_MS ? e.p : null;
};

/* `maxAgeMs` (10/12/2026) : a l'intention de regarder, une extraction de plus
   de 40 s est refaite — son jeton aurait expire peu apres le clic. */
export function warmVidmolyClient(embedUrl, { maxAgeMs } = {}) {
  if (!embedUrl || priseRecente(embedUrl)) return;
  if (warmExtractions.has(embedUrl)) {
    if (!maxAgeMs || Date.now() - (warmAt.get(embedUrl) || 0) < maxAgeMs) return;
    warmExtractions.delete(embedUrl);
  }
  const p = extractVidmolyClient(embedUrl);
  warmExtractions.set(embedUrl, p);
  warmAt.set(embedUrl, Date.now());
  warmResolved.delete(embedUrl);
  p.then((r) => {
    if (!r?.masterUrl && warmExtractions.get(embedUrl) === p) warmExtractions.delete(embedUrl);
    else if (r?.masterUrl && warmExtractions.get(embedUrl) === p) warmResolved.set(embedUrl, r);
  });
  setTimeout(() => {
    if (warmExtractions.get(embedUrl) === p) {
      warmExtractions.delete(embedUrl);
      warmResolved.delete(embedUrl);
    }
  }, 60_000);
}

/**
 * Le master deja extrait pour cet embed, SANS consommer la reprise : la page
 * info s'en sert pour juger l'hote (le manifeste repond-il ? le premier segment
 * aussi ?) alors que le lecteur, lui, doit encore pouvoir reclamer la promesse
 * au moment ou il monte. `null` si rien n'a ete lance, ou si l'extraction a
 * echoue — et c'est un verdict, pas un incident.
 */
export async function peekWarmVidmoly(embedUrl) {
  const p = warmExtractions.get(embedUrl) || priseRecente(embedUrl);
  if (!p) return null;
  try {
    return (await p)?.masterUrl || null;
  } catch {
    return null;
  }
}

/** La promesse anticipee pour cet embed, retiree du cache ; `null` sinon. */
export function takeWarmVidmoly(embedUrl) {
  const p = warmExtractions.get(embedUrl) || priseRecente(embedUrl); // lecteur remonte aussitot
  if (!p) return null;
  prises.set(embedUrl, { p, at: Date.now() });
  warmExtractions.delete(embedUrl);
  warmResolved.delete(embedUrl);
  return p;
}

/** Comme takeWarmVidmoly, mais seulement si l'extraction est DEJA terminee :
    son resultat `{ masterUrl }` tout de suite, sinon `null` (rien consomme). */
export function takeWarmVidmolySync(embedUrl) {
  const r = warmResolved.get(embedUrl);
  if (!r?.masterUrl || !warmExtractions.has(embedUrl)) return null;
  prises.set(embedUrl, { p: warmExtractions.get(embedUrl), at: Date.now() });
  warmExtractions.delete(embedUrl);
  warmResolved.delete(embedUrl);
  return r;
}

/**
 * Split episodes (lib/multipartEpisodes.js): extract EVERY part, then merge
 * their playlists into a single continuous stream served from a blob: URL.
 *
 * Doing the merge here — rather than teaching the player about parts — is what
 * keeps the exception from leaking: from `<MediaPlayer>` down, this is one
 * ordinary HLS source of the full duration, so seeking, the scrubber, watch
 * progress and the OP/ED overlay need no special case at all.
 *
 * Returns `{ masterUrl, duration, revoke }` on success. `revoke` MUST be called
 * when the source goes away: blob: URLs are pinned for the lifetime of the
 * document, so without it every server switch leaks a playlist.
 */
export async function extractVidmolyMultipartClient(embedUrls, { signal } = {}) {
  const t0 = Date.now();
  const masters = [];
  for (const embedUrl of embedUrls) {
    const res = await extractVidmolyClient(embedUrl, { signal });
    if (!res.masterUrl) {
      return { error: `part ${masters.length + 1}/${embedUrls.length}: ${res.error}` };
    }
    masters.push(res.masterUrl);
  }

  const blobs = [];
  const revoke = () => {
    for (const url of blobs) URL.revokeObjectURL(url);
    blobs.length = 0;
  };
  try {
    const { mergeHlsPlaylists } = await import("./hlsMerge.js");
    const merged = await mergeHlsPlaylists(masters, {
      fetchText: async (url) => {
        const res = await fetch(url, { credentials: "omit", signal });
        if (!res.ok) throw new Error(`HTTP ${res.status} on ${url.slice(0, 80)}`);
        return res.text();
      },
      publish: (text) => {
        const url = URL.createObjectURL(
          new Blob([text], { type: "application/vnd.apple.mpegurl" }),
        );
        blobs.push(url);
        return url;
      },
    });
    dlog(
      `[client-vidmoly] merged ${masters.length} parts (${Date.now() - t0}ms) → ` +
        `${Math.round(merged.duration)}s, ${merged.variants} variant(s)`,
    );
    return { masterUrl: merged.url, duration: merged.duration, revoke };
  } catch (e) {
    revoke();
    if (signal?.aborted) return { error: "aborted" };
    return { error: `merge failed: ${e.message}` };
  }
}
