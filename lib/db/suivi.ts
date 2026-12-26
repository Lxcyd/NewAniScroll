import crypto from "node:crypto";
import type { Reglages } from "@/lib/notifications/regles";
import { notifsDb } from "./turso-notifs";

/**
 * LE RESUME DE LA LISTE, pour alerter site ferme (docs/NOTIFICATIONS.md) : par anime, son statut,
 * les episodes vus, la date du dernier ; et les reglages des notifications. Ni nom, ni e-mail, ni
 * titre. Depose par la page (lib/notifications/suivi.ts) quand un appareil recoit des alertes, lu
 * par la tache GitHub (lib/notifications/envoiSuivis.ts).
 */
export const STATUTS = ["CURRENT", "PLANNING", "COMPLETED", "PAUSED", "DROPPED"] as const;
/** [rang dans STATUTS (-1 = aucun), vus, dernier episode vu en secondes (0 = inconnu)] */
export type Vu = [number, number, number];
export type Pref = "english" | "romaji";
export type Suivre = { pref: Pref; reglages: Reglages & { friends: boolean }; liste: Record<string, Vu> };
const MAX = 6000;
const BASCULES = ["newEpisode", "nextSeason", "planned", "complete", "friends", "announced", "oldSequel", "resume"] as const;
const entier = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

function propre(b: any): Suivre | null {
  if (!b || typeof b.liste !== "object" || !b.liste || typeof b.reglages !== "object" || !b.reglages) return null;
  const r: any = { recentDays: entier(b.reglages.recentDays, 0, 365) ? b.reglages.recentDays : 30, langue: ["vf", "deux"].includes(b.reglages.langue) ? b.reglages.langue : "vostfr" };
  for (const k of BASCULES) r[k] = b.reglages[k] === true;
  const liste: Suivre["liste"] = {};
  for (const [id, v] of Object.entries(b.liste).slice(0, MAX) as [string, any][])
    if (/^[1-9]\d{0,7}$/.test(id) && Array.isArray(v) && entier(v[0], -1, STATUTS.length - 1) && entier(v[1], 0, 1e5) && entier(v[2], 0, 1e11)) liste[id] = [v[0], v[1], v[2]];
  return { pref: b.pref === "romaji" ? "romaji" : "english", reglages: r, liste };
}

/** null : base absente ou demande illisible ; false : aucun appareil ne recoit, rien n'est garde. */
export async function rangeSuivi(userId: string, b: unknown): Promise<boolean | null> {
  const db = await notifsDb();
  const s = propre(b);
  if (!db || !s) return null;
  if (!(await db.execute({ sql: "SELECT 1 FROM appareils WHERE user_id = ? AND actif = 1 LIMIT 1", args: [userId] })).rows.length) return false;
  const donnees = JSON.stringify(s);
  const empreinte = crypto.createHash("sha256").update(donnees).digest("hex").slice(0, 16);
  const deja = (await db.execute({ sql: "SELECT empreinte FROM suivi WHERE user_id = ?", args: [userId] })).rows[0];
  if (deja?.empreinte === empreinte) return true;
  const now = Date.now();
  await db.batch(
    [
      /* La premiere fois : ce que la cloche contient deja n'est pas une nouvelle. */
      ...(deja ? [] : [{ sql: "UPDATE boite SET pousse_le = ? WHERE user_id = ? AND pousse_le IS NULL", args: [now, userId] }]),
      {
        sql: "INSERT INTO suivi (user_id, donnees, empreinte, maj) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET donnees = excluded.donnees, empreinte = excluded.empreinte, maj = excluded.maj",
        args: [userId, donnees, empreinte, now],
      },
    ],
    "write",
  );
  return true;
}

export async function suiviDe(userId: string): Promise<Suivre | null> {
  const x = (await (await notifsDb())?.execute({ sql: "SELECT donnees FROM suivi WHERE user_id = ?", args: [userId] }))?.rows[0];
  return x ? JSON.parse(String(x.donnees)) : null;
}
/** Tous ceux dont au moins un appareil recoit. */
export async function suivis(): Promise<{ userId: string; s: Suivre }[]> {
  const r = await (await notifsDb())?.execute("SELECT user_id, donnees FROM suivi WHERE user_id IN (SELECT user_id FROM appareils WHERE actif = 1)");
  return (r?.rows ?? []).map((x) => ({ userId: String(x.user_id), s: JSON.parse(String(x.donnees)) }));
}
