/**
 * LA CLÉ DU PROFIL PRISMA HÉRITÉ (V2-A-3 / V2-A-4, 28/11/2026).
 *
 * Le profil Postgres (`UserProfile` : réglage « privé », historique de
 * visionnage) est rangé par `name`, et toutes les routes prenaient
 * `session.user.name` — le nom AniList, ou À DÉFAUT LE PSEUDO, libre et non
 * unique. Un compte mot de passe qui prenait le pseudo « Lxcyd » lisait,
 * rendait public ou effaçait le profil et l'historique du compte AniList Lxcyd ;
 * deux comptes « Bob » partageaient le même.
 *
 * Désormais : le nom AniList VÉRIFIÉ si le compte est lié (inchangé pour eux),
 * sinon `u:<users.id>`, unique par construction.
 *
 * Les lignes existantes d'un compte sans AniList sont rangées sous son pseudo.
 * Sans migration de masse : à la première requête de son propriétaire, la ligne
 * du pseudo est RENOMMÉE vers `u:<id>` (l'historique suit, clé étrangère ON
 * UPDATE CASCADE) — seulement si elle est sûrement à lui (V3-B-1/2,
 * 29/11/2026) : la ligne a été créée APRÈS le compte (horodatage du cuid, le
 * modèle n'a pas de createdAt), aucun compte n'a ce nom AniList, et c'est le
 * plus ancien compte portant ce pseudo. Une ligne plus vieille que le compte
 * (ancien profil AniList absent de `users`, pseudo libéré) n'est jamais prise.
 * Sinon on n'y touche pas, et le profil public reste PRIVÉ tant que le
 * propriétaire n'a pas réglé le sien (sa nouvelle ligne fait alors foi).
 *
 * Coût : rien pour un compte lié. Sans AniList : une lecture Postgres (la
 * nouvelle ligne) par instance et par compte ; s'il reste une ligne au nom du
 * pseudo, une lecture Postgres de plus et une requête Turso (une ligne rendue).
 */
import { usersDb as db } from "../db/turso-users";

type Who = { id?: string | null; uid?: string | null; anilistName?: string | null; username?: string | null };

/** La clé du profil Prisma d'un compte, `null` sans identité. */
export function legacyKeyOf(u: Who | null | undefined): string | null {
  if (!u) return null;
  if (u.anilistName) return String(u.anilistName);
  const id = u.uid ?? u.id;
  return id ? `u:${id}` : null;
}

/** La date de création portée par un cuid : « c » + millisecondes en base 36. */
export function cuidTime(id: unknown): number | null {
  if (typeof id !== "string" || !/^c[0-9a-z]{24}$/.test(id)) return null;
  const t = parseInt(id.slice(1, 9), 36);
  return t > 1.5e12 && t <= Date.now() + 86_400_000 ? t : null;
}

/** L'ancienne ligne (rangée sous le pseudo, id `rowId`) revient-elle à ce
 *  compte ? Aucun compte n'a ce nom AniList (casse ignorée), et ce compte est
 *  le plus ancien portant ce pseudo, créé avant la ligne. Erreur → non. */
export async function oldKeyIsMine(userId: string, username: string, rowId: unknown): Promise<boolean> {
  try {
    const born = cuidTime(rowId);
    const client = await db();
    if (!client || !username || born == null) return false;
    const n = username.toLowerCase();
    /* Une ligne : un compte de ce nom AniList d'abord, sinon le plus ancien. */
    const r = await client.execute({
      sql: `SELECT id, created_at, lower(anilist_name) = ? AS ani FROM users
             WHERE username_lower = ? OR lower(anilist_name) = ?
             ORDER BY ani DESC, created_at, id LIMIT 1`,
      args: [n, n, n],
    });
    const first = r.rows[0];
    return !!first && !Number(first.ani) && String(first.id) === userId && Number(first.created_at) < born;
  } catch {
    return false;
  }
}

/* Les comptes déjà repris (ou vérifiés) dans cette instance. */
const adopted = new Set<string>();

/**
 * La clé du profil du compte CONNECTÉ, après reprise éventuelle de sa ligne
 * d'avant (le pseudo). Pour les routes du propriétaire seulement.
 */
export async function ownLegacyKey(user: Who | null | undefined): Promise<string | null> {
  const key = legacyKeyOf(user);
  if (!key || user?.anilistName) return key;
  const id = String(user?.uid ?? user?.id);
  const old = user?.username ? String(user.username) : null;
  if (!old || adopted.has(id)) return key;
  try {
    const { prisma } = await import("../prisma");
    const fresh = await prisma.userProfile.findUnique({ where: { name: key }, select: { id: true } });
    if (!fresh) {
      const row = await prisma.userProfile.findUnique({ where: { name: old }, select: { id: true } });
      if (row && (await oldKeyIsMine(id, old, row.id))) {
        await prisma.userProfile.updateMany({ where: { id: row.id, name: old }, data: { name: key } });
      }
    }
    adopted.add(id);
    if (adopted.size > 5000) adopted.clear();
  } catch {
    /* Postgres muet : la nouvelle clé seule, la reprise se refera */
  }
  return key;
}

/**
 * Le réglage du profil d'un compte, pour qui le REGARDE (page de profil, amis).
 * Compte lié : sa ligne AniList, comme avant. Sinon `u:<id>` ; à défaut la
 * ligne du pseudo si elle lui revient (oldKeyIsMine) ; sinon → privé.
 */
export async function readLegacySetting(account: {
  id: string;
  username?: string | null;
  anilistName?: string | null;
}): Promise<{ setting?: { private?: boolean } } | null> {
  const { getUser } = await import("@/prisma/user");
  if (account.anilistName) return getUser(account.anilistName, false);
  const fresh = await getUser(`u:${account.id}`, false);
  if (fresh || !account.username) return fresh;
  const old = await getUser(account.username, false);
  if (!old) return null;
  return (await oldKeyIsMine(account.id, account.username, old.id)) ? old : { setting: { private: true } };
}

/**
 * Le réglage d'un profil ouvert par son NOM AniList (adresse sans tag). AniList
 * ignore la casse, Postgres non : `/profile/lxcyd` ne trouvait pas la ligne
 * « Lxcyd » et montrait un profil privé (29/11/2026). Toutes les casses sont
 * lues, et la plus fermée l'emporte.
 */
export async function readSettingByName(
  name: string,
): Promise<{ setting?: { private?: boolean; friendsOnly?: boolean } } | null> {
  const { prisma } = await import("../prisma");
  const rows = await prisma.userProfile.findMany({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { setting: true },
    take: 10,
  });
  const all = rows as Array<{ setting?: { private?: boolean; friendsOnly?: boolean } }>;
  return all.find((r) => r.setting?.private === true) ?? all[0] ?? null;
}
