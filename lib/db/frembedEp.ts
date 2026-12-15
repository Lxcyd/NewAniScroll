import { getTursoClient, tableEnsurer } from "./turso";

/**
 * frembed_ep — la reponse /source d'un episode frembed (15/12/2026, plan
 * lecture rapide, proposition A du diagnostic).
 *
 * Pourquoi. `ep_hosts` dit QUI sert un episode, jamais a quelle adresse : pour
 * les autres lecteurs l'adresse porte un jeton CDN de 1 a 4 h. Celle de frembed
 * n'en porte pas (meme `premium-…` pendant des heures, VOD statique, aucun
 * Referer) : la garder evite au clic l'appel /source (~750 ms mesures) — la
 * carte la donne directement, comme l'embed ansembed ou le fichier anizone.
 *
 * Limite : le domaine du CDN frembed tourne (rest, finepulfe…). Une ligne plus
 * vieille que FRAIS_S n'est plus servie ; une adresse servie qui ne joue plus
 * fait redemander /source (`carte: true`), qui reecrit la ligne.
 *
 * Une ligne par (anime, episode, chip) ; `data` = la reponse sans `manifestes`
 * (textes de 64 Ko, inutiles a la carte).
 */
const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS frembed_ep (
  ani_id     INTEGER NOT NULL,
  ep         INTEGER NOT NULL,
  server     TEXT    NOT NULL,
  data       TEXT    NOT NULL,
  checked_at INTEGER NOT NULL,
  PRIMARY KEY (ani_id, ep, server)
) WITHOUT ROWID`;

const ensureTable = tableEnsurer(CREATE_SQL);

/** Au-dela, l'adresse n'est plus servie par la carte (rotation du domaine CDN). */
export const FREMBED_EP_FRAIS_S = 2 * 24 * 3600;
/** Une reponse identique n'est reecrite qu'apres ce delai (cout en ecritures). */
const REECRIT_S = 12 * 3600;

export const SQL_FREMBED_EP = `SELECT server, data, checked_at FROM frembed_ep WHERE ani_id = ? AND ep = ? AND checked_at > ?`;

/** Retient la reponse /source d'un chip frembed. Rend la donnee ecrite (null :
    rien de neuf, ou echec). Ne leve jamais. */
export async function putFrembedEp(aniId: number, ep: number, server: string, reponse: any): Promise<any | null> {
  const db = getTursoClient();
  if (!db || !Number.isInteger(aniId) || !Number.isInteger(ep) || !reponse?.streams?.length) return null;
  /* Les petits manifestes seulement (le master, ~1 Ko) : la carte les donne au
     navigateur avec l'adresse, qui s'epargne un aller-retour au CDN (391 ms,
     Frieren ep. 19). La playlist de la variante (jusqu'a 64 Ko) reste dehors :
     elle alourdirait chaque carte. */
  const petits = (m: any) =>
    m && typeof m === "object"
      ? Object.fromEntries(Object.entries(m).filter(([, t]) => typeof t === "string" && t.length <= 4096))
      : undefined;
  const objet = {
    ...reponse,
    streams: reponse.streams.map(({ manifestes, ...s }: any) => {
      const m = petits(manifestes);
      return m && Object.keys(m).length ? { ...s, manifestes: m } : s;
    }),
  };
  const data = JSON.stringify(objet);
  if (data.length > 16384) return null;
  try {
    await ensureTable();
    const r = await db.execute({
      sql: `INSERT INTO frembed_ep (ani_id, ep, server, data, checked_at) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(ani_id, ep, server) DO UPDATE SET data = excluded.data, checked_at = excluded.checked_at
            WHERE frembed_ep.data != excluded.data OR frembed_ep.checked_at < excluded.checked_at - ${REECRIT_S}`,
      args: [aniId, ep, server, data, Math.floor(Date.now() / 1000)],
    });
    return r.rowsAffected > 0 ? objet : null;
  } catch {
    return null; // une ecriture ratee ne coute qu'un /source au prochain clic
  }
}
