/**
 * episode_runtimes : `host` avant `episode` dans la cle (19/12/2026, une seule fois).
 *
 *   node tools/runtimes/migre-cle.mjs            (montre seulement)
 *   node tools/runtimes/migre-cle.mjs --ecrire
 *
 * La prod et la dev lisent la MEME table : tout se fait dans une transaction,
 * les requetes du site ne changent pas, et l'ancienne table reste sous le nom
 * episode_runtimes_avant_1219. Retour arriere : renommer les deux a l'envers.
 */
import { createClient } from "@libsql/client";
import { loadEnv } from "../turso/lib.mjs";

loadEnv();
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const un = async (sql) => (await db.execute(sql)).rows[0];
const compte = (t) => un(`SELECT count(*) n, round(sum(seconds)) s FROM ${t}`);
const schema = String((await un("SELECT sql FROM sqlite_master WHERE name = 'episode_runtimes'")).sql);
const avant = await compte("episode_runtimes");
console.log("avant :", avant);
if (/lang, host, episode/.test(schema)) console.log("deja fait");
else if (process.argv.includes("--ecrire")) {
  await db.batch(
    [
      `CREATE TABLE episode_runtimes_neuve (
        mal_id     INTEGER NOT NULL,
        episode    INTEGER NOT NULL,
        lang       TEXT    NOT NULL,
        host       TEXT    NOT NULL,
        seconds    REAL    NOT NULL,
        source     TEXT    NOT NULL DEFAULT 'player',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (mal_id, lang, host, episode)
      ) WITHOUT ROWID`,
      `INSERT INTO episode_runtimes_neuve (mal_id, episode, lang, host, seconds, source, updated_at)
        SELECT mal_id, episode, lang, host, seconds, source, updated_at FROM episode_runtimes`,
      "ALTER TABLE episode_runtimes RENAME TO episode_runtimes_avant_1219",
      "ALTER TABLE episode_runtimes_neuve RENAME TO episode_runtimes",
    ],
    "write",
  );
  console.log("apres :", await compte("episode_runtimes"), "ancienne :", await compte("episode_runtimes_avant_1219"));
}
process.exit(0);
