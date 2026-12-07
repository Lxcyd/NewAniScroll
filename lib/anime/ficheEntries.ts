/**
 * LES FICHES PRÉCHARGÉES, UNE PAR TITRE (04/12/2026, docs/PRECHARGEMENT-PLAN.md).
 *
 * Tout ce que la fiche demande à l'ouverture, pour des ids donnés :
 *  - `props` : les props EXACTES de la page (lib/anime/ficheProps.ts), sans
 *    `initialUA` (le client y met le sien) ;
 *  - `tr` : le synopsis traduit (`src` = le texte exact que traduit Overview) ;
 *  - `tree` : l'arbre des relations s'il est en cache ET petit (TREE_INLINE_MAX) ;
 *  - `tone` : la luminance du haut de la bannière (couleur de la barre).
 *
 * L'UNITÉ DE CACHE EST LE TITRE, plus le lot. Un même anime apparaît sur
 * l'accueil, le catalogue, la recherche, un profil, les recommandations : la
 * copie `fentry:v1:<lang>:<id>` sert toutes ces pages et tous les visiteurs,
 * quel que soit le groupe dans lequel il est demandé. L'ancienne copie par lot
 * (`fbundle`) changeait de clé dès qu'un id du lot changeait (les tendances,
 * toutes les heures ; une liste perso, toujours).
 *
 * ZÉRO APPEL EXTERNE BLOQUANT (lib/anilist/offline.ts) : AniList, Jikan, TMDB
 * et la mesure de la bannière sont refusés. Une copie absente rend le titre
 * « manquant » (`missing`, avec la raison) et se répare après la réponse
 * (`healLater`). Seuls Google (traduction) et le ton de la bannière restent,
 * plafonnés à EXTRAS_BUDGET_MS puis finis en arrière-plan.
 */
import crypto from "crypto";
import { redis } from "@/lib/redis";
import { FRANCHISE_TREE_V } from "@/lib/anilist/franchiseTreeVersion";
import { getCachedAnimeMany } from "@/lib/db/anime";
import { buildFicheProps, colorFor, hasInfoShape } from "@/lib/anime/ficheProps";
import { runOffline, blockedCalls, OfflineMiss } from "@/lib/anilist/offline";
import { peekFranchiseTrees } from "@/lib/anilist/franchiseTree";
import { parseDescription } from "@/components/anime/v2/helpers";
import { CACHE_TTL_SECONDS, MAX_CHARS, translationKey, translateText } from "@/lib/i18n/translateServer";
import { measureBannerTone } from "@/lib/color/bannerTone";
import { waitUntil } from "@/lib/http/waitUntil";
import { getSynopsisTrMany, putSynopsisTrMany, sourceHash } from "@/lib/db/synopsisTr";

/** Version des fiches, dans l'URL du client (clé du bord) ET dans la clé
    Redis : la changer quand la forme d'une entrée change. */
export const FICHE_V = 2;
/** Langues de l'interface : rien d'autre n'est bâti (une langue inventée
    serait un manqué et des traductions Google pour rien). */
export const FICHE_LANGS = new Set(["en", "fr"]);
export const MAX_IDS = 12;

const PAGE_CACHE_KEY = (id: number) => `anime:v6:${id}`;
/* La fiche joint l'arbre des relations : sa version en fait partie (un arbre
   v5 resterait 24 h dans les fiches après le passage en v6). */
export const ENTRY_KEY = (lang: string, id: number) => `fentry:v${FICHE_V}.${FRANCHISE_TREE_V}:${lang}:${id}`;
const TONE_KEY = (url: string) => `tone:v1:${crypto.createHash("sha1").update(url).digest("hex")}`;
const TONE_TTL_S = 365 * 24 * 60 * 60;
const TONE_FAIL_TTL_S = 24 * 60 * 60;
/** Traductions et mesures faites ici sur un lot froid, en parallèle au plus. */
const UPSTREAM_CONCURRENCY = 3;
/** Ce que la réponse attend au plus les traductions et mesures froides. Au-delà
    elle part sans elles et elles finissent en arrière-plan (copie Redis) : un
    lot froid attendait Google pour 12 synopsis, 3 à 4 s (Firefly Wedding,
    « données 3094 ms »). La fiche traduit elle-même ce qui manque. */
const EXTRAS_BUDGET_MS = 350;
/** Un arbre plus gros n'est pas joint (One Piece : ~60 nœuds, des dizaines de
    Ko) : le graphe le demande à son approche, une entrée du bord par id. */
export const TREE_INLINE_MAX = 25;

/** Durées de vie d'une fiche, et courte quand il lui manque sa traduction.
    Titre en diffusion : 6 h, COMME LE BORD DE LA PAGE (s-maxage=21600). À 1 h
    il était rebâti jusqu'à 24 fois par jour, ~5 commandes Upstash chaque fois :
    à 2 000 titres par jour, le plafond mensuel (500 K) y passait presque
    (calcul du 04/12/2026, compteur réel ~105 K/mois avant ce chantier). */
export const TTL_DONE_S = 24 * 60 * 60;
export const TTL_AIRING_S = 6 * 60 * 60;
export const TTL_PARTIAL_S = 10 * 60;

export type FicheEntry = {
  props: any;
  tr?: { src: string; text: string };
  tree?: unknown;
  tone?: number;
  /** La source refuse la bannière (marque « - ») : pas de ton, pour de bon. */
  toneNone?: true;
};

export type FicheResult = {
  entries: Record<number, FicheEntry>;
  missing: number[];
  why: Record<number, string>;
  /** Durée de vie de chaque entrée rendue (en-têtes du bord). */
  ttl: Record<number, number>;
  /** Étapes, pour l'en-tête Server-Timing. */
  marks: string[];
  /** Combien d'entrées venaient de leur copie Redis. */
  hits: number;
};

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

/** Le texte exact qu'Overview passe à useTranslatedText. */
export function synopsisOf(info: any): string {
  const parsed = parseDescription(info?.description);
  const text = parsed.text || info?.malMeta?.synopsis || "";
  return String(text).trim();
}

export function parseIds(raw: unknown): number[] {
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (typeof s !== "string") return [];
  const ids = new Set<number>();
  for (const part of s.split(",")) {
    const n = Number(part);
    if (Number.isInteger(n) && n > 0) ids.add(n);
  }
  return [...ids].sort((a, b) => a - b).slice(0, MAX_IDS);
}

function ttlFor(entry: FicheEntry, lang: string): number {
  if (lang !== "en" && synopsisOf(entry.props.info) && !entry.tr) return TTL_PARTIAL_S;
  /* Une bannière sans ton ni refus noté : la mesure a manqué (délai, ou poste
     local sans `sharp`) ; la fiche est rebâtie bientôt au lieu de 24 h. */
  if (entry.props.info?.bannerImage && typeof entry.tone !== "number" && !entry.toneNone) return TTL_PARTIAL_S;
  return entry.props.info?.nextAiringEpisode?.episode ? TTL_AIRING_S : TTL_DONE_S;
}

export async function getFicheEntries(
  ids: number[],
  lang: string,
  ctx: { baseUrl: string; api: string | null },
): Promise<FicheResult> {
  const t0 = Date.now();
  const marks: string[] = [];
  const mark = (n: string) => marks.push(`${n};dur=${Date.now() - t0}`);
  const entries: Record<number, FicheEntry> = {};
  const ttl: Record<number, number> = {};

  /* 0. Les fiches déjà bâties : UN MGET pour tout le lot. */
  let hits = 0;
  if (redis) {
    const raws = await redis.mget(...ids.map((id) => ENTRY_KEY(lang, id))).catch(() => ids.map(() => null));
    raws.forEach((raw, i) => {
      if (!raw) return;
      try {
        const e = JSON.parse(raw) as FicheEntry;
        if (e?.props?.info) {
          entries[ids[i]] = e;
          ttl[ids[i]] = ttlFor(e, lang);
          hits++;
        }
      } catch {
        /* copie illisible : rebâtie */
      }
    });
  }
  mark("entries");
  const todo = ids.filter((id) => !entries[id]);
  const missing: number[] = [];
  const why: Record<number, string> = {};
  if (!todo.length) return { entries, missing, why, ttl, marks, hits };

  /* 1. Les fiches : la copie de la page dans Redis (un MGET), puis Turso en
        une requête pour les manques. */
  const infos = new Map<number, { info: any; color: any }>();
  if (redis) {
    try {
      const raws = await redis.mget(...todo.map(PAGE_CACHE_KEY));
      raws.forEach((raw, i) => {
        if (!raw) return;
        try {
          const p = JSON.parse(raw);
          const info = p?.info;
          if (info?.coverImage && (info.title?.userPreferred || info.title?.romaji || info.title?.english)) {
            infos.set(todo[i], { info, color: p.color ?? colorFor(info) });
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
  const rest = todo.filter((id) => !infos.has(id));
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
  for (const id of todo) if (!infos.has(id)) {
    missing.push(id);
    why[id] = "info";
  }
  const built: number[] = [];
  /* Les arbres ne dépendent que des ids : lus pendant le calcul des props. */
  const treesP = peekFranchiseTrees([...infos.keys()]).catch(() => new Map());
  /* Les synopsis traduits en base (lib/db/synopsisTr.ts), même moment. */
  const dbTrP =
    lang === "en"
      ? Promise.resolve(new Map<number, { hash: string; text: string }>())
      : getSynopsisTrMany(lang, [...infos.keys()]).catch(() => new Map<number, { hash: string; text: string }>());
  await Promise.all(
    [...infos].map(async ([id, { info, color }]) => {
      try {
        const props = await runOffline(async () => {
          const p = await buildFicheProps({ id, info, color, baseUrl: ctx.baseUrl, api: ctx.api, initialUA: null });
          /* Un appel refusé ou une copie absente pendant le calcul : des
             saisons, un logo ou une bannière peut-être faux. Le titre suit le
             chemin normal plutôt que d'être servi à moitié. */
          const b = blockedCalls();
          if (b.length) throw new OfflineMiss(b[0]);
          return p;
        });
        entries[id] = { props };
        built.push(id);
      } catch (e) {
        if (!(e instanceof OfflineMiss)) console.warn(`[fiche] ${id}:`, (e as any)?.message);
        why[id] = e instanceof OfflineMiss ? e.message.replace("offline: ", "") : "error";
        missing.push(id);
      }
    }),
  );
  mark("props");

  /* 3. Ce que la fiche demande après le montage : arbres, traductions, tons. */
  const trees = await treesP;
  trees.forEach((tree: any, id: number) => {
    if (entries[id] && built.includes(id) && (tree?.nodes?.length ?? 0) <= TREE_INLINE_MAX) entries[id].tree = tree;
  });

  const allTr =
    lang === "en"
      ? []
      : built
          .map((id) => ({ id, src: synopsisOf(entries[id].props.info) }))
          .filter((x) => x.src)
          .map((x) => ({ ...x, key: translationKey(x.src.slice(0, MAX_CHARS), lang) }));
  /* La base d'abord : une traduction du MÊME texte source (empreinte). */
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
    if (hit === "-") {
      entries[x.id].toneNone = true;
      return;
    }
    const l = Number(hit);
    if (Number.isFinite(l)) entries[x.id].tone = l;
  });

  /* Les copies des fiches bâties, écrites quand tout est connu (y compris ce
     qui finit après la réponse) : la suivante a sa traduction. */
  const writeEntries = () =>
    redis
      ? Promise.all(
          built.map((id) => {
            const e = entries[id];
            return Promise.resolve(redis!.set(ENTRY_KEY(lang, id), JSON.stringify(e), "EX", ttlFor(e, lang))).catch(() => {});
          }),
        )
      : Promise.resolve([]);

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
      /* Seul un refus de LA SOURCE est noté (bannière disparue, trop lourde,
         indécodable). Une panne d'ici ne l'est plus (04/12/2026) : sur le poste
         local `sharp` ne se charge pas, et chaque fiche bâtie en local marquait
         sa bannière « illisible » un jour dans le Redis commun à prod et dev. */
      if (!("l" in r)) {
        if (r.status === 413 || r.status === 422 || /^upstream 4/.test(r.error)) {
          entries[x.id].toneNone = true;
          await redis?.set(x.key, "-", "EX", TONE_FAIL_TTL_S).catch(() => {});
        }
        return;
      }
      entries[x.id].tone = r.l;
      await redis?.set(x.key, String(r.l), "EX", TONE_TTL_S).catch(() => {});
    }),
  ]).then(() => Promise.all([putSynopsisTrMany(lang, toDb), writeEntries()]));

  if (trTodo.length || toneTodo.length) {
    const late = await Promise.race([
      extras.then(() => false),
      new Promise<boolean>((r) => setTimeout(() => r(true), EXTRAS_BUDGET_MS)),
    ]);
    if (late) waitUntil(extras);
  } else waitUntil(extras);
  mark("extras");

  /* Ce qui arrive après la réponse ne doit plus toucher ce qu'on rend : la
     copie de l'instant. */
  const out: Record<number, FicheEntry> = {};
  for (const id of ids) if (entries[id]) out[id] = { ...entries[id] };
  for (const id of built) ttl[id] = ttlFor(out[id], lang);
  return { entries: out, missing: missing.sort((a, b) => a - b), why, ttl, marks, hits };
}

/** L'origine pour les URL absolues (carte de partage), comme la page. */
export function baseUrlOf(headers: Record<string, string | string[] | undefined>): string {
  const fwdProto = headers["x-forwarded-proto"];
  const fwdHost = headers["x-forwarded-host"] || headers.host;
  return fwdHost
    ? `${(Array.isArray(fwdProto) ? fwdProto[0] : fwdProto) || "https"}://${Array.isArray(fwdHost) ? fwdHost[0] : fwdHost}`
    : "https://aniscroll.com";
}

export function apiUri(): string | null {
  const api = process.env.API_URI || null;
  return api?.endsWith("/") ? api.slice(0, -1) : api;
}
