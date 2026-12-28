/**
 * Vercel strips `s-maxage` and `stale-while-revalidate` from `Cache-Control`
 * before the response leaves its CDN (measured 30/10/2026: anilist-health sends
 * "public, s-maxage=300, stale-while-revalidate=600", the client gets
 * "public"). A CDN in front of Vercel (Cloudflare) then sees a bare `public`
 * and applies its own default TTL — 2 h, so /source links would outlive their
 * tokens. `CDN-Cache-Control` is forwarded untouched and read by both Vercel
 * (first) and Cloudflare.
 *
 * So: every `Cache-Control` carrying `s-maxage` is mirrored into
 * `CDN-Cache-Control`, unless the route already set one. ~40 call sites, one
 * rule. Vercel keeps the same TTLs (it already preferred CDN-Cache-Control).
 *
 * A PAGE is `no-store` for the BROWSER (24/12/2026), whatever it asked for. With
 * `public, max-age=60` the phone kept a copy it could reopen days later: after
 * Safari killed a heavy page, the visitor landed on an old build of the site,
 * whose hashed files were still cached too. The CDNs keep caching it as before.
 */
import { ServerResponse } from "http";

const PAGE_NAVIGATEUR = "private, no-cache, no-store, max-age=0, must-revalidate";
const estPage = (url = "") => /^\/(?:en|fr)?(?:[/?]|$)/.test(url);

const setHeader = ServerResponse.prototype.setHeader;
ServerResponse.prototype.setHeader = function (name, value) {
  if (typeof name !== "string" || name.toLowerCase() !== "cache-control") return setHeader.call(this, name, value);
  if (String(value).includes("s-maxage") && !this.hasHeader("cdn-cache-control")) {
    setHeader.call(this, "CDN-Cache-Control", value);
  }
  // Every page that says "public" also states its CDN lifetime, here or itself.
  if (/^public\b/.test(String(value)) && estPage(this.req?.url) && !this.req?.headers["x-nextjs-data"]) {
    return setHeader.call(this, name, PAGE_NAVIGATEUR);
  }
  return setHeader.call(this, name, value);
};
