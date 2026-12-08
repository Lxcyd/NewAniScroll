import { fetchRelationsBatch } from "./relationsBatch";
import { FRANCHISE_TREE_V } from "./franchiseTreeVersion";
import { FTREE_KEY } from "@/lib/anime/cacheKeys";
import type { RelationsPayload } from "./relationsPayload";
import { redis } from "../redis";
import { sleep } from "@/lib/utils/sleep";

/**
 * The franchise graph's walk, run on the server.
 *
 * It used to live in the browser, in `RelationsGraph`, and that is what made
 * the board reorganise itself under the reader. Not because the walk was
 * wrong — because it PUBLISHED twice and the two pictures disagree by design:
 * the traversal order decides the direction of a disputed pair (Sword Art
 * Online II calls Fatal Bullet's pilot a PARENT, the pilot calls II an OTHER),
 * dagre ranks on direction, and the walk is run a second time from the
 * franchise's root so that every page of a franchise draws the same board. The
 * first picture was therefore a draft, shown for a second and a half, and every
 * card moved when the real one arrived (measured: 13/13 on SAO, 23/23 on Fate,
 * 54/54 on One Piece).
 *
 * Moving it here fixes that at the source — there is one answer, so there is
 * one picture — and it is also, on its own, the biggest speed-up available. The
 * walk is breadth-first and each level needs the previous one's answer, so in
 * the browser it cost six to eight SEQUENTIAL round trips to the edge. Here the
 * levels are resolved next to AniList and the browser makes ONE request, which
 * the CDN then answers for everybody else.
 *
 * The traversal below is the browser's, transcribed rather than paraphrased:
 * an equivalent-looking rewrite lands on a different picture. Their rules, in
 * their order:
 *
 *  - Never a CHARACTER relation — a character is not a work. A manga is drawn
 *    but never EXPANDED: it is where most franchises start, so leaving it out
 *    left the origin off the board, while walking through it drags in every
 *    unrelated show that shares the hub. Leaf, not exclusion.
 *
 *  - One edge per PAIR. A pair already drawn is skipped whole — no second edge
 *    and no recursion through it — unless it is a PARENT, which is a broad term
 *    worth replacing by any more specific relation that turns up.
 *
 *  - Relations read backwards from the node being processed are drawn reversed,
 *    so the board ranks what came first, first: PREQUEL (relabelled SEQUEL, so
 *    chains point one way), SOURCE and PARENT. See the edge loop.
 *
 * Depth 2 ends a pass, not the walk: nodes reached at that limit are queued,
 * re-fetched, and processed as new roots until nothing new appears.
 */

/** What a card needs to be drawn. */
export type FranchiseNode = {
  id: number;
  type?: string | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  title?: any;
  cover?: string | null;
};

export type FranchiseEdge = { from: number; to: number; label: string };

export type FranchiseTree = {
  nodes: FranchiseNode[];
  edges: FranchiseEdge[];
  /** The walk ran out of budget — see WALK_BUDGET_MS. Never cached for a day. */
  partial?: boolean;
};

/**
 * How long the walk may keep asking AniList for more.
 *
 * This is the one thing the move to the server made riskier, and it has to be
 * said plainly. In the browser the walk was six to eight SEPARATE requests, so
 * each level got its own function timeout and a slow franchise merely trickled;
 * here it is ONE call, and a cold franchise on a contended rate limiter (28
 * queries/minute, fleet-wide) can take far longer than a function is allowed to
 * live — measured at 45s for One Piece and 80s for Fate against a cold cache
 * with no Redis at all.
 *
 * So the walk stops expanding when the budget is gone and answers with what it
 * has, flagged `partial`. A partial answer is cached for minutes rather than a
 * day, so the next visitor — walking a cache the first one warmed — gets the
 * complete franchise and that is what settles in for the day.
 */
const WALK_BUDGET_MS = 15_000;

/**
 * Walk bounds. A franchise like Gundam or Fate is a web without them, and the
 * cap only ever removes the outermost, least relevant entries (Sword Art Online
 * is ~19 nodes, Fate ~42, One Piece ~60).
 *
 * ANIME only, and that is the whole point of the count being separate. When
 * manga joined the walk they shared this budget, and One Piece — which sits
 * exactly ON the cap — came back as 50 anime and 10 volumes of paper: the
 * Toriko / Dragon Ball crossover specials, among the last things reached, were
 * pushed off the board by the source manga of shows already drawn. Measured,
 * not deduced: 60 / 50 / 10 on `?id=21`.
 */
const MAX_NODES = 60;
/**
 * And a bound of their own, so "uncapped" doesn't mean unbounded: a franchise
 * of forty entries each pointing at a manga, a novel and a one-shot would
 * triple the answer's size for cards that are hidden by default.
 */
const MAX_MANGA_NODES = 25;
const MAX_ROUNDS = 8;
/** Matches MAX_IDS in the batch route and AniList's own page size. */
const BATCH_MAX = 30;

/** A character is not a work. */
const EXCLUDED_RELATIONS = new Set(["CHARACTER"]);

const isAnime = (m: any) => (m?.type ?? "ANIME") === "ANIME";

/**
 * A music video is a LEAF, like a manga (v6, 04/12/2026). Songs are credited
 * across studios and franchises, and AniList chains MVs to one another with
 * PREQUEL/SEQUEL: the Apothecary Diaries S3 reached Chainsaw Man through an
 * Eve MV ("AIYOU") and a chain of MVs. Drawn, never walked through.
 */
const isMusic = (m: any) => m?.format === "MUSIC";
/** Entries a franchise can be rooted on: not a clip, not a manga. */
const isMainWork = (m: any) => isAnime(m) && !isMusic(m);

type Walked = { nodes: Map<number, FranchiseNode>; edges: Map<string, FranchiseEdge> };

/**
 * One franchise, in one call.
 *
 * `id` is only where the walk STARTS. It ends up re-rooted on the franchise's
 * oldest entry, so every member of a franchise gets a byte-identical answer —
 * which is also why the memo below is keyed on the root rather than on `id`.
 */
export async function buildFranchiseTree(id: number): Promise<FranchiseTree> {
  /**
   * One request per WAVE, not per node.
   *
   * The walk asks for a whole level in one synchronous burst and then awaits it
   * node by node. Registering each id and flushing on the microtask that
   * follows the burst turns that level into a single AniList query, while every
   * caller still gets its own promise — so the traversal ORDER, which decides
   * the picture, is untouched.
   */
  const relCache = new Map<number, Promise<RelationsPayload | null>>();
  const waiting = new Map<number, (v: RelationsPayload | null) => void>();
  let flushQueued = false;

  const deadline = Date.now() + WALK_BUDGET_MS;
  let partial = false;

  const flush = () => {
    flushQueued = false;
    const wave = Array.from(waiting.entries());
    waiting.clear();
    for (let i = 0; i < wave.length; i += BATCH_MAX) {
      const slice = wave.slice(i, i + BATCH_MAX);
      fetchRelationsBatch(slice.map(([wid]) => wid))
        .then((items) => {
          const byId = new Map<number, RelationsPayload>();
          for (const item of items) byId.set(Number(item?.id), item);
          // An id upstream couldn't resolve becomes null, which the caller
          // already treats as "no relations".
          for (const [wid, resolve] of slice) resolve(byId.get(wid) ?? null);
        })
        .catch(() => {
          for (const [, resolve] of slice) resolve(null);
        });
    }
  };

  const getRelations = (nid: number) => {
    let p = relCache.get(nid);
    if (!p) {
      // Past the budget the walk stops REACHING, but it keeps reading: anything
      // already fetched still answers, which is what lets the re-rooting pass
      // below run to completion off the cache and keep the board identical from
      // every page of the franchise.
      if (Date.now() > deadline) {
        partial = true;
        return Promise.resolve(null);
      }
      p = new Promise<RelationsPayload | null>((resolve) => {
        waiting.set(nid, resolve);
        if (!flushQueued) {
          flushQueued = true;
          Promise.resolve().then(flush);
        }
      });
      relCache.set(nid, p);
    }
    return p;
  };

  /** ONE walk, from one root — its node map and edge map local to the call. */
  const walkFrom = async (root: FranchiseNode): Promise<Walked> => {
    const nodes = new Map<number, FranchiseNode>();
    const edges = new Map<string, FranchiseEdge>();
    const frontier = new Set<number>();
    /** Counted apart — the two caps are separate, see MAX_NODES. */
    let animeCount = 0;
    let mangaCount = 0;

    /** A node's own edges, and the fuller metadata that comes with them. */
    const edgesOf = async (nid: number): Promise<any[]> => {
      const data = await getRelations(nid);
      if (!data) return [];
      const known = nodes.get(nid);
      if (known) {
        // The fetch knows more than the edge did — status, episode count.
        nodes.set(nid, {
          ...known,
          title: data.title ?? known.title,
          format: data.format ?? known.format,
          status: data.status ?? known.status,
          episodes: data.episodes ?? known.episodes,
          cover: data.cover ?? known.cover ?? null,
        });
      }
      return data.edges || [];
    };

    const processEdges = async (m: any, depth = 0): Promise<void> => {
      if (!m) return;
      const nid = Number(m.id);
      if (!Number.isFinite(nid) || nid <= 0) return;

      const anime = isAnime(m);
      if (!nodes.has(nid)) {
        if (anime ? animeCount >= MAX_NODES : mangaCount >= MAX_MANGA_NODES) return;
        if (depth >= 2 && anime && !isMusic(m)) frontier.add(nid);
        nodes.set(nid, {
          ...m,
          cover: m.cover ?? m.coverImage?.large ?? m.coverImage?.extraLarge ?? null,
        });
        if (anime) animeCount++;
        else mangaCount++;
      }
      // A manga is a LEAF: drawn, never walked. Its own relations are the
      // franchise's hub — a light novel points at every adaptation of every
      // side series — so expanding one is what used to drag unrelated shows
      // onto the board. It is also why it never joins the frontier above.
      if (!anime) return;
      // A clip is walked only when the board is ITS page (depth 0): its own
      // neighbours, then re-rooted on a real work below.
      if (depth > 0 && isMusic(m)) return;
      if (depth >= 2) return;

      const list = await edgesOf(nid);

      // Every child we are about to walk into needs its own relations. Asking
      // for them together turns a level into one wave instead of a queue of
      // them; the traversal order is untouched.
      if (depth + 1 < 2) {
        for (const e of list) {
          const n = e?.node;
          if (n?.id && isMainWork(n) && !EXCLUDED_RELATIONS.has(e.relationType)) {
            getRelations(Number(n.id));
          }
        }
      }

      for (const e of list) {
        const node = e?.node;
        if (!node?.id) continue;
        if (EXCLUDED_RELATIONS.has(e.relationType)) continue;
        const oid = Number(node.id);

        const key = [oid, nid].sort((a, b) => a - b).join("-");
        const existing = edges.get(key);
        if (existing) {
          if (existing.label === "PARENT") edges.delete(key);
          else continue;
        }
        /**
         * Three relations are read backwards from the node being processed, and
         * dagre ranks on direction — an edge pointing the wrong way puts the
         * card on the wrong side of the board.
         *
         * PREQUEL: "the one before me", drawn reversed and relabelled SEQUEL so
         * every chain points one way.
         *
         * SOURCE: "the work I came from". It is the origin, so it ranks BEFORE
         * the anime. The label stays: unlike PREQUEL/SEQUEL there is no mirror
         * term that keeps its meaning (ADAPTATION is what the paper says about
         * the anime, not what the anime says about the paper).
         *
         * PARENT: "the work I hang off". Its mirror, CONTAINS, is already drawn
         * container-first — so leaving PARENT alone meant the SAME pair ranked
         * differently depending on which end the walk happened to visit first,
         * and a main series landed after its own side story. Reversed, the two
         * agree: whoever contains, comes first.
         */
        const rel = e.relationType;
        const reversed = rel === "PREQUEL" || rel === "SOURCE" || rel === "PARENT";
        edges.set(key, {
          from: reversed ? oid : nid,
          to: reversed ? nid : oid,
          label: rel === "PREQUEL" ? "SEQUEL" : rel || "OTHER",
        });

        await processEdges(node, depth + 1);
      }
    };

    await processEdges(root);

    for (let round = 0; round < MAX_ROUNDS && frontier.size > 0; round++) {
      // AniList returns their batched Page in id order; same order here, so the
      // same end of a disputed pair is the one visited first.
      const ids = Array.from(frontier).sort((a, b) => a - b);
      frontier.clear();

      // Await the round's payloads up front so everything they point at can be
      // registered in one further burst — by the time the sequential walk
      // starts, every fetch it needs is already in flight. Prefetching decides
      // nothing about order.
      const payloads = await Promise.all(ids.map((rid) => getRelations(rid)));
      for (const data of payloads) {
        for (const e of data?.edges || []) {
          const n = e?.node;
          if (n?.id && isMainWork(n) && !EXCLUDED_RELATIONS.has(e.relationType)) {
            getRelations(Number(n.id));
          }
        }
      }

      for (const rid of ids) {
        await processEdges(nodes.get(rid) ?? { id: rid, type: "ANIME" });
      }
    }
    return { nodes, edges };
  };

  /**
   * The franchise's own starting point: its oldest entry, by AniList id.
   *
   * Any rule would do as long as it names the SAME node from every page — that
   * is the whole job. The oldest is also the one that gives the walk the
   * picture it was designed for, a franchise read outwards from where it began.
   *
   * Anime only: a manga is a leaf the walk refuses to expand, so re-rooting on
   * one (and they carry old, low ids — they are usually the oldest thing in a
   * franchise) would end the walk on its first node and answer with one card.
   */
  const rootOf = (walked: Walked) => {
    const all = Array.from(walked.nodes.values());
    // Never a clip either (v6): an MV page re-roots on the work it belongs to.
    const main = all.filter((n) => isMainWork(n));
    return (main.length ? main : all.filter((n) => isAnime(n))).reduce((a, n) => (n.id < a ? n.id : a), Infinity);
  };

  let result = await walkFrom({ id, type: "ANIME" });

  /**
   * Then the same walk again from the root, and THAT is the answer.
   *
   * It costs no upstream request: the first walk has already pulled every
   * node's relations into `relCache`, so the second reads them from memory. The
   * loop is for the case where re-rooting brings in an older entry the first
   * walk never reached; it settles in one round in practice.
   */
  let usedRoot = id;
  for (let attempt = 0; attempt < 3; attempt++) {
    const root = rootOf(result);
    if (!Number.isFinite(root) || root === usedRoot) break;
    result = await walkFrom(result.nodes.get(root) ?? { id: root, type: "ANIME" });
    usedRoot = root;
  }

  return {
    nodes: Array.from(result.nodes.values()),
    edges: Array.from(result.edges.values()),
    ...(partial ? { partial: true } : null),
  };
}

/**
 * Franchise-level memo, per warm instance.
 *
 * The CDN already answers the second visitor of the SAME page for a day; this
 * catches the other half — the second page of the same franchise, which
 * re-roots onto the identical tree and would otherwise re-walk it in full. One
 * entry per franchise, and the map is small enough that a plain size cap beats
 * pulling in an LRU.
 */
const memo = new Map<number, { at: number; tree: FranchiseTree }>();
const MEMO_TTL_MS = 60 * 60 * 1000;
const MEMO_MAX = 200;

/**
 * The SHARED cache, which is the one that decides how often a walk happens at
 * all.
 *
 * The two caches that existed are both private to whoever answered: the memo
 * above belongs to one warm lambda, and the CDN entry in front of the route
 * belongs to one PoP. So the same franchise was re-walked by every recycled
 * instance and by every region — measured on dev, cold: 2.3 s for Death Note,
 * 5.0 s for Fullmetal Alchemist, and 45 s for One Piece against a cache with
 * nothing in it. That is the "sometimes slow": it is not a slow path, it is the
 * ordinary path, paid again by whoever lands somewhere cold.
 *
 * One Upstash key makes the walk cost once per franchise per day for everybody.
 * The CDN still absorbs the repeat traffic, so this is read on a CDN MISS only —
 * a command per miss, not per visit, which is what keeps it far away from the
 * free tier's ceiling.
 */
const CACHE_TTL_S = 24 * 60 * 60;
const cacheKey = FTREE_KEY; // lib/anime/cacheKeys.ts
const lockKey = (id: number) => `ftree:lock:v${FRANCHISE_TREE_V}:${id}`;
/** Long enough for the slowest walk we have measured, short enough that a
 *  crashed holder does not park the franchise for a minute. */
const LOCK_TTL_S = 20;
/** How long a request that lost the lock waits for the winner's answer. */
const WAIT_TRIES = 8;
const WAIT_MS = 400;

/**
 * Every read and write here is best-effort by construction.
 *
 * `redis` is undefined when Upstash is not configured (local, previews without
 * the env), and Upstash itself can be down or over quota. None of that is a
 * reason to fail: the walk still works, it is merely slower — which is exactly
 * the behaviour this file had before the cache existed.
 */
async function readCache(id: number): Promise<FranchiseTree | null> {
  try {
    const raw = await redis?.get(cacheKey(id));
    if (!raw) return null;
    const tree = JSON.parse(raw) as FranchiseTree;
    return Array.isArray(tree?.nodes) ? tree : null;
  } catch {
    return null;
  }
}

/* An empty walk is written too, but for two minutes instead of a day.

   It is not an answer — `readCache` still refuses to serve it — it is a note
   saying "we just tried this and got nothing", and its only job is to stop the
   NEXT request from repeating the walk. Not writing it at all was the previous
   rule, and it held for a blink: for a multi-day outage it meant every visitor
   paid the full walk (the lock, up to 8 polling GETs waiting on a holder, then
   `MAX_ROUNDS` waves of relation fetches) to reach the same nothing. */
const EMPTY_CACHE_TTL_S = 120;

async function writeCache(id: number, tree: FranchiseTree): Promise<void> {
  try {
    const ttl = tree.nodes.length > 0 ? CACHE_TTL_S : EMPTY_CACHE_TTL_S;
    await redis?.set(cacheKey(id), JSON.stringify(tree), "EX", ttl);
  } catch {
    /* the answer is already on its way to the caller */
  }
}

/** Fills the memo under every member, so any page of the franchise is a lookup. */
function remember(id: number, tree: FranchiseTree): void {
  if (memo.size > MEMO_MAX) memo.clear();
  const at = Date.now();
  for (const n of tree.nodes) memo.set(n.id, { at, tree });
  memo.set(id, { at, tree });
}

/**
 * Which cache answered, for the route's `x-tree-cache` header.
 *
 * Handed in by the caller rather than kept in a module variable: one lambda
 * serves several requests at once, and a shared "last source" would hand a
 * franchise's label to whichever request happened to finish next. A diagnostic
 * that lies under load is worse than none — that is the exact shape of the
 * measurement mistakes this feature was written to stop making.
 */
/**
 * Les arbres DÉJÀ connus de plusieurs titres, sans jamais marcher : la mémoire,
 * puis UN `MGET` pour le reste. Pour le paquet de fiches
 * (/api/v2/fiche/<id>) : un arbre absent reste au chemin normal (la route
 * `relations/tree` au montage du graphe), il n'est pas deviné ici.
 */
export async function peekFranchiseTrees(ids: number[]): Promise<Map<number, FranchiseTree>> {
  const out = new Map<number, FranchiseTree>();
  const rest: number[] = [];
  for (const id of ids) {
    const hit = memo.get(id);
    if (hit && Date.now() - hit.at < MEMO_TTL_MS && hit.tree.nodes.length) out.set(id, hit.tree);
    else rest.push(id);
  }
  if (!rest.length || !redis) return out;
  try {
    const raws = await redis.mget(...rest.map(cacheKey));
    raws.forEach((raw, i) => {
      if (!raw) return;
      try {
        const tree = JSON.parse(raw) as FranchiseTree;
        if (Array.isArray(tree?.nodes) && tree.nodes.length && !tree.partial) out.set(rest[i], tree);
      } catch {
        /* une entrée illisible : le graphe la redemandera */
      }
    });
  } catch {
    /* Upstash indisponible : rien de préchargé, rien de cassé */
  }
  return out;
}

export type TreeSource = "memo" | "redis" | "walk";
export type TreeMeta = { source: TreeSource };

export async function getFranchiseTree(
  id: number,
  meta?: TreeMeta,
): Promise<FranchiseTree> {
  const mark = (s: TreeSource) => {
    if (meta) meta.source = s;
  };
  const hit = memo.get(id);
  if (hit && Date.now() - hit.at < MEMO_TTL_MS) {
    mark("memo");
    return hit.tree;
  }

  const cached = await readCache(id);
  if (cached) {
    mark("redis");
    /* An empty note is returned but NOT memoised. It is the same answer the
       walk would produce right now, minus the walk — but the process memo has
       a single one-hour window, so remembering it would pin "this franchise is
       empty" for an hour inside this lambda, well past the two minutes the
       shared note is meant to last. */
    if (cached.nodes.length > 0) remember(id, cached);
    return cached;
  }

  /*
   * ONE walk per franchise, even under a burst.
   *
   * AniList's budget is 28 queries a minute for the WHOLE fleet, so ten
   * visitors arriving on a cold One Piece do not cost ten times one walk — they
   * cost each other their quota, and the walk that runs out of budget answers
   * `partial`. Whoever takes the lock walks; the others wait for that answer and
   * only walk themselves if it never comes.
   */
  let held = false;
  try {
    held = (await redis?.set(lockKey(id), "1", "EX", LOCK_TTL_S, "NX")) === "OK";
  } catch {
    /* no lock available — everyone walks, as before */
  }

  if (!held && redis) {
    for (let i = 0; i < WAIT_TRIES; i++) {
      await sleep(WAIT_MS);
      const arrived = await readCache(id);
      if (arrived) {
        mark("redis");
        if (arrived.nodes.length > 0) remember(id, arrived);
        return arrived;
      }
    }
    // The holder died, or is slower than we are willing to wait. Walk.
  }

  mark("walk");
  const tree = await buildFranchiseTree(id);

  // A truncated walk must not be what the next hour serves — the point of
  // flagging it is that the following request, against a warmer cache, gets
  // further. That applies twice over to the shared cache, where it would be
  // everyone's answer for a day.
  if (tree.partial) return tree;

  remember(id, tree);
  // An EMPTY walk is still never SERVED — `readCache` refuses it, and the route
  // answers `partial`. `nodes: []` does not mean "this anime has no relations"
  // (a franchise always contains the anime itself), it means the upstream was
  // unreachable. It is now written anyway, on a two-minute TTL, purely so the
  // next request doesn't redo the walk to learn the same thing. See writeCache.
  await writeCache(id, tree);

  return tree;
}
