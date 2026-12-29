import { getTursoClient, tableEnsurer } from "./turso";
import { SEASON_SKIPS_SQL, ANIME_SKIPS_SQL, seasonSkipsFromRows, type SeasonSkip } from "./opedHostSkips";
import { skipsMemeDuree } from "@/lib/skip/memeDuree";

/**
 * episode_runtimes — duree EXACTE d'un episode SUR UN HOTE donne, une ligne par
 * (mal_id, episode, lang, host).
 *
 * Pourquoi par hote, comme `oped_host_skips` :
 *   le meme episode chez deux lecteurs est un encodage different, avec une duree
 *   differente (amorces coupees, cartons de pub, noir de fin). Mesure sur SnK
 *   ep1 : l'ED tombe a 23:55.2 sur ansembed et 24:05.7 sur vidmoly-va. Une duree
 *   unique est donc fausse pour au moins un lecteur.
 *
 * Seule source des durees de la liste d'episodes, avec le lecteur lui-meme (les
 * durees participatives sont retirees depuis le 29/12/2026).
 *
 * D'ou viennent les lignes, par ordre de fiabilite (`source`) :
 *   - `veille` : lue pendant le controle du lecteur (tools/sondes/veille.mts) ou
 *     par les copies de nuit (durees-copies.mjs). Elle l'emporte sur tout.
 *   - `player` : un vrai lecteur a lu le fichier et rapporte sa duree. C'est le
 *     fichier lui-meme : rien n'est plus sur, et c'est gratuit.
 *   - `probe`  : le script hors-ligne a resolu le flux chez l'hote et lu la
 *     duree du manifeste (tools/runtimes/probe-runtimes.mjs).
 *   - `oped`   : recopie du `duration` deja mesure par le detecteur OP/ED.
 *
 * Cle (19/12/2026) : `host` AVANT `episode`. Dans l'autre ordre, la saison d'UN
 * lecteur lisait les lignes de tous (~8 000 pour One Piece une fois pleine).
 *
 * Peremption : AUCUN TTL, aucune empreinte de flux. Une mesure de lecteur qui
 * diverge de la ligne stockee la corrige sur-le-champ — c'est le signal exact,
 * gratuit, et il se declenche precisement quand l'hote a re-encode. Un TTL
 * aurait re-sonde a l'aveugle des milliers de cellules qui n'ont pas bouge.
 */

/** Une duree stockee. */
export interface EpisodeRuntimeRow {
  malId: number;
  episode: number;
  lang: string;
  host: string;
  seconds: number;
  source: "veille" | "player" | "probe" | "oped";
  updatedAt: number; // epoch seconds
}

const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS episode_runtimes (
  mal_id     INTEGER NOT NULL,
  episode    INTEGER NOT NULL,
  lang       TEXT    NOT NULL,
  host       TEXT    NOT NULL,
  seconds    REAL    NOT NULL,
  source     TEXT    NOT NULL DEFAULT 'player',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (mal_id, lang, host, episode)
) WITHOUT ROWID`;

// non fatal — la lecture rend {} et l'appelant s'en passe
const ensureTable = tableEnsurer(CREATE_SQL);

/**
 * Bornes de vraisemblance. Le POST qui alimente cette table n'est pas
 * authentifie : n'importe qui peut poster un nombre. Ces bornes ne rendent pas
 * la table infalsifiable — elles ecartent le bruit et l'absurde (une duree
 * negative, un `NaN`, un fichier de 12 h). Une duree reste un CONFORT
 * d'affichage : au pire une ligne annonce une mauvaise minute, et la premiere
 * lecture reelle la corrige. Rien de ce qui compte n'en depend.
 */
export const MIN_RUNTIME_S = 60;
export const MAX_RUNTIME_S = 4 * 3600;

export function isPlausibleRuntime(seconds: unknown): seconds is number {
  const n = Number(seconds);
  return Number.isFinite(n) && n >= MIN_RUNTIME_S && n <= MAX_RUNTIME_S;
}

/**
 * Toutes les durees connues d'un anime sur UN hote : `{ episode: secondes }`.
 * Une seule requete pour la saison entiere. Rend {} sur miss / DB absente / erreur.
 */
export async function getSeasonRuntimes(
  malId: number,
  lang: string,
  host: string,
): Promise<Record<number, number>> {
  const db = getTursoClient();
  if (!db) return {};
  await ensureTable();
  try {
    const r = await db.execute({
      sql: `SELECT episode, seconds FROM episode_runtimes
            WHERE mal_id = ? AND lang = ? AND host = ?`,
      args: [malId, lang, host],
    });
    const out: Record<number, number> = {};
    for (const row of r.rows) out[Number(row.episode)] = Number(row.seconds);
    return out;
  } catch {
    return {};
  }
}

/**
 * La saison d'un anime sur UN hote : durees ET minutages OP/ED, en un seul
 * aller-retour vers Turso. C'est ce qui evite toute lecture par episode — la
 * page de lecture fait deja cet appel pour afficher les durees.
 *
 * Si la table des minutages manque encore (base neuve), le lot echoue en
 * entier : on retombe sur les durees seules.
 */
export async function getSeason(
  malId: number,
  lang: string,
  host: string,
): Promise<{ runtimes: Record<number, number>; skips: Record<number, SeasonSkip> }> {
  const season = await getSeasonFromDb(malId, lang, host);
  // En local (next dev) : les resultats du detecteur sur le disque priment.
  if (process.env.NODE_ENV === "development") {
    const { localSeasonSkipRows } = await import("./opedLocalSkips");
    const rows = await localSeasonSkipRows(malId, lang, host);
    if (rows) season.skips = seasonSkipsFromRows(rows, season.runtimes);
  }
  return season;
}

async function getSeasonFromDb(
  malId: number,
  lang: string,
  host: string,
): Promise<{ runtimes: Record<number, number>; skips: Record<number, SeasonSkip> }> {
  const db = getTursoClient();
  if (!db) return { runtimes: {}, skips: {} };
  await ensureTable();
  const args = [malId, lang, host];
  try {
    const [rt, sk] = await db.batch(
      [
        {
          sql: `SELECT episode, seconds FROM episode_runtimes
                WHERE mal_id = ? AND lang = ? AND host = ?`,
          args,
        },
        { sql: SEASON_SKIPS_SQL, args },
      ],
      "read",
    );
    const runtimes: Record<number, number> = {};
    for (const row of rt.rows) runtimes[Number(row.episode)] = Number(row.seconds);
    const skips = seasonSkipsFromRows(sk.rows as any[], runtimes);
    /* Des episodes sans mesure sur ce lecteur : deux autres lecteurs d'accord, a duree
       egale, peuvent les combler. Un aller-retour de plus, garde 6 h au CDN. */
    if (Object.keys(runtimes).some((ep) => !skips[Number(ep)])) {
      try {
        const tout = await db.execute({ sql: ANIME_SKIPS_SQL, args: [malId] });
        const repris = skipsMemeDuree(tout.rows as any[], runtimes, host, lang);
        for (const [ep, s] of Object.entries(repris)) skips[Number(ep)] ??= s;
      } catch (e: any) {
        console.warn("[skip] reprise a duree egale impossible:", e?.message);
      }
    }
    return { runtimes, skips };
  } catch {
    return { runtimes: await getSeasonRuntimes(malId, lang, host), skips: {} };
  }
}

/**
 * Ecrit une duree. Dernier ecrivain gagnant : une mesure de lecteur plus recente
 * decrit forcement le fichier tel qu'il est SERVI MAINTENANT, donc elle prime
 * sur ce qui etait la — y compris sur une sonde hors-ligne plus ancienne.
 * Rend false sans rien dire en cas d'echec (la duree manque, rien d'autre).
 */
export async function putRuntime(
  row: Omit<EpisodeRuntimeRow, "updatedAt"> & { updatedAt?: number },
): Promise<boolean> {
  const db = getTursoClient();
  if (!db) return false;
  await ensureTable();
  try {
    await db.execute({
      sql: `INSERT INTO episode_runtimes
              (mal_id, episode, lang, host, seconds, source, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(mal_id, episode, lang, host) DO UPDATE SET
              seconds = excluded.seconds,
              source = excluded.source,
              updated_at = excluded.updated_at
            -- V4N-5 (29/11/2026) : une mesure envoyee par un navigateur
            -- (anonyme) n'ecrase pas une duree posee par nos outils.
            WHERE excluded.source != 'player' OR episode_runtimes.source = 'player'`,
      args: [
        row.malId,
        row.episode,
        row.lang,
        row.host,
        row.seconds,
        row.source,
        row.updatedAt ?? Math.floor(Date.now() / 1000),
      ],
    });
    return true;
  } catch {
    return false;
  }
}
