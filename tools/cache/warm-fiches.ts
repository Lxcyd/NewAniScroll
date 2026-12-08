/**
 * TOUTES LES FICHES PRÉCHARGEABLES (07/12/2026, docs/AFFICHAGE-DIAGNOSTIC.md).
 *
 * Une fiche n'est préchargée (/api/v2/fiche) que si toutes ses copies existent.
 * Le site ne fait celles de TMDB (logo, fond) et la mesure de la bannière qu'à
 * la première visite d'un titre : le 07/12, 12 titres sur 300 tirés au hasard
 * étaient préchargeables, 247 n'avaient pas de copie TMDB.
 *
 * Ce script fait ces deux copies d'avance, en appelant les MÊMES fonctions que
 * la fiche (lib/anime/ficheProps.ts), dans le même ordre :
 *   getTmdbAnimeImages(id) → resolveHeroBanner(bannière AniList, fond TMDB).
 * Une copie présente se lit et s'arrête là (une ligne Turso).
 *
 * Pas buildFicheProps entier : ~2 000 lignes Turso lues par titre (mesuré le
 * 07/12), ~46 M pour le catalogue, contre quelques lignes ici.
 *
 * Redis coupé (aucune commande Upstash) : les copies vont dans Turso. Les
 * manques AniList (`info`, saisons) sont l'affaire de la tâche refresh-cache ;
 * MAL ne bloque plus le préchargement (lib/jikan/animeMeta.ts).
 *
 *   npx tsx tools/cache/warm-fiches.ts [--offset=0] [--limit=1000] [--concurrency=4]
 *   (TURSO_* et TMDB_API_KEY dans l'environnement)
 *
 * Ordre : popularité décroissante.
 */
import { createClient } from "@libsql/client";

for (const k of Object.keys(process.env)) if (/^(UPSTASH|REDIS|KV)/.test(k)) delete process.env[k];

const arg = (n: string, d: number) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}=`));
  return a ? Number(a.split("=")[1]) : d;
};
const OFFSET = arg("offset", 0);
const LIMIT = arg("limit", 1000);
const CONCURRENCY = arg("concurrency", 4);
const PAGE = 200;

(async () => {
  const { getTmdbAnimeImages } = await import("../../lib/tmdb/animeImages");
  const { resolveHeroBanner } = await import("../../lib/images/heroBanner");
  const { tmdbEnabled } = await import("../../lib/tmdb/client");
  if (!tmdbEnabled()) throw new Error("TMDB_API_KEY absent : rien ne serait copié");
  const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });

  const t0 = Date.now();
  const n = { titres: 0, logo: 0, fond: 0, sansTmdb: 0, banniereMesuree: 0, erreurs: 0 };

  /* Pagination par curseur, dans l'ordre de l'index (popularité puis id,
     décroissants) : ~2 lignes lues par titre. Un OFFSET relisait toutes les
     lignes d'avant à chaque page (~1,3 M pour le catalogue) et un `OR` sur le
     curseur faisait perdre l'index (14 319 lignes pour 200, mesuré le 07/12).
     Seule la première page paie l'éventuel --offset. */
  const cols = "SELECT id, popularity, json_extract(data, '$.bannerImage') AS banner FROM anime";
  const read = async (sql: string, args: any[]) =>
    (await db.execute({ sql, args })).rows.map((r: any) => ({
      id: Number(r.id),
      pop: Number(r.popularity ?? 0),
      banner: (r.banner as string | null) || null,
    }));
  let cursor: { pop: number; id: number } | null = null;
  for (let done = 0; done < LIMIT; ) {
    const size = Math.min(PAGE, LIMIT - done);
    let rows;
    if (!cursor) {
      rows = await read(`${cols} ORDER BY popularity DESC, id DESC LIMIT ? OFFSET ?`, [size, OFFSET]);
    } else {
      /* La fin des ex æquo de la page précédente, puis la suite. */
      rows = await read(`${cols} WHERE popularity = ? AND id < ? ORDER BY id DESC LIMIT ?`, [cursor.pop, cursor.id, size]);
      if (rows.length < size)
        rows.push(...(await read(`${cols} WHERE popularity < ? ORDER BY popularity DESC, id DESC LIMIT ?`, [cursor.pop, size - rows.length])));
    }
    if (!rows.length) break;
    cursor = { pop: rows[rows.length - 1].pop, id: rows[rows.length - 1].id };
    done += rows.length;

    let next = 0;
    const worker = async () => {
      while (next < rows.length) {
        const { id, banner } = rows[next++];
        try {
          const tmdb = await getTmdbAnimeImages(id);
          if (tmdb.logo) n.logo++;
          if (tmdb.backdrop) n.fond++;
          if (!tmdb.logo && !tmdb.backdrop) n.sansTmdb++;
          if (banner && tmdb.backdrop) {
            await resolveHeroBanner(banner, tmdb.backdrop);
            n.banniereMesuree++;
          }
        } catch (e) {
          n.erreurs++;
          console.warn(`  ${id}: ${(e as Error)?.message}`);
        }
        n.titres++;
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    console.log(`  ${done}/${LIMIT} — ${Math.round((Date.now() - t0) / 1000)} s — ${JSON.stringify(n)}`);
  }
  console.log(`fini en ${Math.round((Date.now() - t0) / 1000)} s : ${JSON.stringify(n)}`);
  process.exit(0);
})();
