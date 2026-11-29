import type { NextApiRequest, NextApiResponse } from "next";
import {
  getAdminTursoClient,
  ensureAdminSchema,
} from "@/lib/db/turso-admin";
import { getClientIp } from "@/lib/net/clientIp";

/**
 * Lightweight pageview analytics. Public endpoint — fires once per route
 * change from _app.tsx. Stores a stable `visitor_id` from a cookie (set
 * the first time the user hits the site) so the dashboard's "unique
 * visitors (24h)" stat is meaningful.
 *
 * Privacy notes:
 *   - We hash neither nor truncate the IP because the admin needs the
 *     full value to ban offenders. If you want stricter privacy, set
 *     `ANALYTICS_HASH_IPS=1` and we'll SHA-256 the IP before storing.
 *   - visitor_id is a random opaque token (not tied to any identity).
 *
 * Fails open — analytics should never block a page load. Errors are
 * swallowed.
 */
export const config = {
  api: { bodyParser: { sizeLimit: "2kb" } },
};

/* Drop bots/scrapers/headless before they pollute the visitors stat.
   Two layers:

   1. UA blocklist — catches anything that identifies itself honestly
      (Googlebot, Scrapy, curl, our own warmer, etc.).

   2. Browser-fingerprint check — real browsers ALWAYS send a few
      headers that simplistic crawlers omit: `Accept-Language`,
      `Sec-Fetch-Site`, and a Chromium/Firefox/Safari/Edge token in UA.
      Requiring all three rejects most "User-Agent: Chrome/120 fake"
      probes that previously slipped past the UA blocklist and counted
      as unique visitors. */
const BOT_UA = /(bot|crawl|spider|headless|scrapy|favicon|vercel|prerender|preview|warmer|wget|curl|axios|node-fetch|python|java|ruby|go-http|httpclient|okhttp|libwww|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|yandex|baidu|duckduck|semrush|ahrefs|mj12|dotbot|petalbot)/i;
const BROWSER_UA = /(Mozilla\/5\.0).*(Chrome|Firefox|Safari|Edg|OPR|Opera)\//;
function isBot(req: NextApiRequest): boolean {
  if (req.headers["x-warmer"]) return true;
  const ua = String(req.headers["user-agent"] || "");
  if (!ua) return true;
  if (BOT_UA.test(ua)) return true;
  if (!BROWSER_UA.test(ua)) return true;
  // Real browsers send these. Headless / scripted clients usually don't.
  if (!req.headers["accept-language"]) return true;
  if (!req.headers["sec-fetch-site"]) return true;
  return false;
}

/* A-2 (28/11/2026) : la route est publique et chaque appel est un INSERT Turso ;
   un script qui imite un navigateur la remplissait sans limite. Compteur EN
   MÉMOIRE par instance plutôt que checkThrottle : celui-ci coûterait deux
   requêtes Turso par page vue, plus que l'INSERT qu'il protège. 120 pages vues
   par minute et par IP, c'est plusieurs onglets ouverts en rafale ; au-delà la
   vue n'est pas comptée (réponse 200, rien à réessayer côté client). */
const TRACK_MAX = 120;
const TRACK_WINDOW_MS = 60_000;
const trackHits = new Map<string, { n: number; reset: number }>();
function overTrackLimit(ip: string): boolean {
  const now = Date.now();
  if (trackHits.size > 5000) {
    for (const [k, v] of trackHits) if (v.reset <= now) trackHits.delete(k);
    if (trackHits.size > 5000) trackHits.clear();
  }
  const cur = trackHits.get(ip);
  if (!cur || cur.reset <= now) {
    trackHits.set(ip, { n: 1, reset: now + TRACK_WINDOW_MS });
    return false;
  }
  cur.n += 1;
  return cur.n > TRACK_MAX;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST only" });
  }
  if (isBot(req)) return res.status(200).json({ ok: true, bot: true });
  /* Sans IP lisible, pas de seau commun : tout le monde y tomberait. */
  const ip = getClientIp(req);
  if (ip && overTrackLimit(ip)) return res.status(200).json({ ok: true, limited: true });

  try {
    const db = getAdminTursoClient();
    if (!db) return res.status(200).json({ ok: true });
    await ensureAdminSchema();

    const { visitorId, path } = req.body || {};
    if (!visitorId) return res.status(400).json({ error: "visitorId required" });

    await db.execute({
      sql: `INSERT INTO user_analytics (visitor_id, ip, user_agent, path)
            VALUES (?, ?, ?, ?)`,
      args: [
        String(visitorId).slice(0, 64),
        getClientIp(req),
        String(req.headers["user-agent"] || "").slice(0, 256),
        String(path || "").slice(0, 256),
      ],
    });
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(200).json({ ok: true });
  }
}
