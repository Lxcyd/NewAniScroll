/**
 * In-app notifications — computed on demand from the LOCAL list plus AniList's
 * airing schedule. No service worker / web push: these surface in the NavBar
 * bell while the app is open and recompute on load.
 *
 * Three kinds:
 *  - "new-episode":  a CURRENT anime has aired episodes beyond your progress,
 *                    or a series followed from the watch page's next-episode bar
 *                    (lib/prefs/episodeAlerts) has aired past what was pending
 *                    when you asked.
 *  - "resume":       a CURRENT/PAUSED anime you haven't touched in a long while.
 *  - "next-season":  a COMPLETED anime has a sequel you don't have in your list.
 *
 * The new-episode + next-season kinds need AniList data the local list doesn't
 * store, so we batch-query for them. The resume kind is purely local.
 */

import { timeoutSignal } from "@/lib/net/timeoutSignal";
import { getLocalList, LocalEntry } from "@/lib/list/localList";
import { pickTitle, type TitlePref } from "@/lib/prefs/titlePref";
import { getNotifPrefs } from "@/lib/prefs/notifPrefs";
import { getEpisodeAlerts } from "@/lib/prefs/episodeAlerts";

import { ANILIST_ENDPOINT as ENDPOINT } from "@/lib/anilist/endpoint";

export type NotificationKind = "new-episode" | "resume" | "next-season";

export type AppNotification = {
  /** Stable id: kind + mediaId + the salient number, so "read" state sticks
   *  until the situation changes (e.g. a newer episode bumps the id). */
  id: string;
  kind: NotificationKind;
  mediaId: number;
  title: string;
  coverImage: string | null;
  bannerImage?: string | null;
  /** Latest aired episode (new-episode) — drives the body copy. */
  episode?: number;
  /** How many unwatched aired episodes (new-episode). */
  count?: number;
  /** Where the user stopped (resume). */
  progress?: number;
  /** The completed season this one follows (next-season). */
  after?: { id: number; title: string; coverImage: string | null };
  /** AniList status of the sequel (next-season). */
  status?: string | null;
  /** Days since last activity (resume). */
  days?: number;
  /** The sequel anime to point at (next-season). The notification links here. */
  sequel?: { id: number; title: string; coverImage: string | null };
  /** next-season: true when the sequel is newly/about to air (vs. an older one
   *  we just mention occasionally). Drives the body copy. */
  fresh?: boolean;
  /** Sort key — most relevant first. */
  sortAt: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function localTitle(e: LocalEntry, titlePref: TitlePref): string {
  return pickTitle(e.title ?? null, titlePref);
}

/* ── LES TROIS CACHES SURVIVENT AU RECHARGEMENT DE L'ONGLET ─────────────────
   Ils ne vivaient qu'en memoire du module : chaque rechargement, chaque
   navigation complete relancait jusqu'a trois requetes AniList (diffusions,
   suites, themes) depuis la cloche de la barre de navigation — sur le quota
   AniList du visiteur, 90 requetes/min par IP, que le reste du site consomme
   aussi. Recopies dans `sessionStorage` : meme portee qu'avant (« pour la
   session » de l'onglet), memes durees de validite, seules les reponses
   reussies y entrent. Stockage refuse (navigation privee, quota) : on retombe
   sur le seul cache memoire, comme avant. */
const SESSION_KEY = "aniscroll:notifCache:v2";

function persistCaches(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        airing: airingCache
          ? { key: airingCache.key, at: airingCache.at, data: [...airingCache.data] }
          : null,
        sequels: [...sequelCache],
        themes: [...themesCache],
      }),
    );
  } catch {
    /* best-effort */
  }
}

function restoreCaches(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const v = JSON.parse(raw);
    if (v?.airing && typeof v.airing.key === "string" && Array.isArray(v.airing.data)) {
      airingCache = { key: v.airing.key, at: Number(v.airing.at) || 0, data: new Map(v.airing.data) };
    }
    if (Array.isArray(v?.sequels)) for (const [id, seq] of v.sequels) sequelCache.set(Number(id), seq);
    if (Array.isArray(v?.themes)) for (const [id, th] of v.themes) themesCache.set(Number(id), th);
  } catch {
    /* illisible : on repart a vide */
  }
}

// Module-level cache so navigating between pages (each remounts the NavBar
// bell) doesn't re-hit AniList every time. Keyed by the sorted id set; 15-min
// TTL — airing data changes at most a few times a day.
const AIRING_TTL_MS = 15 * 60 * 1000;
let airingCache: {
  key: string;
  at: number;
  data: Map<number, AiringInfo>;
} | null = null;

type AiringInfo = { lastAired: number | null; releasing: boolean; banner?: string | null };

/** Batch-fetch airing status + latest-aired-episode for the given media ids. */
async function fetchAiring(ids: number[]): Promise<Map<number, AiringInfo>> {
  const out = new Map<number, AiringInfo>();
  if (ids.length === 0) return out;
  const key = Array.from(ids).sort((a, b) => a - b).join(",");
  if (airingCache && airingCache.key === key && Date.now() - airingCache.at < AIRING_TTL_MS) {
    return airingCache.data;
  }
  try {
    const res = await fetch(ENDPOINT, {
      signal: timeoutSignal(15000),
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query ($ids: [Int]) {
          Page(perPage: 50) {
            media(id_in: $ids, type: ANIME) {
              id status episodes bannerImage nextAiringEpisode { episode }
            }
          }
        }`,
        variables: { ids: ids.slice(0, 50) },
      }),
    });
    if (!res.ok) return out;
    const json = await res.json();
    const media = json?.data?.Page?.media || [];
    for (const m of media) {
      const id = Number(m?.id);
      if (!Number.isFinite(id)) continue;
      // Last aired episode = (next airing episode − 1) for releasing shows, or
      // the full `episodes` count once finished. null when truly unknown.
      const lastAired =
        typeof m?.nextAiringEpisode?.episode === "number"
          ? m.nextAiringEpisode.episode - 1
          : typeof m?.episodes === "number"
            ? m.episodes
            : null;
      out.set(id, { lastAired, releasing: m?.status === "RELEASING", banner: m?.bannerImage ?? null });
    }
    // Only cache a real (successful) response so a transient failure isn't
    // remembered for 15 min.
    airingCache = { key, at: Date.now(), data: out };
    persistCaches();
  } catch {
    /* offline / AniList down — new-episode notifs just won't appear */
  }
  return out;
}

// Sequel lookup for the next-season notification. Cached by id (sequels appear
// rarely, so a long-lived per-id cache is fine for a session).
type Sequel = {
  id: number;
  title: any;
  coverImage: string | null;
  bannerImage?: string | null;
  status: string | null;
  /** Whether the sequel only recently started / is about to air (drives whether
   *  we notify immediately vs. mention it occasionally). */
  startedAt: number | null; // epoch ms of the sequel's start date, when known
} | null;
const sequelCache = new Map<number, Sequel>();

async function fetchSequels(ids: number[]): Promise<Map<number, Sequel>> {
  const out = new Map<number, Sequel>();
  const missing = ids.filter((id) => !sequelCache.has(id));
  if (missing.length > 0) {
    try {
      const res = await fetch(ENDPOINT, {
        signal: timeoutSignal(15000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `query ($ids: [Int]) {
            Page(perPage: 50) {
              media(id_in: $ids, type: ANIME) {
                id
                relations {
                  edges {
                    relationType
                    node {
                      id type format status
                      startDate { year month day }
                      title { english romaji userPreferred } coverImage { large } bannerImage
                    }
                  }
                }
              }
            }
          }`,
          variables: { ids: missing.slice(0, 50) },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const media = json?.data?.Page?.media || [];
        for (const m of media) {
          const id = Number(m?.id);
          if (!Number.isFinite(id)) continue;
          const edges = m?.relations?.edges || [];
          // First TV-like SEQUEL (skip recap movies / OVAs as "next season").
          const seq = edges.find(
            (e: any) =>
              e?.relationType === "SEQUEL" &&
              e?.node?.type === "ANIME" &&
              ["TV", "TV_SHORT", "ONA"].includes(e?.node?.format),
          );
          const sd = seq?.node?.startDate;
          const startedAt =
            sd?.year && sd?.month && sd?.day
              ? Date.UTC(sd.year, sd.month - 1, sd.day)
              : null;
          sequelCache.set(
            id,
            seq
              ? {
                  id: Number(seq.node.id),
                  title: seq.node.title,
                  coverImage: seq.node.coverImage?.large ?? null,
                  bannerImage: seq.node.bannerImage ?? null,
                  status: seq.node.status ?? null,
                  startedAt,
                }
              : null,
          );
        }
        persistCaches();
      }
    } catch {
      /* offline — next-season notifs just won't appear */
    }
  }
  ids.forEach((id) => out.set(id, sequelCache.get(id) ?? null));
  return out;
}

/** Batch-fetch genres + tag names for the given media ids (themes for the
 *  resume recommender). Cached like airing. */
type Themes = { genres: string[]; tags: string[] };
const themesCache = new Map<number, Themes>();

// Les trois caches sont declares : on les remplit depuis la session (cf. SESSION_KEY).
restoreCaches();

async function fetchThemes(ids: number[]): Promise<Map<number, Themes>> {
  const out = new Map<number, Themes>();
  const missing = ids.filter((id) => !themesCache.has(id));
  if (missing.length === 0) {
    ids.forEach((id) => out.set(id, themesCache.get(id)!));
    return out;
  }
  try {
    const res = await fetch(ENDPOINT, {
      signal: timeoutSignal(15000),
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query ($ids: [Int]) {
          Page(perPage: 50) {
            media(id_in: $ids, type: ANIME) {
              id genres tags { name }
            }
          }
        }`,
        variables: { ids: missing.slice(0, 50) },
      }),
    });
    if (res.ok) {
      const json = await res.json();
      const media = json?.data?.Page?.media || [];
      for (const m of media) {
        const id = Number(m?.id);
        if (!Number.isFinite(id)) continue;
        themesCache.set(id, {
          genres: Array.isArray(m?.genres) ? m.genres : [],
          tags: Array.isArray(m?.tags)
            ? m.tags.map((tg: any) => tg?.name).filter(Boolean)
            : [],
        });
      }
      persistCaches();
    }
  } catch {
    /* offline — recommender just falls back to "most recently dropped" */
  }
  // Fill in anything still missing (failed fetch) with empties so callers get
  // a value and we don't re-query it forever.
  ids.forEach((id) => out.set(id, themesCache.get(id) ?? { genres: [], tags: [] }));
  return out;
}

/** Overlap score between two theme sets — genres weighted heavier than tags. */
function themeOverlap(a: Themes, b: Themes): number {
  const gb = new Set(b.genres);
  const tb = new Set(b.tags);
  let score = 0;
  for (const g of a.genres) if (gb.has(g)) score += 2;
  for (const tg of a.tags) if (tb.has(tg)) score += 1;
  return score;
}

// Resume-reminder pacing: pick a new one at most every 3 days, but keep showing
// the CURRENT pick for that whole window (so it doesn't vanish on the next page
// load). We persist the chosen { mediaId, at } in localStorage.
const RESUME_GATE_KEY = "aniscroll:resumeReminder";
const RESUME_INTERVAL_MS = 3 * DAY_MS;
// "Not touched in a while" = at least one month.
const RESUME_STALE_DAYS = 30;
// "Recently watching" window used to theme-match the recommendation.
const RECENT_WINDOW_DAYS = 30;

type ResumePick = { mediaId: number; at: number };

function readResumePick(): ResumePick | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(RESUME_GATE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return Number.isFinite(p?.mediaId) && Number.isFinite(p?.at) ? p : null;
  } catch {
    return null;
  }
}

function writeResumePick(pick: ResumePick): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RESUME_GATE_KEY, JSON.stringify(pick));
  } catch {
    /* best-effort */
  }
}

// Old-sequel mention pacing: like the resume reminder, surface at most one
// "there's a season 2 of X" every few days, persisting the pick so it stays
// visible for the window. Fresh sequels (just airing) bypass this and always
// show. A sequel counts as "fresh" if it's still releasing / not yet aired, or
// started within the last 60 days.
const SEQUEL_GATE_KEY = "aniscroll:sequelMention";
const SEQUEL_INTERVAL_MS = 3 * DAY_MS;
const SEQUEL_FRESH_DAYS = 60;

type SequelPick = { completedId: number; sequelId: number; at: number };

function readSequelPick(): SequelPick | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SEQUEL_GATE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return Number.isFinite(p?.sequelId) && Number.isFinite(p?.at) ? p : null;
  } catch {
    return null;
  }
}

function writeSequelPick(pick: SequelPick): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEQUEL_GATE_KEY, JSON.stringify(pick));
  } catch {
    /* best-effort */
  }
}

export type ComputeOpts = {
  titlePref: TitlePref;
};

/**
 * Compute the current notification set. Async because the new-episode kind hits
 * AniList; the resume kind is synchronous-local but folded in here so callers
 * get one list.
 */
export async function computeNotifications(
  opts: ComputeOpts,
): Promise<AppNotification[]> {
  const { titlePref } = opts;
  const prefs = getNotifPrefs();
  const list = Object.values(getLocalList());
  const now = Date.now();
  const notes: AppNotification[] = [];

  /* ── New episodes ────────────────────────────────────────────────
     Deux origines, une seule sortie :
       • les entrees CURRENT de la liste — le comportement d'origine ;
       • les series suivies depuis la barre du prochain episode
         (lib/prefs/episodeAlerts), qui ne sont pas forcement dans la liste.
     Le suivi explicite existe justement pour ne PAS avoir a ecrire dans la
     liste de visionnage, qui se synchronise avec AniList.
     Le seuil differe : la liste compare a la PROGRESSION (ce qu'on a vu), le
     suivi compare a l'episode attendu au moment du clic (`fromEpisode` − 1) —
     on a demande a etre prevenu de la suite, pas du passe. Quand une serie est
     dans les deux, la liste gagne : elle sait ou l'on en est. */
  const current = prefs.newEpisode ? list.filter((e) => e.status === "CURRENT") : [];
  const suivis = prefs.newEpisode ? Object.values(getEpisodeAlerts()) : [];
  const dansLaListe = new Set(current.map((e) => e.mediaId));
  type Attente = {
    mediaId: number;
    title: string;
    coverImage: string | null;
    /** Dernier episode qui ne declenche RIEN. */
    plancher: number;
  };
  const attentes: Attente[] = [
    ...current.map((e) => ({
      mediaId: e.mediaId,
      title: localTitle(e, titlePref),
      coverImage: e.coverImage ?? null,
      plancher: e.progress ?? 0,
    })),
    ...suivis
      .filter((a) => !dansLaListe.has(a.mediaId))
      .map((a) => ({
        mediaId: a.mediaId,
        title: pickTitle(a.title ?? null, titlePref),
        coverImage: a.coverImage ?? null,
        plancher: Math.max(0, (a.fromEpisode ?? 1) - 1),
      })),
  ];
  const airing = await fetchAiring(attentes.map((e) => e.mediaId));
  for (const e of attentes) {
    const info = airing.get(e.mediaId);
    // Only notify for shows still RELEASING — a finished show you're behind on
    // isn't "a new episode dropped", it's just unwatched backlog.
    if (!info?.releasing) continue;
    const lastAired = info.lastAired ?? null;
    if (lastAired == null) continue;
    const behind = lastAired - e.plancher;
    if (behind <= 0) continue;
    notes.push({
      id: `new-episode:${e.mediaId}:${lastAired}`,
      kind: "new-episode",
      mediaId: e.mediaId,
      title: e.title,
      coverImage: e.coverImage,
      bannerImage: info.banner,
      episode: lastAired,
      count: behind,
      sortAt: now, // freshest concern — sort to the top
    });
  }

  // ── Next season (COMPLETED entries with an unowned sequel) ──────
  // Two cases, mirroring the brief:
  //   • FRESH sequel (releasing / not-yet-aired / started < 60 days ago) →
  //     notify immediately, like a new episode.
  //   • OLD sequel (already finished a while ago) → don't spam; mention ONE
  //     every few days ("there's a season 2 of X"), paced like the resume tip.
  const completed = prefs.nextSeason ? list.filter((e) => e.status === "COMPLETED") : [];
  if (completed.length > 0) {
    const ownedIds = new Set(list.map((e) => e.mediaId));
    const sequels = await fetchSequels(completed.map((e) => e.mediaId));
    const mkNote = (
      e: LocalEntry,
      seq: NonNullable<Sequel>,
      fresh: boolean,
    ): AppNotification => ({
      id: `next-season:${e.mediaId}:${seq.id}`,
      kind: "next-season",
      mediaId: seq.id, // link straight to the sequel
      title: pickTitle(seq.title ?? null, titlePref),
      coverImage: seq.coverImage,
      bannerImage: seq.bannerImage,
      status: seq.status,
      after: { id: e.mediaId, title: localTitle(e, titlePref), coverImage: e.coverImage ?? null },
      fresh,
      sequel: {
        id: seq.id,
        title: pickTitle(seq.title ?? null, titlePref),
        coverImage: seq.coverImage,
      },
      sortAt: fresh ? now - 1 : now - 2, // fresh just below new-episode; old after
    });

    const isFresh = (seq: NonNullable<Sequel>): boolean => {
      if (seq.status === "RELEASING" || seq.status === "NOT_YET_RELEASED") return true;
      return (
        seq.startedAt != null && now - seq.startedAt <= SEQUEL_FRESH_DAYS * DAY_MS
      );
    };

    const oldCandidates: Array<{ e: LocalEntry; seq: NonNullable<Sequel> }> = [];
    for (const e of completed) {
      const seq = sequels.get(e.mediaId);
      if (!seq || ownedIds.has(seq.id)) continue;
      if (isFresh(seq)) {
        notes.push(mkNote(e, seq, true)); // always show fresh sequels
      } else {
        oldCandidates.push({ e, seq });
      }
    }

    // Paced mention of ONE old sequel: keep the stored pick for its window, else
    // rotate to another candidate (skip ones already shown as a fresh note).
    if (oldCandidates.length > 0) {
      const freshlyShown = new Set(
        notes.filter((n) => n.kind === "next-season").map((n) => n.mediaId),
      );
      const pool = oldCandidates.filter(({ seq }) => !freshlyShown.has(seq.id));
      if (pool.length > 0) {
        const stored = readSequelPick();
        const storedFresh = !!stored && now - stored.at < SEQUEL_INTERVAL_MS;
        const storedHit = stored
          ? pool.find(({ seq }) => seq.id === stored.sequelId)
          : undefined;
        if (storedFresh && storedHit) {
          notes.push(mkNote(storedHit.e, storedHit.seq, false));
        } else {
          const pick = pool[0];
          notes.push(mkNote(pick.e, pick.seq, false));
          writeSequelPick({ completedId: pick.e.mediaId, sequelId: pick.seq.id, at: now });
        }
      }
    }
  }

  // ── Resume recommendation (paced, theme-matched) ────────────────
  // Nudge the user to pick back up ONE anime they paused / stalled on a while
  // ago — biased toward something thematically close to what they've watched
  // lately (genres weighted over tags). We pick a fresh one at most every 3
  // days, but keep showing the current pick for that whole window.
  if (prefs.resume) {
  const lastActivity = (e: LocalEntry) => e.activityAt ?? e.updatedAt;
  const staleCutoff = now - RESUME_STALE_DAYS * DAY_MS;
  const byId = new Map(list.map((e) => [e.mediaId, e] as const));
  const hasNewEp = (id: number) =>
    notes.some((n) => n.kind === "new-episode" && n.mediaId === id);

  // Is an entry still a valid resume candidate (paused/stalled-current, stale,
  // no pending new-episode alert)? DROPPED is excluded by design.
  const isCandidate = (e: LocalEntry | undefined): e is LocalEntry =>
    !!e &&
    (e.status === "PAUSED" || e.status === "CURRENT") &&
    lastActivity(e) < staleCutoff &&
    !hasNewEp(e.mediaId);

  const emitResume = (e: LocalEntry) => {
    const last = lastActivity(e);
    notes.push({
      id: `resume:${e.mediaId}`,
      kind: "resume",
      mediaId: e.mediaId,
      title: localTitle(e, titlePref),
      coverImage: e.coverImage ?? null,
      progress: e.progress ?? 0,
      days: Math.floor((now - last) / DAY_MS),
      sortAt: last,
    });
  };

  const stored = readResumePick();
  const storedFresh = !!stored && now - stored.at < RESUME_INTERVAL_MS;
  const storedEntry = stored ? byId.get(stored.mediaId) : undefined;

  if (storedFresh && isCandidate(storedEntry)) {
    // Still within the 3-day window and the pick is still valid → keep showing.
    emitResume(storedEntry);
  } else {
    // Window elapsed (or the stored pick is no longer valid) → choose a new one.
    const recentCutoff = now - RECENT_WINDOW_DAYS * DAY_MS;
    const candidates = list.filter((e) => isCandidate(e));
    const recent = list.filter(
      (e) =>
        (e.status === "CURRENT" || e.status === "COMPLETED") &&
        lastActivity(e) >= recentCutoff,
    );

    if (candidates.length > 0) {
      const themes = await fetchThemes([
        ...candidates.map((e) => e.mediaId),
        ...recent.map((e) => e.mediaId),
      ]);
      const recentThemes = recent
        .map((e) => themes.get(e.mediaId))
        .filter(Boolean) as Themes[];

      // Best theme overlap with any recent watch; ties → most recently stale.
      let best: { e: LocalEntry; score: number } | null = null;
      for (const e of candidates) {
        const th = themes.get(e.mediaId) ?? { genres: [], tags: [] };
        const score = recentThemes.reduce(
          (max, rt) => Math.max(max, themeOverlap(th, rt)),
          0,
        );
        if (
          !best ||
          score > best.score ||
          (score === best.score && lastActivity(e) > lastActivity(best.e))
        ) {
          best = { e, score };
        }
      }

      if (best) {
        emitResume(best.e);
        writeResumePick({ mediaId: best.e.mediaId, at: now });
      }
    }
  }
  } // end if (prefs.resume)

  return notes.sort((a, b) => b.sortAt - a.sortAt);
}
