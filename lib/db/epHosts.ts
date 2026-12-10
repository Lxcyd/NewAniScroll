import { getTursoClient, tableEnsurer } from "./turso";

/**
 * ep_hosts — quels lecteurs servent un episode, une ligne par
 * (anime, sub|dub, episode, serveur). Pose le 10/12/2026.
 *
 * Pourquoi en base : le verdict ne vivait que dans Redis (`avail:v6`, 18 h).
 * Un episode rouvert apres 18 h, ou apres un vidage de Redis, repartait pour un
 * fan-out complet de la page de lecture (jusqu'a ~17 sondes /api/v2/source,
 * autant d'appels Worker chez anime-sama/voir-anime). Ici le verdict survit, et
 * Redis n'en est plus que la copie chaude.
 *
 * D'ou viennent les lignes (`source`) :
 *   - `visit`  : un visiteur a sonde (POST /api/v2/availability) ;
 *   - `veille` : la verification nocturne bornee (tools/veille-lecteurs).
 *
 * Ce qu'on n'y met JAMAIS : les URL de flux (jetons CDN de 1 a 4 h).
 *
 * Le POST qui l'alimente n'est pas authentifie. Un `ok` n'est qu'un indice (le
 * clic resout quand meme, et l'echec republie l'absence) ; un `absent` masque un
 * chip, donc il ne compte que s'il est recent ET pose par le resolveur courant
 * (`ver`) : un correctif de resolveur ou une fausse absence s'eteignent seuls.
 */

const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS ep_hosts (
  ani_id     INTEGER NOT NULL,
  sub        TEXT    NOT NULL,
  ep         INTEGER NOT NULL,
  server     TEXT    NOT NULL,
  ok         INTEGER NOT NULL,
  ver        TEXT    NOT NULL,
  source     TEXT    NOT NULL DEFAULT 'visit',
  checked_at INTEGER NOT NULL,
  PRIMARY KEY (ani_id, sub, ep, server)
) WITHOUT ROWID`;

const ensureTable = tableEnsurer(CREATE_SQL);

/** Une absence plus vieille que ca ne masque plus rien : on re-sonde. */
export const ABSENT_TRUST_S = 7 * 24 * 3600;
/** Un verdict identique n'est reecrit qu'une fois par jour (cout en ecritures). */
const REWRITE_SAME_S = 24 * 3600;

export interface EpHosts {
  ok: string[];
  absent: string[];
}

const normSub = (sub: string) => (sub === "dub" ? "dub" : "sub");

/** Le verdict d'un episode. Une requete indexee, ~5-20 lignes. {} vide si rien. */
export async function getEpHosts(
  aniId: number,
  ep: number,
  sub: string,
  ver: string,
): Promise<EpHosts> {
  const out: EpHosts = { ok: [], absent: [] };
  const db = getTursoClient();
  if (!db) return out;
  await ensureTable();
  try {
    const r = await db.execute({
      sql: `SELECT server, ok, ver, checked_at FROM ep_hosts
            WHERE ani_id = ? AND sub = ? AND ep = ?`,
      args: [aniId, normSub(sub), ep],
    });
    const now = Math.floor(Date.now() / 1000);
    for (const row of r.rows) {
      const server = String(row.server);
      if (Number(row.ok) === 1) out.ok.push(server);
      else if (row.ver === ver && now - Number(row.checked_at) < ABSENT_TRUST_S) out.absent.push(server);
    }
  } catch {
    /* non fatal : l'appelant retombe sur le fan-out */
  }
  return out;
}

/**
 * Ecrit les verdicts d'un episode. Dernier ecrivain gagnant (comme la fusion
 * Redis), mais une ligne inchangee n'est reecrite qu'une fois par jour.
 */
export async function putEpHosts(
  aniId: number,
  ep: number,
  sub: string,
  verdict: EpHosts,
  ver: string,
  source: "visit" | "veille" = "visit",
): Promise<boolean> {
  const db = getTursoClient();
  if (!db) return false;
  const rows: Array<[string, number]> = [
    ...verdict.ok.map((s): [string, number] => [s, 1]),
    ...verdict.absent.map((s): [string, number] => [s, 0]),
  ];
  if (!rows.length) return true;
  await ensureTable();
  const now = Math.floor(Date.now() / 1000);
  try {
    await db.batch(
      rows.map(([server, ok]) => ({
        sql: `INSERT INTO ep_hosts (ani_id, sub, ep, server, ok, ver, source, checked_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(ani_id, sub, ep, server) DO UPDATE SET
                ok = excluded.ok, ver = excluded.ver,
                source = excluded.source, checked_at = excluded.checked_at
              WHERE ep_hosts.ok != excluded.ok OR ep_hosts.ver != excluded.ver
                 OR ep_hosts.checked_at < excluded.checked_at - ${REWRITE_SAME_S}`,
        args: [aniId, normSub(sub), ep, server, ok, ver, source, now],
      })),
      "write",
    );
    return true;
  } catch {
    return false;
  }
}
