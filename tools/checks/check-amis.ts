// Usage : npx tsx tools/checks/check-amis.ts        (base temporaire sur le disque, aucun reseau)
// « Tes amis regardent » (lib/auth/friends.ts amisRegardent) : un profil prive, un bloc retire,
// un blocage, une demande pas encore acceptee : rien n'en sort.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.TURSO_USERS_URL = `file:${join(mkdtempSync(join(tmpdir(), "amis-")), "u.db")}`;
/* Sans copie du reglage, la lecture va dans Postgres : ici elle echoue, donc « prive ». */
process.env.TURSO_FANARTS_DATABASE_URL = `file:${join(mkdtempSync(join(tmpdir(), "images-")), "f.db")}`;
process.env.TURSO_FANARTS_AUTH_TOKEN = "x";
process.env.DATABASE_URL = "postgresql://x:x@127.0.0.1:1/x";

const T = Date.now(), MIN = 60_000, J = 86_400_000;
type Qui = { vue?: [boolean, boolean] | null; disposition?: string | null; prefs?: string; etat?: string; statut?: string; aime?: object; lu?: [number, number, number, number][]; brut?: string; envoi?: number };
const blocs = (...ids: string[]) => JSON.stringify(ids.map((i, y) => ({ i, x: 0, y, w: 2, h: 1 })));

async function main() {
  const { usersDb } = await import("../../lib/db/turso-users");
  const { act, amisRegardent } = await import("../../lib/auth/friends");
  const db = (await usersDb())!;
  let k = 0;
  const cree = async (nom: string, q: Qui = {}) => {
    const id = `c${nom}`, tag = (0xa00000 + ++k).toString(16).toUpperCase();
    const vue = q.vue === undefined ? [false, false] : q.vue;
    await db.execute({
      sql: `INSERT INTO users (id, tag, username, username_lower, status, created_at, last_seen_at, profile_layout, profile_private) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, tag, nom, nom.toLowerCase(), q.statut ?? "active", T, T, q.disposition ?? null, vue && JSON.stringify({ k: `u:${id}`, p: vue[0], f: vue[1], at: T })],
    });
    const lu = q.lu ?? [[1, 3, 60, 700]];
    const recent = Object.fromEntries(lu.map(([a, ep, il]) => [`w${a}`, { watchId: `w${a}`, aniId: a, aniTitle: `A${a}`, episode: ep, provider: "x", createdAt: new Date(T - (il + 15) * MIN).toISOString() }]));
    const prog = Object.fromEntries(lu.map(([a, ep, il, s]) => [`${a}:${ep}`, { time: s, watched: s, duration: 1440, updatedAt: T - il * MIN }]));
    const range = (kind: string, payload: string) => db.execute({ sql: `INSERT INTO user_data (user_id, kind, payload, rev, updated_at) VALUES (?, ?, ?, 1, ?)`, args: [id, kind, payload, T - (q.envoi ?? 0)] });
    await range("recent", q.brut ?? JSON.stringify({ artplayer_settings: JSON.stringify(recent) }));
    await range("progress", JSON.stringify({ "aniscroll:progress": JSON.stringify(prog) }));
    if (q.aime) await range("taste", JSON.stringify(q.aime));
    if (q.prefs) await range("prefs", JSON.stringify({ "aniscroll:profileLayout": q.prefs }));
    if (nom !== "moi" && q.etat !== "rien")
      for (const [a, b, e] of [["cmoi", id, q.etat ?? "friend"], [id, "cmoi", q.etat === "in" ? "out" : q.etat === "out" ? "in" : "friend"]])
        await db.execute({ sql: `INSERT INTO friends (user_id, friend_id, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`, args: [a, b, e, T, T] });
    return tag;
  };
  await cree("moi", { lu: [[99, 1, 5, 700]] });
  await cree("public", { lu: [[1, 3, 60, 700], [2, 8, 2000, 1430]], aime: { 10: 9, 11: 7.5, 12: 8, 13: 0, f: ["13", "14"] } });
  await cree("direct", { lu: [[4, 2, 3, 700]], aime: { 10: 10, 20: 9 } });
  await cree("fini", { lu: [[5, 2, 2, 1430]] });
  await cree("amis-seuls", { vue: [true, true], aime: { 30: 9 } });
  await cree("prive", { vue: [true, false], aime: { 90: 10 } });
  await cree("illisible", { vue: null, aime: { 91: 10 } });
  await cree("bloc-retire", { disposition: blocs("stats", "favourites") });
  await cree("bloc-retire-ancien", { prefs: blocs("stats") });
  await cree("bloc-garde", { disposition: blocs("stats", "recents") });
  await cree("coup-oeil", { lu: [[6, 1, 30, 20]] });
  await cree("vieux", { lu: [[7, 1, (40 * J) / MIN, 700]] });
  await cree("pas-synchro", { envoi: 40 * J });
  await cree("abime", { brut: "{pas du json" });
  await cree("suspendu", { statut: "suspended", aime: { 92: 10 } });
  await cree("demande-recue", { etat: "in", aime: { 93: 10 } });
  await cree("demande-envoyee", { etat: "out" });
  await cree("inconnu", { etat: "rien", aime: { 94: 10 } });
  const bloque = await cree("bloque", { aime: { 95: 10 } });
  const mebloque = await cree("me-bloque");

  const noms = async (qui = "cmoi") => (await amisRegardent(qui, T)).map((x) => x.name).sort();
  assert.deepEqual(await noms(), ["amis-seuls", "bloc-garde", "bloque", "direct", "fini", "me-bloque", "public"]);
  assert.equal(await act("cmoi", bloque, "block"), "blocked");
  assert.ok(mebloque);
  const moi = String((await db.execute("SELECT tag FROM users WHERE id = 'cmoi'")).rows[0].tag);
  assert.equal(await act("cme-bloque", moi, "block"), "blocked");
  const reste = ["amis-seuls", "bloc-garde", "direct", "fini", "public"];
  assert.deepEqual(await noms(), reste, "un blocage, dans un sens ou dans l'autre");
  assert.deepEqual(await noms("cbloque"), []);
  assert.deepEqual(await noms("cinconnu"), []);

  const l = await amisRegardent("cmoi", T);
  assert.deepEqual(l.map((x) => x.name).slice(0, 2), ["fini", "direct"], "le plus recent d'abord");
  assert.deepEqual(l.filter((x) => x.direct).map((x) => x.name), ["direct"], "en direct : ni fini, ni vieux d'une heure");
  const p = l.find((x) => x.name === "public")!;
  assert.deepEqual([p.id, p.ep, p.titre], [1, 3, "A1"]);
  assert.deepEqual(Object.keys(p).sort(), ["at", "avatar", "cover", "direct", "ep", "href", "id", "name", "tag", "titre"], "rien d'autre que la carte et le dernier episode");
  assert.ok(!JSON.stringify(l).includes("cpublic"), "l'identifiant interne ne sort pas");

  /* Ce qu'ils aiment : favoris d'abord, puis 8 et plus ; memes portes fermees. */
  const { amisAiment } = await import("../../lib/auth/friends");
  const aimes = await amisAiment("cmoi");
  assert.deepEqual(aimes.map((x) => x.id).sort((a, b) => a - b), [10, 12, 13, 14, 20, 30], "ni prive, ni bloque, ni inconnu, ni sous 8");
  assert.deepEqual(aimes.find((x) => x.id === 10)!.par.map((x) => [x.name, x.note]).sort(), [["direct", 10], ["public", 9]]);
  assert.deepEqual(aimes.filter((x) => x.par.some((p) => p.favori)).map((x) => x.id), [13, 14]);
  assert.deepEqual(Object.keys(aimes[0].par[0]).sort(), ["avatar", "favori", "href", "name", "note", "tag"]);
  assert.ok(!JSON.stringify(aimes).includes("cpublic"));

  /* La fiche d'un anime : ou en est chacun, memes portes fermees ; un coup d'oeil ne compte pas. */
  const { amisOntVu } = await import("../../lib/auth/friends");
  const vus = await amisOntVu("cmoi", T);
  assert.deepEqual(vus.map((x) => x.name).sort(), [...reste, "pas-synchro", "vieux"].sort(), "sans limite de date, contrairement a l'accueil");
  assert.deepEqual(vus.find((x) => x.name === "public")!.vus.map(([id, ep, , fini]) => [id, ep, fini]), [[1, 3, 0], [2, 8, 1]]);
  assert.ok(!JSON.stringify(vus).includes("cpublic"));

  /* L'image de l'episode regarde : TMDB d'abord, ani.zip sinon, rien d'invente. */
  const { readEpisodeStills, setCachedStills } = await import("../../lib/db/tmdbStillsCache");
  const ligne = (stills: Record<number, string>) => ({ stills, reason: "ok", tvId: null, season: null });
  await setCachedStills(1, ligne({ 3: "tmdb3" }), "tmdb");
  await setCachedStills(1, ligne({ 3: "zip3", 4: "zip4" }), "anizip");
  const im = await readEpisodeStills([{ id: 1, ep: 3 }, { id: 1, ep: 4 }, { id: 1, ep: 9 }, { id: 2, ep: 1 }]);
  assert.deepEqual([...im].sort(), [["1:3", "tmdb3"], ["1:4", "zip4"]]);

  /* Il passe en prive : il disparait au prochain appel. */
  await db.execute({ sql: "UPDATE users SET profile_private = ? WHERE id = 'cpublic'", args: [JSON.stringify({ k: "u:cpublic", p: true, f: false, at: Date.now() })] });
  assert.ok(!(await noms()).includes("public"));
  assert.ok(!JSON.stringify(await amisAiment("cmoi")).includes("public"));

  /* La route : sans compte, rien. */
  const { default: route } = await import("../../pages/api/v2/account/friends");
  let code = 0;
  const res: any = { setHeader() {}, getHeader() {}, status: (c: number) => ((code = c), res), json: (x: any) => x, end() {} };
  await route({ method: "GET", query: { watching: "1" }, headers: {}, cookies: {} } as any, res);
  assert.equal(code, 401);
  console.log("check-amis : OK (public, amis seuls, prive, illisible, blocs retires, bloque, demandes, sans compte)");
  process.exit(0);
}
main().catch((e) => (console.error(e), process.exit(1)));
