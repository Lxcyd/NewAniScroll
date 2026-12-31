import { redis } from "@/lib/redis";
import { setEdgeErrorCache } from "@/lib/http/edgeCache";
import { waitUntil } from "@/lib/http/waitUntil";
import { putEpHosts } from "@/lib/db/epHosts";
import { lisInstantane } from "@/lib/db/carteLecteurs";
import { withTiming } from "@/lib/http/withTiming";
import { clientIp, memoryThrottle } from "@/lib/auth/throttle";
import { entierEntre, lecteurConnu } from "@/lib/http/entrees";
import { DISPO_VERSION, dispoKey, parseDispo } from "@/lib/watch/dispo";

/**
 * Per-episode player availability cache.
 *
 * The watch page lights its server-selector chips by fanning out probes to
 * /api/v2/source — every visitor, every episode. This endpoint remembers the
 * resolution VERDICT of each server for an (aniId, episode, sub) so the next
 * visitor reuses it instead of re-scraping. It stores ONLY server ids + their
 * verdict — never the stream URLs (those carry IP/time-bound CDN tokens that
 * expire in 1-4h; re-serving a stale one would be a dead player).
 *
 * Two verdict sets are kept:
 *   - ok[]     : servers that resolved → chip painted green, probe SKIPPED.
 *   - absent[] : servers that have NO source for this episode (the ~half that
 *                404 by design). Previously these were NOT remembered, so every
 *                visitor re-probed them → a /api/v2/source scrape each time the
 *                negative cache had expired (e.g. a freshly-released episode).
 *                Remembering them lets a returning visitor skip those probes
 *                entirely — this is the bulk of the steady-state CPU saving.
 *
 *   GET  ?aniId=&episode=&sub=sub|dub        → { servers:[…], absent:[…], cached }
 *   POST { aniId, episode, sub, servers:[…], absent:[…] } → merges both sets
 *
 * Quota discipline (Upstash command budget):
 *   - GET is a single Redis GET.
 *   - POST writes at most ONCE per (episode, sub) per QUOTA_WINDOW: the first
 *     writer sets the snapshot + a short "written" guard key; later writers in
 *     the window are no-ops. So a popular episode with 100 concurrent viewers
 *     costs ~1 write, not 100.
 *   - Internal/warmer traffic (x-warmer) never writes.
 */

/* 18 h, et non plus 6 (22/09/2026). La disponibilite d'un hote derive
   lentement, mais le verdict expirait AVANT d'avoir resservi : un episode vu
   le soir puis reouvert le lendemain matin repartait pour un fan-out complet
   (~17 sondes = autant d'invocations de `/api/v2/source`, le premier poste de
   Fluid CPU du site). Un episode populaire, lui, ne changeait rien : chaque
   POST reposait le TTL, son instantane ne mourait deja jamais.

   Ce qu'on accepte : un verdict faux vit plus longtemps. Il reste borne des
   deux cotes, et par des chemins qui existaient deja — un `ok` devenu mort est
   corrige par le clic qui echoue (markFailed republie l'absence), et un
   `absent` revenu a la vie est retrouve par le re-sondage d'un visiteur sur
   cinq (SNAPSHOT_ABSENT_REPROBE_P). Un changement de RESOLVEUR, lui, ne se
   rattrape pas tout seul : il se solde par un bump de CACHE_VERSION, cf.
   ci-dessous. */
const TTL_S = 18 * 60 * 60;
const WRITE_GUARD_S = 10 * 60;    // collapse the write storm: 1 write / 10 min

/**
 * Bump this whenever source RESOLUTION changes, not just when this file does.
 *
 * A snapshot records which hosts answered, so it inherits every limitation the
 * resolver had at the time — including titles it could not resolve at all. When
 * a resolver fix makes new hosts reachable, the old snapshots keep saying
 * "absent" pour tout le reste du TTL (18 h) and the chips stay missing on a build that can
 * serve them. Bumped 2026-08-10 with the anime-sama slug fix (franchise-name
 * search + hors-série panels), which turned four hosts from absent to live on
 * every title indexed that way.
 *
 * Bumped 2026-08-18 avec le correctif des pistes de doublage : un hote pouvait
 * etre declare absent parce que la premiere piste (`vf`) portait un upload mort
 * alors qu'une piste soeur (`vf2`) en avait un vivant. Sans ce bump, One Piece
 * VF gardait son chip Ansembed masque sur un build qui le sert — constate a
 * l'ecran, et c'est bien l'instantane qui parlait, pas le resolveur.
 *
 * Le cout d'un bump ici est faible et borne, contrairement au cache anime : un
 * instantane vaut pour un couple (anime, episode) precis, donc seuls les
 * episodes REELLEMENT ouverts paient un nouveau fan-out, une fois.
 *
 * Bumpe 2026-09-01 avec le correctif voir-anime (une ligne player_map
 * `verified` echappe au garde de coherence de saison et porte enfin son
 * `ep_offset`). Les saisons 2+ de Demon Slayer avaient ete sondees par un
 * resolveur qui n'atteignait pas leurs pages : l'instantane disait « absent »
 * pour Voir-Anime Vidmoly, donc le chip restait masque sur un build qui le
 * sert. Bumper `src:` ne suffit pas — c'est ICI que le selecteur lit son
 * verdict, et le fan-out ne repart meme pas.
 */
/* v6 (13/11/2026) : anime-sama a change de format le 12/11 et voir-anime.to est
   mort (→ voiranime.cx). Les instantanes de ces deux jours disent « absent »
   pour tous leurs chips, que le resolveur sert de nouveau. */
const CACHE_VERSION = DISPO_VERSION; // "v6", cf. lib/watch/dispo.ts

/* La cle et sa lecture vivent dans lib/watch/dispo.ts depuis le 12/12/2026 :
   le rendu serveur de la page de lecture lit la meme. */
const key = dispoKey;

// Parse a stored snapshot into { ok, absent }. Two on-disk shapes coexist:
//   - legacy: a bare array of confirmed ids  → { ok: [...], absent: [] }
//   - current: { ok:[…], absent:[…] }
// Legacy entries age out within TTL_S (18 h) and get rewritten in the new shape
// on the next POST, so this compat path is self-retiring.
const parseSnapshot = parseDispo;

const cleanIds = (arr) =>
  Array.isArray(arr)
    ? [
        ...new Set(
          arr.filter((s) => lecteurConnu(s)),
        ),
      ].slice(0, 40)
    : [];

async function handler(req, res) {
  if (!redis) {
    // No cache layer configured — behave as a permanent miss so the client
    // just falls back to its normal probe fan-out.
    if (req.method === "GET") return res.status(200).json({ servers: [], cached: false });
    return res.status(204).end();
  }

  if (req.method === "GET") {
    const aniId = Number(req.query.aniId);
    const episode = Number(req.query.episode);
    const sub = String(req.query.sub || "sub");
    if (!entierEntre(aniId, 1, 1e8) || !entierEntre(episode, 0, 1e5)) {
      return res.status(400).json({ error: "aniId and episode required" });
    }
    try {
      /* Redis, sinon la base : verdicts des visiteurs ET carte des copies
         (lib/db/carteLecteurs.ts, 12/12/2026). */
      const { ok, absent, probable, sources, carte } = await lisInstantane(aniId, episode, sub);
      const connu = !!(ok.length || absent.length || probable?.length);
      // Edge cache: this verdict is identical for everyone and drifts slowly
      // (18 h de TTL), and the client also keeps re-probing live + POSTs corrections,
      // so ~10 min of edge staleness is harmless. A HIT never reaches the
      // function and never spends the Redis GET below. Browser stays at 60s.
      res.setHeader("Cache-Control", "public, max-age=60");
      /* UN VIDE NE SE GARDE PAS 10 MIN. Tant qu'il n'y a pas d'instantané, chaque
         visiteur sonde tous les serveurs (≈ vingt invocations de /source et
         leurs commandes Upstash) puis publie le résultat. Servir ce vide depuis
         le bord pendant dix minutes, plus une heure de stale, c'était faire
         refaire ce travail à tous ceux qui arrivent APRÈS la première
         publication — exactement la situation d'une base neuve (16/09/2026). */
      res.setHeader(
        "CDN-Cache-Control",
        connu
          ? "public, s-maxage=600, stale-while-revalidate=3600"
          : "public, s-maxage=60",
      );
      // `servers` keeps the original field name (= confirmed/ok) for any older
      // client; `absent` is additive so a stale client just ignores it.
      return res.status(200).json({ servers: ok, absent, cached: connu, probable, sources, carte });
    } catch {
      /* Redis unreachable (or over quota). Without a header this 200 is a fresh
         function invocation for every probe of the watch page's server fan-out,
         which is ~17 of them per episode. */
      setEdgeErrorCache(res, 30);
      return res.status(200).json({ servers: [], absent: [], cached: false });
    }
  }

  if (req.method === "POST") {
    // Never let the warmer/crons write availability.
    if (req.headers["x-warmer"] === "1") return res.status(204).end();
    const { aniId, episode, sub = "sub", servers, absent } = req.body || {};
    if (!aniId || episode == null || (!Array.isArray(servers) && !Array.isArray(absent))) {
      return res.status(400).json({ error: "aniId, episode, and servers[] or absent[] required" });
    }
    /* Corps public, verdict servi a TOUS (31/12/2026) : un episode plausible, des lecteurs
       du site seulement, et un rythme de visiteur (une publication par episode ouvert). */
    if (!entierEntre(aniId, 1, 1e8) || !entierEntre(episode, 0, 1e5) || (sub !== "sub" && sub !== "dub")) {
      return res.status(400).json({ error: "Invalid aniId, episode or sub" });
    }
    if (!memoryThrottle(`dispo:${clientIp(req)}`, 60, 10 * 60_000).ok) return res.status(429).end();
    const cleanOk = cleanIds(servers);
    const cleanAbsent = cleanIds(absent);
    if (cleanOk.length === 0 && cleanAbsent.length === 0) return res.status(204).end();

    const k = key(aniId, episode, sub);
    try {
      // Read the existing snapshot FIRST so we can tell whether this POST
      // actually adds anything new.
      const prev = parseSnapshot(await redis.get(k).catch(() => null));
      const prevOk = new Set(prev.ok);
      const prevAbsent = new Set(prev.absent);

      // Does this POST carry a verdict the snapshot doesn't already reflect?
      //  - a NEW ok id (not already ok), OR one flipping absent→ok
      //  - a NEW absent id (not already absent), OR one flipping ok→absent
      // A "new information" write must bypass the storm guard: otherwise the
      // first writer in the 10-min window (who may have missed a slow server
      // like megaplay) permanently locks that server out of the snapshot until
      // the whole entry's TTL (18 h) expires — the "megaplay chip never appears" bug.
      const addsInfo =
        cleanOk.some((id) => !prevOk.has(id)) ||
        cleanAbsent.some((id) => !prevAbsent.has(id));

      // Write-storm guard only gates REDUNDANT writes (nothing new to add). NX =
      // only claim if free; if a write happened recently AND we add nothing, skip.
      if (!addsInfo) {
        const guardKey = `${k}:w`;
        const claimed = await redis.set(guardKey, "1", "EX", WRITE_GUARD_S, "NX");
        if (!claimed) return res.status(204).end(); // recent write, no new info
      }

      // Merge: newest verdict per id wins (confirm leaves absent, absent leaves
      // ok), so a host coming back online or going dead self-corrects.
      const okSet = new Set([...prev.ok, ...cleanOk]);
      const absentSet = new Set([...prev.absent, ...cleanAbsent]);
      for (const id of cleanOk) absentSet.delete(id);
      for (const id of cleanAbsent) okSet.delete(id);
      const merged = {
        ok: [...okSet].slice(0, 40),
        absent: [...absentSet].slice(0, 40),
        // La carte des copies survit a la publication, moins ce qu'elle dement.
        ...(prev.carte && {
          carte: prev.carte,
          probable: (prev.probable || []).filter((id) => !okSet.has(id) && !absentSet.has(id)),
          sources: Object.fromEntries(
            Object.entries(prev.sources || {}).filter(([id]) => !absentSet.has(id)),
          ),
        }),
      };
      await redis.set(k, JSON.stringify(merged), "EX", TTL_S);
      /* Copie durable du verdict NOUVEAU seulement (les ids de ce POST) : une
         ligne inchangee ne se reecrit qu'une fois par jour (epHosts.ts). */
      if (addsInfo && Number.isInteger(Number(aniId)) && Number.isFinite(Number(episode)))
        waitUntil(
          putEpHosts(Number(aniId), Number(episode), sub, { ok: cleanOk, absent: cleanAbsent }, CACHE_VERSION),
        );
      return res.status(200).json({ stored: merged.ok.length + merged.absent.length });
    } catch {
      return res.status(204).end();
    }
  }

  return res.status(405).json({ error: "GET or POST only" });
}

/* Server-Timing (15/12/2026) : redis, carte (base) — la carte froide a mis 1,3 s
   sur le geste reel de Luc (fiche en pop-up, clic a 1 s). */
export default withTiming("availability", handler);
