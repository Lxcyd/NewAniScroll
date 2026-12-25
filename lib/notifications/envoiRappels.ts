import type { Client } from "@libsql/client";
import { depose } from "@/lib/db/boite";
import { notifsDb } from "@/lib/db/turso-notifs";
import { ciblesDe } from "./appareils";
import { pousseA } from "./envoi";
import { heureDe, lisHeure } from "./heures";
import { cleEpisode } from "./regles";
import { chargeDe } from "./textes";
import type { Notif } from "./types";

/**
 * L'ENVOI DES RAPPELS (tache GitHub, toutes les 10 min : tools/notifs/rappels.ts). Pour chaque
 * episode dont l'heure est passee : AniList la confirme, la carte entre dans la cloche, l'alerte
 * part. Meme cle que l'alerte calculee dans la page : une seule notification par appareil.
 *
 *   repousse             nouvelle heure, rien n'est envoye
 *   plus de date         on regarde de nouveau dans 6 h, 120 jours au plus
 *   AniList muet         rien ne change, prochain passage
 *   deja lue, enlevee    pas d'alerte
 *   deja montree ici     cet appareil n'est pas alerte (`dits`), les autres si
 */
const LOT = 25;
const H = 3_600_000;
type Info = { sortLe: number | null; banniere: string | null };
type Ligne = { user_id: string; ani_id: number; ep: number; donnees: string; cree_le: number };

async function demande(l: { ani_id: number; ep: number }[]): Promise<(Info | undefined)[]> {
  const query = `{${l.map((x, i) => `r${i}:${heureDe(x.ani_id, x.ep, "media{bannerImage}")}`).join(" ")}}`;
  try {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(20_000) });
    const d = r.ok ? (await r.json())?.data : null;
    return l.map((_, i) => (d?.[`r${i}`] ? { sortLe: lisHeure(d[`r${i}`]), banniere: d[`r${i}`].airingSchedules?.[0]?.media?.bannerImage ?? null } : undefined));
  } catch {
    return l.map(() => undefined);
  }
}

export async function envoieRappelsDus(o: { maintenant?: number; anilist?: typeof demande; envoie?: typeof pousseA } = {}) {
  const now = o.maintenant ?? Date.now();
  const bilan = { dus: 0, alertes: 0, reportes: 0, sansDate: 0, muets: 0, dejaVus: 0 };
  const db = await notifsDb();
  if (!db) throw new Error("base absente");
  const dus = (await db.execute({ sql: "SELECT user_id, ani_id, ep, donnees, cree_le FROM rappels WHERE sort_le <= ? ORDER BY sort_le LIMIT 500", args: [now] })).rows as unknown as Ligne[];
  bilan.dus = dus.length;
  /* Vingt personnes, le meme episode : une seule question. */
  const uniques = [...new Map(dus.map((d) => [cleEpisode(d.ani_id, d.ep), d])).values()];
  const infos = new Map<string, Info | undefined>();
  for (let i = 0; i < uniques.length; i += LOT) {
    const lot = uniques.slice(i, i + LOT);
    (await (o.anilist ?? demande)(lot)).forEach((x, j) => infos.set(cleEpisode(lot[j].ani_id, lot[j].ep), x));
  }
  for (const d of dus) {
    const info = infos.get(cleEpisode(d.ani_id, d.ep));
    const qui = [d.user_id, d.ani_id, d.ep];
    const ou = "WHERE user_id = ? AND ani_id = ? AND ep = ?";
    if (!info) bilan.muets++;
    else if (info.sortLe == null) {
      bilan.sansDate++;
      await db.execute(now - Number(d.cree_le) > 120 * 24 * H ? { sql: `DELETE FROM rappels ${ou}`, args: qui } : { sql: `UPDATE rappels SET sort_le = ? ${ou}`, args: [now + 6 * H, ...qui] });
    } else if (info.sortLe > now) {
      bilan.reportes++;
      await db.execute({ sql: `UPDATE rappels SET sort_le = ? ${ou}`, args: [info.sortLe, ...qui] });
    } else if (await alerte(db, d, info, now, o.envoie ?? pousseA)) bilan.alertes++;
    else bilan.dejaVus++;
  }
  return bilan;
}

async function alerte(db: Client, d: Ligne, info: Info, now: number, envoie: typeof pousseA): Promise<boolean> {
  // Pris d'abord : un passage interrompu ne peut pas alerter deux fois.
  const pris = await db.execute({ sql: "DELETE FROM rappels WHERE user_id = ? AND ani_id = ? AND ep = ? RETURNING dits", args: [d.user_id, d.ani_id, d.ep] });
  if (!pris.rows.length) return false;
  const { pref, titre, affiche } = JSON.parse(d.donnees);
  const n: Notif = { cle: cleEpisode(d.ani_id, d.ep), genre: "episode", creeLe: now, luLe: null, ep: d.ep, n: 1, rappel: true, oeuvre: { id: d.ani_id, titre, affiche, banniere: info.banniere } };
  await depose(d.user_id, n, { siAbsente: true });
  const etat = (await db.execute({ sql: "SELECT COUNT(*) AS nb, MAX(CASE WHEN cle = ? THEN 1 END) AS la FROM boite WHERE user_id = ? AND lu_le IS NULL AND retire_le IS NULL AND donnees != ''", args: [n.cle, d.user_id] })).rows[0];
  if (!etat.la) return false;
  const dits = String(pris.rows[0].dits ?? "").split(" ");
  const cibles = (await ciblesDe(d.user_id)).filter((c) => !dits.includes(c.id));
  if (!cibles.length) return false;
  await envoie(cibles, (c) => ({ ...chargeDe(n, c.langue, { pref, image: info.banniere, pastille: Number(etat.nb) }), tag: n.cle }));
  return true;
}
