/**
 * AnimeThemes.moe runtime client — resolve an anime to its OP/ED themes and
 * their clean (NC) playable videos, for the info-page OP/ED dropdown.
 *
 * This is the runtime (Node/API-route) twin of the offline Python client in
 * `tools/opening-detector/oped/animethemes.py`. It intentionally mirrors that
 * module's lookup path and `episodes`-spec parsing so the two stay consistent:
 *
 *   MAL/AniList id  --filterAnimeByExternalSite (GraphQL)-->  themes.
 *
 * Per theme AnimeThemes gives us the SONG (title + artists), which EPISODES it
 * plays in ("1-13", free-form), and downloadable videos. Unlike the skip
 * detector we don't need in-episode timestamps here — the panel just plays the
 * OP/ED clip. We surface BOTH the creditless (NC) and the credited rip so the
 * player can offer a "with credits / without credits" toggle.
 */

/* 02/12/2026 : le JSON:API (api.animethemes.moe) repond 503 sur toutes ses
   routes ; leur doc l'annonce « deprecated and it will be removed », et leur
   site est passe au GraphQL (serveur reecrit en Rust). Tout passe par lui. */
export const ANIMETHEMES_GRAPHQL = "https://graphql.animethemes.moe/";
const USER_AGENT = "NewAniScroll/1.0 (+oped-dropdown)";

/* Leur limite (90 / minute) est presque toujours epuisee, meme sans appel de
   notre part : une requete sur deux rend 429 avec `Retry-After: 1` (mesure du
   30/12/2026). On retente donc, brievement. */
const ESSAIS_429 = 7;

/** Une requete GraphQL AnimeThemes ; leve sur HTTP != 2xx ou `errors`. */
export async function animethemesQuery<T = any>(
  query: string,
  variables: Record<string, unknown> = {},
  { timeoutMs = 10_000, userAgent = USER_AGENT }: { timeoutMs?: number; userAgent?: string } = {},
): Promise<T> {
  // Cuts a hung upstream only; /api/v2/themes does not cache a failure.
  // Un seul delai pour tous les essais.
  const signal = AbortSignal.timeout(timeoutMs);
  const ask = () =>
    fetch(ANIMETHEMES_GRAPHQL, {
      method: "POST",
      headers: { "User-Agent": userAgent, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
      signal,
    });
  let res = await ask();
  for (let n = 1; n < ESSAIS_429 && res.status === 429; n++) {
    const wait = Number(res.headers.get("retry-after")) || 1;
    if (wait > 3) break;
    // Un peu de hasard : deux visiteurs ne reviennent pas au meme instant.
    await new Promise((r) => setTimeout(r, wait * 1000 + Math.random() * 400));
    res = await ask();
  }
  if (!res.ok) throw new Error(`animethemes ${res.status}`);
  const json = await res.json();
  if (json?.errors?.length) throw new Error(`animethemes: ${json.errors[0]?.message}`);
  return json.data as T;
}

export type ThemeVideo = {
  /** Playable clip URL (v.animethemes.moe/*.webm). */
  url: string;
  /** No-credit (clean) rip — preferred for a standalone OP/ED player. */
  nc: boolean;
  /** Overlap with adjacent-episode footage: "None" | "Transition" | "Over". */
  overlap: string | null;
  resolution: number | null;
  source: string | null;
  /** Free-form episode mapping from AnimeThemes (e.g. "1-13", "2-18, 20-25"). */
  episodes: string | null;
  /**
   * The same rip as AUDIO ONLY (a.animethemes.moe/*.ogg), when AnimeThemes has
   * it. This is what music should play: CyberpunkEdgerunners-OP1 is 47 MB as
   * WebM video and 2.2 MB as OGG (16/10/2026). Its file name does NOT always
   * mirror the video's (ChainsawMan-OP1.webm -> ...-OP1-NCBD1080.ogg), so it
   * is read from the API, never derived.
   */
  audio?: string | null;
};

export type Theme = {
  /** "OP1", "ED2", … */
  slug: string;
  /** "op" | "ed" */
  kind: "op" | "ed";
  sequence: number;
  song: string | null;
  artists: string[];
  /** Best playable video, NC-preferred (kept for backward compatibility — the
   *  default clip the player opens on). */
  video: ThemeVideo | null;
  /** Best creditless (NC) rip, or null if the theme only has credited rips. */
  videoNc: ThemeVideo | null;
  /** Best CREDITED rip (nc=false, overlap=None preferred), or null when
   *  AnimeThemes has no credited version. Powers the "with credits" toggle. */
  videoCredited: ThemeVideo | null;
  /**
   * The FULL-LENGTH song on YouTube, when it has been resolved.
   *
   * Not from AnimeThemes — it does not know it. Everything above is the anime's
   * own rip of the sequence, which is 90 s (ffprobe: ChainsawMan-OP1 = 90.1 s):
   * the TV size, not the track. This id is attached by /api/v2/themes/{id} from
   * the oped_youtube table, and only for rows the offline resolver marked `ok`.
   *
   * `undefined` = the field was never populated (a direct call to this module);
   * `null` = looked up and nothing servable. Both mean "play the 90 s rip".
   */
  youtubeId?: string | null;
};

/* Les enums du GraphQL (ResourceSite) : MAL, ANILIST. */
const _SITE = { mal: "MAL", anilist: "ANILIST" } as const;

/** What every themes query asks AnimeThemes for. Schema renomme par eux fin
 *  12/2026 (themes, entries, song.staff) : docs/RESSOURCES.md. */
const ANIME_FIELDS = `slug
  themes { type sequence slug
    song { title { romaji } staff { role artist { name { main } } } }
    entries { episodes version
      videos { nodes { link nc overlap resolution source audio { link } } } } }`;

function siteOf({ malId, anilistId }: { malId?: number | null; anilistId?: number | null }) {
  if (malId) return { site: _SITE.mal, ext: malId };
  if (anilistId) return { site: _SITE.anilist, ext: anilistId };
  return null;
}

/** AniList/MAL id → AnimeThemes anime slug. */
export async function resolveSlug(ids: {
  malId?: number | null;
  anilistId?: number | null;
}): Promise<string | null> {
  const s = siteOf(ids);
  if (!s) return null;
  const data = await animethemesQuery(
    `query($site: ResourceSite!, $id: [Int!]) { filterAnimeByExternalSite(site: $site, id: $id) { slug } }`,
    { site: s.site, id: [s.ext] },
  );
  return data?.filterAnimeByExternalSite?.[0]?.slug ?? null;
}

/** Fetch normalized OP/ED themes for an anime slug (best NC video per theme). */
export async function fetchThemes(slug: string): Promise<Theme[]> {
  const data = await animethemesQuery(`query($slug: String!) { anime(slug: $slug) { ${ANIME_FIELDS} } }`, { slug });
  return normalize(data?.anime || {});
}

/* Le GraphQL ecrit ses enums en capitales (NONE, TRANS, OVER) ; les
   clients et le classement ci-dessous lisent la casse du JSON:API ("None"). */
const OVERLAP: Record<string, string> = { NONE: "None", TRANS: "Transition", OVER: "Over" };

/** One AnimeThemes anime payload → our Theme list. */
function normalize(anime: any): Theme[] {
  const out: Theme[] = [];
  for (const t of anime?.themes || []) {
    // `IN` (insert) existe aussi dans leur enum : ni un OP ni un ED.
    if (t?.type !== "OP" && t?.type !== "ED") continue;
    const song = t?.song?.title?.romaji ?? null;
    // Un groupe revient une fois par membre (XX:me : cinq lignes).
    const artists: string[] = [
      ...new Set<string>(
        (t?.song?.staff || [])
          .filter((p: any) => p?.role === "Performance")
          .map((p: any) => p?.artist?.name?.main)
          .filter(Boolean),
      ),
    ];

    // Two variants across every entry of this theme, so the player can toggle
    // "with credits" / "without credits". Mirrors the Python client's `_pick_video`.
    //   • NC:       cleanest creditless rip (nc=true), then highest resolution.
    //   • CREDITED: nc=false, overlap=None preferred (a Transition/Over rip
    //               splices in adjacent-episode footage), then resolution.
    let bestNc: ThemeVideo | null = null;
    let bestCredited: ThemeVideo | null = null;
    for (const e of t?.entries || []) {
      for (const v of e?.videos?.nodes || []) {
        if (!v?.link) continue;
        const cand: ThemeVideo = {
          url: v.link,
          nc: !!v.nc,
          overlap: v.overlap == null ? null : OVERLAP[v.overlap] ?? v.overlap,
          resolution: v.resolution ?? null,
          source: v.source ?? null,
          episodes: e?.episodes ?? null,
          audio: v.audio?.link ?? null,
        };
        if (cand.nc) {
          if (!bestNc || rankNc(cand) > rankNc(bestNc)) bestNc = cand;
        } else {
          if (!bestCredited || rankCredited(cand) > rankCredited(bestCredited))
            bestCredited = cand;
        }
      }
    }
    // Default clip the player opens on: NC when available, else credited.
    const best = bestNc ?? bestCredited;

    out.push({
      slug: t?.slug || `${t?.type}${t?.sequence}`,
      kind: String(t?.type || "").toLowerCase() === "ed" ? "ed" : "op",
      sequence: t?.sequence ?? 0,
      song,
      artists,
      video: best,
      videoNc: bestNc,
      videoCredited: bestCredited,
    });
  }
  // Stable, human order: OPs first then EDs, each by sequence.
  out.sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === "op" ? -1 : 1) ||
      a.sequence - b.sequence,
  );
  return out;
}

/** Among NC rips: higher resolution wins. */
function rankNc(v: ThemeVideo): number {
  return v.resolution ?? 0;
}

/** Among credited rips: overlap=None (clean) first, then higher resolution.
 *  AnimeThemes returns overlap as the string "None" when absent. */
function rankCredited(v: ThemeVideo): number {
  const clean = v.overlap == null || v.overlap.toLowerCase() === "none";
  return (clean ? 1_000_000 : 0) + (v.resolution ?? 0);
}

/** One-shot: id → themes (empty array when the anime isn't on AnimeThemes). */
export async function themesForAnime({
  malId,
  anilistId,
}: {
  malId?: number | null;
  anilistId?: number | null;
}): Promise<Theme[]> {
  /* ONE round-trip : la fiche filtree sur sa ressource externe vient AVEC
     ses generiques. Le slug par l'autre identifiant reste le repli. */
  const s = siteOf({ malId, anilistId });
  if (!s) return [];
  const data = await animethemesQuery(
    `query($site: ResourceSite!, $id: [Int!]) { filterAnimeByExternalSite(site: $site, id: $id) { ${ANIME_FIELDS} } }`,
    { site: s.site, id: [s.ext] },
  );
  const anime = data?.filterAnimeByExternalSite?.[0];
  if (anime) return normalize(anime);
  if (malId && anilistId) {
    const other = await animethemesQuery(
      `query($id: [Int!]) { filterAnimeByExternalSite(site: ANILIST, id: $id) { ${ANIME_FIELDS} } }`,
      { id: [anilistId] },
    );
    const a = other?.filterAnimeByExternalSite?.[0];
    if (a) return normalize(a);
  }
  return [];
}
