import type { NextApiRequest, NextApiResponse } from "next";
import sharp from "sharp";
import { isImageUpload } from "@/lib/upload/media";

/**
 * GET /api/v2/banner-tone?u=<image url>
 *
 * Returns { l: number } — the mean WCAG relative luminance of the top of that
 * image, i.e. the strip the navbar floats over. The caller decides what to do
 * with it (see lib/color/navContrast.ts, which flips the navbar to dark chrome
 * past its threshold).
 *
 * WHY THIS IS A SERVER ROUTE. Reading the pixels in the browser is free — a
 * canvas over the <img> that is already on screen — but the canvas is tainted
 * unless the image was loaded in CORS mode, and AniList's CDN cannot be relied
 * on for that: Cloudflare ignores `Vary: origin` when caching, so whether a
 * request gets `Access-Control-Allow-Origin` back depends on whether that edge
 * PoP happens to hold an Origin-tagged copy. curl sees the header; the browser
 * gets ERR_FAILED because a plain (no-Origin) load populated the cache first —
 * which is exactly what happened on every banner on dev.aniscroll.com.
 *
 * Server-side none of that applies, and the answer is a few bytes that the CDN
 * can hold forever (a banner's pixels never change), so this costs one
 * invocation per banner in existence, not one per page view.
 */

/**
 * The image hosts a hero banner can actually come from, and nothing else: this
 * endpoint fetches whatever URL it is given, so an open list would make it an
 * open proxy and an SSRF hop.
 *
 * TMDB is here because the hero learned to prefer a TMDB backdrop over a
 * low-resolution AniList banner (see lib/images/heroBanner.ts) and this list did
 * not follow. Every one of those pages asked about a host that was refused: a
 * `400` per visit in the console, and — the part that is not console noise — a
 * navbar that kept its default chrome over artwork it had never measured.
 *
 * ET LA MÊME CHOSE EST ARRIVÉE UNE SECONDE FOIS, avec la bannière de profil.
 * Relevé le 02/09/2026 dans la console d'un profil : `400` sur
 * `fanart-proxy.aniscroll.com` — le miroir Cloudflare de fanart.tv, d'où sort
 * désormais la plaque d'un profil (lib/profile/banner.ts). La liste ci-dessous
 * est donc alignée sur celle de `lib/profile/banner.ts` (`ALLOWED_HOSTS`), qui
 * dit ce qu'une bannière a le droit d'être : deux listes qui répondent à la
 * même question doivent nommer les mêmes hôtes, sinon la seconde se fait
 * oublier à chaque fois qu'une source s'ajoute — deux fois sur deux jusqu'ici.
 * Elles restent séparées faute de pouvoir importer l'autre sans traîner le
 * client Turso dans cette fonction.
 */
const ALLOWED_HOSTS = new Set([
  "s4.anilist.co",
  "img.anili.st",
  "image.tmdb.org",
  "assets.fanart.tv",
  "fanart-proxy.aniscroll.com",
  "media.kitsu.io",
  "media.kitsu.app",
]);

/**
 * Share of the image height we judge.
 *
 * The navbar covers the top ~72px of the banner box (360px tall on desktop,
 * 260 on mobile). `object-fit: cover` maps that to different source rows
 * depending on the viewport width, but for the 1900×400-ish files AniList
 * serves it always lands inside the top quarter: rows 0-80 at 1280px wide,
 * 14-86 at 1900px, 47-100 at 2560px. So the top 25% is a good stand-in for a
 * crop the server cannot compute (it doesn't know the viewport), and one that
 * keeps the answer cacheable for every visitor.
 */
const STRIP_FRACTION = 0.25;

const FETCH_TIMEOUT_MS = 6000;
const MAX_BYTES = 8 * 1024 * 1024;

function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const raw = Array.isArray(req.query.u) ? req.query.u[0] : req.query.u;
  if (!raw) return res.status(400).json({ error: "missing u" });

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return res.status(400).json({ error: "bad url" });
  }
  /* Les images importées par les comptes (proxy.aniscroll.com/w/u/…) : leur
     forme exacte seulement, pas tout le Worker. */
  if (!isImageUpload(raw) && (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname))) {
    return res.status(400).json({ error: "host not allowed" });
  }

  try {
    /* S-3 (28/11/2026) : les redirections ne sont plus suivies à l'aveugle —
       chaque saut doit rester sur un hôte autorisé (media.kitsu.io peut
       renvoyer vers media.kitsu.app), trois au plus. */
    const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    let upstream = await fetch(url.toString(), { signal, redirect: "manual" });
    for (let hop = 0; hop < 3 && upstream.status >= 300 && upstream.status < 400; hop++) {
      const next = new URL(upstream.headers.get("location") || "", url);
      if (next.protocol !== "https:" || !ALLOWED_HOSTS.has(next.hostname)) {
        return res.status(400).json({ error: "redirect not allowed" });
      }
      url = next;
      upstream = await fetch(url.toString(), { signal, redirect: "manual" });
    }
    if (!upstream.ok) {
      return res.status(502).json({ error: `upstream ${upstream.status}` });
    }
    /* S-3 : la taille annoncée d'abord, puis lecture coupée à MAX_BYTES
       (avant : tout était téléchargé avant d'être pesé). */
    if (Number(upstream.headers.get("content-length")) > MAX_BYTES) {
      return res.status(413).json({ error: "too large" });
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = upstream.body?.getReader();
    if (!reader) return res.status(502).json({ error: "no body" });
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel().catch(() => {});
        return res.status(413).json({ error: "too large" });
      }
      chunks.push(value);
    }
    const buf = Buffer.concat(chunks);

    const image = sharp(buf);
    const { width, height } = await image.metadata();
    if (!width || !height) {
      return res.status(422).json({ error: "undecodable" });
    }

    // 32×6 is plenty: we want the average tone of a strip, not detail. sharp
    // area-averages on the way down, so every source pixel is counted.
    const { data } = await image
      .extract({
        left: 0,
        top: 0,
        width,
        height: Math.max(1, Math.round(height * STRIP_FRACTION)),
      })
      .resize(32, 6, { fit: "fill" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let sum = 0;
    for (let i = 0; i < data.length; i += 3) {
      sum +=
        0.2126 * srgbToLinear(data[i]) +
        0.7152 * srgbToLinear(data[i + 1]) +
        0.0722 * srgbToLinear(data[i + 2]);
    }
    const l = sum / (data.length / 3);

    // Immutable by nature: the bytes behind an AniList image URL never change
    // (a new artwork gets a new filename). Long s-maxage = the CDN answers
    // every visitor and this function runs once per banner, ever.
    res.setHeader(
      "Cache-Control",
      "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800"
    );
    return res.status(200).json({ l });
  } catch (e: any) {
    // Never fail loudly: the caller treats an error as "keep the default
    // chrome", which is the correct look for the overwhelming majority of
    // banners anyway.
    return res.status(502).json({ error: e?.message || "probe failed" });
  }
}
