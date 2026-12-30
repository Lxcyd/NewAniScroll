import type { Row } from "@libsql/client";
import { usersDb } from "./turso-users";
import { notifsDb } from "./turso-notifs";
import { pickAvatar } from "@/lib/auth/avatar";
import { profileHref } from "@/lib/profile/href";
import { normalizeDressing, type Dressing } from "@/lib/profile/dressing";
import { lirePrive, visibilityOf } from "@/lib/profile/visibility";
import { isVideoUpload } from "@/lib/upload/media";
import { GENRES, familleDe, type Ami, type Notif, type Oeuvre } from "@/lib/notifications/types";
import type { Recu } from "@/lib/notifications/boite";

/**
 * La boite des notifications, cote serveur (client : lib/notifications/boite.ts). Chaque
 * ecriture date la ligne (`maj`) ; un appareil ne relit que ce qui a bouge depuis sa derniere
 * lecture : le plus souvent, aucune ligne.
 *
 * Aucun nom ici : un ami est range par son identifiant interne, son nom est relu dans la base
 * des comptes au moment de montrer la carte.
 */
export const LOT = 60;
const JOUR = 86_400_000;
const GARDE_MS = 60 * JOUR;
const GARDE_MAX = 200;
const CLE = /^[a-z][a-z-]*:[\w:.-]{1,80}$/;

const texte = (s: unknown, max: number) => (typeof s === "string" && s ? s.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max) : null);
const entier = (x: unknown, max = 100_000) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max ? (x as number) : undefined);
const image = (u: unknown) => (typeof u === "string" && u.length <= 500 && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null);
function oeuvre(o: any): Oeuvre | undefined {
  const id = entier(o?.id, 10_000_000);
  if (!id) return undefined;
  return { id, titre: { english: texte(o.titre?.english, 200), romaji: texte(o.titre?.romaji, 200) }, affiche: image(o.affiche), banniere: image(o.banniere) };
}
/** Ce qu'un navigateur a le droit de ranger, dans SA boite : ses sorties, jamais un ami ni un lien. */
function propre(n: any): Notif | null {
  if (!n || typeof n.genre !== "string" || !Object.hasOwn(GENRES, n.genre)) return null;
  const genre = n.genre as Notif["genre"];
  const o = oeuvre(n.oeuvre);
  if (!o || ["ami", "accueil"].includes(familleDe(genre))) return null;
  const avant = oeuvre(n.avant);
  return { cle: "", genre, creeLe: 0, oeuvre: o, ep: entier(n.ep), n: entier(n.n), ...(n.rappel === true ? { rappel: true } : {}), ...(avant ? { avant: { id: avant.id, titre: avant.titre } } : {}) };
}
const moment = (x: unknown, now: number) => (typeof x === "number" && x > now - GARDE_MS ? Math.min(Math.floor(x), now) : null);

export async function lisBoite(userId: string, depuis: number): Promise<Recu | null> {
  const db = await notifsDb();
  if (!db) return null;
  /* Deux secondes de recouvrement : une ecriture en vol pendant la lecture serait perdue. */
  const jusque = Date.now() - 2000;
  const r = await db.execute({
    sql: "SELECT cle, genre, donnees, cree_le, lu_le, retire_le, pousse_le, maj FROM boite WHERE user_id = ? AND maj > ? LIMIT 400",
    args: [userId, depuis],
  });
  const lignes: Recu["lignes"] = [];
  const amis = new Map<string, Notif[]>();
  for (const x of r.rows) {
    const cle = String(x.cle);
    let n: Notif | null = null;
    if (x.donnees) {
      n = { ...JSON.parse(String(x.donnees)), cle, genre: x.genre, creeLe: Number(x.cree_le), luLe: x.lu_le == null ? null : Number(x.lu_le) } as Notif;
      const id = (n as any).de as string | undefined;
      if (id) amis.set(id, [...(amis.get(id) ?? []), n]);
      delete (n as any).de;
    }
    if (n || depuis > 0) lignes.push({ cle, n, retire: x.retire_le == null ? null : Number(x.retire_le), pousse: x.pousse_le == null ? null : Number(x.pousse_le), maj: Number(x.maj) });
  }
  if (amis.size) await nommeAmis(userId, amis);
  // Un compte supprime depuis : sa carte n'a plus de nom a montrer.
  for (const l of lignes) if (l.n && familleDe(l.n.genre) === "ami" && !l.n.ami) l.n = null;
  return { jusque, lignes };
}

/** Une carte d'essai montre un vrai ami du lecteur : le premier de sa liste. */
export const UN_AMI = "un-ami";
const COLS = "id, tag, username, anilist_name, avatar_url, anilist_avatar_url, profile_banner, profile_private";

/** Le nom des amis d'une alerte qui part (lib/notifications/alerte.ts). */
export async function nomme(userId: string, l: Notif[]) {
  const amis = new Map<string, Notif[]>();
  for (const n of l as (Notif & { de?: string })[]) {
    if (n.de) amis.set(n.de, [...(amis.get(n.de) ?? []), n]);
    delete n.de;
  }
  if (amis.size) await nommeAmis(userId, amis);
}

async function nommeAmis(userId: string, amis: Map<string, Notif[]>) {
  const db = await usersDb();
  if (!db) return;
  const ids = [...amis.keys()].filter((x) => x !== UN_AMI);
  const [u, essai] = await Promise.all([
    ids.length ? db.execute({ sql: `SELECT ${COLS} FROM users WHERE id IN (${ids.map(() => "?").join(",")}) AND status = 'active'`, args: ids }) : null,
    amis.has(UN_AMI)
      ? db.execute({ sql: `SELECT ${COLS} FROM users WHERE status = 'active' AND id = (SELECT friend_id FROM friends WHERE user_id = ? AND state = 'friend' LIMIT 1)`, args: [userId] })
      : null,
  ]);
  const pose = async (a: Row, notifs: Notif[]) => {
    const nom = String(a.anilist_name || a.username || `Guest#${a.tag}`);
    const ami: Ami = { nom, tag: String(a.tag), avatar: pickAvatar({ avatarUrl: a.avatar_url, anilistAvatarUrl: a.anilist_avatar_url }), ...(await parure(a)) };
    for (const n of notifs) {
      n.ami = ami;
      n.lien = profileHref({ name: nom, tag: a.tag });
    }
  };
  await Promise.all([
    ...(u?.rows ?? []).map((a) => pose(a, amis.get(String(a.id)) ?? [])),
    ...(essai?.rows ?? []).map((a) => pose(a, amis.get(UN_AMI)!)),
  ]);
}

/** Le fond, le cadre et l'avatar choisis pour le profil. Rien d'un profil qui n'est pas public,
    ni si on ne peut pas le savoir a temps. */
async function parure(a: Row): Promise<Partial<Ami>> {
  try {
    const qui = { id: String(a.id), username: a.username == null ? null : String(a.username), anilistName: a.anilist_name == null ? null : String(a.anilist_name) };
    const { legacyKeyOf, readLegacySetting } = await import("@/lib/auth/legacyProfile");
    // La copie rangee sur le compte (15 min), sinon la base des profils, parfois lente a s'eveiller.
    const copie = lirePrive(a.profile_private == null ? null : String(a.profile_private), legacyKeyOf(qui));
    const ouvert = copie
      ? !copie.private
      : await Promise.race([
          readLegacySetting(qui).then((x) => visibilityOf(x?.setting as any) === "public"),
          new Promise<boolean>((ok) => setTimeout(() => ok(false), 4000)),
        ]);
    if (!ouvert) return {};
    const d = normalizeDressing(a.profile_banner);
    return { ...fondDe(d), ...(d?.frame ? { cadre: d.frame } : {}), ...(d?.avatar && !isVideoUpload(d.avatar) ? { avatar: d.avatar } : {}) };
  } catch {
    return {};
  }
}
/** Une image fixe : celle du fond, la vignette d'une video, sinon la couleur. */
function fondDe(d: Dressing | null): Partial<Ami> {
  if (!d) return {};
  if (d.color) return { teinte: d.color };
  const fond = image(d.url && !/\.(mp4|webm|ogg|mp3)(\?|$)/i.test(d.url) ? d.url : d.videoCover ?? (d.trailerId ? `https://i.ytimg.com/vi/${d.trailerId}/hqdefault.jpg` : null));
  return fond ? { fond } : {};
}

/** `false` : base absente. */
export async function rangeBoite(userId: string, lignes: unknown[]): Promise<boolean> {
  const db = await notifsDb();
  if (!db) return false;
  const now = Date.now();
  let neuves = false;
  const ops = lignes.slice(0, LOT).flatMap((l: any) => {
    if (typeof l?.cle !== "string" || !CLE.test(l.cle)) return [];
    const lu = moment(l.lu, now);
    const retire = moment(l.retire, now);
    const n = l.n && !l.cle.startsWith("test:") ? propre(l.n) : null;
    if (!n) return [{ sql: "UPDATE boite SET lu_le = COALESCE(lu_le, ?), retire_le = ?, maj = ? WHERE user_id = ? AND cle = ?", args: [lu, retire, now, userId, l.cle] }];
    neuves = true;
    const { cle: _c, genre, creeLe: _d, ...d } = n;
    return [
      {
        sql: `INSERT INTO boite (user_id, cle, genre, ani_id, donnees, cree_le, lu_le, retire_le, maj) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id, cle) DO UPDATE SET donnees = excluded.donnees, lu_le = COALESCE(boite.lu_le, excluded.lu_le),
                retire_le = COALESCE(boite.retire_le, excluded.retire_le), maj = excluded.maj`,
        args: [userId, l.cle, genre, d.oeuvre!.id, JSON.stringify(d), moment(l.n.creeLe, now) ?? now, lu, retire, now],
      },
    ];
  });
  if (!ops.length) return true;
  await db.batch(neuves ? [...ops, ...menage(userId, now)] : ops, "write");
  return true;
}

/** 60 jours et 200 lignes au plus, au moment d'en ajouter. */
const menage = (userId: string, now: number) => [
  { sql: "DELETE FROM boite WHERE user_id = ? AND cree_le < ?", args: [userId, now - GARDE_MS] },
  { sql: "DELETE FROM boite WHERE user_id = ? AND cree_le < (SELECT cree_le FROM boite WHERE user_id = ? ORDER BY cree_le DESC LIMIT 1 OFFSET ?)", args: [userId, userId, GARDE_MAX - 1] },
];

/** Une notification ecrite par le serveur. `de` = l'identifiant interne d'un ami. */
type Depot = { de?: string; retire?: number | null; /** Deja la, meme lue ou enlevee : ne pas y toucher. */ siAbsente?: boolean; /** N'ecrase qu'une carte plus vieille : deux depots du meme fait n'en font qu'un. */ siNouvelle?: boolean; /** L'alerte part tout de suite, sans `alerte()`. */ pousse?: number };
export const depose = (userId: string, n: Notif, o: Depot = {}) => deposeTout(userId, [{ n, ...o }]);
export async function deposeTout(userId: string, l: ({ n: Notif } & Depot)[]): Promise<void> {
  const db = await notifsDb();
  if (!db) return;
  const now = Date.now();
  await db.batch([...l.map((x) => depot(userId, x, now)), ...menage(userId, now)], "write");
}
function depot(userId: string, { n, ...o }: { n: Notif } & Depot, now: number) {
  const { cle, genre, creeLe, luLe, ...d } = n;
  return {
    sql: `INSERT INTO boite (user_id, cle, genre, ani_id, donnees, cree_le, lu_le, retire_le, maj, pousse_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, cle) DO ${o.siAbsente ? "NOTHING" : `UPDATE SET genre = excluded.genre, donnees = excluded.donnees, cree_le = excluded.cree_le,
            lu_le = excluded.lu_le, retire_le = excluded.retire_le, maj = excluded.maj, pousse_le = excluded.pousse_le${o.siNouvelle ? " WHERE boite.cree_le < excluded.cree_le" : ""}`}`,
    args: [userId, cle, genre, d.oeuvre?.id ?? null, JSON.stringify(o.de ? { ...d, de: o.de } : d), creeLe, luLe ?? null, o.retire ?? null, now, o.pousse ?? null],
  };
}

export async function retireDeBoite(userId: string, cle: string): Promise<void> {
  const now = Date.now();
  await (await notifsDb())?.execute({ sql: "UPDATE boite SET retire_le = COALESCE(retire_le, ?), lu_le = COALESCE(lu_le, ?), maj = ? WHERE user_id = ? AND cle = ?", args: [now, now, now, userId, cle] });
}

/** Vides et non supprimees : les autres appareils doivent l'apprendre. Le menage les emporte. */
export async function effaceTests(userId: string): Promise<boolean> {
  const db = await notifsDb();
  if (!db) return false;
  await db.execute({ sql: "UPDATE boite SET donnees = '', maj = ? WHERE user_id = ? AND cle >= 'test:' AND cle < 'test;' AND donnees != ''", args: [Date.now(), userId] });
  return true;
}
