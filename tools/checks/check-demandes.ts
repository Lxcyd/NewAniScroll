// Usage : npx tsx tools/checks/check-demandes.ts        (bases temporaires sur le disque, aucun reseau)
// Une demande d'ami arrive toujours dans la cloche (lib/auth/friends.ts rattrapeDemandes), meme
// envoyee depuis un site qui n'a pas la base des notifications (la prod, 30/12/2026).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dossier = mkdtempSync(join(tmpdir(), "demandes-"));
process.env.TURSO_USERS_URL = `file:${join(dossier, "u.db")}`;
const NOTIFS = `file:${join(dossier, "n.db")}`;
delete process.env.TURSO_NOTIFS_URL;
delete process.env.TURSO_NOTIFS_TOKEN;
process.env.DATABASE_URL = "postgresql://x:x@127.0.0.1:1/x";
const MIN = 60_000;
const pause = (ms = 150) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { usersDb } = await import("../../lib/db/turso-users");
  const { act, rattrapeDemandes } = await import("../../lib/auth/friends");
  const { lisBoite, retireDeBoite } = await import("../../lib/db/boite");
  const u = (await usersDb())!;
  const tag = (i: number) => (0xa00000 + i).toString(16).toUpperCase();
  for (const [i, nom] of ["moi", "un", "deux", "trois"].entries())
    await u.execute({ sql: "INSERT INTO users (id, tag, username, username_lower, status, created_at, last_seen_at, profile_private) VALUES (?, ?, ?, ?, 'active', 1, 1, ?)", args: [nom, tag(i), nom, nom, JSON.stringify({ k: `u:${nom}`, p: true, f: false, at: Date.now() })] });
  const vieillit = (de: string, ms: number) => u.execute({ sql: "UPDATE friends SET updated_at = ? WHERE user_id = 'moi' AND friend_id = ?", args: [Date.now() - ms, de] });
  /** Ce que la cloche montre. `lisBoite` pose le nom de l'ami. */
  const cloche = async () => (await lisBoite("moi", 0))!.lignes.filter((l) => l.n && !l.retire).map((l) => l.n!.ami?.nom).sort();

  /* La prod : pas de base des notifications. */
  assert.equal(await act("un", tag(0), "request"), "out");
  await rattrapeDemandes("moi"); // sans base : rien, et pas d'erreur
  await pause();

  process.env.TURSO_NOTIFS_URL = NOTIFS;
  assert.deepEqual(await cloche(), [], "le bug : la demande est la, la cloche est vide");
  await rattrapeDemandes("moi");
  assert.deepEqual(await cloche(), ["un"], "rattrapee tout de suite, sans attendre");
  const l = (await lisBoite("moi", 0))!.lignes.find((x) => x.n)!;
  assert.ok(!l.n!.luLe && Math.abs(l.n!.creeLe - Date.now()) < 5000, "non lue, a l'heure de la demande");
  const maj = l.maj;
  await rattrapeDemandes("moi");
  assert.equal((await lisBoite("moi", 0))!.lignes[0].maj, maj, "deja la : rien n'est recrit");
  assert.deepEqual((await lisBoite("moi", maj))!.lignes, [], "et un appareil a jour ne relit rien");

  /* Enlevee a la main : elle ne revient pas. Une NOUVELLE demande, si. */
  await retireDeBoite("moi", l.cle);
  await rattrapeDemandes("moi");
  assert.deepEqual(await cloche(), [], "enlevee : reste enlevee");
  await pause();
  await vieillit("un", 0);
  await rattrapeDemandes("moi", Date.now() + 2 * MIN);
  assert.deepEqual(await cloche(), ["un"], "redemande apres : une nouvelle carte");

  /* Le chemin normal garde sa carte, une seule. */
  assert.equal(await act("deux", tag(0), "request"), "out");
  await pause();
  assert.deepEqual(await cloche(), ["deux", "un"]);
  /* La lecture et `act` en meme temps : une carte, une alerte (`pousse_le` n'est pas efface). */
  const { notifsDb } = await import("../../lib/db/turso-notifs");
  const n = (await notifsDb())!;
  await n.execute("UPDATE boite SET pousse_le = 7");
  await rattrapeDemandes("moi");
  assert.deepEqual((await n.execute("SELECT DISTINCT pousse_le FROM boite WHERE retire_le IS NULL")).rows.map((x) => Number(x.pousse_le)), [7], "pas alertee deux fois");
  assert.deepEqual(await cloche(), ["deux", "un"]);

  /* Acceptee ou annulee depuis la prod : la carte s'en va. */
  await u.execute("DELETE FROM friends WHERE 'un' IN (user_id, friend_id)");
  await u.execute("UPDATE friends SET state = 'friend' WHERE 'deux' IN (user_id, friend_id)");
  await rattrapeDemandes("moi", Date.now() + 2 * MIN);
  assert.deepEqual(await cloche(), [], "plus de demande : plus de carte");

  /* Quelqu'un que j'ai bloque : rien. Un compte desactive non plus. */
  assert.equal(await act("moi", tag(3), "block"), "blocked");
  await act("trois", tag(0), "request");
  await rattrapeDemandes("moi", Date.now() + 5 * MIN);
  assert.deepEqual(await cloche(), [], "bloque : muet");
  console.log("check-demandes : OK (prod sans base, tout de suite, une seule alerte, enlevee, redemandee, acceptee, annulee, bloquee)");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
