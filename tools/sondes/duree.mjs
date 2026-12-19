/**
 * LA DUREE D'UNE VIDEO, LUE DANS DU TEXTE (19/12/2026) — aucun segment telecharge.
 *
 * Trois formes selon le lecteur :
 *   - page d'embed ansembed / voembed : `duration: "1559"` (secondes TRONQUEES) ;
 *   - liste HLS : somme des #EXTINF, seulement si elle est complete (ENDLIST) ;
 *   - master HLS : donne l'adresse d'une variante, dont on lit la liste.
 *
 * En JS nu : les copies (GitHub) tournent sans tsx et sans les dependances du site.
 * Plan : docs/DUREES-EPISODES-PLAN.md.
 */

/** Memes bornes que lib/db/episodeRuntimes.ts. */
export const MIN_S = 60;
export const MAX_S = 4 * 3600;
export const plausible = (s) => Number.isFinite(s) && s >= MIN_S && s <= MAX_S;

/**
 * La page tronque (1559 pour 1559,98) : +0,5 s, le milieu de l'intervalle. Le
 * lecteur du visiteur signale un ecart ; sans ce recentrage, un episode sur deux
 * lui paraitrait faux.
 */
export function dureePage(html) {
  const m = /\bduration["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/.exec(String(html || ""));
  if (!m) return null;
  const s = m[1].includes(".") ? Number(m[1]) : Number(m[1]) + 0.5;
  return plausible(s) ? s : null;
}

/** Somme des segments ; null si ce n'est pas une liste COMPLETE. */
export function dureeListe(texte) {
  const t = String(texte || "");
  if (!/^\s*#EXTM3U/.test(t) || !/#EXT-X-ENDLIST/.test(t)) return null;
  let s = 0;
  for (const m of t.matchAll(/#EXTINF:\s*(\d+(?:\.\d+)?)/g)) s += Number(m[1]);
  s = Math.round(s * 100) / 100;
  return plausible(s) ? s : null;
}

/** L'adresse de la premiere variante d'un master, ou null. */
export function premiereVariante(texte, url) {
  const l = String(texte || "").split(/\r?\n/).map((x) => x.trim());
  const i = l.findIndex((x) => x.startsWith("#EXT-X-STREAM-INF"));
  const u = i < 0 ? null : l.slice(i + 1).find((x) => x && !x.startsWith("#"));
  try {
    return u ? new URL(u, url).href : null;
  } catch {
    return null;
  }
}

/** La cle d'un lien : le meme fichier sur ansembed.net et vidmoly.* n'en a qu'une. */
export function cleLien(url) {
  const m = /^https?:\/\/(?:www\.)?([^/]+)\/(embed-[a-z0-9]+)/i.exec(String(url || ""));
  if (!m) return url ? String(url) : null;
  return `${/vidmoly\./i.test(m[1]) ? "ansembed.net" : m[1].toLowerCase()}/${m[2].toLowerCase()}`;
}

/* ── Les durees par LIEN, relevees par les copies ─────────────────────────
   Une copie connait un lien, pas l'episode AniList : c'est
   tools/sondes/durees-copies.mjs qui relie les deux ensuite. */
const TABLE = `CREATE TABLE IF NOT EXISTS lien_duree (
  u TEXT PRIMARY KEY, s REAL NOT NULL, vu INTEGER NOT NULL) WITHOUT ROWID`;
let prete = false;

/** Vide `lus` (Map cle -> secondes) dans lien_duree. N'echoue jamais : une copie
 *  ne doit pas tomber pour une duree. */
export async function ecrisLiens(db, lus) {
  if (!db || !lus.size) return 0;
  const lot = [...lus];
  lus.clear();
  const t = Math.floor(Date.now() / 1000);
  try {
    if (!prete) {
      await db.execute(TABLE);
      prete = true;
    }
    for (let i = 0; i < lot.length; i += 200)
      await db.batch(
        lot.slice(i, i + 200).map(([u, s]) => ({
          sql: `INSERT INTO lien_duree (u, s, vu) VALUES (?, ?, ?)
                ON CONFLICT(u) DO UPDATE SET s = excluded.s, vu = excluded.vu`,
          args: [u, s, t],
        })),
        "write",
      );
    return lot.length;
  } catch (e) {
    console.log(`  durees : ${lot.length} non ecrites (${String(e?.message ?? e).slice(0, 80)})`);
    return 0;
  }
}

/**
 * L'ecriture dans episode_runtimes. La veille lit le fichier servi maintenant :
 * elle l'emporte sur tout. Moins d'une seconde d'ecart (la troncature des pages)
 * n'est pas un changement : rien n'est reecrit, sauf pour marquer « veille » une
 * ligne d'une autre source (sinon la veille la relirait a chaque passage).
 */
export const sqlDuree = (malId, episode, lang, host, seconds, t = Math.floor(Date.now() / 1000)) => ({
  sql: `INSERT INTO episode_runtimes (mal_id, episode, lang, host, seconds, source, updated_at)
        VALUES (?, ?, ?, ?, ?, 'veille', ?)
        ON CONFLICT(mal_id, episode, lang, host) DO UPDATE SET
          seconds = excluded.seconds, source = excluded.source, updated_at = excluded.updated_at
        WHERE abs(episode_runtimes.seconds - excluded.seconds) > 1 OR episode_runtimes.source <> 'veille'`,
  args: [malId, episode, lang, host, seconds, t],
});
