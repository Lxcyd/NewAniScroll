/**
 * LE SURVEILLANT DU CATALOGUE (08/12/2026, docs/FICHES-EN-BASE-PLAN.md §3).
 *
 * But : une modification chez AniList (image, synopsis, relation, suite) arrive
 * sur le site en minutes, pas au passage de nuit ni à la visite suivante.
 *
 * POURQUOI UNE ROTATION ET PAS LE FLUX « MODIFIÉS RÉCEMMENT ». AniList trie
 * bien par `updatedAt`, mais cette date bouge surtout pour ses recalculs de
 * statistiques, par lots : mesuré le 08/12, 400 titres « modifiés » en 43 s, le
 * plus récent datant de 56 min. Les vraies modifications y sont noyées, et la
 * pagination sur des secondes ex æquo n'est pas stable (refresh-cache.mjs,
 * en-tête). Donc chaque passage RELIT une part du catalogue et compare une
 * EMPREINTE des champs affichés, statistiques exclues :
 *   - les NOUVEAUX titres (tri par id décroissant) : une suite qui sort est un
 *     nouveau titre, et ses relations désignent la saison d'avant, relue dans
 *     le même passage — la suite apparaît sur l'ancienne fiche en ~10 min ;
 *   - les titres CHAUDS (en diffusion, à venir, les plus populaires) : relus
 *     au plus toutes les HOT_EVERY_S ;
 *   - TOUT LE RESTE : relu une fois par TAIL_EVERY_S, les plus anciens d'abord.
 *
 * COÛT TURSO (la contrainte, CLAUDE.md) : l'état (empreinte, statut,
 * popularité, date de relecture par titre) vit dans Cloudflare KV (voir
 * chargerEtat), pas dans Turso. Un
 * passage normal ne LIT AUCUNE ligne : il n'écrit que les titres changés. Un
 * fichier perdu se reconstruit en une lecture de la table (~23 000 lignes,
 * une fois) ; les titres dont l'empreinte est alors inconnue sont réécrits à
 * leur première relecture, sans purge.
 *
 * UN TITRE CHANGÉ : sa ligne `anime` réécrite, puis
 *   - Redis : la page rendue et les fiches préchargées supprimées ;
 *   - Cloudflare : sa page /en et /fr et sa fiche purgées sur les trois hôtes ;
 *   - si ses RELATIONS ont changé, la même chose pour toute la franchise
 *     (arbre lu dans Redis), plus l'arbre, la saison n de N, la liste des
 *     saisons et les films (Turso `season_cache`).
 *
 * Usage :
 *   npx tsx tools/veille/veille.ts --etat=.veille/etat.json [--max-req=30]
 *     [--dry] (relit et compare, n'écrit ni ne purge rien)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createClient } from "@libsql/client";
// @ts-ignore — module JS partagé avec la tâche de nuit
import { FIELDS, upsertOps } from "../cache/anime-catalogue.mjs";
import {
  BONUS_FILMS_KEY,
  EPISODE_KEY,
  FENTRY_KEY,
  FICHE_LANG_LIST,
  FTREE_KEY,
  PAGE_KEY,
  SEASON_CHAIN_KEY,
  SEASON_LIST_KEY,
} from "../../lib/anime/cacheKeys";
import { relationsTreeUrl } from "../../lib/anilist/franchiseTreeVersion";
import type { EtatTmdb } from "./tmdb";

/* Redis : les clés de CE script (les purges), retirées de l'environnement
   avant que les fonctions du site (volet TMDB) ne soient chargées — elles
   feraient sinon leurs propres lectures et écritures Upstash. */
const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
for (const k of Object.keys(process.env)) if (/^(UPSTASH|REDIS|KV)/.test(k)) delete process.env[k];

// ─── Réglages ────────────────────────────────────────────────────────────
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=");
const ETAT = arg("etat") ?? ".veille/etat.json";
const DRY = process.argv.includes("--dry");
/** Requêtes AniList par passage, au plus (50 titres chacune). */
const MAX_REQ = Number(arg("max-req") ?? 30);
/** Durée d'un passage, au plus : le suivant reprend où celui-ci s'arrête. */
const MAX_MS = Number(arg("max-minutes") ?? 6) * 60_000;
const HOT_EVERY_S = 60 * 60;
const TAIL_EVERY_S = 24 * 60 * 60;
/** Les N titres les plus populaires sont « chauds », quel que soit leur statut. */
const HOT_TOP = 1000;
/** Franchise relue au plus, quand des relations changent. */
const MAX_FRANCHISE = 80;
const REQUEST_GAP_MS = 2100;
const HOSTS = ["aniscroll.com", "www.aniscroll.com", "dev.aniscroll.com"];
/** Le volet TMDB : toutes les 3 h (voir tools/veille/tmdb.ts). */
const TMDB_EVERY_S = 3 * 3600;

// ─── L'empreinte ─────────────────────────────────────────────────────────
/* Ce qui bouge sans que rien d'affiché ne change vraiment : les statistiques,
   le compte à rebours, et ce que la page retire (streamingEpisodes). Une note
   moyenne à jour arrive par la relecture à la visite et la tâche de nuit ; la
   compter ici réécrirait le catalogue entier chaque jour pour rien. */
const BRUIT = new Set([
  "averageScore", "meanScore", "popularity", "favourites", "trending",
  "rankings", "updatedAt", "timeUntilAiring", "streamingEpisodes",
]);
const sansBruit = (v: any): any =>
  Array.isArray(v)
    ? v.map(sansBruit)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).filter(([k]) => !BRUIT.has(k)).map(([k, x]) => [k, sansBruit(x)]))
      : v;
const h12 = (s: string) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);
export const empreinte = (m: any) => h12(JSON.stringify(sansBruit(m)));
const relationIds = (m: any): number[] =>
  (m?.relations?.edges ?? []).map((e: any) => Number(e?.node?.id)).filter(Boolean).sort((a: number, b: number) => a - b);
const empreinteRel = (m: any) =>
  h12(JSON.stringify((m?.relations?.edges ?? []).map((e: any) => [e?.node?.id, e?.relationType]).sort()));

// ─── L'état ──────────────────────────────────────────────────────────────
/** [empreinte, empreinte des relations, statut, popularité, relu le (s), ids liés] */
type Titre = [string | null, string | null, string | null, number, number, number[]];
/** `cf` : purges Cloudflare pas encore faites (limite de débit), reprises au
    passage suivant. */
type Cf = { prefixes: string[]; files: string[] };
type Etat = { v: 1; maxId: number; titres: Record<string, Titre>; tmdb?: EtatTmdb; tmdbPasse?: number; cf?: Cf };

const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });

/* L'ÉTAT VIT DANS CLOUDFLARE KV (08/12/2026), pas dans actions/cache : le
   cache GitHub du dépôt est plein (~9 Go des lots OP/ED, renouvelés toutes les
   6 h) et GitHub y efface les entrées les plus anciennes — l'état du premier
   passage avait disparu au second, d'où 23 000 lignes Turso relues. KV : une
   écriture par passage (144/j sur 1 000 gratuites), valeur gzip (~140 Ko). Le
   fichier local reste le repli (essais hors GitHub). */
const KV_CLE = "veille:etat:v1";
function kvUrl(): string | null {
  const { CF_ACCOUNT_ID: a, CF_KV_NAMESPACE_ID: n, CF_KV_API_TOKEN: t } = process.env;
  if (!a || !n || !t) return null;
  return `https://api.cloudflare.com/client/v4/accounts/${a}/storage/kv/namespaces/${n}/values/${encodeURIComponent(KV_CLE)}`;
}
const kvAuth = () => ({ Authorization: `Bearer ${process.env.CF_KV_API_TOKEN}` });

async function lireEtatBrut(): Promise<Etat | null> {
  const url = kvUrl();
  if (url) {
    const r = await fetch(url, { headers: kvAuth() });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`KV lecture HTTP ${r.status}`); // jamais reconstruire sur une panne
    return JSON.parse(zlib.gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8"));
  }
  return fs.existsSync(ETAT) ? JSON.parse(fs.readFileSync(ETAT, "utf8")) : null;
}

async function chargerEtat(): Promise<Etat> {
  const e = await lireEtatBrut();
  if (e?.v === 1 && e.titres) return e;
  /* Une lecture de la table, une fois : ~1 ligne lue par titre. */
  console.log("état absent : reconstruit depuis la table anime");
  const r = await db.execute("SELECT id, status, popularity FROM anime");
  const titres: Record<string, Titre> = {};
  let maxId = 0;
  for (const row of r.rows as any[]) {
    const id = Number(row.id);
    titres[id] = [null, null, row.status ?? null, Number(row.popularity ?? 0), 0, []];
    if (id > maxId) maxId = id;
  }
  console.log(`  ${r.rows.length} titres, id max ${maxId}`);
  return { v: 1, maxId, titres };
}

async function sauverEtat(e: Etat) {
  const url = kvUrl();
  if (url) {
    const r = await fetch(url, { method: "PUT", headers: kvAuth(), body: zlib.gzipSync(JSON.stringify(e)) });
    if (!r.ok) throw new Error(`KV écriture HTTP ${r.status}`);
    return;
  }
  fs.mkdirSync(path.dirname(ETAT), { recursive: true });
  fs.writeFileSync(ETAT, JSON.stringify(e));
}

// ─── AniList ─────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let requetes = 0;
async function anilist(query: string, variables: any, essai = 1): Promise<any> {
  requetes++;
  let res: Response;
  try {
    res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
    });
  } catch (e: any) {
    if (essai >= 3) throw e;
    await sleep(5000 * essai);
    return anilist(query, variables, essai + 1);
  }
  if (res.status === 429) {
    await sleep((Number(res.headers.get("retry-after")) || 30) * 1000);
    return anilist(query, variables, essai);
  }
  if (res.status >= 500 && essai < 3) {
    await sleep(5000 * essai);
    return anilist(query, variables, essai + 1);
  }
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const j = await res.json();
  if (j.errors) throw new Error(`AniList : ${JSON.stringify(j.errors).slice(0, 300)}`);
  await sleep(REQUEST_GAP_MS);
  return j.data;
}
const Q_IDS = `query($ids:[Int]){Page(page:1,perPage:50){media(id_in:$ids,type:ANIME){${FIELDS}}}}`;
const Q_NEW = `query($p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage} media(sort:ID_DESC,type:ANIME){${FIELDS}}}}`;

// ─── Purges ──────────────────────────────────────────────────────────────
async function redis(cmd: (string | number)[]): Promise<any> {
  if (!REDIS_URL || !REDIS_TOKEN) return null;
  const r = await fetch(REDIS_URL, { method: "POST", headers: { Authorization: `Bearer ${REDIS_TOKEN}` }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error(`Upstash HTTP ${r.status}`);
  return (await r.json())?.result;
}

/** Les ids de la franchise d'un titre, d'après son arbre en cache (s'il y est). */
async function franchise(id: number): Promise<number[]> {
  try {
    const raw = await redis(["GET", FTREE_KEY(id)]);
    const t = raw ? JSON.parse(raw) : null;
    return Array.isArray(t?.nodes) ? t.nodes.map((n: any) => Number(n.id)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/* Limite de Cloudflare (mesurée le 08/12) : 100 préfixes par requête, mais
   peu de requêtes par minute (code 1134). Une requête refusée attend 60 s et
   réessaie ; au-delà du temps du passage, le reste va dans l'état. */
const CF_LOT = 100;
async function cloudflare(body: object): Promise<"ok" | "limite"> {
  const zone = process.env.CF_ZONE_ID;
  const token = process.env.CF_PURGE_TOKEN;
  if (!zone || !token) return "ok";
  const r = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j: any = await r.json().catch(() => null);
  if (j?.success) return "ok";
  if (r.status === 429 || j?.errors?.some((e: any) => e?.code === 1134)) return "limite";
  throw new Error(`Cloudflare : ${JSON.stringify(j?.errors ?? r.status)}`);
}

/** Purge ce qui peut l'être avant `fin` ; rend ce qui reste. */
async function purgerCf(cf: Cf, fin: number): Promise<Cf> {
  const reste: Cf = { prefixes: [...new Set(cf.prefixes)], files: [...new Set(cf.files)] };
  for (const kind of ["prefixes", "files"] as const) {
    while (reste[kind].length) {
      const lot = reste[kind].slice(0, CF_LOT);
      const r = await cloudflare({ [kind]: lot });
      if (r === "ok") {
        reste[kind] = reste[kind].slice(lot.length);
        continue;
      }
      if (Date.now() + 65_000 > fin) return reste;
      await sleep(60_000);
    }
  }
  return reste;
}

/**
 * Tout ce qui garde une copie d'un titre. `pages` : le titre a changé ;
 * `arbres` : sa franchise a changé (arbre, saisons, films en plus).
 */
/** Redis et Turso tout de suite ; rend les purges Cloudflare à faire. */
async function purger(pages: Set<number>, arbres: Set<number>, episodes: Set<number>): Promise<Cf> {
  const tous = new Set([...pages, ...arbres]);
  if (!tous.size && !episodes.size) return { prefixes: [], files: [] };
  const cles: string[] = [...episodes].map((id) => EPISODE_KEY(id));
  for (const id of tous) {
    cles.push(PAGE_KEY(id), ...FICHE_LANG_LIST.map((l) => FENTRY_KEY(l, id)));
    if (arbres.has(id)) cles.push(FTREE_KEY(id));
  }
  for (let i = 0; i < cles.length; i += 100) await redis(["DEL", ...cles.slice(i, i + 100)]);
  if (arbres.size) {
    const sc = [...arbres].flatMap((id) => [SEASON_CHAIN_KEY(id), SEASON_LIST_KEY(id), BONUS_FILMS_KEY(id)]);
    for (let i = 0; i < sc.length; i += 100) {
      const part = sc.slice(i, i + 100);
      await db.execute({ sql: `DELETE FROM season_cache WHERE cache_key IN (${part.map(() => "?").join(",")})`, args: part });
    }
  }
  /* Préfixes : couvrent l'adresse avec slug et les paramètres (`?lang=`). Un
     préfixe `…/anime/154` purge aussi `…/anime/1545…` : quelques pages de
     trop, refaites à leur prochaine visite. L'arbre a un id en paramètre :
     adresse exacte. */
  const prefixes = [
    ...[...tous].flatMap((id) =>
      HOSTS.flatMap((h) => [`${h}/en/anime/${id}`, `${h}/fr/anime/${id}`, `${h}/api/v2/fiche/${id}`]),
    ),
    ...[...episodes].flatMap((id) => HOSTS.map((h) => `${h}/api/v2/episode/${id}`)),
  ];
  const files = [...arbres].flatMap((id) => HOSTS.map((h) => `https://${h}${relationsTreeUrl(id)}`));
  return { prefixes, files };
}

// ─── Le passage ──────────────────────────────────────────────────────────
async function main() {
  const t0 = Date.now();
  const now = Math.floor(t0 / 1000);
  const etat = await chargerEtat();
  const st = { relus: 0, inconnus: 0, changes: 0, relations: 0, nouveaux: 0, ecrits: 0 };
  const aEcrire: any[] = [];
  const pages = new Set<number>();
  const arbres = new Set<number>();
  const urgents: number[] = [];

  /** Compare un titre relu à l'état ; décide de l'écriture et des purges. */
  const examiner = (m: any, nouveau = false) => {
    const id = Number(m.id);
    const old = etat.titres[id];
    const h = empreinte(m);
    const r = empreinteRel(m);
    const liens = relationIds(m);
    st.relus++;
    if (nouveau || !old) {
      st.nouveaux++;
      aEcrire.push(m);
      /* La saison d'avant (et les autres liées) porte maintenant une relation
         de plus : relue dans ce passage. */
      urgents.push(...liens);
    } else if (old[0] === null) {
      st.inconnus++;
      aEcrire.push(m);
    } else if (old[0] !== h) {
      st.changes++;
      aEcrire.push(m);
      pages.add(id);
      if (old[1] !== r) {
        st.relations++;
        for (const x of new Set([id, ...old[5], ...liens])) arbres.add(x);
        urgents.push(...liens.filter((x) => !old[5].includes(x)), ...old[5].filter((x) => !liens.includes(x)));
      }
    }
    etat.titres[id] = [h, r, m.status ?? null, Number(m.popularity ?? 0), now, liens];
  };

  // 1. Les nouveaux titres.
  for (let p = 1; p <= 5 && Date.now() - t0 < MAX_MS; p++) {
    const d = await anilist(Q_NEW, { p });
    const media: any[] = d?.Page?.media ?? [];
    let neufs = 0;
    for (const m of media) {
      if (Number(m.id) > etat.maxId || !etat.titres[m.id]) {
        examiner(m, true);
        neufs++;
      }
    }
    if (neufs < media.length || !d?.Page?.pageInfo?.hasNextPage) break;
  }
  etat.maxId = Math.max(etat.maxId, ...Object.keys(etat.titres).map(Number));

  // 2. Les urgents, puis les chauds, puis le reste — les plus anciens d'abord.
  const pop = Object.entries(etat.titres).sort((a, b) => b[1][3] - a[1][3]);
  const top = new Set(pop.slice(0, HOT_TOP).map(([id]) => Number(id)));
  const chaud = (id: number, t: Titre) => top.has(id) || t[2] === "RELEASING" || t[2] === "NOT_YET_RELEASED";
  const dus = Object.entries(etat.titres)
    .map(([k, t]) => [Number(k), t] as const)
    .filter(([id, t]) => t[4] !== now && now - t[4] > (chaud(id, t) ? HOT_EVERY_S : TAIL_EVERY_S))
    .sort((a, b) => Number(chaud(b[0], b[1])) - Number(chaud(a[0], a[1])) || a[1][4] - b[1][4])
    .map(([id]) => id);
  const vus = new Set<number>();
  const prochain = (): number[] => {
    const lot: number[] = [];
    while (lot.length < 50 && urgents.length) {
      const id = urgents.shift()!;
      if (!vus.has(id)) (vus.add(id), lot.push(id));
    }
    while (lot.length < 50 && dus.length) {
      const id = dus.shift()!;
      if (!vus.has(id)) (vus.add(id), lot.push(id));
    }
    return lot;
  };
  /* Une franchise changée : ses membres connus de l'arbre en cache aussi. */
  const franchisesVues = new Set<number>();
  while (requetes < MAX_REQ && Date.now() - t0 < MAX_MS) {
    for (const id of [...arbres]) {
      if (franchisesVues.has(id) || arbres.size >= MAX_FRANCHISE) continue;
      franchisesVues.add(id);
      for (const x of await franchise(id)) if (arbres.size < MAX_FRANCHISE) arbres.add(x);
    }
    const lot = prochain();
    if (!lot.length) break;
    const d = await anilist(Q_IDS, { ids: lot });
    for (const m of d?.Page?.media ?? []) examiner(m);
    /* Un id qu'AniList ne rend plus (fusionné, retiré) : noté relu, pour ne
       pas revenir en tête à chaque passage. */
    for (const id of lot) if (etat.titres[id] && etat.titres[id][4] !== now) etat.titres[id][4] = now;
  }

  // 3. Écrire.
  if (!DRY) {
    for (let i = 0; i < aEcrire.length; i += 50) await db.batch(upsertOps(aEcrire.slice(i, i + 50)));
    st.ecrits = aEcrire.length;
  }

  // 4. TMDB, toutes les 3 h. Un échec ne coûte pas le passage AniList.
  const episodes = new Set<number>();
  let resumeTmdb = "tmdb : pas ce passage";
  if (process.env.TMDB_API_KEY && process.env.TURSO_FANARTS_DATABASE_URL && now - (etat.tmdbPasse ?? 0) >= TMDB_EVERY_S) {
    try {
      const { passageTmdb } = await import("./tmdb");
      const r = await passageTmdb(etat, now, DRY);
      r.pages.forEach((id) => pages.add(id));
      r.episodes.forEach((id) => episodes.add(id));
      resumeTmdb = r.resume;
      if (!DRY) etat.tmdbPasse = now;
    } catch (e: any) {
      resumeTmdb = `tmdb : ÉCHEC ${e?.message}`;
    }
  }

  // 5. Purger, garder l'état — gardé AVANT Cloudflare aussi : une purge qui
  //    échoue ne doit pas faire perdre les relectures du passage.
  let cfReste = 0;
  if (!DRY) {
    const nouv = await purger(pages, arbres, episodes);
    etat.cf = {
      prefixes: [...(etat.cf?.prefixes ?? []), ...nouv.prefixes],
      files: [...(etat.cf?.files ?? []), ...nouv.files],
    };
    await sauverEtat(etat);
    etat.cf = await purgerCf(etat.cf, t0 + MAX_MS + 3 * 60_000);
    cfReste = etat.cf.prefixes.length + etat.cf.files.length;
    await sauverEtat(etat);
  }
  const restants = dus.length;
  console.log(
    `passage ${Math.round((Date.now() - t0) / 1000)} s : ${requetes} requêtes AniList, ${st.relus} relus` +
      ` (${st.nouveaux} nouveaux, ${st.changes} changés dont ${st.relations} relations, ${st.inconnus} sans empreinte)` +
      ` ; ${st.ecrits} écrits ; purgés ${pages.size} titres, ${arbres.size} de franchise ; ${restants} encore dus` +
      (DRY ? " [essai : rien écrit]" : ""),
  );
  console.log(resumeTmdb);
  if (cfReste) console.log(`cloudflare : ${cfReste} purges reportées au passage suivant (limite de débit)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
