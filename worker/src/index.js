/**
 * AniScroll HLS proxy — Cloudflare Worker edition.
 *
 * Same contract as /api/v2/proxy/m3u8 on the Next.js side:
 *   GET https://<worker>/?url=<encoded>&referer=<optional>&vcookie=<optional>
 *
 * Why a Worker:
 *   - Vercel Fast Origin Transfer is metered (10 GB free), and every .ts segment
 *     goes through the proxy. A single popular episode burns 200-700 MB.
 *   - Cloudflare Workers have unmetered bandwidth + global edge cache. We can
 *     keep the Vercel proxy as a fallback (NEXT_PUBLIC_PROXY_BASE unset) while
 *     production points everything at the Worker.
 *
 * VOE cookie handling:
 *   The Next.js side already captures VOE's DDoS-Guard cookies during extract.
 *   To make the cookie available to the Worker without a shared store, the
 *   extractor embeds it as `vcookie=` in the playback URL handed to the client.
 *   The Worker reads it back here and forwards it as the `Cookie` header.
 *
 * This Worker also serves a few endpoints offloaded from Vercel to cut Fluid
 * Active CPU — see ./edge-endpoints.js (/w/status, /w/broadcast, /w/track).
 */

import { handleEdgeEndpoint } from "./edge-endpoints.js";

// CDNs that genuinely need single-flight requests per IP. Keep this list short
// — every entry slows down playback for that host. Only VOE's
// cloudwindow-route.com is documented to 403 on parallel hits.
const SERIALIZED_HOST_PATTERNS = [/cloudwindow-route\.com$/];
const serialQueues = new Map(); // host -> promise tail

function shouldSerialize(host) {
  return SERIALIZED_HOST_PATTERNS.some((re) => re.test(host));
}

async function serializedFetch(targetUrl, init) {
  const host = new URL(targetUrl).hostname;
  if (!shouldSerialize(host)) return fetch(targetUrl, init);
  const prev = serialQueues.get(host) || Promise.resolve();
  let release;
  const ours = new Promise((r) => (release = r));
  serialQueues.set(host, ours);
  try {
    await prev;
    return await fetch(targetUrl, init);
  } finally {
    release();
    if (serialQueues.get(host) === ours) serialQueues.delete(host);
  }
}

// Mirrors the host → referer logic from pages/api/v2/proxy/m3u8.js so direct
// links built by the client (which don't carry a referer query param for
// historical reasons) still authenticate against the upstream CDN.
function detectReferer(targetUrl) {
  if (
    targetUrl.includes("kwik.") ||
    targetUrl.includes("uwucdn.") ||
    targetUrl.includes("owocdn.") ||
    targetUrl.includes("nextcdn.") ||
    targetUrl.includes("files.nextcdn.")
  ) {
    return { referer: "https://kwik.cx/", origin: "https://kwik.cx" };
  }
  if (targetUrl.includes("animepahe.")) {
    return { referer: "https://animepahe.ru/", origin: null };
  }
  let host;
  try {
    host = new URL(targetUrl).hostname;
  } catch {
    host = "";
  }
  if (
    targetUrl.includes("megaup.") ||
    targetUrl.includes("stormshade") ||
    targetUrl.includes("mgstatics.") ||
    /rrr\.[a-z0-9]+\.(site|com|xyz)/.test(targetUrl) ||
    /[a-z]+\d+\.(xyz|live|site)/.test(host)
  ) {
    return { referer: "https://megaup.cc/", origin: "https://megaup.cc" };
  }
  if (targetUrl.includes("sibnet.ru")) {
    return {
      referer: "https://video.sibnet.ru/",
      origin: "https://video.sibnet.ru",
    };
  }
  if (targetUrl.includes("sendvid.")) {
    return { referer: "https://sendvid.com/", origin: "https://sendvid.com" };
  }
  if (targetUrl.includes("vmwesa.") || targetUrl.includes("vidmoly.")) {
    return { referer: "https://vidmoly.net/", origin: "https://vidmoly.net" };
  }
  if (
    targetUrl.includes("mewstream.buzz") ||
    targetUrl.includes("lostproject.club") ||
    targetUrl.includes("megaplay.buzz")
  ) {
    return { referer: "https://megaplay.buzz/", origin: "https://megaplay.buzz" };
  }
  return { referer: null, origin: null };
}

function typeSur(type) {
  return !type || /html|xml|svg|script/i.test(type) ? "application/octet-stream" : type;
}

/* V4N-4 (29/11/2026) : un navigateur qui annonce un AUTRE site (son lecteur
   branche sur notre proxy, sur notre quota) est refuse. Sans Origin (<video>,
   VLC, ffmpeg, scripts, serveur) : inchange. « null » (redirection, fichier
   local) reste admis ; gstatic = le recepteur Chromecast par defaut. */
const ORIGINES_ADMISES = [
  /^https?:\/\/([\w-]+\.)*aniscroll\.com(:\d+)?$/i,
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})(:\d+)?$/i,
  /^https:\/\/(aniscroll|new-?ani-?scroll)[\w-]*\.vercel\.app$/i,
  /^https:\/\/www\.gstatic\.com$/i,
];
function origineRefusee(request) {
  const o = request.headers.get("origin");
  return !!o && o !== "null" && !ORIGINES_ADMISES.some((re) => re.test(o));
}

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, Content-Type",
    "Access-Control-Expose-Headers":
      "Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Aniscroll-Cache",
    ...extra,
  };
}

async function handle(request, env, ctx) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  const reqUrl = new URL(request.url);
  const url = reqUrl.searchParams.get("url");
  const referer = reqUrl.searchParams.get("referer");
  const vcookie = reqUrl.searchParams.get("vcookie");
  // Download mode. When set, the response is served as `Content-Disposition:
  // attachment` so the browser saves it. For binary content (.mp4 / .ts /
  // single segments) this works directly. For .m3u8 we rewrite the manifest
  // with ABSOLUTE proxy URLs (instead of relative-to-proxy ones) and serve
  // it as a downloadable playlist file — the user opens it in VLC / mpv /
  // yt-dlp / ffmpeg which then fetches the segments directly from Cloudflare
  // (zero Vercel transit). Free CF Workers cap subrequests at 50/req which
  // is below the ~240-segment count of a typical 24-min HLS episode, so we
  // intentionally don't concat server-side here.
  const isDownload = reqUrl.searchParams.get("dl") === "1";
  const downloadFilename = reqUrl.searchParams.get("filename") || null;
  // `warm` : marque des anciens appels de prechauffage (avant le 27/11/2026).
  // Une requete qui la porte ne rechauffe rien a son tour.
  const warmDepth = Math.max(0, parseInt(reqUrl.searchParams.get("warm") || "0", 10) || 0);

  if (!url) {
    return new Response(JSON.stringify({ error: "Missing url parameter" }), {
      status: 400,
      headers: corsHeaders({ "Content-Type": "application/json" }),
    });
  }

  let targetUrl;
  try {
    targetUrl = decodeURIComponent(url);
  } catch {
    targetUrl = url;
  }

  let targetOrigin;
  try {
    targetOrigin = new URL(targetUrl).origin;
  } catch {
    return new Response(JSON.stringify({ error: "Bad target URL" }), {
      status: 400,
      headers: corsHeaders({ "Content-Type": "application/json" }),
    });
  }

  const auto = detectReferer(targetUrl);
  const finalReferer = referer
    ? decodeURIComponent(referer)
    : auto.referer || targetOrigin + "/";
  const finalOrigin = auto.origin || targetOrigin;

  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Referer: finalReferer,
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9,fr;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Sec-Fetch-Dest": "video",
    "Sec-Fetch-Mode": "no-cors",
    "Sec-Fetch-Site": "cross-site",
  };
  /* anime-sama /api/lien.php (format du 12/11/2026 : l'adresse d'un episode
     se demande a part) refuse `Sec-Fetch-Site: cross-site` par un 403
     {"erreur":"origine"} ; il repond a une requete same-origin, comme celle de
     sa propre page. Mesure du 13/11/2026. Les pages HTML gardent les en-tetes
     ci-dessus, qui marchent. */
  if (/^https:\/\/(www\.)?anime-sama\.[a-z]+\/api\//i.test(targetUrl)) {
    headers["Sec-Fetch-Dest"] = "empty";
    headers["Sec-Fetch-Mode"] = "cors";
    headers["Sec-Fetch-Site"] = "same-origin";
  }
  // Origin is only set when actually needed (some CDNs reject when it's
  // present for same-origin asset fetches — sibnet's video pipeline being
  // the canonical case where Origin: video.sibnet.ru caused a 400).
  if (
    finalOrigin &&
    !targetUrl.includes("sibnet.ru") &&
    !targetUrl.includes("acek-cdn.com")
  ) {
    headers.Origin = finalOrigin;
  }
  // Range handling. Browsers open <video> MP4s with `Range: bytes=0-`; if we
  // forwarded that, upstream would answer 206 — and cache.put REJECTS 206
  // partials, so MP4s would never be cacheable. A 200 is a valid answer to
  // `bytes=0-`, so we upgrade that opening request to a full fetch (200 →
  // cacheable). Real mid-file ranges (seeks) are forwarded as-is and served
  // uncached on miss; once the full 200 is stored, cache.match slices 206s
  // out of it directly at the edge (see lookup below).
  const rangeHeader = request.headers.get("range");
  const isOpeningRange = !rangeHeader || /^bytes=0-$/i.test(rangeHeader.trim());
  if (rangeHeader && !isOpeningRange) headers.Range = rangeHeader;
  if (vcookie) {
    try {
      headers.Cookie = decodeURIComponent(vcookie);
    } catch {
      headers.Cookie = vcookie;
    }
  }

  // CF edge cache lookup — the same URL across viewers hits this and skips
  // the upstream fetch entirely. Critical for the proxy-routed hosts: most
  // segments after the first viewer are free.
  const cache = caches.default;
  // Normalise the cache key by stripping vcookie (per-user) and download
  // params — the upstream bytes are identical, only the wrapper differs.
  // `warm` is stripped too so a pre-warm subrequest stores under the SAME key
  // the player's plain request later looks up (otherwise the warm would be a
  // wasted miss).
  const cacheKeyUrl = new URL(reqUrl);
  cacheKeyUrl.searchParams.delete("vcookie");
  cacheKeyUrl.searchParams.delete("dl");
  cacheKeyUrl.searchParams.delete("filename");
  cacheKeyUrl.searchParams.delete("warm");
  cacheKeyUrl.searchParams.delete("nx");
  // Lecture anticipee (cf. la reecriture des playlists megaplay) : lancee des
  // l'arrivee de la requete, en parallele de sa propre reponse.
  const aAnticiper = reqUrl.searchParams.getAll("nx");
  if (aAnticiper.length && ctx && request.method === "GET" && !isDownload) {
    ctx.waitUntil(lireEnAvance(aAnticiper, referer, `${reqUrl.origin}${reqUrl.pathname}`));
  }
  const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });
  // The LOOKUP carries the client's Range header: cache.match slices a stored
  // full 200 into the requested 206 directly at the edge (documented Cache API
  // behaviour) — that's what makes MP4 seeks instant on a warm cache.
  const cacheLookup = rangeHeader && !isOpeningRange
    ? new Request(cacheKeyUrl.toString(), {
        method: "GET",
        headers: { Range: rangeHeader },
      })
    : cacheKey;
  // Only use cache for GET. (HEAD doesn't have a body to cache.)
  if (request.method === "GET" && !isDownload) {
    const cached = await cache.match(cacheLookup);
    if (cached) {
      // Rebuild so headers are mutable (cache.match responses are immutable).
      // Les segments mis en cache AVANT `corrigeTypeVideo` gardent 24 h leur
      // faux type image : on le corrige aussi a la lecture.
      const c = await corrigeTypeVideo(cached.body, cached.headers.get("content-type"), url);
      const hit = new Response(c.body, cached);
      if (c.type) hit.headers.set("Content-Type", typeSur(c.type));
      // V4N-1 : y compris les copies mises en cache avant le correctif.
      hit.headers.set("Content-Security-Policy", "sandbox");
      hit.headers.set("X-Content-Type-Options", "nosniff");
      if (c.retaille) hit.headers.delete("Content-Length");
      hit.headers.set("X-Aniscroll-Cache", "HIT");
      return hit;
    }
  }

  let response;
  // Manual redirect handling.
  //
  // Cloudflare's `fetch(..., { redirect: "follow" })` does NOT carry our
  // explicit headers across the redirect — it issues a fresh request without
  // Referer/Origin, which some CDNs (sibnet's dv97/cvnXX hop chain is the
  // canonical case) reject with 400. We follow manually so every hop keeps
  // the same User-Agent + Referer the original request had, AND so any
  // Set-Cookie a hop hands out is replayed on the next hop.
  let currentUrl = targetUrl;
  let currentHeaders = { ...headers };
  const MAX_REDIRECTS = 5;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    response = await serializedFetch(currentUrl, {
      headers: currentHeaders,
      redirect: "manual",
    });
    // Single retry on 403 (cold CDN hit) — applies only to the FINAL hop.
    if (response.status === 403 && i === 0) {
      await new Promise((r) => setTimeout(r, 300));
      response = await serializedFetch(currentUrl, {
        headers: currentHeaders,
        redirect: "manual",
      });
    }
    // Not a redirect → done. 3xx without Location is also "done" (treated
    // as terminal so we don't loop forever on a broken upstream).
    const status = response.status;
    const isRedirect = status >= 300 && status < 400 && status !== 304;
    const location = isRedirect ? response.headers.get("location") : null;
    if (!isRedirect || !location) break;
    // Resolve protocol-relative + relative URLs against the current URL.
    let next;
    try {
      next = new URL(location, currentUrl).toString();
    } catch {
      break;
    }
    // Carry any Set-Cookie the hop issued into the next hop's Cookie header.
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      // Keep only the `key=value` pair from each Set-Cookie (strip path /
      // expires / domain attributes).
      const pairs = setCookie
        .split(/,\s*(?=[^;]+=)/)
        .map((c) => c.split(";")[0].trim())
        .filter(Boolean)
        .join("; ");
      currentHeaders = {
        ...currentHeaders,
        Cookie: currentHeaders.Cookie
          ? `${currentHeaders.Cookie}; ${pairs}`
          : pairs,
      };
    }
    currentUrl = next;
  }

  /* Reprise megaplay, segment par segment. Leurs CDN meurent EN PLEINE
     LECTURE : la playlist a ete reecrite avec l'hote vivant d'il y a une
     minute, qui rend maintenant 403. Leur lecteur change d'hote a la volee ;
     hls.js reessaie, le lecteur natif d'iOS abandonne — d'ou megaplay
     « aleatoire » sur iPhone. On relit donc la liste des CDN (fraiche) et on
     redemande le MEME chemin au miroir du moment. Playlists exclues : c'est
     leur hote d'origine qui fait foi. */
  if (
    !response.ok &&
    response.status !== 206 &&
    /megaplay\.buzz/i.test(finalReferer || "") &&
    !/\.m3u8(\?|$)/i.test(targetUrl)
  ) {
    response = (await repriseMegaplay(currentUrl, response.status, currentHeaders)) || response;
  }

  // Helper that stores the final response under the normalised cache key
  // before returning it. Skip caching for downloads (Content-Disposition
  // varies per filename), error responses (don't pin a 4xx upstream blip in
  // cache for 24h) and 206 partials (cache.put rejects them by design — the
  // full-200 path populates the cache instead). The put is fire-and-forget:
  // oversized bodies (Cache API caps objects at ~512 MB) just fail silently.
  const respondAndCache = (res) => {
    res.headers.set("X-Aniscroll-Cache", "MISS");
    const okToCache =
      !isDownload && request.method === "GET" && res.status === 200;
    if (okToCache && ctx) {
      ctx.waitUntil(cache.put(cacheKey, res.clone()).catch(() => {}));
    }
    return res;
  };

  if (!response.ok && response.status !== 206) {
    const fatal = [401, 403, 404, 410].includes(response.status)
      ? 410
      : response.status;
    return new Response(
      JSON.stringify({ error: "Upstream error", upstream: response.status }),
      {
        status: fatal,
        headers: corsHeaders({ "Content-Type": "application/json" }),
      },
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const isM3u8 =
    contentType.includes("mpegurl") ||
    contentType.includes("m3u") ||
    targetUrl.includes(".m3u8");

  // Build the proxy URL the manifest will reference for nested resources. We
  // use the SAME origin the client hit so manifest rewrites stay relative to
  // the deployment that served them — works whether you're on the Worker, a
  // preview deploy, or the Vercel fallback.
  const proxyBase = `${reqUrl.origin}${reqUrl.pathname}`;

  if (isM3u8) {
    let body = await response.text();
    const trimmed = body.trim();
    if (trimmed.startsWith("<!") || trimmed.startsWith("<html")) {
      return new Response(
        JSON.stringify({ error: "Got HTML instead of m3u8 stream" }),
        {
          status: 502,
          headers: corsHeaders({ "Content-Type": "application/json" }),
        },
      );
    }

    // Propagate the referer + vcookie to nested requests so segments / keys
    // authenticate the same way the manifest did. In download mode we use
    // the same params (segments and keys still go through this Worker), the
    // only difference is the manifest gets sent as a downloadable file.
    const effectiveReferer = referer ? decodeURIComponent(referer) : auto.referer;
    const refParam = effectiveReferer
      ? `&referer=${encodeURIComponent(effectiveReferer)}`
      : "";
    const cookieParam = vcookie ? `&vcookie=${encodeURIComponent(decodeURIComponent(vcookie))}` : "";

    const toAbsolute = (u) => {
      if (u.startsWith("http")) return u;
      try {
        return new URL(u, targetUrl).toString();
      } catch {
        return u;
      }
    };
    const rewrite = (abs) =>
      `${proxyBase}?url=${encodeURIComponent(abs)}${refParam}${cookieParam}`;

    // Collect the first few resource URLs (in playlist order) as we rewrite, so
    // we can pre-warm them into the edge cache below. For a MASTER playlist these
    // are the variant sub-playlists; for a MEDIA playlist they're the opening
    // .ts/.m4s segments — both are exactly what the player fetches next, and both
    // are where the mewstream/lumiflow CDN's cold-hit latency spikes (measured up
    // to ~5 s on a cache miss). Warming them now, while the manifest is still in
    // flight to the player, means the player's request lands on a HIT instead of
    // paying that spike on the user's first Play / seek.
    const resourceUrls = [];
    const estMegaplay = /megaplay\.buzz/i.test(effectiveReferer || "");
    const miroir = estMegaplay ? await cdnMegaplaySansAttente(ctx) : null;
    /* Qualite la plus BASSE en tete, pour megaplay. Leur CDN bride chaque
       connexion a ~1 Mb/s (100-200 Ko/s mesures le 29/09/2026, en direct
       comme par ce Worker) et leur master liste la 1080p (1,5 Mb/s) en
       premier. Le lecteur natif de Safari demarre sur la PREMIERE variante :
       un segment de 1-3 Mo, 10-25 s d'attente, et le lecteur abandonnait.
       En tete, la 480p (0,65 Mb/s) tient sous le bridage ; l'ABR remonte
       ensuite si le debit le permet. hls.js trie les niveaux lui-meme, il
       n'est pas affecte. */
    if (estMegaplay && /#EXT-X-STREAM-INF/.test(body)) body = variantesCroissantes(body);
    const absolu = (u) => remplaceCdnMort(toAbsolute(u), miroir);
    body = body.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${rewrite(absolu(uri))}"`);
    /* LECTURE ANTICIPEE (megaplay, playlist de segments seulement). Leur CDN
       bride chaque CONNEXION a ~100 Ko/s et hls.js demande les segments un par
       un : 3-4 s pour 4 s de video, premiere image vers 12 s (chrono du
       29/09/2026). Chaque segment porte donc l'adresse des suivants (`nx`) ;
       quand on le sert, on va chercher ceux-la EN PARALLELE vers le cache
       (cf. `lireEnAvance`), et le lecteur les trouve prets. */
    const lignesRessources = body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => absolu(l));
    const anticipe = estMegaplay && !/#EXT-X-STREAM-INF/.test(body);
    let rang = 0;
    body = body.replace(/^(?!#)(.+)$/gm, (line) => {
      const t = line.trim();
      if (!t || t.startsWith("#")) return line;
      const abs = absolu(t);
      resourceUrls.push(abs);
      const suivants = anticipe ? lignesRessources.slice(rang + 1, rang + 1 + LECTURE_AVANCE) : [];
      rang++;
      return rewrite(abs) + suivants.map((n) => `&nx=${encodeURIComponent(n)}`).join("");
    });

    /* PRECHAUFFAGE des segments (refait le 27/11/2026). L'ancienne version
       s'appelait elle-meme (`fetch(rewrite(abs) + "&warm=")`) : Cloudflare
       coupe l'auto-appel d'un Worker sur son propre domaine — la raison meme
       pour laquelle `lireEnAvance` tire l'amont en direct —, donc ni la
       variante ni les 20 segments « chauffes » n'arrivaient jamais en cache.
       Et pour megaplay, c'etait en plus la mauvaise variante : la plus basse,
       quand hls.js part de la plus haute (lib/watch/hlsBandwidth.ts).

       Desormais :
         - un MASTER ne chauffe rien. La playlist de variante pese 1 a 3 Ko et
           le lecteur la demande dans la foulee ; c'est cette demande-la qui
           dit quelle variante il joue VRAIMENT, sans rien deviner ;
         - une playlist de SEGMENTS (celle que le lecteur joue) chauffe un
           echantillon de segments repartis sur toute la duree — un saut
           lointain tombe a cote d'un segment deja en cache —, tires de
           l'amont EN PARALLELE (le CDN megaplay bride chaque connexion, et
           `waitUntil` ne vit que 30 s apres la reponse) et ranges sous la cle
           exacte que le lecteur demandera. Aucune requete facturee : ce sont
           des sous-requetes. */
    if (ctx && !isDownload && warmDepth === 0 && !/#EXT-X-STREAM-INF/.test(body) && resourceUrls.length > 0) {
      /* PAS les premiers segments : le lecteur les demande lui-meme a cet
         instant, et la lecture anticipee (`nx`) prend les suivants. Les
         chauffer en plus les mettait en concurrence avec lui — une version
         d'aout qui chauffait les douze premiers en parallele faisait d'un
         segment froid de 0,5 s une attente de 25 a 78 s. Pour la meme
         raison, on laisse 2 s au premier segment avant de commencer. */
      const segments = resourceUrls
        .filter((u) => !/\.m3u8(\?|$)/i.test(u))
        .slice(PRECHAUFFE_SAUTE);
      const echantillon = [];
      if (segments.length > 0) {
        const pas = Math.max(1, Math.ceil(segments.length / PRECHAUFFE_ECHANTILLONS));
        for (let i = 0; i < segments.length && echantillon.length < PRECHAUFFE_ECHANTILLONS; i += pas) {
          echantillon.push(segments[i]);
        }
      }
      if (echantillon.length) {
        ctx.waitUntil(
          new Promise((r) => setTimeout(r, 2000)).then(() =>
            lireEnAvance(echantillon, effectiveReferer, proxyBase, echantillon.length),
          ),
        );
      }
    }

    // Download mode → emit as attachment so the browser saves the .m3u8
    // playlist. VLC / mpv / yt-dlp / ffmpeg can open it directly and fetch
    // segments straight from the Worker — bytes never touch Vercel.
    if (isDownload) {
      const name = (downloadFilename || "episode.m3u8")
        .replace(/[^\w.-]/g, "_")
        .replace(/\.(ts|mp4)$/i, ".m3u8");
      return new Response(body, {
        status: 200,
        headers: corsHeaders({
          "Content-Type": "application/vnd.apple.mpegurl",
          "Content-Disposition": `attachment; filename="${name}"`,
          // Don't cache downloads — the file points at signed segment
          // URLs whose tokens rotate; serving stale would deliver a
          // playlist with expired links.
          "Cache-Control": "private, no-store",
        }),
      });
    }

    return respondAndCache(
      new Response(body, {
        status: 200,
        headers: corsHeaders({
          "Content-Type": "application/vnd.apple.mpegurl",
          // m3u8 manifests can rotate tokens — short edge cache only.
          "Cache-Control": "public, s-maxage=30, max-age=0",
        }),
      }),
    );
  }

  // Pick a cache policy by content type:
  //   - Binary (.ts / mp4 / keys): 24 h immutable. Token in URL is the cache
  //     key, so a rotation misses cache automatically. This is the bandwidth
  //     win.
  //   - HTML / JS / JSON (anime-sama catalog pages, embed shells, episodes.js,
  //     extractor responses): cap at 60 s. These pages embed short-lived
  //     tokens — caching them for 24 h would re-serve a dead token long after
  //     it expired upstream.
  // Le type CORRIGE decide : un segment deguise en .html est un segment, et
  // merite les 24 h d'un binaire, pas les 60 s d'une page.
  const corrige = await corrigeTypeVideo(response.body, contentType, targetUrl);
  const typeReel = corrige.type || "";
  const isTextContent =
    typeReel.includes("text/html") ||
    typeReel.includes("application/xhtml") ||
    typeReel.includes("application/javascript") ||
    typeReel.includes("text/javascript") ||
    typeReel.includes("application/json") ||
    typeReel.includes("text/plain");
  const cacheControl = isTextContent
    ? "public, s-maxage=60, max-age=0"
    : "public, s-maxage=86400, max-age=3600, immutable";
  const passthroughHeaders = corsHeaders({
    // V4N-1 (29/11/2026) : le type venait de l'URL demandee — une page HTML/SVG
    // servie sous notre domaine executait son script (cookies same-site).
    "Content-Type": typeSur(corrige.type),
    "Content-Security-Policy": "sandbox",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
  });
  const upstreamRange = response.headers.get("content-range");
  const upstreamLength = response.headers.get("content-length");
  if (upstreamRange) passthroughHeaders["Content-Range"] = upstreamRange;
  if (upstreamLength && !corrige.retaille) passthroughHeaders["Content-Length"] = upstreamLength;

  // Download mode for direct binary files (MP4 sources, single .ts blobs):
  // add Content-Disposition so the browser saves instead of inlining.
  // Cache stays public — the file's URL token is its cache key, so a fresh
  // download with the same token hits the edge, and a token rotation
  // automatically misses (just like normal segment serving).
  if (isDownload) {
    const ext = (contentType.includes("mp4") ? "mp4" : "ts");
    const fallbackName = downloadFilename || `episode.${ext}`;
    const safe = fallbackName.replace(/[^\w.-]/g, "_");
    passthroughHeaders["Content-Disposition"] = `attachment; filename="${safe}"`;
  }

  return respondAndCache(
    new Response(corrige.body, {
      status: response.status,
      headers: passthroughHeaders,
    }),
  );
}

/* CDN MORTS de megaplay. Leurs playlists pointent des hotes qui tournent et
   meurent (28/09/2026 : `ajr25.neonsummit.top` rendait 403 a tout le monde).
   Leur propre lecteur ne les lit pas tels quels : il consulte
   `megaplay.buzz/lib/check_domain.json` — `{ fallback, failed: [...] }`, mis a
   jour en continu — et remplace un hote de `failed` par `fallback`. On fait
   pareil en reecrivant la playlist. Liste gardee 5 min par isolat ; si elle ne
   repond pas, on garde la derniere connue, a defaut on ne touche a rien. */
let cdnMemo = null;
async function cdnMegaplay(frais = false) {
  // `frais` : un segment vient d'echouer, la liste a peut-etre bouge — mais pas
  // plus d'une relecture par 20 s et par isolat, pour ne pas la marteler.
  const age = cdnMemo ? Date.now() - cdnMemo.at : Infinity;
  if (age < (frais ? 20 * 1000 : 5 * 60 * 1000)) return cdnMemo;
  try {
    const r = await fetch("https://megaplay.buzz/lib/check_domain.json", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Referer: "https://megaplay.buzz/",
      },
    });
    const j = r.ok ? await r.json() : null;
    if (j && typeof j.fallback === "string" && Array.isArray(j.failed)) {
      cdnMemo = { at: Date.now(), fallback: j.fallback, failed: new Set(j.failed) };
    }
  } catch {
    /* derniere liste connue */
  }
  return cdnMemo;
}

/* `nekotube.cc` refuse souvent NOTRE relais (429 : 9 morceaux sur 14 le 30/12/2026, Overgeared 1), et
   leur `fallback` du moment rendait 403. Cet hote-ci a les memes chemins : 14 sur 14 au meme instant,
   et 6 titres sur 6 verifies. Un refus 429 l'essaie en premier ; une panne, le miroir officiel d'abord. */
const MIROIR_FIXE = "fetch.nexabloom.top";
/** Le meme segment chez un autre hote de megaplay, ou `null` si aucun ne le donne. */
async function repriseMegaplay(adresse, statut, entetes) {
  const officiel = (await cdnMegaplay(true))?.fallback;
  const hotes = statut === 429 ? [MIROIR_FIXE, officiel] : [officiel, MIROIR_FIXE];
  const u = new URL(adresse);
  const depart = u.hostname;
  for (const hote of new Set(hotes)) {
    if (!hote || hote === depart) continue;
    u.hostname = hote;
    try {
      const r = await fetch(u.toString(), { headers: entetes, redirect: "follow" });
      if (r.ok) return r;
      await r.body?.cancel();
    } catch {
      /* hote suivant */
    }
  }
  return null;
}

const LECTURE_AVANCE = 3;

/* Segments chauffes par playlist de segments : 6, tous en parallele — six
   est le nombre de connexions qu'une invocation garde ouvertes a la fois (les
   suivantes attendent leur tour). Un segment megaplay froid arrive a
   ~100-200 Ko/s par connexion (29/09/2026) : au-dela, les derniers ne
   finiraient pas dans les 30 s de `waitUntil`. Sur un episode de 24 min, un
   point chaud toutes les ~4 min de video. */
const PRECHAUFFE_ECHANTILLONS = 6;
/* Les ~30 premieres secondes (a 4 s le segment) : celles du lecteur. */
const PRECHAUFFE_SAUTE = 8;

/** La liste des CDN morts sans BLOQUER une playlist : la derniere connue tout
 *  de suite (meme vieille de plus de 5 min), rafraichie en arriere-plan. On
 *  n'attend que si l'isolat n'en a encore aucune. */
async function cdnMegaplaySansAttente(ctx) {
  const age = cdnMemo ? Date.now() - cdnMemo.at : Infinity;
  if (cdnMemo && age >= 5 * 60 * 1000 && ctx) ctx.waitUntil(cdnMegaplay().catch(() => {}));
  return cdnMemo || cdnMegaplay();
}

/** Met en cache, en parallele, les segments qui suivent — en les tirant
 *  NOUS-MEMES de l'amont. (Un `fetch` vers notre propre domaine ne repasse pas
 *  par le Worker : Cloudflare coupe l'auto-appel, la premiere version ne
 *  mettait donc rien en cache.) La cle est celle que le lecteur demandera :
 *  `?url=…&referer=…`, sans `nx`. Deja en cache : rien a faire. */
async function lireEnAvance(cibles, referer, base, combien = LECTURE_AVANCE) {
  const cache = caches.default;
  const ref = referer ? decodeURIComponent(referer) : "https://megaplay.buzz/";
  const entetes = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Referer: ref,
    Accept: "*/*",
  };
  await Promise.all(
    cibles.slice(0, combien).map(async (cible) => {
      if (/\.m3u8(\?|$)/i.test(cible)) return;
      const q = new URLSearchParams({ url: cible });
      if (referer) q.set("referer", referer);
      const cle = new Request(`${base}?${q.toString()}`, { method: "GET" });
      if (await cache.match(cle)) return;
      try {
        let r = await fetch(cible, { headers: entetes });
        if (!r.ok) {
          // meme reprise que le chemin principal : CDN mort → miroir du moment
          r = (await repriseMegaplay(cible, r.status, entetes)) || r;
        }
        if (!r.ok) return;
        const c = await corrigeTypeVideo(r.body, r.headers.get("content-type") || "", cible);
        const h = corsHeaders({
          "Content-Type": c.type || "application/octet-stream",
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, s-maxage=86400, max-age=3600, immutable",
          "X-Aniscroll-Cache": "WARM",
        });
        // Flux NATIF vers le cache : aucun octet ne passe par du JavaScript
        // (le CPU d'un Worker gratuit est de 10 ms par requete).
        const longueur = r.headers.get("content-length");
        if (longueur && !c.retaille) h["Content-Length"] = longueur;
        await cache.put(cle, new Response(c.body, { status: 200, headers: h }));
      } catch {
        /* une anticipation ratee ne coute rien : le lecteur la demandera */
      }
    }),
  );
}

/** Un master avec ses variantes triees par BANDWIDTH croissante (les
 *  `EXT-X-STREAM-INF` gardent chacune leur URI ; le reste de l'en-tete reste
 *  en tete, dans l'ordre). */
function variantesCroissantes(texte) {
  const lignes = texte.split(/\r?\n/);
  const tete = [];
  const variantes = [];
  let i = 0;
  while (i < lignes.length) {
    const l = lignes[i];
    if (/^#EXT-X-STREAM-INF/i.test(l)) {
      let j = i + 1;
      while (j < lignes.length && (!lignes[j].trim() || lignes[j].startsWith("#"))) j++;
      const bw = Number(/BANDWIDTH=(\d+)/i.exec(l)?.[1] || 0);
      variantes.push({ bw, bloc: lignes.slice(i, j + 1) });
      i = j + 1;
    } else {
      if (l.trim()) tete.push(l);
      i++;
    }
  }
  if (variantes.length < 2) return texte;
  variantes.sort((a, b) => a.bw - b.bw);
  return [...tete, ...variantes.flatMap((v) => v.bloc)].join("\n") + "\n";
}

function remplaceCdnMort(abs, miroir) {
  if (!miroir) return abs;
  try {
    const u = new URL(abs);
    if (!miroir.failed.has(u.hostname)) return abs;
    u.hostname = miroir.fallback;
    return u.toString();
  } catch {
    return abs;
  }
}

/* Segments DEGUISES. MegaCloud (megaplay) sert ses segments MPEG-TS sous des
   noms en .jpg, avec `Content-Type: image/jpeg`. hls.js ne regarde pas le type
   et joue ; le lecteur HLS NATIF d'iOS, lui, s'y fie et refuse le segment —
   megaplay jouait sur PC et restait noir sur iPhone (28/09/2026). On ne touche
   qu'aux reponses annoncees « image/* » : on lit le premier morceau, et s'il
   commence comme du TS (octet de synchro 0x47) ou du fMP4 (`ftyp`/`styp`/
   `moof` a l'octet 4), on corrige le type. Une vraie image passe intacte. */
async function corrigeTypeVideo(body, type, url = "") {
  /* LE CPU D'ABORD (29/09/2026). La premiere version lisait le debut de CHAQUE
     reponse suspecte et faisait passer tout le flux par du JavaScript : sur
     les segments megaplay, plus le decoupage des Range et la lecture
     anticipee, le Worker depassait ses 10 ms de CPU (« exceededCpu », 503 sans
     CORS) — pour tous les sites qui passent par ce proxy, prod comprise.
     Desormais le type se decide sur le NOM : un segment HLS s'appelle
     `seg-…` (megaplay, vidmoly…) ou `….ts`. On le sert en video/mp2t sans
     toucher au flux. Seul un leurre PNG annonce comme tel (`image/png`) est
     lu, pour etre deballe. */
  if (!body) return { body, type };
  if (/^(video|audio)\//i.test(type || "")) return { body, type };
  let chemin = "";
  try {
    chemin = new URL(url).pathname;
  } catch {}
  const estSegment = /\/seg-[^/]+$/i.test(chemin) || /\.ts$/i.test(chemin);
  if (!estSegment) return { body, type };
  if (!/^image\/png/i.test(type || "")) return { body, type: "video/mp2t" };
  const lecteur = body.getReader();
  const premier = await lecteur.read();
  let octets = premier.value || new Uint8Array(0);
  /* LEURRE PNG (cf. tools/opening-detector/oped/megaplay.py, `depng`) : un PNG
     1x1 d'une soixantaine d'octets, puis le vrai MPEG-TS. hls.js retrouve la
     synchro plus loin ; un lecteur natif voit une image et abandonne. On
     saute le PNG et on se cale sur une vraie suite de synchros TS (0x47 tous
     les 188 octets), comme le detecteur. */
  if (octets[0] === 0x89 && octets[1] === 0x50 && octets[2] === 0x4e && octets[3] === 0x47) {
    let acc = octets;
    let fini = premier.done;
    while (acc.length < 16384 && !fini) {
      const r = await lecteur.read();
      if (r.done) fini = true;
      else {
        const n = new Uint8Array(acc.length + r.value.length);
        n.set(acc);
        n.set(r.value, acc.length);
        acc = n;
      }
    }
    let iend = -1;
    for (let i = 8; i < acc.length - 3; i++) {
      if (acc[i] === 0x49 && acc[i + 1] === 0x45 && acc[i + 2] === 0x4e && acc[i + 3] === 0x44) { iend = i; break; }
    }
    const depart = iend >= 0 ? iend + 8 : 0;
    let cale = -1;
    for (let o = depart; o + 564 < acc.length && o < depart + 8192; o++) {
      if (acc[o] === 0x47 && acc[o + 188] === 0x47 && acc[o + 376] === 0x47 && acc[o + 564] === 0x47) { cale = o; break; }
    }
    if (cale >= 0) {
      const tete = acc.subarray(cale);
      const flux = new ReadableStream({
        start(c) {
          c.enqueue(tete);
          if (fini) c.close();
        },
        async pull(c) {
          const { done, value } = await lecteur.read();
          if (done) c.close();
          else c.enqueue(value);
        },
        cancel(r) {
          return lecteur.cancel(r);
        },
      });
      return { body: flux, type: "video/mp2t", retaille: true };
    }
    octets = acc; // pas de TS derriere : on rend tel quel
    const flux = new ReadableStream({
      start(c) {
        c.enqueue(acc);
        if (fini) c.close();
      },
      async pull(c) {
        const { done, value } = await lecteur.read();
        if (done) c.close();
        else c.enqueue(value);
      },
      cancel(r) {
        return lecteur.cancel(r);
      },
    });
    return { body: flux, type };
  }
  const boite = octets.length >= 8
    ? String.fromCharCode(octets[4], octets[5], octets[6], octets[7])
    : "";
  let nouveau = type;
  if (octets[0] === 0x47) nouveau = "video/mp2t";
  else if (boite === "ftyp" || boite === "styp" || boite === "moof") nouveau = "video/mp4";
  const flux = new ReadableStream({
    start(c) {
      if (!premier.done && premier.value) c.enqueue(premier.value);
      if (premier.done) c.close();
    },
    async pull(c) {
      const { done, value } = await lecteur.read();
      if (done) c.close();
      else c.enqueue(value);
    },
    cancel(r) {
      return lecteur.cancel(r);
    },
  });
  return { body: flux, type: nouveau };
}

/* Un morceau demande = un morceau rendu. Le lecteur HLS natif d'iOS demande
   souvent `Range: bytes=0-1` sur un segment et exige un 206 ; le CDN de
   megaplay ignore `Range` et renvoie le fichier entier en 200 — Safari
   abandonne, Chrome s'en moque. D'ou « megaplay marche aleatoirement sur
   iPhone » (28/09/2026). Filet unique en sortie : un 200 complet a une demande
   de morceau est decoupe ici. Borne a 32 Mo (un segment pese 1-8 Mo) : un MP4
   entier ne tient pas en memoire d'isolat, il passe tel quel. `bytes=0-` reste
   servi en 200, reponse valide et que le cache sait garder. */
const DECOUPE_MAX = 32 * 1024 * 1024;
async function honoreRange(request, res) {
  const range = request.headers.get("range");
  const m = range && /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (!m || res.status !== 200 || (m[1] === "0" && m[2] === "")) return res;
  const type = res.headers.get("content-type") || "";
  if (/mpegurl|json|html/i.test(type) && !/video|octet/i.test(type)) return res;
  const annonce = Number(res.headers.get("content-length")) || 0;
  if (annonce > DECOUPE_MAX || !res.body) return res;
  /* Sobre en CPU (29/09/2026 : 10 ms par requete, depasses par la premiere
     version qui recopiait tout le segment). Aucune recopie : on garde les
     morceaux tels qu'ils arrivent et la reponse est un Blob de VUES sur eux.
     Taille annoncee : on s'arrete des que la fin demandee est atteinte (un
     `bytes=0-1` ne lit qu'un morceau). Sinon on lit jusqu'au bout, seul moyen
     de connaitre la taille totale que le lecteur d'iOS attend dans
     Content-Range. */
  const suffixe = m[1] === "";
  if (suffixe && !annonce) return res;
  const debutVoulu = suffixe ? Math.max(0, annonce - Number(m[2])) : Number(m[1]);
  const finVoulue = m[2] === "" || suffixe ? Infinity : Number(m[2]);
  const lecteur = res.body.getReader();
  const morceaux = [];
  let lu = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value);
    lu += value.length;
    if (lu > DECOUPE_MAX) {
      // trop gros pour ce filet : on rend le flux intact
      const flux = new ReadableStream({
        start(c) {
          for (const x of morceaux) c.enqueue(x);
        },
        async pull(c) {
          const r = await lecteur.read();
          if (r.done) c.close();
          else c.enqueue(r.value);
        },
        cancel(r) {
          return lecteur.cancel(r);
        },
      });
      return new Response(flux, { status: 200, headers: res.headers });
    }
    if (annonce && finVoulue !== Infinity && lu > finVoulue) {
      lecteur.cancel().catch(() => {});
      break;
    }
  }
  const taille = annonce || lu;
  const debut = debutVoulu;
  const fin = Math.min(finVoulue, taille - 1);
  const headers = new Headers(res.headers);
  headers.set("Accept-Ranges", "bytes");
  if (debut >= taille || debut > fin) {
    headers.set("Content-Range", `bytes */${taille}`);
    headers.delete("Content-Length");
    return new Response(null, { status: 416, headers });
  }
  const vues = [];
  let pos = 0;
  for (const x of morceaux) {
    const a = Math.max(debut, pos);
    const b = Math.min(fin + 1, pos + x.length);
    if (a < b) vues.push(x.subarray(a - pos, b - pos));
    pos += x.length;
    if (pos > fin) break;
  }
  headers.set("Content-Range", `bytes ${debut}-${fin}/${taille}`);
  headers.set("Content-Length", String(fin - debut + 1));
  return new Response(new Blob(vues), { status: 206, headers });
}

/* LE CACHE DEVANT LE WORKER (Workers Caching, `[cache]` de wrangler.toml)
   garde par defaut une reponse SANS Cache-Control : 2 h pour un 200, 3 min
   pour un 404 ou un 410 (doc Cloudflare, 27/11/2026). Un 410 passager — un
   jeton megaplay expire — serait alors resservi a tout le monde. Toute
   reponse qui n'a pas dit ce qu'elle veut part donc en `no-store` ; celles
   qui veulent etre gardees (segments, playlists, /w/frame, /w/u…) le disent
   deja. */
function sansCacheParDefaut(res) {
  if (!res || res.headers.has("Cache-Control")) return res;
  try {
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch {
    // En-tetes immuables (reponse issue de cache.match ou de fetch) : copie.
    const copie = new Response(res.body, res);
    copie.headers.set("Cache-Control", "no-store");
    return copie;
  }
}

export default {
  async fetch(request, env, ctx) {
    try {
      // Offloaded-from-Vercel endpoints (/w/status, /w/broadcast, /w/track) are
      // routed first; everything else is the HLS/scrape proxy.
      const edge = await handleEdgeEndpoint(request, env, ctx);
      if (edge) return sansCacheParDefaut(edge);
      // V4N-4 : hors /w/ seulement. no-store, sinon le cache devant le Worker
      // pourrait garder le refus et le servir au lecteur legitime.
      if (origineRefusee(request)) {
        return new Response(JSON.stringify({ error: "Forbidden origin" }), {
          status: 403,
          headers: corsHeaders({ "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" }),
        });
      }
      return sansCacheParDefaut(await honoreRange(request, await handle(request, env, ctx)));
    } catch (err) {
      return new Response(
        JSON.stringify({ error: "Proxy failed", detail: String(err) }),
        {
          status: 500,
          headers: corsHeaders({ "Content-Type": "application/json", "Cache-Control": "no-store" }),
        },
      );
    }
  },
};
