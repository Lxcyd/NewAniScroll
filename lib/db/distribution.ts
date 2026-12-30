import { getTursoClient } from "./turso";

/**
 * OU EST UN PERSONNAGE, QUI UN COMEDIEN A DOUBLE : lecture de `perso_animes` et
 * `comedien_roles`, recalculees chaque nuit par tools/cache/distribution.mjs.
 * `null` = on ne sait pas (pas encore releve, base en panne) : la fenetre
 * (lib/anilist/distribution.ts) demande alors a AniList.
 */

type Titre = { romaji?: string | null; english?: string | null; native?: string | null };
export type Apparition = {
  /** L'anime, pour le lien. */
  id: number;
  title: Titre;
  /** L'affiche de l'anime, ou l'image du personnage double. */
  image: string | null;
  format: string | null;
  annee: number | null;
  /** Seulement pour un comedien : qui il double. */
  perso?: { id: number; nom: string };
};

const CDN = "https://s4.anilist.co/file/anilistcdn/character/large/";

type Anime = Apparition & { popularite: number; debut: number };

/** Les animes d'une liste d'identifiants, 18+ ecartes. */
async function animes(ids: number[]): Promise<Map<number, Anime>> {
  const out = new Map<number, Anime>();
  const db = getTursoClient()!;
  const uniques = [...new Set(ids)];
  for (let i = 0; i < uniques.length; i += 500) {
    const part = uniques.slice(i, i + 500);
    const r = await db.execute({
      sql: `SELECT id, format, season_year, popularity, json_extract(data, '$.title') AS title,
                   json_extract(data, '$.coverImage.large') AS cover, json_extract(data, '$.startDate') AS debut
              FROM anime WHERE id IN (${part.map(() => "?").join(",")}) AND is_adult = 0`,
      args: part,
    });
    for (const x of r.rows as any[]) {
      const t = JSON.parse(x.title || "{}");
      const d = JSON.parse(x.debut || "{}");
      const annee = Number(x.season_year) || d?.year || null;
      out.set(Number(x.id), {
        id: Number(x.id),
        title: { romaji: t?.romaji, english: t?.english, native: t?.native },
        image: x.cover ?? null,
        format: x.format ?? null,
        annee,
        popularite: Number(x.popularity) || 0,
        /* Sans date : a la fin, un titre annonce. */
        debut: (d?.year || annee || 9999) * 10000 + (d?.month || 0) * 100 + (d?.day || 0),
      });
    }
  }
  return out;
}
const propre = ({ popularite: _p, debut: _d, ...a }: Anime): Apparition => a;

async function lis<T>(sql: string, id: number, suite: (json: any) => Promise<T>): Promise<T | null> {
  const db = getTursoClient();
  if (!db) return null;
  try {
    const row = (await db.execute({ sql, args: [id] })).rows[0];
    return row ? await suite(JSON.parse(String(row[0]))) : null;
  } catch {
    return null; /* table absente ou Turso en panne */
  }
}

/** Du plus ancien au plus recent. */
export const animesDuPerso = (id: number) =>
  lis("SELECT animes FROM perso_animes WHERE perso_id = ?", id, async (ids: number[]) =>
    [...(await animes(ids)).values()].sort((a, b) => a.debut - b.debut || a.id - b.id).map(propre),
  );

/** Un personnage = une ligne, avec son anime le plus connu ; les plus connus d'abord. */
export const rolesDuComedien = (id: number) =>
  lis("SELECT roles FROM comedien_roles WHERE staff_id = ?", id, async (roles: [number, string, string | null, number[]][]) => {
    const par = await animes(roles.flatMap((r) => r[3]));
    return roles
      .flatMap(([perso, nom, img, ids]) => {
        const a = ids.map((x) => par.get(x)).filter((x): x is Anime => !!x).sort((x, y) => y.popularite - x.popularite)[0];
        return a ? [{ a, perso: { id: perso, nom }, image: img && (img.startsWith("http") ? img : CDN + img) }] : [];
      })
      .sort((x, y) => y.a.popularite - x.a.popularite || x.perso.id - y.perso.id)
      .map(({ a, perso, image }): Apparition => ({ ...propre(a), image, perso }));
  });
