/**
 * as_suite — un anime AniList qu'anime-sama coupe en PLUSIEURS dossiers
 * (D.Gray-man, 103 episodes = saison1 + saison2 ; les sagas de One Piece).
 *
 * `player_map` ne designe qu'un dossier par anime. Ici, une ligne par MORCEAU :
 * les episodes AniList `debut` a `fin` (nul : en cours) sont dans `dossier`, au
 * numero « episode + decalage ». Ces lignes passent AVANT player_map.
 *
 * Ecrite chaque nuit par tools/anime-sama/parite.mjs, seulement quand les comptes
 * tombent EXACTEMENT juste ; lue par le site avec player_map (lib/db/playerMap.ts).
 */
export const AS_SUITE_SQL = `
CREATE TABLE IF NOT EXISTS as_suite (
  ani_id   INTEGER NOT NULL,
  lang     TEXT    NOT NULL,
  debut    INTEGER NOT NULL,
  fin      INTEGER,
  slug     TEXT    NOT NULL,
  dossier  TEXT    NOT NULL,
  decalage INTEGER NOT NULL,
  maj_le   INTEGER NOT NULL,
  PRIMARY KEY (ani_id, lang, debut)
) WITHOUT ROWID`;

/** Reconnue par la garde de saison du resolveur et par la carte des lecteurs. */
export const NOTE_SUITE = "verify:alignement-anime-sama (suite)";

/**
 * Le meme lot sans les requetes d'as_suite quand la table n'existe pas encore (elle nait
 * au premier passage de nuit de parite.mjs) : son absence ne doit rien eteindre.
 * @param {any} db @param {any[]} lot @param {any[]} suite
 * @returns {Promise<any[]>} les reponses de `lot`, puis celles de `suite` (vides sans table)
 */
export async function lotAvecSuite(db, lot, suite) {
  try {
    return await db.batch([...lot, ...suite], "read");
  } catch (e) {
    if (!/no such table: as_suite/i.test(String(e?.message))) throw e;
    return [...(await db.batch(lot, "read")), ...suite.map(() => ({ rows: [] }))];
  }
}
