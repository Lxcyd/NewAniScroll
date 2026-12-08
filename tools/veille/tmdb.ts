/**
 * LE VOLET TMDB DU SURVEILLANT (08/12/2026) : logos, fonds, images d'épisodes.
 *
 * TMDB publie la liste des fiches modifiées (`/tv/changes`, `/movie/changes`,
 * par jour, 100 par page ; le 07/12 : 2 858 séries et 10 939 films). On la
 * croise avec NOS titres : la carte « fiche TMDB → titres AniList » vient des
 * copies TMDB déjà faites (tmdb_images_cache porte l'id TMDB et son genre).
 * Elle est gardée dans l'état du surveillant et refaite chaque semaine (une
 * lecture de ces copies, ~23 000 lignes de la base fanarts).
 *
 * Pour une fiche listée, `/{tv|movie}/{id}/changes` dit QUELS champs ont
 * changé (une requête) ; la plupart sont des textes traduits, ignorés. Puis,
 * pour chacun de nos titres liés à cette fiche :
 *   - `images` : la copie logo/fond est refaite (effacée puis recalculée par la
 *     fonction du site) ; si le logo ou le fond a changé, sa page et sa fiche
 *     sont purgées ;
 *   - `season` (série) : les images d'épisodes sont effacées, avec la liste
 *     des épisodes en cache — refaites à la prochaine visite.
 */
import { getFanartsClient } from "../../lib/db/turso-fanarts";
import { keyFor as imagesKey } from "../../lib/db/tmdbImagesCache";
import { keyFor as stillsKey } from "../../lib/db/tmdbStillsCache";
import { getTmdbAnimeImages } from "../../lib/tmdb/animeImages";

/** `at` : début de la fenêtre encore à lire ; `vus` : fiche TMDB → traitée le. */
export type EtatTmdb = { at: number; carteAt: number; carte: Record<string, number[]>; vus: Record<string, number> };

const CARTE_EVERY_S = 7 * 24 * 3600;
/** Titres touchés traités au plus par passage ; le reste attend le suivant. */
const MAX_TOUCHES = 300;
/* TMDB ne date ses changements qu'au JOUR près (vérifié le 08/12 : une heure
   dans start_date est ignorée). Une fiche listée aujourd'hui l'est donc à
   chaque passage de la journée : elle n'est retraitée que 6 h après la
   précédente, ce qui rattrape une seconde modification le même jour. */
const RETRAITER_APRES_S = 6 * 3600;

const jour = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);

async function carte(): Promise<Record<string, number[]>> {
  const db = getFanartsClient();
  if (!db) throw new Error("base fanarts absente");
  /* Intervalle sur la clé primaire : l'index sert, pas de parcours de table. */
  const pre = imagesKey(0).slice(0, -1);
  const r = await db.execute({
    sql: "SELECT cache_key, value FROM tmdb_images_cache WHERE cache_key >= ? AND cache_key < ?",
    args: [pre, pre + "￿"],
  });
  const out: Record<string, number[]> = {};
  for (const row of r.rows as any[]) {
    try {
      const v = JSON.parse(String(row.value));
      if (!v?.tmdbId || !v?.kind) continue;
      const k = `${v.kind}:${v.tmdbId}`;
      (out[k] ??= []).push(Number(String(row.cache_key).slice(pre.length)));
    } catch {
      /* ligne illisible : ignorée */
    }
  }
  console.log(`tmdb : carte refaite, ${r.rows.length} copies lues, ${Object.keys(out).length} fiches TMDB`);
  return out;
}

async function changements(kind: "tv" | "movie", depuis: number): Promise<number[]> {
  const ids: number[] = [];
  for (let p = 1; p <= 500; p++) {
    const u = new URL(`https://api.themoviedb.org/3/${kind}/changes`);
    u.searchParams.set("api_key", process.env.TMDB_API_KEY!);
    u.searchParams.set("start_date", jour(depuis));
    u.searchParams.set("page", String(p));
    const r = await fetch(u);
    if (r.status === 429) {
      await new Promise((ok) => setTimeout(ok, 2000));
      p--;
      continue;
    }
    if (!r.ok) throw new Error(`TMDB ${kind}/changes HTTP ${r.status}`);
    const j: any = await r.json();
    for (const x of j.results ?? []) if (x?.id) ids.push(Number(x.id));
    if (p >= Number(j.total_pages ?? 1)) break;
  }
  return ids;
}

/** Les champs modifiés d'une fiche TMDB depuis `depuis` (une requête). */
async function champs(kind: "tv" | "movie", id: number, depuis: number): Promise<Set<string>> {
  const u = new URL(`https://api.themoviedb.org/3/${kind}/${id}/changes`);
  u.searchParams.set("api_key", process.env.TMDB_API_KEY!);
  u.searchParams.set("start_date", jour(depuis));
  for (let essai = 0; essai < 3; essai++) {
    const r = await fetch(u);
    if (r.status === 429) {
      await new Promise((ok) => setTimeout(ok, 2000));
      continue;
    }
    if (!r.ok) return new Set();
    const j: any = await r.json();
    return new Set((j.changes ?? []).map((c: any) => String(c?.key)));
  }
  return new Set();
}

/**
 * Un passage TMDB. Rend les titres dont la page ou la liste d'épisodes est à
 * purger ; écrit dans `etat` la date du passage et la carte.
 */
export async function passageTmdb(
  etat: { tmdb?: EtatTmdb },
  now: number,
  dry: boolean,
): Promise<{ pages: number[]; episodes: number[]; resume: string }> {
  const prev = etat.tmdb;
  const t: EtatTmdb = {
    at: prev?.at ?? now - 24 * 3600,
    carteAt: prev?.carteAt ?? 0,
    carte: prev?.carte ?? {},
    vus: prev?.vus ?? {},
  };
  const depuis = t.at;
  if (now - t.carteAt > CARTE_EVERY_S) {
    t.carte = await carte();
    t.carteAt = now;
  }
  const [tv, movie] = await Promise.all([changements("tv", t.at), changements("movie", t.at)]);
  /* fiche TMDB → nos titres, sauf celles traitées il y a moins de 6 h */
  const fiches: Array<[string, "tv" | "movie", number[]]> = [];
  for (const [kind, ids] of [["tv", tv], ["movie", movie]] as const)
    for (const id of new Set(ids)) {
      const k = `${kind}:${id}`;
      const a = t.carte[k];
      if (a?.length && !(now - (t.vus[k] ?? 0) < RETRAITER_APRES_S)) fiches.push([k, kind, a]);
    }
  const pages: number[] = [];
  const episodes: number[] = [];
  const faites: string[] = [];
  let titres = 0;
  const db = getFanartsClient()!;
  if (!dry) {
    for (const [k, kind, ids] of fiches) {
      if (titres >= MAX_TOUCHES) break;
      faites.push(k);
      /* Quels champs ? `images` (logo, fond) et `season` (épisodes) seulement :
         la plupart des modifications sont des textes traduits, sans effet ici. */
      const cles = await champs(kind, Number(k.split(":")[1]), depuis);
      const images = cles.has("images");
      const saisons = kind === "tv" && cles.has("season");
      if (!images && !saisons) continue;
      for (const a of ids) {
        titres++;
        if (images) {
          const avant = await db
            .execute({ sql: "SELECT value FROM tmdb_images_cache WHERE cache_key = ?", args: [imagesKey(a)] })
            .then((r) => (r.rows[0] ? JSON.parse(String((r.rows[0] as any).value)) : null))
            .catch(() => null);
          await db.execute({ sql: "DELETE FROM tmdb_images_cache WHERE cache_key = ?", args: [imagesKey(a)] });
          const apres = await getTmdbAnimeImages(a);
          if ((avant?.backdrop ?? null) !== apres.backdrop || (avant?.logo ?? null) !== apres.logo) pages.push(a);
        }
        if (saisons) {
          await db.execute({ sql: "DELETE FROM tmdb_stills_cache WHERE cache_key = ?", args: [stillsKey(a, "tmdb")] });
          episodes.push(a);
        }
      }
    }
    for (const k of faites) t.vus[k] = now;
    for (const [k, v] of Object.entries(t.vus)) if (now - v > 3 * 24 * 3600) delete t.vus[k];
    /* La prochaine fenêtre part de ce passage, sauf s'il reste des fiches à
       traiter : on garde alors l'ancienne date, pour les relire. */
    if (faites.length === fiches.length) t.at = now;
    etat.tmdb = t;
  }
  return {
    pages,
    episodes,
    resume:
      `tmdb : ${tv.length} séries et ${movie.length} films modifiés depuis le ${jour(depuis)} ;` +
      ` ${fiches.length} des nôtres listées, ${faites.length} examinées ; ${titres} titres touchés (images ou saisons),` +
      ` ${pages.length} logo/fond changés, ${episodes.length} listes d'épisodes à refaire`,
  };
}
