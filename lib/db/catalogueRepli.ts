import { getTursoClient } from "./turso";
import { lireData } from "./animeData.mjs";

/**
 * LE CATALOGUE DE SECOURS (01/01/2027) : les animes les plus suivis de notre base, quand AniList ne repond pas. Genres,
 * tags et studios sont compresses dans la base (animeData.mjs), donc tries ici et non en SQL.
 *
 * Cout : TAILLE lignes lues, par l'index de popularite, une fois par instance et par 6 h ; et rien tant qu'AniList marche.
 */
const TAILLE = 1500;
const GARDE_MS = 6 * 3_600_000;
const INUTILES = ["recommendations", "rankings", "synonyms", "trailer", "hashtag", "characters", "streamingEpisodes"];
let garde: { at: number; l: Promise<any[]> } | null = null;

async function lis(): Promise<any[]> {
  const db = getTursoClient();
  if (!db) return [];
  const r = await db.execute({
    sql: "SELECT data, br FROM anime WHERE is_adult = 0 ORDER BY popularity DESC LIMIT ?",
    args: [TAILLE],
  });
  const l = r.rows.map((x: any) => lireData(x.data, x.br)).filter((m: any) => m?.id && m.title && m.coverImage && (!m.type || m.type === "ANIME"));
  for (const m of l) {
    for (const k of INUTILES) delete m[k];
    m.relations = { edges: (m.relations?.edges ?? []).map((e: any) => ({ relationType: e.relationType, node: { id: e.node?.id, format: e.node?.format } })) };
  }
  return l;
}

/** [] si la base ne repond pas non plus. */
export async function catalogueRepli(): Promise<any[]> {
  if (!garde || Date.now() - garde.at > GARDE_MS) {
    const l = lis().catch((e) => (console.warn("[catalogue-repli]", e?.message), []));
    garde = { at: Date.now(), l };
    void l.then((x) => !x.length && (garde = null));
  }
  return garde!.l;
}

const date = (m: any) => (m.startDate?.year ?? 0) * 10000 + (m.startDate?.month ?? 0) * 100 + (m.startDate?.day ?? 0);
const TRIS: Record<string, (m: any) => number> = {
  POPULARITY: (m) => m.popularity ?? 0, SCORE: (m) => m.averageScore ?? 0, TRENDING: (m) => m.trending ?? 0, FAVOURITES: (m) => m.favourites ?? 0,
  START_DATE: date, EPISODES: (m) => m.episodes ?? 0, DURATION: (m) => m.duration ?? 0, UPDATED_AT: (m) => m.updatedAt ?? 0, ID: (m) => m.id,
};
/** `SCORE_DESC`, `POPULARITY`… comme AniList ; un tri inconnu : les plus connus. */
export function range(l: any[], tri?: string | null): any[] {
  const sens = tri && !tri.endsWith("_DESC") && TRIS[tri] ? -1 : 1;
  const v = TRIS[(tri ?? "").replace(/_DESC$/, "")] ?? TRIS.POPULARITY;
  return [...l].sort((a, b) => sens * (v(b) - v(a)));
}

/** La page de recherche d'AniList (aniAdvanceSearch), depuis la base. `trouves` : ce que la recherche par nom a rendu. */
export function pageRepli(l: any[], a: { genres?: any[]; page?: number; sort?: string; format?: string; season?: string; seasonYear?: number }, trouves: boolean) {
  const veut = (type: string) => (a.genres ?? []).filter((g) => g?.type === type).map((g) => g.value);
  const genres = veut("genres"), tags = veut("tags");
  const annee = Number(a.seasonYear) || (a.season ? new Date().getFullYear() : 0);
  const ok = l.filter(
    (m) =>
      genres.every((g) => m.genres?.includes(g)) &&
      tags.every((t) => m.tags?.some((x: any) => x.name === t)) &&
      (!a.format || m.format === a.format) &&
      (!a.season || m.season === a.season) &&
      (!annee || m.seasonYear === annee),
  );
  const rangee = trouves && !a.sort ? ok : range(ok, a.sort);
  const p = a.page ?? 1;
  return {
    pageInfo: { total: rangee.length, perPage: 20, currentPage: p, lastPage: Math.max(1, Math.ceil(rangee.length / 20)), hasNextPage: rangee.length > p * 20 },
    media: rangee.slice((p - 1) * 20, p * 20),
  };
}
