import type { InStatement } from "@libsql/client";
import { notifsDb } from "./turso-notifs";

/**
 * Les rappels d'episode (« Ajouter un rappel »), lus par la tache GitHub (tools/notifs/rappels.ts).
 * Un par anime et par compte. Aucun nom, aucune adresse : l'identifiant interne du compte.
 */
export const MAX_RAPPELS = 200;
const JOUR = 86_400_000;
const ID = /^[0-9a-f]{32}$/;
const nombre = (x: unknown, max: number) => (Number.isInteger(x) && (x as number) > 0 && (x as number) <= max ? (x as number) : 0);
const texte = (x: unknown) => (typeof x === "string" && x ? x.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200) : null);
const image = (x: unknown) => (typeof x === "string" && x.length <= 500 && /^https:\/\/s4\.anilist\.co\/[^\s"'<>]+$/.test(x) ? x : null);
const liste = (x: unknown): any[] => (Array.isArray(x) ? x.slice(0, 50) : []);

/** `false` : base absente. */
export async function changeRappels(userId: string, b: any): Promise<boolean> {
  const db = await notifsDb();
  if (!db) return false;
  const now = Date.now();
  const ops: InStatement[] = [];
  for (const p of liste(b?.pose)) {
    const [id, ep] = [nombre(p?.id, 1e7), nombre(p?.ep, 1e5)];
    const sortLe = nombre(p?.sortLe, now + 400 * JOUR);
    // Deja sorti : la cloche s'en charge, une alerte serait en retard.
    if (!id || !ep || sortLe < now) continue;
    const donnees = JSON.stringify({ titre: { english: texte(p.titre?.english), romaji: texte(p.titre?.romaji) }, affiche: image(p.affiche), pref: b.pref === "romaji" ? "romaji" : "english" });
    ops.push({
      sql: `INSERT INTO rappels (user_id, ani_id, ep, sort_le, donnees, cree_le)
            SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM rappels WHERE user_id = ?) < ?
            ON CONFLICT(user_id, ani_id) DO UPDATE SET ep = excluded.ep, sort_le = excluded.sort_le, donnees = excluded.donnees, dits = NULL`,
      args: [userId, id, ep, sortLe, donnees, now, userId, MAX_RAPPELS],
    });
  }
  /* Annule avant la sortie. Apres, un autre appareil qui range son rappel n'empeche pas l'alerte. */
  for (const id of liste(b?.ote)) if (nombre(id, 1e7)) ops.push({ sql: "DELETE FROM rappels WHERE user_id = ? AND ani_id = ? AND sort_le > ?", args: [userId, id, now] });
  if (ID.test(String(b?.appareil)))
    for (const d of liste(b?.dits))
      if (nombre(d?.id, 1e7)) ops.push({ sql: "UPDATE rappels SET dits = COALESCE(dits, '') || ? WHERE user_id = ? AND ani_id = ? AND ep = ?", args: [`${b.appareil} `, userId, d.id, nombre(d.ep, 1e5)] });
  if (ops.length) await db.batch(ops, "write");
  return true;
}
