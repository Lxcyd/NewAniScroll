/**
 * LES AMIS D'ANISCROLL (03/11/2026, Luc : « uniquement sur le site, compte
 * AniScroll, AniList ou les deux »).
 *
 * Réciproques : une demande, puis une acceptation. Deux lignes par paire dans
 * `friends` (cf. lib/db/turso-users.ts), une par personne, pour que chaque
 * lecture passe par la clé primaire. Les invités n'ont pas de ligne `users` et
 * n'ont donc pas d'amis.
 *
 * BLOCAGE (29/11/2026) : à sens unique (`friend_blocks`). Il retire l'amitié
 * et les demandes ; la personne bloquée n'en est pas informée : sa nouvelle
 * demande s'affiche « envoyée » chez elle (sa seule ligne « out »), et rien
 * n'arrive chez celui qui l'a bloquée — comme une demande ignorée.
 *
 * L'identité publique est le TAG (6 caractères), comme dans l'adresse d'un
 * profil : l'identifiant interne ne sort jamais d'ici.
 *
 * LES GOÛTS, pour le widget « Affinité de goûts » : chaque propriétaire range
 * en ouvrant son profil un résumé de sa liste (`{ mediaId: note }`, catégorie
 * `taste` de user_data). Comparer ses amis coûte alors UNE lecture par la clé,
 * au lieu de recharger la liste AniList de chacun.
 */

import type { Row } from "@libsql/client";
import crypto from "node:crypto";
import { depose, deposeTout, nomme, retireDeBoite } from "../db/boite";
import { alerte } from "../notifications/alerte";
import { notifsDb } from "../db/turso-notifs";
import { usersDb as db } from "../db/turso-users";
import { waitUntil } from "../http/waitUntil";
import { pickAvatar } from "./avatar";
import { profileHref } from "../profile/href";
import { normalizeDressing, type AvatarCrop } from "../profile/dressing";
import { lirePrive, visibilityOf, type Visibility } from "../profile/visibility";
import { montreLectures, parseLayout } from "../profile/blocks";
import { derniereLecture, lectures, type Lecture, type Vu } from "../friends/lecture";
import { checkThrottle } from "./throttle";

export type FriendState = "out" | "in" | "friend";
export type FriendCard = { tag: string; name: string; avatar: string | null; frame?: string | null; crop?: AvatarCrop | null; href: string; since: number };

const MAX_FRIENDS = 500;
const MAX_PENDING_OUT = 100;
/* Côté receveur aussi : sans plafond, une poignée de comptes pouvait noyer
   quelqu'un sous les demandes. Au-delà, les nouvelles demandes sont refusées. */
const MAX_PENDING_IN = 200;
const MAX_BLOCKS = 500;
const TASTE_KIND = "taste";
const MAX_TASTE_TITLES = 2000;
const TAG_RE = /^[0-9A-Za-z]{6}$/;

function cardOf(r: Row): FriendCard {
  const name = String(r.anilist_name || r.username || `Guest#${r.tag}`);
  return {
    tag: String(r.tag),
    name,
    avatar: pickAvatar({ avatarUrl: r.avatar_url, anilistAvatarUrl: r.anilist_avatar_url }),
    href: profileHref({ name, tag: r.tag }),
    since: Number(r.updated_at) || 0,
  };
}

/**
 * LA PHOTO, LE CADRAGE ET LE CADRE CHOISIS AU STUDIO (29/12/2026, Luc : « Bananas n'a pas
 * d'avatar et pas de bordure alors qu'elle en a »). Ils sont dans `profile_banner`, pas dans
 * `avatar_url` : les listes d'amis ne montraient que la photo du compte. Un profil qu'on ne
 * peut pas ouvrir garde la photo du compte ; `ami` = celui qui regarde est son ami.
 */
async function cartes(rows: Row[], ami: (r: Row) => boolean, moi?: string | null): Promise<FriendCard[]> {
  const parures = new Map<string, Pick<FriendCard, "avatar" | "frame" | "crop">>();
  for (const r of rows) {
    const d = r.profile_banner ? normalizeDressing(r.profile_banner) : null;
    if (d?.avatar || d?.frame || d?.avatarCrop) parures.set(String(r.id), { avatar: d.avatar, frame: d.frame, crop: d.avatarCrop });
  }
  const vus = await visibilites(rows.filter((r) => parures.has(String(r.id)) && String(r.id) !== moi));
  return rows.map((r) => {
    const c = cardOf(r);
    const id = String(r.id);
    const p = parures.get(id);
    const v = vus.get(id);
    if (!p || !(id === moi || v === "public" || (v === "friends" && ami(r)))) return c;
    return { ...c, avatar: p.avatar ?? c.avatar, frame: p.frame, crop: p.crop };
  });
}

/** Le réglage de chacun : la copie rangée sur le compte (15 min), sinon Postgres, en une requête
    pour les comptes AniList. Sans réponse à temps : absent, donc traité comme privé. */
async function visibilites(rows: Row[]): Promise<Map<string, Visibility>> {
  const vus = new Map<string, Visibility>();
  if (!rows.length) return vus;
  const { legacyKeyOf, readLegacySetting } = await import("./legacyProfile");
  const texte = (v: unknown) => (v == null ? null : String(v));
  const aLire: { id: string; username: string | null; anilistName: string | null; cle: string }[] = [];
  for (const r of rows) {
    const qui = { id: String(r.id), username: texte(r.username), anilistName: texte(r.anilist_name) };
    const cle = legacyKeyOf(qui)!;
    const copie = lirePrive(texte(r.profile_private), cle);
    if (copie) vus.set(qui.id, visibilityOf(copie));
    else aLire.push({ ...qui, cle });
  }
  if (!aLire.length) return vus;
  const neufs: { sql: string; args: string[] }[] = [];
  const pose = (q: (typeof aLire)[number], setting: any) => {
    vus.set(q.id, visibilityOf(setting));
    const copie = JSON.stringify({ k: q.cle, p: setting?.private === true, f: setting?.friendsOnly === true, at: Date.now() });
    neufs.push({ sql: `UPDATE users SET profile_private = ? WHERE id = ?`, args: [copie, q.id] });
  };
  const lies = aLire.filter((q) => q.anilistName);
  const lecture = Promise.allSettled([
    lies.length
      ? import("../prisma").then(async ({ prisma }) => {
          const l = await prisma.userProfile.findMany({ where: { name: { in: lies.map((q) => q.cle) } }, select: { name: true, setting: true } });
          const par = new Map(l.map((x: any) => [x.name, x.setting]));
          for (const q of lies) pose(q, par.get(q.cle));
        })
      : null,
    ...aLire.filter((q) => !q.anilistName).map((q) => readLegacySetting(q).then((x) => pose(q, x?.setting))),
  ]).then(async () => {
    const client = neufs.length ? await db() : null;
    if (client) waitUntil(client.batch(neufs, "write").catch(() => {}));
  });
  waitUntil(lecture);
  await Promise.race([lecture, new Promise((ok) => setTimeout(ok, 3000))]);
  return vus;
}

const CARD_COLS = `u.id, u.profile_banner, u.profile_private, u.tag, u.username, u.anilist_name, u.avatar_url, u.anilist_avatar_url`;

async function idOfTag(tag: string): Promise<string | null> {
  const client = await db();
  if (!client || !TAG_RE.test(tag)) return null;
  const r = await client.execute({
    sql: `SELECT id FROM users WHERE tag = ? AND status = 'active'`,
    args: [tag.toUpperCase()],
  });
  return r.rows[0] ? String(r.rows[0].id) : null;
}

/** Amis, demandes reçues, demandes envoyées. */
export async function listFriends(
  userId: string,
  viewerId: string | null = userId,
): Promise<{ friends: FriendCard[]; incoming: FriendCard[]; outgoing: FriendCard[] }> {
  const out = { friends: [] as FriendCard[], incoming: [] as FriendCard[], outgoing: [] as FriendCard[] };
  const client = await db();
  if (!client) return out;
  /* Les amis d'abord : triées par date seule, des demandes reçues en masse
     poussaient les amis hors de la limite. */
  const r = await client.execute({
    sql: `SELECT f.state, f.updated_at, ${CARD_COLS}
          FROM friends f JOIN users u ON u.id = f.friend_id
          WHERE f.user_id = ? AND u.status = 'active'
          ORDER BY f.state = 'friend' DESC, f.updated_at DESC LIMIT ?`,
    args: [userId, MAX_FRIENDS + MAX_PENDING_OUT + MAX_PENDING_IN],
  });
  /* Chez un autre, « ami » veut dire le sien, pas le mien : seuls les profils publics. */
  const l = await cartes(r.rows, (x) => viewerId === userId && x.state === "friend", viewerId);
  for (const [i, row] of r.rows.entries()) {
    const c = l[i];
    if (row.state === "friend") out.friends.push(c);
    else if (row.state === "in") out.incoming.push(c);
    else out.outgoing.push(c);
  }
  out.friends.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** Les comptes que j'ai bloqués (moi seul les vois). */
export async function listBlocked(userId: string): Promise<FriendCard[]> {
  const client = await db();
  if (!client) return [];
  const r = await client.execute({
    sql: `SELECT b.created_at AS updated_at, ${CARD_COLS}
          FROM friend_blocks b JOIN users u ON u.id = b.blocked_id
          WHERE b.user_id = ? AND u.status = 'active' LIMIT ?`,
    args: [userId, MAX_BLOCKS],
  });
  return (await cartes(r.rows, () => false)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Amitié acceptée entre deux comptes (un blocage retire la ligne). */
export async function areFriends(userId: string, otherId: string): Promise<boolean> {
  const client = await db();
  if (!client) return false;
  const r = await client.execute({
    sql: `SELECT 1 FROM friends f JOIN users u ON u.id = f.user_id
          WHERE f.user_id = ? AND f.friend_id = ? AND f.state = 'friend' AND u.status = 'active'`,
    args: [userId, otherId],
  });
  return r.rows.length > 0;
}

/**
 * Les amis d'un profil, pour qui le visite (acceptés seulement). Un profil
 * PRIVÉ (réglage du profil Prisma, comme pages/en/profile/[user].tsx) ne
 * montre ses amis qu'à son propriétaire : l'API les donnait à tout le monde.
 * En « amis uniquement », à ses amis aussi.
 */
export async function publicFriends(tag: string, viewerId: string | null): Promise<FriendCard[]> {
  const client = await db();
  if (!client || !TAG_RE.test(tag)) return [];
  const r = await client.execute({
    sql: `SELECT id, username, anilist_name FROM users WHERE tag = ? AND status = 'active'`,
    args: [tag.toUpperCase()],
  });
  const row = r.rows[0];
  if (!row) return [];
  const id = String(row.id);
  if (id !== viewerId) {
    /* V2-A-3 (28/11/2026) : la même clé que la page de profil — nom AniList,
       sinon `u:<id>` (lib/auth/legacyProfile.ts), plus le pseudo libre. */
    const { readLegacySetting } = await import("./legacyProfile");
    const viewed = await readLegacySetting({
      id,
      username: row.username != null ? String(row.username) : null,
      anilistName: row.anilist_name != null ? String(row.anilist_name) : null,
    }).catch(() => null);
    const visibility = visibilityOf(viewed?.setting);
    if (visibility === "private") return [];
    if (visibility === "friends" && !(viewerId && (await areFriends(viewerId, id)))) return [];
  }
  return (await listFriends(id, viewerId)).friends;
}

/** Où en est-on avec quelqu'un. */
export async function relation(userId: string, tag: string): Promise<FriendState | "blocked" | "none" | "self" | null> {
  const client = await db();
  const other = await idOfTag(tag);
  if (!client || !other) return null;
  if (other === userId) return "self";
  /* Un blocage retire mes lignes `friends` : une seule des deux branches répond. */
  const r = await client.execute({
    sql: `SELECT 'blocked' AS state FROM friend_blocks WHERE user_id = ? AND blocked_id = ?
          UNION ALL SELECT state FROM friends WHERE user_id = ? AND friend_id = ?
          LIMIT 1`,
    args: [userId, other, userId, other],
  });
  return (r.rows[0]?.state as FriendState | "blocked") ?? "none";
}

/* La cloche de l'autre (lib/db/boite.ts). L'identifiant interne ne sort pas : la cle en est
   une empreinte. Une panne la-bas ne fait jamais echouer une demande. */
const cleAmi = (quoi: "demande" | "accepte", qui: string) => `ami:${quoi}:${crypto.createHash("sha256").update(qui).digest("hex").slice(0, 20)}`;
const cloche = (p: Promise<unknown>) => waitUntil(p.catch((e) => console.error("[cloche ami]", e?.message)));
/** `quand` = la date ecrite dans `friends` : `rattrapeDemandes` reconnait la meme demande. */
const previens = (a: string, de: string, quoi: "demande" | "accepte", quand: number) => {
  const cle = cleAmi(quoi, de);
  return cloche(depose(a, { cle, genre: `ami-${quoi}`, creeLe: quand }, { de, siNouvelle: true }).then(() => alerte(a, [cle], { nomme: (l) => nomme(a, l) })));
};
const plusRien = (a: string, de: string) => cloche(Promise.all([retireDeBoite(a, cleAmi("demande", de)), retireDeBoite(a, cleAmi("accepte", de))]));

/**
 * LES DEMANDES QUI N'ONT PAS EU LEUR CARTE (30/12/2026, Luc). C'est le serveur de celui qui demande
 * qui la depose : la prod n'a pas la base des notifications, une panne non plus, et la demande restait
 * muette. A la lecture de la cloche, `friends` fait foi : une demande sans carte en recoit une, une
 * carte dont la demande n'existe plus s'en va. Une carte enlevee a la main ne revient pas.
 */
const EN_VOL_MS = 60_000; // la demande a pu s'ecrire entre nos deux lectures : ne pas enlever sa carte
export async function rattrapeDemandes(userId: string, now = Date.now()): Promise<void> {
  const [notifs, client] = await Promise.all([notifsDb(), db()]);
  if (!notifs || !client) return;
  const [demandes, cartes] = await Promise.all([
    client.execute({
      sql: `SELECT f.friend_id, f.updated_at FROM friends f JOIN users u ON u.id = f.friend_id AND u.status = 'active'
            WHERE f.user_id = ? AND f.state = 'in' ORDER BY f.updated_at DESC LIMIT 60`,
      args: [userId],
    }),
    notifs.execute({ sql: `SELECT cle, cree_le, retire_le FROM boite WHERE user_id = ? AND cle >= 'ami:demande:' AND cle < 'ami:demande;'`, args: [userId] }),
  ]);
  const par = new Map(cartes.rows.map((x) => [String(x.cle), x]));
  const attendues = new Set<string>();
  const neuves: { cle: string; de: string; quand: number }[] = [];
  for (const d of demandes.rows) {
    const de = String(d.friend_id);
    const quand = Number(d.updated_at);
    const cle = cleAmi("demande", de);
    attendues.add(cle);
    const c = par.get(cle);
    // Plus vieille que cette demande : c'est la carte d'une ancienne, refusee ou annulee.
    if (!c || Number(c.cree_le) < quand) neuves.push({ cle, de, quand });
  }
  /* Au plafond, une demande plus vieille n'est pas lue : ne rien conclure de son absence. */
  const finies = demandes.rows.length < 60 ? cartes.rows.filter((c) => c.retire_le == null && !attendues.has(String(c.cle)) && now - Number(c.cree_le) > EN_VOL_MS) : [];
  await Promise.all(finies.map((c) => retireDeBoite(userId, String(c.cle))));
  if (!neuves.length) return;
  await deposeTout(userId, neuves.map(({ cle, de, quand }) => ({ n: { cle, genre: "ami-demande", creeLe: quand }, de, siNouvelle: true })));
  cloche(alerte(userId, neuves.map((x) => x.cle), { nomme: (l) => nomme(userId, l) }));
}

export type FriendAction = "request" | "accept" | "remove" | "block" | "unblock";

/**
 * Une demande ; accepter ; retirer (refuser, annuler ou ne plus être amis :
 * dans les trois cas, la paire disparaît). Rend le nouvel état.
 */
export async function act(
  userId: string,
  tag: string,
  action: FriendAction,
): Promise<FriendState | "blocked" | "none" | "error" | "full" | "throttled"> {
  const client = await db();
  const other = await idOfTag(tag);
  if (!client || !other || other === userId) return "error";
  const now = Date.now();
  const dropPair = [
    { sql: `DELETE FROM friends WHERE user_id = ? AND friend_id = ?`, args: [userId, other] },
    { sql: `DELETE FROM friends WHERE user_id = ? AND friend_id = ?`, args: [other, userId] },
  ];
  /* Qui bloque qui : deux lectures sur la clé primaire. */
  const blocks = (
    await client.execute({
      sql: `SELECT user_id FROM friend_blocks WHERE user_id = ? AND blocked_id = ?
            UNION ALL SELECT user_id FROM friend_blocks WHERE user_id = ? AND blocked_id = ?`,
      args: [userId, other, other, userId],
    })
  ).rows.map((r) => String(r.user_id));
  const iBlock = blocks.includes(userId);
  const blockedMe = blocks.includes(other);

  if (action === "block") {
    if (!iBlock) {
      const n = await client.execute({ sql: `SELECT COUNT(*) AS n FROM friend_blocks WHERE user_id = ?`, args: [userId] });
      if (Number(n.rows[0]?.n) >= MAX_BLOCKS) return "full";
    }
    await client.batch(
      [
        { sql: `INSERT OR IGNORE INTO friend_blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)`, args: [userId, other, now] },
        ...dropPair,
      ],
      "write",
    );
    plusRien(userId, other);
    plusRien(other, userId);
    return "blocked";
  }
  if (action === "unblock") {
    if (!iBlock) return ((await relation(userId, tag)) as FriendState | "none" | null) ?? "none";
    /* La paire aussi : une demande « out » orpheline gênerait la suivante. */
    await client.batch(
      [{ sql: `DELETE FROM friend_blocks WHERE user_id = ? AND blocked_id = ?`, args: [userId, other] }, ...dropPair],
      "write",
    );
    return "none";
  }
  /* Qui a bloqué doit débloquer avant toute demande. */
  if (iBlock) return action === "remove" ? "blocked" : "error";

  const cur = (
    await client.execute({ sql: `SELECT state FROM friends WHERE user_id = ? AND friend_id = ?`, args: [userId, other] })
  ).rows[0]?.state as FriendState | undefined;
  const count = async (who: string, state: FriendState) =>
    Number(
      (
        await client.execute({
          sql: `SELECT COUNT(*) AS n FROM friends WHERE user_id = ? AND state = ?`,
          args: [who, state],
        })
      ).rows[0]?.n,
    ) || 0;

  if (action === "remove") {
    await client.batch(dropPair, "write");
    if (cur) {
      plusRien(userId, other);
      plusRien(other, userId);
    }
    return "none";
  }

  /* Demander à quelqu'un qui nous a déjà demandé, c'est accepter. */
  if (action === "accept" || (action === "request" && cur === "in")) {
    if (cur !== "in") return cur ?? "none";
    if ((await count(userId, "friend")) >= MAX_FRIENDS || (await count(other, "friend")) >= MAX_FRIENDS) return "full";
    /* Les deux moitiés ensemble, et seulement si la paire est encore une
       demande des deux côtés : si l'autre a annulé entre-temps, rien ne
       bouge (avant, une moitié « friend » pouvait rester seule). */
    const res = await client.batch(
      [
        {
          sql: `UPDATE friends SET state = 'friend', updated_at = ?
                WHERE user_id = ? AND friend_id = ? AND state = 'out'
                  AND EXISTS (SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ? AND state = 'in')`,
          args: [now, other, userId, userId, other],
        },
        {
          sql: `UPDATE friends SET state = 'friend', updated_at = ?
                WHERE user_id = ? AND friend_id = ? AND state = 'in'
                  AND EXISTS (SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ? AND state = 'friend')`,
          args: [now, userId, other, other, userId],
        },
      ],
      "write",
    );
    if (res[0].rowsAffected) {
      cloche(retireDeBoite(userId, cleAmi("demande", other)));
      previens(other, userId, "accepte", now);
      return "friend";
    }
    return ((await relation(userId, tag)) as FriendState | "none" | null) ?? "none";
  }

  if (cur) return cur; // déjà amis, ou demande déjà partie
  if ((await count(userId, "out")) >= MAX_PENDING_OUT) return "full";
  if ((await count(other, "in")) >= MAX_PENDING_IN) return "full";
  if ((await count(userId, "friend")) >= MAX_FRIENDS) return "full";
  /* Anti-spam : 30 demandes par heure, et 3 par jour vers la MÊME personne
     (refuser supprime la paire ; sans ça, on pouvait redemander en boucle). */
  const [perHour, perPair] = await Promise.all([
    checkThrottle(`friend-req:${userId}`, 30, 3600_000),
    checkThrottle(`friend-pair:${userId}:${other}`, 3, 86400_000),
  ]);
  if (!perHour.ok || !perPair.ok) return "throttled";
  /* Bloqué : mêmes contrôles, même réponse, mais seule MA ligne est écrite. */
  const ins = await client.batch(
    [
      {
        sql: `INSERT OR IGNORE INTO friends (user_id, friend_id, state, created_at, updated_at) VALUES (?, ?, 'out', ?, ?)`,
        args: [userId, other, now, now],
      },
      ...(blockedMe
        ? []
        : [
            {
              sql: `INSERT OR IGNORE INTO friends (user_id, friend_id, state, created_at, updated_at) VALUES (?, ?, 'in', ?, ?)`,
              args: [other, userId, now, now],
            },
          ]),
    ],
    "write",
  );
  /* L'autre a demandé au même instant : sa demande est passée la première. */
  if (!ins[0].rowsAffected) return ((await relation(userId, tag)) as FriendState | "none" | null) ?? "none";
  if (!blockedMe) previens(other, userId, "demande", now);
  return "out";
}

/**
 * Par début de nom : le pseudo AniScroll OU le nom AniList (03/11/2026 : un
 * compte AniList seul n'a souvent pas de pseudo, et « Lxcyd » restait
 * introuvable). Deux PLAGES, chacune sur son index — `idx_users_username` et
 * `idx_users_anilist_lower`, sur `lower(anilist_name)` : l'expression doit être
 * écrite exactement ainsi pour que SQLite prenne l'index.
 */
async function byName(client: NonNullable<Awaited<ReturnType<typeof db>>>, low: string): Promise<Row[]> {
  const hi = low + "\uffff";
  const [a, b] = await Promise.all([
    client.execute({
      sql: `SELECT ${CARD_COLS}, 0 AS updated_at FROM users u
            WHERE u.username_lower >= ? AND u.username_lower < ? AND u.status = 'active'
            LIMIT 8`,
      args: [low, hi],
    }),
    client.execute({
      sql: `SELECT ${CARD_COLS}, 0 AS updated_at FROM users u
            WHERE lower(u.anilist_name) >= ? AND lower(u.anilist_name) < ? AND u.status = 'active'
            LIMIT 8`,
      args: [low, hi],
    }),
  ]);
  const seen = new Set<string>();
  const out: Row[] = [];
  /* L'égalité exacte d'abord, puis l'ordre alphabétique. */
  for (const r of [...a.rows, ...b.rows]) {
    const id = String(r.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(r);
  }
  const nameOf = (r: Row) => String(r.anilist_name || r.username || "").toLowerCase();
  out.sort((x, y) => Number(nameOf(y) === low) - Number(nameOf(x) === low) || nameOf(x).localeCompare(nameOf(y)));
  return out.slice(0, 8);
}

/**
 * Chercher quelqu'un à ajouter : par tag (« #7F3A2C », ou « Pseudo#7F3A2C »),
 * sinon par début de pseudo ou de nom AniList (`byName`) : des plages sur
 * index, jamais un LIKE, qui lirait toute la table.
 */
export async function searchUsers(
  userId: string,
  q: string,
): Promise<(FriendCard & { state: FriendState | "blocked" | "none" })[]> {
  const client = await db();
  if (!client) return [];
  const text = q.trim();
  if (text.length < 2) return [];
  const hashTag = /#([0-9A-Za-z]{6})$/.exec(text);
  /* « 7F3A2C » seul peut être un tag OU un début de nom (« facade ») : les deux. */
  const bareTag = hashTag ? null : /^([0-9A-Za-z]{6})$/.exec(text);
  const tag = (hashTag || bareTag)?.[1].toUpperCase();
  const [byTag, named] = await Promise.all([
    tag
      ? client
          .execute({
            sql: `SELECT ${CARD_COLS}, 0 AS updated_at FROM users u WHERE u.tag = ? AND u.status = 'active'`,
            args: [tag],
          })
          .then((r) => r.rows)
      : ([] as Row[]),
    hashTag ? ([] as Row[]) : byName(client, text.toLowerCase()),
  ]);
  const seenIds = new Set<string>();
  const rows = [...byTag, ...named].filter((r) => {
    const id = String(r.id);
    if (seenIds.has(id)) return false;
    seenIds.add(id);
    return true;
  });
  const others = rows.filter((r) => String(r.id) !== userId);
  if (!others.length) return [];
  const ids = others.map((r) => String(r.id));
  const marks = ids.map(() => "?").join(",");
  const states = await client.execute({
    sql: `SELECT friend_id, state FROM friends WHERE user_id = ? AND friend_id IN (${marks})
          UNION ALL SELECT blocked_id, 'blocked' FROM friend_blocks WHERE user_id = ? AND blocked_id IN (${marks})`,
    args: [userId, ...ids, userId, ...ids],
  });
  const stateOf = new Map(states.rows.map((r) => [String(r.friend_id), r.state as FriendState | "blocked"]));
  const l = await cartes(others, (r) => stateOf.get(String(r.id)) === "friend");
  return others.map((r, i) => ({ ...l[i], state: stateOf.get(String(r.id)) ?? "none" }));
}

/* ── Les goûts ───────────────────────────────────────────────────────────── */

export type Taste = Record<string, number>;

export function cleanTaste(raw: unknown): Taste | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Taste = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{1,7}$/.test(k)) continue;
    const s = Number(v);
    if (!Number.isFinite(s) || s < 0 || s > 100) continue;
    out[k] = Math.round(s * 10) / 10;
    if (++n >= MAX_TASTE_TITLES) break;
  }
  return out;
}

/** Les favoris (ids AniList), rangés à côté des notes sous la clé `f` du même
    payload (04/11/2026, Luc) : `cleanTaste` ne lit que les clés numériques. */
const MAX_FAV = 200;
export function cleanFav(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    const k = String(v);
    /* A-3 (28/11/2026) : l'antislash manquait, tous les favoris étaient jetés. */
    if (/^\d{1,7}$/.test(k) && !out.includes(k)) out.push(k);
    if (out.length >= MAX_FAV) break;
  }
  return out;
}

export async function putTaste(userId: string, taste: Taste, fav: string[] = []): Promise<void> {
  const client = await db();
  if (!client) return;
  await client.execute({
    sql: `INSERT INTO user_data (user_id, kind, payload, rev, updated_at)
          VALUES (?, ?, ?, 1, ?)
          ON CONFLICT(user_id, kind) DO UPDATE
            SET payload = excluded.payload,
                rev = user_data.rev + 1,
                updated_at = excluded.updated_at
          WHERE user_data.payload IS NOT excluded.payload`,
    args: [userId, TASTE_KIND, JSON.stringify(fav.length ? { ...taste, f: fav } : taste), Date.now()],
  });
}

/** Les amis acceptés, chacun avec ses goûts (ceux qui n'en ont pas rangé sont omis). */
export async function friendTastes(userId: string): Promise<(FriendCard & { taste: Taste; fav: string[] })[]> {
  const client = await db();
  if (!client) return [];
  const r = await client.execute({
    sql: `SELECT f.updated_at, ${CARD_COLS}, d.payload
          FROM friends f
          JOIN users u ON u.id = f.friend_id
          JOIN user_data d ON d.user_id = f.friend_id AND d.kind = '${TASTE_KIND}'
          WHERE f.user_id = ? AND f.state = 'friend' AND u.status = 'active'
          LIMIT ?`,
    args: [userId, MAX_FRIENDS],
  });
  const out: (FriendCard & { taste: Taste; fav: string[] })[] = [];
  const l = await cartes(r.rows, () => true);
  for (const [i, row] of r.rows.entries()) {
    try {
      const p = JSON.parse(String(row.payload));
      const taste = cleanTaste(p);
      if (taste) out.push({ ...l[i], taste, fav: cleanFav(p?.f) });
    } catch {
      /* goûts illisibles : cet ami est sauté */
    }
  }
  return out;
}

/* ── Ce que mes amis regardent (accueil) ─────────────────────────────────── */

const RECENTS_JOURS = 30;
const MAX_LUS = 30;
const MAX_REGARDENT = 16;
export type AmiRegarde = Omit<FriendCard, "since"> & Lecture;

/**
 * LES HISTORIQUES DE MES AMIS (29/12/2026).
 *
 * Ce que son profil ne montre pas à un ami n'en sort pas non plus : profil privé (ou réglage
 * illisible), bloc « Vu récemment » et « Reprendre » retirés, paire défaite par un blocage.
 * Les historiques (jusqu'à 1 Mo chacun) ne sont lus qu'après ce tri, pour 16 amis au plus.
 */
async function historiques(userId: string, depuis: number): Promise<{ carte: Omit<FriendCard, "since">; recent: unknown; progress: unknown }[]> {
  const client = await db();
  if (!client) return [];
  const r = await client.execute({
    sql: `SELECT f.updated_at, ${CARD_COLS}, u.profile_layout,
                 CASE WHEN u.profile_layout IS NULL THEN (SELECT json_extract(p.payload, '$."aniscroll:profileLayout"')
                   FROM user_data p WHERE p.user_id = u.id AND p.kind = 'prefs' AND json_valid(p.payload)) END AS disposition
          FROM friends f
          JOIN users u ON u.id = f.friend_id
          JOIN user_data d ON d.user_id = f.friend_id AND d.kind = 'recent'
          WHERE f.user_id = ? AND f.state = 'friend' AND u.status = 'active' AND d.updated_at > ?
          ORDER BY d.updated_at DESC LIMIT ?`,
    args: [userId, depuis, MAX_LUS],
  });
  const montrent = r.rows.filter((x) => montreLectures(parseLayout(String(x.profile_layout ?? x.disposition ?? ""))));
  const vus = await visibilites(montrent);
  const rows = montrent.filter((x) => ["public", "friends"].includes(vus.get(String(x.id)) ?? "private")).slice(0, MAX_REGARDENT);
  if (!rows.length) return [];
  const d = await client.execute({
    sql: `SELECT user_id, kind, payload FROM user_data WHERE user_id IN (${rows.map(() => "?").join(",")}) AND kind IN ('recent', 'progress')`,
    args: rows.map((x) => String(x.id)),
  });
  const de = (id: string, kind: string) => {
    try {
      return JSON.parse(String(d.rows.find((x) => x.user_id === id && x.kind === kind)?.payload));
    } catch {
      return null;
    }
  };
  const l = await cartes(rows, () => true);
  return rows.map((x, i) => {
    const { since: _depuis, ...carte } = l[i];
    return { carte, recent: de(String(x.id), "recent"), progress: de(String(x.id), "progress") };
  });
}

/** Le dernier épisode de chaque ami, et rien d'autre de son historique (accueil). */
export async function amisRegardent(userId: string, maintenant = Date.now()): Promise<AmiRegarde[]> {
  const depuis = maintenant - RECENTS_JOURS * 86_400_000;
  return (await historiques(userId, depuis))
    .flatMap(({ carte, recent, progress }) => {
      const lu = derniereLecture(recent, progress, maintenant);
      return lu && lu.at >= depuis ? [{ ...carte, ...lu }] : [];
    })
    .sort((a, b) => b.at - a.at);
}

/** Où en est chaque ami, anime par anime (fiche d'un anime) : ce que montre « Vu récemment » de son profil. */
export type AmiVu = Omit<FriendCard, "since"> & { vus: Vu[] };
export async function amisOntVu(userId: string, maintenant = Date.now()): Promise<AmiVu[]> {
  return (await historiques(userId, 0)).flatMap(({ carte, recent, progress }) => {
    const vus = lectures(recent, progress, maintenant);
    return vus.length ? [{ ...carte, vus }] : [];
  });
}

/* ── Ce que mes amis aiment (accueil) ───────────────────────────────────── */

/** Un favori, ou une note d'au moins 8 sur 10. */
const NOTE_AIMEE = 8;
/** Une fiche d'anime par id a relire ensuite : le plafond de la page, partage entre les amis. */
const MAX_AIMES = 40;
export type AmiAime = { id: number; par: (Omit<FriendCard, "since"> & { note: number; favori: boolean })[] };

/**
 * LES ANIMES AIMES PAR MES AMIS (30/12/2026, Luc) : favoris, puis meilleures notes, un ami apres l'autre.
 * Tires des gouts que chacun range en ouvrant son profil. Profil prive ou illisible : rien n'en sort.
 */
export async function amisAiment(userId: string): Promise<AmiAime[]> {
  const client = await db();
  if (!client) return [];
  const r = await client.execute({
    sql: `SELECT f.updated_at, ${CARD_COLS}, d.payload
          FROM friends f
          JOIN users u ON u.id = f.friend_id
          JOIN user_data d ON d.user_id = f.friend_id AND d.kind = '${TASTE_KIND}'
          WHERE f.user_id = ? AND f.state = 'friend' AND u.status = 'active'
          ORDER BY d.updated_at DESC LIMIT ?`,
    args: [userId, MAX_REGARDENT],
  });
  const vus = await visibilites(r.rows);
  const rows = r.rows.filter((x) => ["public", "friends"].includes(vus.get(String(x.id)) ?? "private"));
  const l = await cartes(rows, () => true);
  const amis = rows.flatMap((x, i) => {
    try {
      const p = JSON.parse(String(x.payload));
      const notes = cleanTaste(p) ?? {};
      const favoris = cleanFav(p?.f);
      const notees = Object.keys(notes).filter((k) => notes[k] >= NOTE_AIMEE).sort((a, b) => notes[b] - notes[a]);
      const { since: _depuis, ...carte } = l[i];
      return [{ carte, notes, favoris: new Set(favoris), ids: [...new Set([...favoris, ...notees])] }];
    } catch {
      return [];
    }
  });
  const choisis = new Set<string>();
  for (let rang = 0; choisis.size < MAX_AIMES && amis.some((a) => a.ids.length > rang); rang++)
    for (const a of amis) if (a.ids[rang] && choisis.size < MAX_AIMES) choisis.add(a.ids[rang]);
  return [...choisis].map((k) => ({
    id: Number(k),
    par: amis.filter((a) => a.ids.includes(k)).map((a) => ({ ...a.carte, note: a.notes[k] ?? 0, favori: a.favoris.has(k) })),
  }));
}

/* ── Fusions et suppressions de comptes ─────────────────────────────────── */

/** Un compte absorbé par un autre (users.attachOrAbsorbAniList) lui passe ses amis. */
export async function moveFriends(fromId: string, toId: string): Promise<void> {
  const client = await db();
  if (!client) return;
  await client.batch(
    [
      /* Si les deux comptes connaissaient la même personne, l'amitié acceptée
         gagne sur une simple demande (sinon le UPDATE OR IGNORE la perdait). */
      {
        sql: `UPDATE friends SET state = 'friend' WHERE user_id = ? AND friend_id IN
                (SELECT friend_id FROM friends WHERE user_id = ? AND state = 'friend')`,
        args: [toId, fromId],
      },
      {
        sql: `UPDATE friends SET state = 'friend' WHERE friend_id = ? AND user_id IN
                (SELECT user_id FROM friends WHERE friend_id = ? AND state = 'friend')`,
        args: [toId, fromId],
      },
      { sql: `UPDATE OR IGNORE friends SET user_id = ? WHERE user_id = ?`, args: [toId, fromId] },
      { sql: `UPDATE OR IGNORE friends SET friend_id = ? WHERE friend_id = ?`, args: [toId, fromId] },
      { sql: `DELETE FROM friends WHERE user_id = ? OR friend_id = ?`, args: [fromId, fromId] },
      /* Deux comptes qui étaient amis entre eux deviennent un seul. */
      { sql: `DELETE FROM friends WHERE user_id = ? AND friend_id = ?`, args: [toId, toId] },
      /* Les blocages suivent, dans les deux sens (29/11/2026). */
      { sql: `UPDATE OR IGNORE friend_blocks SET user_id = ? WHERE user_id = ?`, args: [toId, fromId] },
      { sql: `UPDATE OR IGNORE friend_blocks SET blocked_id = ? WHERE blocked_id = ?`, args: [toId, fromId] },
      { sql: `DELETE FROM friend_blocks WHERE user_id = ?`, args: [fromId] },
      { sql: `DELETE FROM friend_blocks WHERE blocked_id = ?`, args: [fromId] },
      { sql: `DELETE FROM friend_blocks WHERE user_id = ? AND blocked_id = ?`, args: [toId, toId] },
      /* Une paire héritée de l'ancien compte ne contourne pas un blocage. */
      {
        sql: `DELETE FROM friends WHERE user_id = ? AND friend_id IN
                (SELECT blocked_id FROM friend_blocks WHERE user_id = ?)`,
        args: [toId, toId],
      },
      {
        sql: `DELETE FROM friends WHERE friend_id = ? AND user_id IN
                (SELECT blocked_id FROM friend_blocks WHERE user_id = ?)`,
        args: [toId, toId],
      },
      {
        sql: `DELETE FROM friends WHERE friend_id = ? AND user_id IN
                (SELECT user_id FROM friend_blocks WHERE blocked_id = ?)`,
        args: [toId, toId],
      },
      {
        sql: `DELETE FROM friends WHERE user_id = ? AND state <> 'out' AND friend_id IN
                (SELECT user_id FROM friend_blocks WHERE blocked_id = ?)`,
        args: [toId, toId],
      },
    ],
    "write",
  );
}

export async function dropFriends(userId: string): Promise<void> {
  const client = await db();
  if (!client) return;
  await client.batch(
    [
      { sql: `DELETE FROM friends WHERE user_id = ?`, args: [userId] },
      { sql: `DELETE FROM friends WHERE friend_id = ?`, args: [userId] },
      { sql: `DELETE FROM friend_blocks WHERE user_id = ?`, args: [userId] },
      { sql: `DELETE FROM friend_blocks WHERE blocked_id = ?`, args: [userId] },
    ],
    "write",
  );
}
