/**
 * UN SALON A DEUX, DE BOUT EN BOUT (31/12/2026) : les vraies routes de watch2gether, un petit Redis
 * en memoire qui repond comme Upstash REST (hachages a plat, base64), un Ably qui note les envois.
 * Aucun reseau. Garde : l'etat du salon se relit, le verrou tient, le contenu relaye est borne.
 *
 *   npx tsx tools/checks/check-salon.ts
 */
import assert from "node:assert/strict";
import Module from "node:module";

const relayes: any[] = [];
class Rest {
  channels = { get: () => ({ publish: async (_n: string, d: any) => void relayes.push(d) }) };
}
const charge = (Module as any)._load;
(Module as any)._load = function (q: string, ...r: any[]) {
  return q === "ably" ? { Rest, default: { Rest }, __esModule: true } : charge.call(this, q, ...r);
};
Object.assign(process.env, { UPSTASH_REDIS_REST_URL: "https://redis.test", UPSTASH_REDIS_REST_TOKEN: "x", NEXTAUTH_SECRET: "check", ABLY_API_KEY: "a.b:c" });

/* ── le Redis ── */
const D = new Map<string, any>();
const de = (k: string, f: () => any) => D.get(k) ?? (D.set(k, f()), D.get(k));
const S = (k: string): Set<string> => de(k, () => new Set());
const H = (k: string): Map<string, string> => de(k, () => new Map());
const L = (k: string): string[] => de(k, () => []);
const inconnues = new Set<string>();
function commande(a: any[]): any {
  const [c, k, ...r] = a.map(String);
  const nx = r.some((x) => /^nx$/i.test(x));
  switch (c.toLowerCase()) {
    case "exists": return D.has(k) ? 1 : 0;
    case "get": return D.get(k) ?? null;
    case "mget": return [k, ...r].map((x) => D.get(x) ?? null);
    case "set": return nx && D.has(k) ? null : (D.set(k, r[0]), "OK");
    case "del": return D.delete(k) ? 1 : 0;
    case "expire": return 1;
    case "hset": for (let i = 0; i < r.length; i += 2) H(k).set(r[i], r[i + 1]); return 1;
    case "hget": return D.get(k)?.get(r[0]) ?? null;
    case "hgetall": return [...(D.get(k) ?? [])].flat();
    case "hdel": return r.filter((x) => H(k).delete(x)).length;
    case "sadd": r.forEach((x) => S(k).add(x)); return 1;
    case "srem": return r.filter((x) => S(k).delete(x)).length;
    case "sismember": return S(k).has(r[0]) ? 1 : 0;
    case "smembers": return [...S(k)];
    case "scard": return S(k).size;
    case "zadd": { const [score, m] = r.slice(-2); if (!nx || !H(k).has(m)) H(k).set(m, score); return 1; }
    case "zrange": return r.some((x) => /withscores/i.test(x)) ? [...H(k)].flat() : [...H(k).keys()];
    case "zrem": return r.filter((x) => H(k).delete(x)).length;
    case "rpush": return L(k).push(...r);
    case "ltrim": return "OK";
    case "lrange": return L(k);
    default: inconnues.add(c); return null;
  }
}
const b64 = (x: any): any => (typeof x === "string" ? (x === "OK" ? x : Buffer.from(x).toString("base64")) : Array.isArray(x) ? x.map(b64) : x);
globalThis.fetch = (async (_u: any, i: any) => {
  const b = JSON.parse(String(i?.body ?? "[]"));
  return new Response(JSON.stringify(Array.isArray(b[0]) ? b.map((x: any) => ({ result: b64(commande(x)) })) : { result: b64(commande(b)) }));
}) as any;

let ip = 0;
const appelle = (h: any, body: any): Promise<{ s: number; d: any }> =>
  new Promise((ok, ko) => {
    let s = 200;
    const res: any = { setHeader: () => res, getHeader: () => undefined, status: (x: number) => ((s = x), res) };
    res.json = res.send = res.end = (d: any) => (ok({ s, d }), res);
    Promise.resolve(h({ method: "POST", query: {}, body, cookies: {}, headers: { "x-forwarded-for": `10.1.0.${++ip}` }, socket: {} }, res)).catch(ko);
  });
const route = async (n: string) => {
  const m: any = await import(`../../pages/api/v2/watch2gether/${n}`);
  return m.default?.default ?? m.default;
};
const souffle = () => new Promise((r) => setTimeout(r, 1100)); // le frein par type d'evenement

/** Ce que la page garde du salon doit dire la meme chose que le serveur. */
async function page() {
  const { apres, positionA } = await import("../../lib/watch2gether/etatSalon");
  const snap: any = { aniId: "21", epiNumber: "3", dub: false, server: "frembed", position: 100, paused: false, rate: 1, hostId: "a", updatedAt: 0 };
  let e = { snap, depuis: 1000, suivi: false };
  assert.equal(positionA(snap, 1000, 61_000), 160);
  assert.equal(positionA({ ...snap, paused: true }, 1000, 61_000), 100);
  assert.equal(positionA({ ...snap, positionKnown: false }, 1000, 61_000), 100);
  assert.equal(positionA(snap, 1000, 1000 + 4 * 3600_000), 100, "un salon oublie avance sans fin");
  assert.equal(positionA(snap, 0, 61_000), 100, "un salon d'avant, sans date");
  e = apres(e, "rate", { rate: 2 }, 11_000);
  assert.deepEqual([e.snap.position, e.snap.rate, positionA(e.snap, e.depuis, 21_000)], [110, 2, 130]);
  e = apres(e, "server", { server: "x" }, 21_000);
  assert.equal(positionA(e.snap, e.depuis, 21_000), 130, "changer de lecteur fait reculer");
  e = apres(e, "pause", { position: 131 }, 22_000);
  assert.deepEqual([e.snap.paused, positionA(e.snap, e.depuis, 99_000), e.suivi], [true, 131, false]);
  e = apres(e, "episode", { aniId: 21, epiNumber: 4, dub: true, position: 0 }, 23_000);
  assert.deepEqual([e.snap.epiNumber, e.snap.dub, e.snap.position, e.snap.paused, e.suivi, snap.epiNumber], ["4", true, 0, true, true, "3"]);
  assert.equal(apres(e, "chat", {}), e);
}

async function main() {
  await page();
  const [creer, entrer, evenement, moderer] = await Promise.all(["create", "join", "event", "moderate"].map(route));
  const ana = { guestId: "invite-aaaa-1111", guestName: "Ana" }, bob = { guestId: "invite-bbbb-2222", guestName: "Bob" }, eve = { guestId: "invite-cccc-3333", guestName: "Eve" };
  const c = await appelle(creer, { ...ana, aniId: "21", epiNumber: "3", dub: false, server: "frembed", position: 12, paused: false });
  assert.equal(c.s, 201);
  const { roomId } = c.d;
  const vu = async () => (await appelle(entrer, { ...bob, roomId })).d;
  let e = await vu();
  assert.deepEqual([e.snapshot.aniId, e.snapshot.epiNumber, e.snapshot.server, e.snapshot.position, e.snapshot.paused], ["21", "3", "frembed", 12, false].map((x) => (x === 12 ? e.snapshot.position : x)), "l'etat du salon ne se relit pas");
  assert.ok(Math.abs(e.snapshot.position - 12) < 1);
  await souffle();
  const apresUneSeconde = (await vu()).snapshot.position;
  assert.ok(apresUneSeconde > 13 && apresUneSeconde < 14, `position figee au dernier geste : ${apresUneSeconde}`);
  assert.deepEqual(e.members.map((m: any) => m.name), ["Ana", "Bob"]);

  const dit = (type: string, payload: any, qui: any = ana) => appelle(evenement, { ...qui, roomId, type, payload });
  const suite: [string, any, any?][] = [
    ["play", { position: 20.5 }],
    ["pause", { position: 33.25 }, bob],
    ["seek", { position: 600 }],
    ["rate", { rate: 1.5, position: 601 }],
    ["server", { server: "voiranime-vidmoly-vo" }],
    ["episode", { aniId: "21", epiNumber: 4, dub: true, server: "frembed", position: 0 }],
  ];
  for (const [type, payload, qui] of suite) {
    assert.equal((await dit(type, payload, qui)).s, 200, type);
    assert.deepEqual(relayes.at(-1).payload, payload, `${type} : relaye autrement qu'envoye`);
  }
  e = await vu();
  assert.deepEqual([e.snapshot.epiNumber, e.snapshot.dub, e.snapshot.server, e.snapshot.rate, e.snapshot.paused], ["4", true, "frembed", 1.5, true]);
  await souffle();
  await dit("play", { position: 1e99, html: "<script>", snapshot: { hostId: "pirate" } });
  assert.deepEqual(relayes.at(-1).payload, { position: 86400 });
  assert.equal((await dit("play", { position: 1 }, eve)).s, 403, "un etranger au salon peut emettre");
  await dit("chat", { text: " salut " }, bob);
  assert.equal(relayes.at(-1).payload.text, "salut");

  const agit = (qui: any, action: string, plus: any = {}) => appelle(moderer, { ...qui, roomId, action, ...plus });
  const idBob = e.members.find((m: any) => m.name === "Bob").userId;
  assert.equal((await agit(bob, "transfer-host", { targetUserId: idBob })).s, 403, "un membre se nomme hote");
  assert.equal((await agit(ana, "transfer-host", { targetUserId: "g:absent" })).s, 404);
  assert.equal((await agit(ana, "set-flags", { flags: { locked: true } })).s, 200);
  assert.equal((await appelle(entrer, { ...eve, roomId })).s, 403, "un salon verrouille laisse entrer");
  assert.equal((await appelle(entrer, { ...bob, roomId })).s, 200, "un membre ne peut plus revenir");
  assert.equal((await agit(ana, "transfer-host", { targetUserId: idBob })).s, 200);
  assert.equal((await vu()).snapshot.hostId, idBob);
  assert.deepEqual([...inconnues], []);
  console.log("check-salon : tout tient");
  process.exit(0);
}
main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
