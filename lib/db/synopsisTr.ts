import crypto from "crypto";
import { getTursoClient, tableEnsurer } from "./turso";
import { synopsisKeyText } from "@/lib/anime/synopsis.mjs";

/**
 * synopsis_tr — LE SYNOPSIS TRADUIT, gardé en base (04/12/2026, Luc : « tu
 * peux avoir les synopsis déjà traduits en base peut-être non ? »).
 *
 * Les traductions ne vivaient que dans Redis (`tr:<lang>:<sha1>`, 30 jours) :
 * passé ce délai, ou pour un titre jamais ouvert dans cette langue, le paquet
 * de fiches redemandait Google (300 ms à 1 s par synopsis). Ici une ligne par
 * (titre, langue), sans expiration : un synopsis ne change presque jamais.
 *
 * `src` = le synopsis source traduit (anglais d'AniList), `src_hash` = son
 * empreinte (sans casse ni ponctuation, lib/anime/synopsis.mjs). Si AniList réécrit le
 * synopsis, l'empreinte ne correspond plus : la ligne est ignorée puis
 * réécrite. Lecture groupée par la clé primaire (`lang` + `anime_id IN`) : une
 * ligne lue par titre trouvé (mesuré dans tools/turso/query-cost.mjs).
 */

const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS synopsis_tr (
  lang        TEXT NOT NULL,
  anime_id    INTEGER NOT NULL,
  src_hash    TEXT NOT NULL,
  src         TEXT,
  text        TEXT NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (lang, anime_id)
) WITHOUT ROWID`;

const ensureTable = tableEnsurer(CREATE_SQL, getTursoClient);

/** L'empreinte du texte source, sur sa forme sans ponctuation (synopsisKeyText). */
export function sourceHash(src: string): string {
  return crypto.createHash("sha1").update(synopsisKeyText(src)).digest("hex").slice(0, 16);
}

/** Les traductions en base de ces titres, par id : `{ hash, text }`. */
export async function getSynopsisTrMany(
  lang: string,
  ids: number[],
): Promise<Map<number, { hash: string; text: string }>> {
  const out = new Map<number, { hash: string; text: string }>();
  const db = getTursoClient();
  if (!db || !ids.length) return out;
  await ensureTable();
  try {
    const r = await db.execute({
      sql: `SELECT anime_id, src_hash, text FROM synopsis_tr WHERE lang = ? AND anime_id IN (${ids.map(() => "?").join(",")})`,
      args: [lang, ...ids],
    });
    for (const row of r.rows as any[]) {
      out.set(Number(row.anime_id), { hash: String(row.src_hash), text: String(row.text) });
    }
  } catch {
    /* base indisponible : Redis puis Google */
  }
  return out;
}

/** Écrit (ou remplace) des traductions, en une requête. */
export async function putSynopsisTrMany(
  lang: string,
  rows: { id: number; src: string; text: string }[],
): Promise<void> {
  const db = getTursoClient();
  if (!db || !rows.length) return;
  await ensureTable();
  const now = Math.floor(Date.now() / 1000);
  try {
    await db.execute({
      sql: `INSERT OR REPLACE INTO synopsis_tr (lang, anime_id, src_hash, src, text, updated_at) VALUES ${rows
        .map(() => "(?, ?, ?, ?, ?, ?)")
        .join(", ")}`,
      args: rows.flatMap((r) => [lang, r.id, sourceHash(r.src), r.src, r.text, now]),
    });
  } catch {
    /* non fatal : la copie Redis reste */
  }
}
