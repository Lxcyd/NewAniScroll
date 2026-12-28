/**
 * L'envoi des rappels d'episode (lib/notifications/envoiRappels.ts) contre une base jetable ;
 * AniList et l'envoi sont simules. Lancer : npx tsx tools/checks/check-rappels.ts
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dossier = mkdtempSync(join(tmpdir(), "rappels-"));
process.env.TURSO_NOTIFS_URL = `file:${join(dossier, "n.db")}`;
delete process.env.TURSO_NOTIFS_TOKEN;

(async () => {
  const { notifsDb } = await import("@/lib/db/turso-notifs");
  const { changeRappels } = await import("@/lib/db/rappels");
  const { envoieRappelsDus } = await import("@/lib/notifications/envoiRappels");
  const db = (await notifsDb())!;
  const H = 3_600_000;
  const T = Date.now();
  const [pc, tel] = ["a".repeat(32), "b".repeat(32)];
  let n = 0;
  const est = (a: unknown, b: unknown, quoi: string) => (n++, assert.deepEqual(a, b, quoi));
  const compte = async (u: string) => {
    for (const id of [pc, tel]) await db.execute({ sql: "INSERT INTO appareils (id,user_id,nom,adresse,p256dh,auth,origine,sorte,langue,actif,cree_le,vu_le) VALUES (?,?,'x',?,'p','a','','pc','fr',1,?,?)", args: [id.slice(1) + u.at(-1), u, `https://push.example/${u}/${id[0]}`, T, T] });
  };
  const pose = (u: string, id: number, ep: number, sortLe: number) => changeRappels(u, { pose: [{ id, ep, sortLe, titre: { romaji: "Essai" }, affiche: "https://s4.anilist.co/a.jpg" }], pref: "romaji" });
  let envois: { u: number; tag: string }[] = [];
  const passe = async (heures: Record<number, number | null | undefined>, quand: number) => {
    envois = [];
    return envoieRappelsDus({
      maintenant: quand,
      anilist: async (l) => l.map((x) => (heures[x.ani_id] === undefined ? undefined : { sortLe: heures[x.ani_id]!, banniere: null })),
      envoie: (async (cibles: any[], charge: any) => { for (const c of cibles) envois.push({ u: c.id, tag: charge(c).tag }); }) as any,
    });
  };
  const reste = async (u: string) => (await db.execute({ sql: "SELECT ep, sort_le FROM rappels WHERE user_id = ?", args: [u] })).rows.map((r) => [Number(r.ep), Number(r.sort_le)]);
  const boite = async (u: string) => (await db.execute({ sql: "SELECT cle FROM boite WHERE user_id = ?", args: [u] })).rows.map((r) => r.cle);

  await compte("u1");
  await pose("u1", 10, 12, T + H);
  est((await passe({ 10: T + H }, T)).dus, 0, "avant l'heure : rien");
  est((await passe({}, T + H + 1)).muets, 1, "AniList muet");
  est((await reste("u1")).length, 1, "AniList muet : le rappel reste");
  await passe({ 10: T + H }, T + H + 1);
  est(envois.map((e) => e.tag), ["episode:10:12", "episode:10:12"], "a l'heure, dernier episode compris : une par appareil");
  est([await reste("u1"), await boite("u1")], [[], ["episode:10:12"]], "le rappel s'eteint, la carte est dans la cloche");
  est([(await passe({ 10: T + H }, T + 2 * H)).dus, envois.length], [0, 0], "jamais une seconde fois");

  await compte("u2");
  await pose("u2", 11, 3, T + H);
  est((await passe({ 11: T + 200 * H }, T + H + 1)).reportes, 1, "repousse");
  est([await reste("u2"), envois.length], [[[3, T + 200 * H]], 0], "repousse : nouvelle heure, aucune alerte");
  await passe({ 11: T + 200 * H }, T + 200 * H + 1);
  est(envois.length, 2, "puis alerte a la nouvelle heure");

  await compte("u3");
  await pose("u3", 12, 5, T + H);
  est((await passe({ 12: null }, T + H + 1)).sansDate, 1, "plus de date");
  est(await reste("u3"), [[5, T + 7 * H + 1]], "on regarde de nouveau dans 6 h");
  await changeRappels("u3", { ote: [12] });
  est(await reste("u3"), [], "annule");

  await compte("u4");
  const ici = pc.slice(1) + "4";
  await pose("u4", 13, 1, T + H);
  await db.execute({ sql: "UPDATE rappels SET dits = ? WHERE user_id = 'u4'", args: [`${ici} `] });
  await passe({ 13: T + H }, T + H + 1);
  est(envois.map((e) => e.u as any), [tel.slice(1) + "4"], "deja montre sur ce PC : seul le telephone est alerte");

  await compte("u5");
  await pose("u5", 14, 1, T + H);
  await db.execute({ sql: "INSERT INTO boite (user_id,cle,genre,donnees,cree_le,maj,lu_le) VALUES ('u5','episode:14:1','episode','{}',?,?,?)", args: [T, T, T] });
  est([(await passe({ 14: T + H }, T + H + 1)).dejaVus, envois.length], [1, 0], "deja lue dans la cloche : aucune alerte");

  await pose("u5", 15, 1, T - 1);
  est(await reste("u5"), [], "deja sorti : pas de rappel en retard");
  console.log(`check-rappels : OK (${n} cas)`);
})().then(() => rmSync(dossier, { recursive: true }), (e) => { console.error(e); rmSync(dossier, { recursive: true }); process.exit(1); });
