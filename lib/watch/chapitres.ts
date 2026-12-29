/**
 * Le decoupage d'un episode (intro, episode, outro), partage par la barre du lecteur
 * (UniversalPlayer) et celle de la telecommande (components/tele/BarreChapitres).
 */
export type Segment = { start: number; end: number; type: string };

/* Un ecart plus court que ca au bord de l'episode est absorbe par le segment voisin :
   sinon une capsule trop fine pour servir. */
export const EDGE_SNAP_START_SECONDS = 5;
export const EDGE_SNAP_END_SECONDS = 5;

/** Les capsules de la barre, ou null s'il n'y en aurait qu'une. Les trous deviennent des
    morceaux de type « episode ». */
export function decoupe(segments: Segment[], duration: number): Segment[] | null {
  if (!segments.length || duration <= 0) return null;
  const sorted = segments
    .filter((s) => s.end > s.start && s.start < duration)
    .map((s) => ({ ...s, end: Math.min(s.end, duration) }))
    .sort((a, b) => a.start - b.start);
  if (sorted.length) {
    const first = sorted[0];
    if (first.start > 0 && first.start <= EDGE_SNAP_START_SECONDS) first.start = 0;
    const last = sorted[sorted.length - 1];
    if (last.end < duration && duration - last.end <= EDGE_SNAP_END_SECONDS) last.end = duration;
  }
  const out: Segment[] = [];
  let cursor = 0;
  for (const s of sorted) {
    if (s.start > cursor + 0.5) out.push({ start: cursor, end: s.start, type: "episode" });
    out.push({ start: Math.max(s.start, cursor), end: s.end, type: s.type });
    cursor = s.end;
  }
  if (cursor < duration - 0.5) out.push({ start: cursor, end: duration, type: "episode" });
  return out.length < 2 ? null : out;
}

// Un « ed » dans la premiere moitie est un repere mal range, pas la vraie fin.
const OUTRO_MIN_FRACTION = 0.5;

/** Debut du generique de fin, ou null s'il n'y en a pas d'utilisable. */
export function getOutroStart(segments: Segment[] | undefined, duration: number): number | null {
  if (!segments?.length || !(duration > 0)) return null;
  let best: number | null = null;
  for (const s of segments) {
    if (s.type !== "ed" || s.start < duration * OUTRO_MIN_FRACTION) continue;
    if (best == null || s.start < best) best = s.start;
  }
  return best;
}

type Skip = Segment & { pts?: number };
const MIN_SEGMENT_DURATION = 5;
const MIN_OUTRO_START = 3;

/* L'INTRO DE FIN (Luc, 29/12/2026). Un premier ou dernier episode joue souvent la chanson de
   l'intro en guise de generique de fin. La base garde « op » (c'est bien cette chanson) ; a
   l'ecran c'est l'outro. Quatre conditions, dans le doute elle reste « Intro ». Seuils mesures
   sur 241 027 releves : aucune intro seule ne commence entre 53 et 72 % (devlog/oped.md). */
const INTRO_DE_FIN = { debutMin: 0.7, finMin: 0.9, resteMax: 120 };

/** Cette intro, sur un episode sans outro mesuree, tient-elle lieu de generique de fin ? */
export function introDeFin(s: Segment, duration: number): boolean {
  return (
    s.type === "op" &&
    s.start >= duration * INTRO_DE_FIN.debutMin &&
    s.end >= duration * INTRO_DE_FIN.finMin &&
    duration - s.end < INTRO_DE_FIN.resteMax
  );
}

/** Les generiques bruts (prefetchSkips) ramenes a la video jouee : horloge, duree, reperes
    absurdes ecartes, colles aux bords. `initPts` : le recalage d'hls.js, null ailleurs. */
export function nettoieSkips<T extends Skip>(bruts: T[], duration: number, initPts: number | null = null): T[] {
  // Clamp every segment to the player's real duration — any
  // timestamp past the end visually misaligns the chapter pills.
  const clamped = bruts
    .map((s) => {
      if (s.pts == null) return s;
      const shift = initPts ?? s.pts;
      return { ...s, start: Math.max(0, s.start - shift), end: s.end - shift };
    })
    .map((s) => ({ ...s, end: Math.min(s.end, duration) }))
    .filter(
      (s) =>
        s.end > s.start &&
        s.end - s.start >= MIN_SEGMENT_DURATION &&
        !(s.type === "ed" && s.start < MIN_OUTRO_START),
    );
  // Sur les reperes BRUTS : une outro mesuree puis ecartee empeche aussi le changement de nom.
  if (!bruts.some((s) => s.type === "ed"))
    clamped.forEach((s, i) => {
      if (introDeFin(s, duration)) clamped[i] = { ...s, type: "ed" };
    });
  // Sanity: an outro starting BEFORE the intro is junk (mis-tagged
  // recap, swapped op/ed) — drop it rather than poison the seek bar.
  //
  // Exception for late-intro episodes: shows like Demon Slayer ep 1
  // intentionally delay the OP to the 21-minute mark, with the ED
  // following immediately after (overlap by a few seconds is common
  // in the upstream data because the points are sub-second precise).
  // When the intro lands past LATE_INTRO_THRESHOLD we treat it as an
  // atypical episode and trust the ED data instead of dropping it.
  const LATE_INTRO_THRESHOLD = 5 * 60; // 5 min
  const intro = clamped.find((s) => s.type === "op");
  const introIsLate = !!intro && intro.start >= LATE_INTRO_THRESHOLD;
  const filtered = intro && !introIsLate
    ? clamped.filter((s) => s.type !== "ed" || s.start >= intro.end)
    : clamped;
  const sorted = [...filtered].sort((a, b) => a.start - b.start);
  // Snap to episode edges so Skip jumps all the way to 0 / duration
  // when the segment sits within EDGE_SNAP_SECONDS of the boundary.
  if (sorted.length) {
    const first = sorted[0];
    if (first.start > 0 && first.start <= EDGE_SNAP_START_SECONDS) {
      first.start = 0;
    }
    const last = sorted[sorted.length - 1];
    if (
      last.end < duration &&
      duration - last.end <= EDGE_SNAP_END_SECONDS
    ) {
      last.end = duration;
    }
  }
  return sorted;
}
