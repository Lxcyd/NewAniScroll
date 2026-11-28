import { getServerSession } from "next-auth";
import { authOptions } from "pages/api/auth/[...nextauth]";
import { isAdminSession } from "@/lib/auth/isAdmin";
import {
  getAdminTursoClient,
  ensureAdminSchema,
  logAuditEvent,
} from "@/lib/db/turso-admin";
import { flagPlayerMap } from "@/lib/db/playerMap";
import { getClientIp } from "@/lib/net/clientIp";

/**
 * Feed a user report back into the player_map. The watch URL carries the
 * AniList id (/anime/watch/{id}/…) and the server chip (?id=animesama-vidmoly…),
 * which encodes source + lang ("-vo" chips are VOSTFR, the rest VF). Flagging
 * bumps fail_count and forces re-verification; three strikes demote a
 * `verified` mapping to `broken` so we stop serving what users say is wrong.
 * Best-effort: a malformed URL just skips the flag, never fails the report.
 */
async function flagPlayerMapFromReport(url) {
  try {
    if (typeof url !== "string") return;
    const aniMatch = url.match(/\/anime\/watch\/(\d+)/);
    const serverMatch = url.match(/[?&]id=([a-z0-9-]+)/i);
    if (!aniMatch || !serverMatch) return;
    const aniId = Number(aniMatch[1]);
    const serverKey = serverMatch[1].toLowerCase();
    const source = serverKey.startsWith("animesama")
      ? "animesama"
      : serverKey.startsWith("voiranime")
        ? "voiranime"
        : null;
    if (!aniId || !source) return;
    const lang = /(^|-)vo(-|\d|$)/.test(serverKey.replace(source, "")) ? "vostfr" : "vf";
    await flagPlayerMap(aniId, source, lang, "user report");
  } catch {
    /* never let the feedback loop break report submission */
  }
}

// Accept large payloads because attached images travel inline as base64.
// 5 images × ~1.5 MB each → ~10 MB ceiling.
export const config = {
  api: { bodyParser: { sizeLimit: "12mb" } },
};

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB per image after base64 decode
const SPAM_WINDOW_S = 600; // 10 minutes
const SPAM_THRESHOLD = 3;  // > this many reports in window → block

/**
 * Bug-report endpoint backed by the admin Turso DB.
 *
 *   POST   → public; any user can file a report (anti-spam: max
 *            SPAM_THRESHOLD reports per IP within SPAM_WINDOW_S, then 429).
 *            Accepts up to MAX_IMAGES base64 images inline.
 *   GET    → admin-only; lists unresolved reports for the dashboard.
 *   DELETE → admin-only; marks a report resolved.
 */
/* 28/11/2026 : `url` était rendue telle quelle en <Link href> dans le panneau
   admin — un rapport anonyme en `javascript:` s'exécutait dans la session
   admin. Seuls les liens du site (absolus ou relatifs) sont gardés. */
function safeReportUrl(u) {
  if (typeof u !== "string") return null;
  const s = u.trim().slice(0, 2000);
  // chemin du site : « / » suivi de tout sauf « / » ou « \ » (//evil, /\evil)
  if (/^\/(?![/\\])/.test(s)) return s;
  try {
    const url = new URL(s);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.href;
  } catch {
    return null;
  }
}

function clip(v, max) {
  if (v == null) return null;
  return String(v).slice(0, max);
}

export default async function handler(req, res) {
  const db = getAdminTursoClient();
  if (!db) {
    return res.status(500).json({ error: "Admin DB unavailable" });
  }
  await ensureAdminSchema();

  if (req.method === "POST") {
    const { data } = req.body || {};
    if (!data) return res.status(400).json({ error: "data required" });
    const session = await getServerSession(req, res, authOptions);
    const reporter = session?.user?.name || null;
    const ip = getClientIp(req);

    // Anti-spam: how many reports has this IP filed in the last window?
    if (ip) {
      const cutoff = Math.floor(Date.now() / 1000) - SPAM_WINDOW_S;
      const cnt = await db.execute({
        sql: `SELECT COUNT(*) AS n FROM bug_reports
               WHERE reporter_ip = ? AND created_at >= ?`,
        args: [ip, cutoff],
      });
      const n = Number(cnt.rows?.[0]?.n) || 0;
      if (n >= SPAM_THRESHOLD) {
        return res.status(429).json({
          error: "spam_threshold",
          message:
            "You have submitted too many reports recently. Please wait a few minutes before sending another one.",
          retryAfterSeconds: SPAM_WINDOW_S,
        });
      }
    }

    // Validate images: array of data-URLs (data:image/png;base64,...).
    let images = [];
    if (Array.isArray(data.images)) {
      images = data.images.slice(0, MAX_IMAGES).filter((d) => {
        if (typeof d !== "string") return false;
        /* 28/11/2026 : un SVG passait (« data:image/ » seul) et s'ouvrait en
           blob: sur l'origine du site, dans la session admin. */
        if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(d)) return false;
        // Rough size check: base64 length × 0.75 ≈ decoded bytes.
        const decoded = (d.length - d.indexOf(",") - 1) * 0.75;
        return decoded <= MAX_IMAGE_BYTES;
      });
    }

    const r = await db.execute({
      sql: `INSERT INTO bug_reports
              (title, url, description, severity, reporter, reporter_ip, images)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        clip(data.title, 200),
        safeReportUrl(data.url),
        clip(data.desc, 5000),
        clip(data.severity, 20),
        reporter,
        ip,
        images.length ? JSON.stringify(images) : null,
      ],
    });
    // Feedback loop: a report filed from a watch page flags the corresponding
    // player_map row for re-verification (fire-and-forget).
    flagPlayerMapFromReport(data.url);

    return res.status(200).json({
      message: "Report received",
      id: Number(r.lastInsertRowid),
      imagesAccepted: images.length,
    });
  }

  // Admin gate from here on.
  const session = await getServerSession(req, res, authOptions);
  if (!isAdminSession(session)) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const actor = session?.user?.name || "unknown";

  if (req.method === "GET") {
    const r = await db.execute(
      `SELECT id, title, url, description AS desc, severity, reporter,
              reporter_ip, images, created_at, pending_at
         FROM bug_reports
        WHERE resolved_at IS NULL
        ORDER BY created_at DESC
        LIMIT 100`
    );
    // Parse the JSON-encoded images column for each row.
    const reports = r.rows.map((row) => ({
      ...row,
      images: row.images ? safeJsonParse(row.images) : [],
    }));
    return res.status(200).json({ reports });
  }

  // PATCH — toggle a report's "pending" state. Used when the admin has
  // shipped a likely fix but wants to keep the row in the dashboard for
  // verification before fully resolving it.
  //   body: { reportId, pending: boolean }
  // pending=true  → set pending_at = now
  // pending=false → clear pending_at (back to fresh "open")
  if (req.method === "PATCH") {
    const { reportId, pending } = req.body || {};
    if (!reportId) return res.status(400).json({ error: "reportId required" });
    if (typeof pending !== "boolean") {
      return res.status(400).json({ error: "pending (boolean) required" });
    }
    await db.execute({
      sql: pending
        ? `UPDATE bug_reports SET pending_at = strftime('%s','now') WHERE id = ?`
        : `UPDATE bug_reports SET pending_at = NULL WHERE id = ?`,
      args: [Number(reportId)],
    });
    await logAuditEvent(
      actor,
      pending ? "report_pending" : "report_unpending",
      String(reportId),
    );
    return res.status(200).json({
      message: pending ? "Marked pending" : "Marked open",
      pending,
    });
  }

  if (req.method === "DELETE") {
    const { reportId } = req.body || {};
    if (!reportId) return res.status(400).json({ error: "reportId required" });
    await db.execute({
      sql: `UPDATE bug_reports
              SET resolved_at = strftime('%s','now')
            WHERE id = ?`,
      args: [Number(reportId)],
    });
    await logAuditEvent(actor, "report_resolve", String(reportId));
    return res.status(200).json({ message: "Report resolved" });
  }

  return res.status(405).json({ message: "Method not allowed" });
}

function safeJsonParse(s) {
  try { return JSON.parse(s); } catch { return []; }
}
