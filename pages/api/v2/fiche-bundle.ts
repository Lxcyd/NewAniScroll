import type { NextApiRequest, NextApiResponse } from "next";
import crypto from "crypto";
import { redis } from "@/lib/redis";
import { getCachedAnimeMany } from "@/lib/db/anime";
import { buildFicheProps, colorFor, hasInfoShape } from "@/lib/anime/ficheProps";
import { runOffline, blockedCalls, OfflineMiss } from "@/lib/anilist/offline";
import { peekFranchiseTrees } from "@/lib/anilist/franchiseTree";
import { parseDescription } from "@/components/anime/v2/helpers";
import { CACHE_TTL_SECONDS, MAX_CHARS, translationKey, translateText } from "@/lib/i18n/translateServer";
import { measureBannerTone } from "@/lib/color/bannerTone";
import { waitUntil } from "@/lib/http/waitUntil";
import { getSynopsisTrMany, putSynopsisTrMany, sourceHash } from "@/lib/db/synopsisTr";

/**
 * GET /api/v2/fiche-bundle?ids=1,2,3&lang=fr
 *
 * LE PAQUET DE FICHES (04/12/2026, Luc : « tout doit être chargé avant même
 * d'avoir cliqué, en une grosse requête, sans épuiser AniList ni Turso »).
 *
 * Pour un lot de cartes visibles (12 au plus), tout ce que la fiche demande à
 * l'ouverture, en UNE réponse :
 *  - `props` : les props EXACTES de la page fiche (lib/anime/ficheProps.ts),
 *    sans `initialUA` (le client y met le sien) ;
 *  - `tr` : le synopsis traduit (`src` = le texte exact que traduit Overview) ;
 *  - `tree` : l'arbre des relations, s'il est déjà en cache ;
 *  - `tone` : la luminance du haut de la bannière (couleur de la barre).
 *
 * ZÉRO APPEL ANILIST (lib/anilist/offline.ts). Les données viennent de Redis
 * (`anime:v6`, la copie de la page), sinon de Turso en UNE requête `IN (…)`.
 * Un titre qu'il faudrait demander à AniList (absent des copies, saisons jamais
 * calculées) est rendu dans `missing` : il garde le chemin normal (survol,
 * appui). Rien n'est deviné ni écrit à partir de copies incomplètes.
 *
 * Coût d'un lot froid : 4 MGET Upstash (fiches, arbres, traductions, tons),
 * une requête Turso `IN`, puis par titre les mêmes lectures que la page (logo,
 * TMDB, MAL, personnages, saisons en cache). Les lots suivent l'ordre du
 * catalogue, donc sont les mêmes pour tous les visiteurs : le CDN les garde
 * 6 h, un lot ne coûte qu'une fois par fenêtre.
 */

export const config = { maxDuration: 20 };

const MAX_IDS = 12;
const PAGE_CACHE_KEY = (id: number) => `anime:v6:${id}`;
const TONE_KEY = (url: string) => `tone:v1:${crypto.createHash("sha1").update(url).digest("hex")}`;
const TONE_TTL_S = 365 * 24 * 60 * 60;
const TONE_FAIL_TTL_S = 24 * 60 * 60;
/** Traductions et mesures faites ici sur un lot froid, en parallèle au plus. */
const UPSTREAM_CONCURRENCY = 3;
/** Ce que le paquet attend au plus les traductions et mesures froides. Au-delà
    il répond sans elles et les finit en arrière-plan (copie Redis) : un lot
    froid attendait Google pour 12 synopsis, 3 à 4 s, et la fiche avec lui
    (04/12/2026, Firefly Wedding : « données 3094 ms »). La fiche traduit
    elle-même ce qui manque, en lisant la copie que ce travail vient d'écrire. */
const EXTRAS_BUDGET_MS = 350;
/* LE PAQUET ENTIER EN COPIE (04/12/2026, Luc : « la toute première fiche est
   toujours très longue à charger »). Bâtir un lot enchaîne Redis, Turso puis
   les props : 0,4 à 1,2 s, payées par chaque visiteur que le bord ne sert pas
   (nouveau déploiement, lot expiré, local sans CDN). La réponse déjà bâtie
   tient dans une clé : une seule lecture. Même durée que le bord ; `v6` suit
   la clé des fiches (PAGE_CACHE_KEY) : changer l'une change l'autre. */
const BUNDLE_KEY = (lang: string, ids: number[]) => `fbundle:v6:${lang}:${ids.join(",")}`;
const BUNDLE_TTL_S = 6 * 60 * 60;
const BUNDLE_PARTIAL_TTL_S = 10 * 60;

type Entry = {
  props: any;
  tr?: { src: string; text: string };
  tree?: unknown;
  tone?: number;
};

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

function parseIds(raw: unknown): number[] {
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (typeof s !== "string") return [];
  const ids = new Set<number>();
  for (const part of s.split(",")) {
    const n = Number(part);
    if (Number.isInteger(n) && n > 0) ids.add(n);
  }
  return [...ids].sort((a, b) => a - b).slice(0, MAX_IDS);
}

function baseUrlOf(req: NextApiRequest): string {
  const fwdProto = req.headers["x-forwarded-proto"];
  const fwdHost = req.headers["x-forwarded-host"] || req.headers.host;
  return fwdHost
    ? `${(Array.isArray(fwdProto) ? fwdProto[0] : fwdProto) || "https"}://${
        Array.isArray(fwdHost) ? fwdHost[0] : fwdHost
      }`
    : "https://aniscroll.com";
}

/** Le texte exact qu'Overview passe à useTranslatedText. */
function synopsisOf(info: any): string {
  const parsed = parseDescription(info?.description);
  const text = parsed.text || info?.malMeta?.synopsis || "";
  return String(text).trim();
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const t0 = Date.now();
  const marks: string[] = [];
  const mark = (n: string) => marks.push(`${n};dur=${Date.now() - t0}`);
  const ids = parseIds(req.query.ids);
  if (!ids.length) return res.status(400).json({ error: "ids" });
  const langRaw = typeof req.query.lang === "string" ? req.query.lang.toLowerCase() : "en";
  const lang = /^[a-z]{2}$/.test(langRaw) ? langRaw : "en";
  const sendHeaders = (complete: boolean) => {
    const edge = complete ? "s-maxage=21600, stale-while-revalidate=86400" : "s-maxage=600, stale-while-revalidate=600";
    res.setHeader("Cache-Control", "public, max-age=600");
    res.setHeader("CDN-Cache-Control", `public, ${edge}`);
  };

  /* 0. Le lot déjà bâti : 1 = complet, 0 = avec des manques (devant le JSON). */
  const bundleKey = BUNDLE_KEY(lang, ids);
  if (redis) {
    const hit = (await redis.get(bundleKey).catch(() => null)) as string | null;
    if (typeof hit === "string" && hit.length > 1) {
      sendHeaders(hit[0] === "1");
      res.setHeader("Server-Timing", `bundle-cache;dur=${Date.now() - t0}`);
      res.setHeader("x-bundle", "cache");
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(200).send(hit.slice(1));
    }
  }

  /* 1. Les fiches : la copie de la page dans Redis (un MGET), puis Turso en
        une requête pour les manques. */
  const infos = new Map<number, { info: any; color: any }>();
  if (redis) {
    try {
      const raws = await redis.mget(...ids.map(PAGE_CACHE_KEY));
      raws.forEach((raw, i) => {
        if (!raw) return;
        try {
          const p = JSON.parse(raw);
          const info = p?.info;
          if (info?.coverImage && (info.title?.userPreferred || info.title?.romaji || info.title?.english)) {
            infos.set(ids[i], { info, color: p.color ?? colorFor(info) });
          }
        } catch {
          /* copie illisible : Turso */
        }
      });
    } catch {
      /* Upstash indisponible : Turso pour tout */
    }
  }
  mark("redis");
  const rest = ids.filter((id) => !infos.has(id));
  if (rest.length) {
    const rows = await getCachedAnimeMany(rest).catch(() => new Map());
    for (const id of rest) {
      const row = rows.get(id);
      /* Même filtre que la page (`hasInfoShape`) ; une copie périmée est
         acceptée : c'est un préchargement, la page la rafraîchira. */
      if (!row?.data || !hasInfoShape(row.data)) continue;
      const { streamingEpisodes, trending, updatedAt, ...info } = row.data;
      infos.set(id, { info, color: colorFor(info) });
    }
  }

  mark("info");
  /* 2. Les props, hors ligne, titre par titre (un refus n'emporte que le sien). */
  const baseUrl = baseUrlOf(req);
  let api = process.env.API_URI || null;
  if (api?.endsWith("/")) api = api.slice(0, -1);
  const entries: Record<number, Entry> = {};
  const missing: number[] = ids.filter((id) => !infos.has(id));
  /** Pourquoi chaque manquant (diagnostic, quelques octets). */
  const why: Record<number, string> = {};
  for (const id of missing) why[id] = "info";
  let blocked = 0;
  /* Les arbres ne dépendent que des ids : lus pendant le calcul des props. */
  const treesP = peekFranchiseTrees([...infos.keys()]).catch(() => new Map());
  /* Les synopsis traduits en base (lib/db/synopsisTr.ts), même moment. */
  const dbTrP =
    lang === "en" ? Promise.resolve(new Map<number, { hash: string; text: string }>()) : getSynopsisTrMany(lang, [...infos.keys()]);
  await Promise.all(
    [...infos].map(async ([id, { info, color }]) => {
      try {
        const props = await runOffline(async () => {
          const p = await buildFicheProps({ id, info, color, baseUrl, api, initialUA: null });
          /* Un appel AniList refusé ou une copie Turso absente pendant le
             calcul : des saisons ou un logo peut-être faux. Le titre suit le
             chemin normal plutôt que d'être servi à moitié. */
          const b = blockedCalls();
          blocked += b.length;
          if (b.length) throw new OfflineMiss(b[0]);
          return p;
        });
        entries[id] = { props };
      } catch (e) {
        if (!(e instanceof OfflineMiss)) console.warn(`[fiche-bundle] ${id}:`, (e as any)?.message);
        why[id] = e instanceof OfflineMiss ? e.message.replace("offline: ", "") : "error";
        blocked++;
        missing.push(id);
      }
    }),
  );
  const built = Object.keys(entries).map(Number);
  mark("props");

  /* 3. Ce que la fiche demande après le montage : arbres, traductions, tons. */
  const trees = await treesP;
  trees.forEach((tree, id) => entries[id] && (entries[id].tree = tree));

  const allTr =
    lang === "en"
      ? []
      : built
          .map((id) => ({ id, src: synopsisOf(entries[id].props.info) }))
          .filter((x) => x.src)
          .map((x) => ({ ...x, key: translationKey(x.src.slice(0, MAX_CHARS), lang) }));
  /* 1. La base : une traduction du MÊME texte source (empreinte). */
  const dbTr = await dbTrP;
  const wantTr = allTr.filter((x) => {
    const row = dbTr.get(x.id);
    if (row && row.hash === sourceHash(x.src)) {
      entries[x.id].tr = { src: x.src, text: row.text };
      return false;
    }
    return true;
  });
  /* Ce qui manque en base et qu'on trouve (Redis) ou fait (Google) y est écrit. */
  const toDb: { id: number; src: string; text: string }[] = [];
  const wantTone = built
    .map((id) => ({ id, url: entries[id].props.info?.bannerImage as string | null }))
    .filter((x): x is { id: number; url: string } => !!x.url)
    .map((x) => ({ ...x, key: TONE_KEY(x.url) }));

  let trCached: (string | null)[] = wantTr.map(() => null);
  let toneCached: (string | null)[] = wantTone.map(() => null);
  if (redis) {
    [trCached, toneCached] = await Promise.all([
      wantTr.length ? redis.mget(...wantTr.map((x) => x.key)).catch(() => trCached) : trCached,
      wantTone.length ? redis.mget(...wantTone.map((x) => x.key)).catch(() => toneCached) : toneCached,
    ]);
  }

  mark("extras-cache");
  const trTodo: typeof wantTr = [];
  wantTr.forEach((x, i) => {
    const hit = trCached[i];
    if (hit != null) {
      entries[x.id].tr = { src: x.src, text: hit };
      toDb.push({ id: x.id, src: x.src, text: hit });
    } else trTodo.push(x);
  });
  const toneTodo: typeof wantTone = [];
  wantTone.forEach((x, i) => {
    const hit = toneCached[i];
    if (hit == null) return toneTodo.push(x);
    const l = Number(hit);
    if (Number.isFinite(l)) entries[x.id].tone = l;
  });

  const extras = Promise.all([
    pool(trTodo, UPSTREAM_CONCURRENCY, async (x) => {
      const text = await translateText(x.src.slice(0, MAX_CHARS), lang);
      if (!text) return;
      entries[x.id].tr = { src: x.src, text };
      toDb.push({ id: x.id, src: x.src, text });
      await redis?.set(x.key, text, "EX", CACHE_TTL_SECONDS).catch(() => {});
    }),
    pool(toneTodo, UPSTREAM_CONCURRENCY, async (x) => {
      const r = await measureBannerTone(x.url);
      /* Un échec est noté un jour (« - ») : sans ça chaque lot froid
         retéléchargerait la même bannière illisible. Le navigateur la mesurera
         lui-même par /api/v2/banner-tone. */
      if (!("l" in r)) {
        await redis?.set(x.key, "-", "EX", TONE_FAIL_TTL_S).catch(() => {});
        return;
      }
      entries[x.id].tone = r.l;
      await redis?.set(x.key, String(r.l), "EX", TONE_TTL_S).catch(() => {});
    }),
  ]).then(() => putSynopsisTrMany(lang, toDb));
  if (trTodo.length || toneTodo.length) {
    const late = await Promise.race([
      extras.then(() => false),
      new Promise<boolean>((r) => setTimeout(() => r(true), EXTRAS_BUDGET_MS)),
    ]);
    if (late) waitUntil(extras);
  } else if (toDb.length) waitUntil(extras);
  mark("extras");
  /* Ce qui arrive après la réponse ne doit plus toucher `entries` (déjà
     sérialisé) : la copie de l'instant. */
  const out: Record<number, Entry> = {};
  for (const id of built) out[id] = { ...entries[id] };

  /* Un lot complet tient 6 h au bord, comme la page. Un lot avec des manques
     ou des traductions ratées tient 10 min : la page normale aura réchauffé
     les copies entre-temps. */
  const complete = !missing.length && built.every((id) => !allTr.some((x) => x.id === id) || out[id].tr);
  sendHeaders(complete);
  res.setHeader("Server-Timing", marks.join(", "));
  res.setHeader("x-bundle", `built=${built.length} missing=${missing.length} offline-blocked=${blocked}`);
  const body = JSON.stringify({ entries: out, missing: missing.sort((a, b) => a - b), why });
  if (redis && built.length) {
    waitUntil(
      Promise.resolve(
        redis.set(bundleKey, (complete ? "1" : "0") + body, "EX", complete ? BUNDLE_TTL_S : BUNDLE_PARTIAL_TTL_S),
      ).catch(() => {}),
    );
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(200).send(body);
}
