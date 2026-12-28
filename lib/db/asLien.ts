import { getTursoClient, tableEnsurer } from "./turso";

/**
 * as_lien — l'adresse reelle d'un repere anime-sama (« lien:<n°> », format du
 * 12/11/2026), apprise une fois et gardee. Pose le 12/12/2026.
 *
 * Elle ne change pas (cf. `reels` dans tools/anime-sama/copie.mjs), mais le site
 * la redemandait a /api/lien.php a chaque resolution froide. Quand la copie
 * nocturne tourne, anime-sama repond 429 a notre Worker : Ansembed, lecteur par
 * defaut, tombait pour tous les visiteurs pendant ~30 min.
 *
 * Au-dela de FRAIS_MS on la redemande ; si anime-sama refuse, l'ancienne sert.
 */
const ensureTable = tableEnsurer(
  `CREATE TABLE IF NOT EXISTS as_lien (n INTEGER PRIMARY KEY, u TEXT NOT NULL, vu_ms INTEGER NOT NULL)`,
);

const FRAIS_MS = 14 * 24 * 3600 * 1000;

export async function getAsLien(n: number): Promise<{ u: string; frais: boolean } | null> {
  const db = getTursoClient();
  if (!db) return null;
  try {
    const r = await db.execute({ sql: "SELECT u, vu_ms FROM as_lien WHERE n = ?", args: [n] });
    const x = r.rows[0];
    return x ? { u: String(x.u), frais: Date.now() - Number(x.vu_ms) < FRAIS_MS } : null;
  } catch {
    return null; // table pas encore creee, ou Turso indisponible
  }
}

export async function putAsLien(n: number, u: string): Promise<void> {
  const db = getTursoClient();
  if (!db) return;
  try {
    await ensureTable();
    await db.execute({
      sql: `INSERT INTO as_lien (n, u, vu_ms) VALUES (?, ?, ?)
            ON CONFLICT(n) DO UPDATE SET u = excluded.u, vu_ms = excluded.vu_ms`,
      args: [n, u, Date.now()],
    });
  } catch {
    /* au pire, redemandee la prochaine fois */
  }
}
