import crypto from "node:crypto";
import { notifsDb } from "@/lib/db/turso-notifs";
import type { Langue } from "./types";

/** Les appareils abonnes d'un compte. Serveur seulement. */
export const MAX_APPAREILS = 12;
/** `actif` : 1 recoit, 0 coupe a la main, -1 retire (la ligne reste, sans adresse, pour que
    l'appareil ne se reinscrive pas tout seul a sa prochaine ouverture). */
const RETIRE = -1;

export type Sorte = "ios" | "android" | "pc";
export type Appareil = { id: string; nom: string; sorte: Sorte; actif: boolean; creeLe: number; vuLe: number };
export type Cible = { id: string; adresse: string; p256dh: string; auth: string; sorte: Sorte; langue: Langue; origine: string; vu_le: number };

export const idAppareil = (adresse: string) => crypto.createHash("sha256").update(adresse).digest("hex").slice(0, 32);

/**
 * Seuls les services des navigateurs. Le serveur enverra une requete a cette adresse : une
 * adresse libre en ferait un relais vers n'importe quoi.
 */
const SERVICES = [
  /^fcm\.googleapis\.com$/,
  /^(?:[a-z0-9-]+\.)*push\.apple\.com$/,
  /^(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/,
];
export function adresseValable(adresse: unknown): adresse is string {
  if (typeof adresse !== "string" || adresse.length > 1024) return false;
  try {
    const u = new URL(adresse);
    return u.protocol === "https:" && !u.port && !u.username && SERVICES.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}
const CLE = /^[A-Za-z0-9_-]{16,120}={0,2}$/;
const propre = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max);

export type Abonnement = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };

export async function abonne(
  userId: string,
  sub: Abonnement,
  infos: { nom?: unknown; sorte?: unknown; langue?: unknown; fuseau?: unknown; origine: string; auto?: boolean; ancien?: unknown },
): Promise<"ok" | "retire" | "refuse" | "plein" | "indisponible"> {
  const { endpoint, keys } = sub ?? {};
  if (!adresseValable(endpoint) || !CLE.test(String(keys?.p256dh)) || !CLE.test(String(keys?.auth))) return "refuse";
  const db = await notifsDb();
  if (!db) return "indisponible";
  const id = idAppareil(endpoint);
  const now = Date.now();
  /* L'abonnement a change d'adresse (iOS l'a perdu, cles neuves) : l'ancienne ligne s'en va. */
  if (typeof infos.ancien === "string" && infos.ancien !== id)
    await db.execute({ sql: "DELETE FROM appareils WHERE id = ? AND user_id = ?", args: [infos.ancien, userId] });
  const deja = await db.execute({ sql: "SELECT id, actif FROM appareils WHERE user_id = ?", args: [userId] });
  const moi = deja.rows.find((r) => r.id === id);
  if (moi && Number(moi.actif) === RETIRE && infos.auto) {
    await db.execute({ sql: "DELETE FROM appareils WHERE id = ? AND user_id = ?", args: [id, userId] });
    return "retire";
  }
  if (!moi && deja.rows.filter((r) => Number(r.actif) !== RETIRE).length >= MAX_APPAREILS) return "plein";
  const sorte: Sorte = infos.sorte === "ios" || infos.sorte === "android" ? infos.sorte : "pc";
  /* Le navigateur change de compte : l'appareil suit la personne connectee, l'ancienne n'y
     recoit plus rien. Coupe a la main (`actif` = 0), il le reste pour le meme compte. */
  await db.execute({
    sql: `INSERT INTO appareils (id, user_id, adresse, p256dh, auth, origine, nom, sorte, langue, fuseau, cree_le, vu_le)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            actif = CASE WHEN appareils.user_id = excluded.user_id AND ? THEN appareils.actif ELSE 1 END,
            surnom = CASE WHEN appareils.user_id = excluded.user_id THEN appareils.surnom END,
            user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, origine = excluded.origine,
            nom = excluded.nom, sorte = excluded.sorte, langue = excluded.langue, fuseau = excluded.fuseau,
            adresse = excluded.adresse, echecs = 0, vu_le = excluded.vu_le`,
    args: [
      id, userId, endpoint, String(keys!.p256dh), String(keys!.auth), infos.origine,
      propre(infos.nom, 60) || "Appareil", sorte, infos.langue === "en" ? "en" : "fr", propre(infos.fuseau, 60) || null, now, now, infos.auto ? 1 : 0,
    ],
  });
  return "ok";
}

export async function appareilsDe(userId: string): Promise<Appareil[] | null> {
  const db = await notifsDb();
  if (!db) return null;
  const r = await db.execute({ sql: "SELECT id, COALESCE(surnom, nom) AS nom, sorte, actif, cree_le, vu_le FROM appareils WHERE user_id = ? AND actif >= 0 ORDER BY vu_le DESC", args: [userId] });
  return r.rows.map((x) => ({
    id: String(x.id), nom: String(x.nom), sorte: x.sorte as Sorte, actif: !!x.actif, creeLe: Number(x.cree_le), vuLe: Number(x.vu_le),
  }));
}

export async function ciblesDe(userId: string, seulement?: string): Promise<Cible[]> {
  const db = await notifsDb();
  if (!db) return [];
  const r = await db.execute({
    sql: `SELECT id, adresse, p256dh, auth, sorte, langue, origine, vu_le FROM appareils WHERE user_id = ? AND actif = 1${seulement ? " AND id = ?" : ""}`,
    args: seulement ? [userId, seulement] : [userId],
  });
  return r.rows as unknown as Cible[];
}

/** Vide : le nom d'origine revient. */
export async function renomme(userId: string, id: string, nom: unknown): Promise<void> {
  await (await notifsDb())?.execute({ sql: "UPDATE appareils SET surnom = ? WHERE id = ? AND user_id = ?", args: [propre(nom, 40) || null, id, userId] });
}

/** Toujours borne au compte : un identifiant d'appareil d'autrui ne fait rien. */
export async function changeAppareil(userId: string, id: string, quoi: "retire" | "coupe" | "rallume"): Promise<void> {
  const db = await notifsDb();
  if (!db) return;
  await db.execute(
    quoi === "retire"
      ? { sql: "UPDATE appareils SET actif = ?, adresse = '', p256dh = '', auth = '' WHERE id = ? AND user_id = ?", args: [RETIRE, id, userId] }
      : { sql: "UPDATE appareils SET actif = ? WHERE id = ? AND user_id = ? AND actif >= 0", args: [quoi === "rallume" ? 1 : 0, id, userId] },
  );
}
