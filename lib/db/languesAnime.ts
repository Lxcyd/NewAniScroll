/**
 * LES LANGUES D'UN ANIME (25/12/2026), pour sa fiche : quels episodes ont une VF, d'apres nos
 * COPIES des lecteurs (memes tables que carteLecteurs). Aucun hote n'est interroge.
 *
 * `eps` : les episodes connus en VF. null = une VF existe d'apres le catalogue des doublages
 * (MyDubList, par anime entier, juste a ~98 %), sans savoir lesquels.
 *
 * Coute les lignes des copies de cet anime ; seule anizone en a une par episode. Au bord 6 h.
 */
import { frembedCarriesAudio } from "@/lib/watch/frembedAudio";
import { getDubbedMalIds } from "./dubCatalog";
import { FREMBED_RETIRES, frembedPeutAvoir } from "./frembedCatalog";
import { getTursoClient } from "./turso";

export type LanguesAnime = { vf: boolean; eps: number[] | null };

/* `+` et CROSS JOIN : cf. carteLecteurs (sans eux, 9 222 lignes). */
const SQL_AS = `
SELECT p.ep_offset off, p.season_dir dir, a.langue, a.liens
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified' AND +p.lang = 'vf'`;
/* La fiche anime-sama copiee sans aucun panneau VF : elle n'en a pas. */
const SQL_AS_VF = `
SELECT COUNT(*) n, SUM(a.langue LIKE 'vf%') vf
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'`;
const SQL_VA = `
SELECT p.ep_offset off, v.episodes
  FROM player_map p CROSS JOIN va_page v ON v.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'voiranime' AND +p.status = 'verified' AND +p.lang = 'vf'`;
const SQL_AZ = `
SELECT ep, json_extract(data, '$.son') son FROM anizone_ep
 WHERE slug = (SELECT slug FROM anizone_map WHERE ani_id = ?)`;
const SQL_FR = `SELECT ep, data FROM frembed_ep WHERE ani_id = ? AND +server = 'frembed'`;

const json = (x: unknown): any => {
  try {
    return JSON.parse(String(x));
  } catch {
    return null;
  }
};

/** Les episodes en VF d'apres les lignes des copies. */
export function episodesVf(as: any[], va: any[], az: any[], fr: any[]): number[] {
  const eps = new Set<number>();
  const ajoute = (n: number) => Number.isInteger(n) && n > 0 && eps.add(n);
  for (const r of as) {
    if (!/^(saison\d+|film|oav)$/i.test(String(r.dir))) continue; // hors-serie : le resolveur l'ecarte
    for (const [n, liens] of Object.entries(json(r.liens) || {}))
      if (Array.isArray(liens) && liens.some((l) => /ansembed\.|\/aslien\//i.test(String(l?.[0])) && l[1] !== "mort")) ajoute(Number(n) - Number(r.off));
  }
  for (const r of va)
    for (const [n, l] of Object.entries<any>(json(r.episodes) || {})) if (l?.[1] && l[2] !== "mort") ajoute(Number(n) - Number(r.off));
  for (const r of az) if (json(r.son)?.includes?.("fr")) ajoute(Number(r.ep));
  for (const r of fr) {
    const s = json(r.data)?.streams?.[0];
    const master = s?.manifestes?.[s.url];
    if (s && (!master || frembedCarriesAudio(master, "", "fr"))) ajoute(Number(r.ep));
  }
  return Array.from(eps).sort((a, b) => a - b);
}

/** null : base muette, ne rien retenir. */
export async function languesAnime(aniId: number, idMal: number): Promise<LanguesAnime | null> {
  const db = getTursoClient();
  if (!db) return null;
  try {
    const [[as, asVf, va, az, fr], doubles, frembed] = await Promise.all([
      db.batch([SQL_AS, SQL_AS_VF, SQL_VA, SQL_AZ, SQL_FR].map((sql) => ({ sql, args: [aniId] })), "read"),
      idMal ? getDubbedMalIds("french") : new Set<number>(),
      frembedPeutAvoir(aniId).catch(() => true),
    ]);
    const eps = episodesVf(as.rows as any[], va.rows as any[], az.rows as any[], FREMBED_RETIRES.has(aniId) ? [] : (fr.rows as any[]));
    if (eps.length) return { vf: true, eps };
    const sans = Number(asVf.rows[0]?.n) > 0 && !Number(asVf.rows[0]?.vf) && !frembed;
    return { vf: !sans && doubles.has(idMal), eps: null };
  } catch (e: any) {
    console.warn("[langues]", e?.message);
    return null;
  }
}
