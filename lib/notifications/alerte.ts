import { suiviDe, type Suivre } from "@/lib/db/suivi";
import { notifsDb } from "@/lib/db/turso-notifs";
import { genreVoulu } from "@/lib/prefs/notifPrefs";
import { ciblesDe, type Cible } from "./appareils";
import { pousseA } from "./envoi";
import { chargeDe, chargeGroupe, type PrefTitre } from "./textes";
import type { Charge, Notif } from "./types";

/**
 * CE QUI EST DANS LA CLOCHE PART AUSSI AUX APPAREILS (25/12/2026, Luc). LE SEUL CHEMIN : la page qui
 * range une sortie, les amis, les essais, la tache GitHub passent tous par ici. `pousse_le` est pris
 * d'abord, d'un coup : deux passages en meme temps n'alertent pas deux fois. `maj` avec : la page doit
 * savoir ce qui est parti (arbitre.ts).
 *
 * N'alerte pas : deja alertee, deja lue, enlevee, vieille de plus d'un jour et demi, ou d'un genre eteint.
 */
export const GROUPE = 3;
const VIEILLE_MS = 36 * 3_600_000;

type Options = {
  /** Les appareils qui viennent de la montrer. */
  sauf?: string[];
  /** Un essai : l'alerte du systeme meme site ouvert. */
  force?: boolean;
  pref?: PrefTitre;
  /** Deja lu par l'appelant ; `null` = il n'y en a pas. */
  suivi?: Suivre | null;
  /** Les noms des amis : la base des notifications n'en a aucun. */
  nomme?: (l: Notif[]) => Promise<unknown>;
  image?: (n: Notif, c: Cible) => string | null;
  maintenant?: number;
  envoie?: (cibles: Cible[], charge: (c: Cible) => Charge) => Promise<unknown>;
};

/** Rend le nombre de notifications parties. */
export async function alerte(userId: string, cles: string[], o: Options = {}): Promise<number> {
  const db = await notifsDb();
  if (!db || !cles.length) return 0;
  const now = o.maintenant ?? Date.now();
  const pris = await db.execute({
    sql: `UPDATE boite SET pousse_le = ?, maj = ? WHERE user_id = ? AND cle IN (${cles.map(() => "?").join(",")})
          AND pousse_le IS NULL AND lu_le IS NULL AND retire_le IS NULL AND donnees != '' AND cree_le > ? RETURNING cle, genre, donnees, cree_le`,
    args: [now, Math.max(now, Date.now()), userId, ...cles, now - VIEILLE_MS],
  });
  if (!pris.rows.length) return 0;
  const [cibles, suivi] = await Promise.all([ciblesDe(userId), o.suivi === undefined ? suiviDe(userId) : o.suivi]);
  const a = cibles.filter((c) => !o.sauf?.includes(c.id));
  if (!a.length) return 0;
  let l = pris.rows.map((x) => ({ ...JSON.parse(String(x.donnees)), cle: String(x.cle), genre: x.genre, creeLe: Number(x.cree_le), luLe: null }) as Notif);
  l = l.filter((n) => n.test || n.rappel || !suivi || genreVoulu(n.genre, suivi.reglages)).sort((x, y) => y.creeLe - x.creeLe);
  await o.nomme?.(l);
  l = l.filter((n) => n.oeuvre || n.ami); // un compte supprime depuis n'a plus de nom
  if (!l.length) return 0;
  const nb = (await db.execute({ sql: "SELECT COUNT(*) AS nb FROM boite WHERE user_id = ? AND lu_le IS NULL AND retire_le IS NULL AND donnees != ''", args: [userId] })).rows[0];
  const pastille = Number(nb.nb);
  const pref = o.pref ?? suivi?.pref ?? "english";
  const envoie = o.envoie ?? pousseA;
  const force = o.force ? { force: true } : {};
  if (l.length > GROUPE) await envoie(a, (c) => ({ ...chargeGroupe(l, c.langue, now, { pref, pastille }), ...force }));
  else
    for (const n of [...l].reverse())
      await envoie(a, (c) => ({
        ...chargeDe(n, c.langue, { pref, pastille, image: o.image ? o.image(n, c) : n.oeuvre?.banniere ?? n.ami?.fond }),
        // Un essai ou un rappel ne remplace rien ; une sortie remplace l'alerte precedente du meme anime.
        ...(n.test || n.rappel ? { tag: n.cle } : {}),
        ...force,
      }));
  return l.length;
}
