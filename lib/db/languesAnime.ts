/**
 * LES LANGUES D'UN ANIME (25/12/2026), pour sa fiche : quels episodes ont une VF, d'apres nos
 * COPIES des lecteurs (memes tables que carteLecteurs). Aucun hote n'est interroge.
 *
 * `eps` : les episodes connus en VF. null = une VF existe d'apres le catalogue des doublages
 * (MyDubList, par anime entier, juste a ~98 %), sans savoir lesquels.
 * `vo` : une de nos copies a la version originale. false = on n'a que la VF ; null = aucune copie,
 * on ne sait pas.
 *
 * Coute les lignes des copies de cet anime ; seule anizone en a une par episode. Au bord 6 h.
 */
import { lotAvecSuite } from "./asSuiteSchema";
import { frembedCarriesAudio } from "@/lib/watch/frembedAudio";
import { getDubbedMalIds } from "./dubCatalog";
import { FREMBED_RETIRES, frembedPeutAvoir } from "./frembedCatalog";
import { getTursoClient } from "./turso";

export type LanguesAnime = { vf: boolean; vo: boolean | null; eps: number[] | null; /** Minutes par episode (indice = numero), relevees chez un lecteur de cette langue. */ min?: { vo: (number | null)[]; vf: (number | null)[] } };

/* `+` et CROSS JOIN : cf. carteLecteurs (sans eux, 9 222 lignes). */
const SQL_AS = `
SELECT p.ep_offset off, p.season_dir dir, p.note, a.langue, a.liens
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified' AND +p.lang = 'vf'`;
/* Un anime en plusieurs dossiers : ses morceaux VF, chacun borne a ses episodes (asSuiteSchema.js). */
const SQL_AS_SUITE = `
SELECT s.debut, s.fin, s.decalage off, s.dossier dir, a.langue, a.liens
  FROM as_suite s CROSS JOIN as_panneau a ON a.slug = s.slug AND a.dossier = s.dossier AND a.langue = s.lang
 WHERE s.ani_id = ? AND s.lang = 'vf'`;
/* La fiche anime-sama copiee sans aucun panneau VF : elle n'en a pas. */
const SQL_AS_VF = `
SELECT COUNT(*) n, SUM(a.langue LIKE 'vf%') vf,
       SUM(a.langue = 'vostfr' AND a.dossier = p.season_dir AND a.nb_ep > 0) vo
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'`;
const SQL_VA = `
SELECT p.lang, p.ep_offset off, v.episodes
  FROM player_map p CROSS JOIN va_page v ON v.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'voiranime' AND +p.status = 'verified'`;
const SQL_AZ = `
SELECT ep, json_extract(data, '$.son') son FROM anizone_ep
 WHERE slug = (SELECT slug FROM anizone_map WHERE ani_id = ?)`;
const SQL_FR = `SELECT ep, data FROM frembed_ep WHERE ani_id = ? AND +server = 'frembed'`;

/* Une ligne par episode et par lecteur, sur la cle primaire (mal_id, lang, host, episode). */
const SQL_MIN = `
SELECT lang, host, episode, seconds FROM episode_runtimes WHERE mal_id = ? AND lang IN ('vostfr', 'vf')`;
/** Le premier qui connait l'episode : a la minute, les lecteurs disent la meme chose. */
const HOTES = ["ansembed", "vidmoly-va", "megaplay", "frembed", "anizone"];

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
    if (!/^(verify:alignement-anime-sama|manuel)/.test(String(r.note || "")) && !/^(saison\d+|film|oav)$/i.test(String(r.dir))) continue; // hors-serie : le resolveur l'ecarte
    for (const [n, liens] of Object.entries(json(r.liens) || {}))
      if (Array.isArray(liens) && liens.some((l) => /ansembed\.|\/aslien\//i.test(String(l?.[0])) && l[1] !== "mort")) {
        const ep = Number(n) - Number(r.off);
        if (r.debut == null || (ep >= Number(r.debut) && (r.fin == null || ep <= Number(r.fin)))) ajoute(ep);
      }
  }
  for (const r of va)
    if (r.lang === "vf") for (const [n, l] of Object.entries<any>(json(r.episodes) || {})) if (l?.[1] && l[2] !== "mort") ajoute(Number(n) - Number(r.off));
  for (const r of az) if (json(r.son)?.includes?.("fr")) ajoute(Number(r.ep));
  for (const r of fr) {
    const s = json(r.data)?.streams?.[0];
    const master = s?.manifestes?.[s.url];
    if (s && (!master || frembedCarriesAudio(master, "", "fr"))) ajoute(Number(r.ep));
  }
  return Array.from(eps).sort((a, b) => a - b);
}

/** Une copie a-t-elle la version originale ? null : aucune copie de ce titre. */
export function aLaVo(asVo: { n: number; vo: number }, va: any[], az: any[], fr: any[]): boolean | null {
  if (asVo.vo > 0) return true;
  if (va.some((r) => r.lang !== "vf" && Object.values<any>(json(r.episodes) || {}).some((l) => l?.[1] && l[2] !== "mort"))) return true;
  if (az.some((r) => json(r.son)?.includes?.("ja"))) return true;
  const vo = fr.some((r) => {
    const s = json(r.data)?.streams?.[0];
    const master = s?.manifestes?.[s.url];
    return master && frembedCarriesAudio(master, "", "ja");
  });
  return vo ? true : asVo.n || va.length || az.length || fr.length ? false : null;
}

/** Le dernier episode en VF de chaque anime (0 = aucun), pour les notifications. Absent : base muette. */
export async function derniersVf(ids: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const db = getTursoClient();
  if (!db) return out;
  for (let i = 0; i < ids.length; i += 8)
    await Promise.all(
      ids.slice(i, i + 8).map(async (id) => {
        const r = await lotAvecSuite(db, [SQL_AS, SQL_VA, SQL_AZ, SQL_FR].map((sql) => ({ sql, args: [id] })), [{ sql: SQL_AS_SUITE, args: [id] }]).catch(() => null);
        if (!r) return;
        const [as, va, az, fr, ass] = r;
        const eps = episodesVf((ass.rows.length ? ass.rows : as.rows) as any[], va.rows as any[], az.rows as any[], FREMBED_RETIRES.has(id) ? [] : (fr.rows as any[]));
        out.set(id, eps[eps.length - 1] ?? 0);
      }),
    );
  return out;
}

export function minutesDe(lignes: any[]): LanguesAnime["min"] {
  const min = { vo: [] as (number | null)[], vf: [] as (number | null)[] };
  const rang = { vo: [] as number[], vf: [] as number[] };
  for (const l of lignes) {
    const c = l.lang === "vf" ? "vf" : "vo";
    const [n, h] = [Number(l.episode), HOTES.indexOf(String(l.host))];
    if (h < 0 || !(n > 0 && n < 5000) || h >= (rang[c][n] ?? 99)) continue;
    rang[c][n] = h;
    min[c][n] = Math.round(Number(l.seconds) / 60);
  }
  return min.vo.length || min.vf.length ? min : undefined;
}

/** null : base muette, ne rien retenir. */
export async function languesAnime(aniId: number, idMal: number, avecDurees = true): Promise<LanguesAnime | null> {
  const db = getTursoClient();
  if (!db) return null;
  try {
    const [[as, asVf, va, az, fr, ass], doubles, frembed, durees] = await Promise.all([
      lotAvecSuite(db, [SQL_AS, SQL_AS_VF, SQL_VA, SQL_AZ, SQL_FR].map((sql) => ({ sql, args: [aniId] })), [{ sql: SQL_AS_SUITE, args: [aniId] }]),
      idMal ? getDubbedMalIds("french") : new Set<number>(),
      frembedPeutAvoir(aniId).catch(() => true),
      idMal && avecDurees ? db.execute({ sql: SQL_MIN, args: [idMal] }).catch(() => null) : null,
    ]);
    const frs = FREMBED_RETIRES.has(aniId) ? [] : (fr.rows as any[]);
    const eps = episodesVf((ass.rows.length ? ass.rows : as.rows) as any[], va.rows as any[], az.rows as any[], frs);
    const vo = aLaVo({ n: Number(asVf.rows[0]?.n) || 0, vo: Number(asVf.rows[0]?.vo) || 0 }, va.rows as any[], az.rows as any[], frs);
    const min = minutesDe(durees?.rows ?? []);
    if (eps.length) return { vf: true, vo, eps, min };
    const sans = Number(asVf.rows[0]?.n) > 0 && !Number(asVf.rows[0]?.vf) && !frembed;
    return { vf: !sans && doubles.has(idMal), vo, eps: null, min };
  } catch (e: any) {
    console.warn("[langues]", e?.message);
    return null;
  }
}
