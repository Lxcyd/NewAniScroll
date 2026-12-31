/**
 * LES ENTREES PIEGEES (31/12/2026, audit de securite). Chaque route est appelee ici avec ce
 * qu'un inconnu peut envoyer, puis avec une demande normale. Echoue si une faille fermee se rouvre.
 *
 *   npx tsx tools/checks/check-securite.ts
 *
 * Aucun reseau : `fetch` est remplace (Upstash et les hotes compris) et note chaque appel.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
process.env.UPSTASH_REDIS_REST_TOKEN = "x";
process.env.NEXTAUTH_SECRET = "check";
delete process.env.TURSO_DATABASE_URL;

const appels: string[] = [];
globalThis.fetch = (async (u: any, init: any) => {
  const url = String(u?.url ?? u);
  appels.push(`${url} ${String(init?.body ?? "").slice(0, 200)}`);
  if (url.startsWith("https://redis.test")) {
    const corps = JSON.parse(String(init?.body ?? "null"));
    const un = { result: null };
    return new Response(JSON.stringify(Array.isArray(corps?.[0]) ? corps.map(() => un) : un), { status: 200 });
  }
  return new Response("{}", { status: 503 });
}) as any;

type Rep = { status: number; body: any; tetes: Record<string, any> };
let ip = 0;
async function appelle(handler: any, req: any): Promise<Rep> {
  return new Promise((fini, rate) => {
    const rep: Rep = { status: 200, body: null, tetes: {} };
    const res: any = {
      headersSent: false, writableEnded: false,
      setHeader: (k: string, v: any) => ((rep.tetes[k.toLowerCase()] = v), res),
      getHeader: (k: string) => rep.tetes[k.toLowerCase()], removeHeader: () => res, on: () => res,
      status: (s: number) => ((rep.status = s), res),
      json: (b: any) => ((rep.body = b), (res.headersSent = res.writableEnded = true), fini(rep), res),
      send: (b: any) => res.json(b), end: (b?: any) => res.json(b ?? null),
    };
    const r = { method: "GET", query: {}, body: {}, headers: { "x-forwarded-for": req.ip ?? `10.0.0.${++ip}` }, socket: {}, cookies: {}, ...req };
    r.headers = { "x-forwarded-for": req.ip ?? `10.0.0.${++ip}`, ...(req.headers ?? {}) };
    Promise.resolve(handler(r, res)).catch(rate);
  });
}
let n = 0;
const rates: string[] = [];
async function cas(nom: string, f: () => Promise<void> | void) {
  appels.length = 0;
  try {
    await f();
    n++;
  } catch (e: any) {
    rates.push(`${nom} : ${String(e?.message ?? e).split("\n")[0]}`);
  }
}
async function main() {
const muet = console.error, muet2 = console.warn;
console.error = console.warn = () => {};

const source = ((await import("../../pages/api/v2/source/index.js")) as any).default;
const dispo = ((await import("../../pages/api/v2/availability.js")) as any).default;
const translate = ((await import("../../pages/api/v2/translate")) as any).default;
const wallhaven = ((await import("../../pages/api/v2/wallhaven")) as any).default;
const recherche = ((await import("../../pages/api/v2/anilist-search")) as any).default;
const episode = ((await import("../../pages/api/v2/episode/[id]")) as any).default;
const meta = ((await import("../../pages/api/v2/admin/meta/index.js")) as any).default;

/* ── source ── */
for (const [nom, q] of Object.entries({
  "lecteur invente": { server: "nimporte", aniId: "21", episode: "1" },
  "prototype": { server: "__proto__", aniId: "21", episode: "1" },
  "episode enorme": { server: "frembed", aniId: "21", episode: "1e300" },
  "episode a virgule": { server: "frembed", aniId: "21", episode: "1.5" },
  "episode negatif": { server: "frembed", aniId: "21", episode: "-3" },
  "id negatif": { server: "frembed", aniId: "-1", episode: "1" },
}))
  await cas(`source, ${nom}`, async () => {
    const r = await appelle(source, { query: q });
    assert.equal(r.status, 400);
    assert.equal(appels.length, 0, "Redis touche avant le controle");
  });
await cas("source, demande normale lue dans Redis", async () => {
  await appelle(source, { query: { server: "frembed", aniId: "21", episode: "1", sub: "dub" } });
  assert.ok(appels.some((a) => a.includes("frembed")), "la demande normale n'arrive pas au cache");
});
await cas("source, x-warmer ne dispense pas du limiteur", async () => {
  const f = () => appelle(source, { ip: "9.9.9.9", headers: { "x-warmer": "1" }, query: { server: "frembed", aniId: "21", episode: "1" } });
  const r = await Promise.all(Array.from({ length: 70 }, f));
  assert.ok(r.some((x) => x.status === 429));
});

/* ── disponibilite ── */
const poste = (body: any, extra = {}) => appelle(dispo, { method: "POST", body, ...extra });
for (const [nom, b] of Object.entries({
  "id texte": { aniId: "21:x", episode: 1, sub: "sub", absent: ["frembed"] },
  "episode objet": { aniId: 21, episode: { a: 1 }, sub: "sub", absent: ["frembed"] },
  "langue inventee": { aniId: 21, episode: 1, sub: "xx", absent: ["frembed"] },
}))
  await cas(`dispo, ${nom}`, async () => {
    assert.equal((await poste(b)).status, 400);
    assert.equal(appels.length, 0);
  });
await cas("dispo, lecteur inconnu ignore", async () => {
  assert.equal((await poste({ aniId: 21, episode: 1, sub: "sub", servers: ["pirate"] })).status, 204);
  assert.equal(appels.length, 0);
});
await cas("dispo, rafale freinee", async () => {
  const r = [];
  for (let i = 1; i <= 80; i++) r.push((await poste({ aniId: i, episode: 1, sub: "sub", absent: ["frembed"] }, { ip: "8.8.8.8" })).status);
  assert.equal(r[0], 200);
  assert.ok(r.includes(429));
});
await cas("dispo, publication normale gardee", async () => {
  assert.equal((await poste({ aniId: 21, episode: 1, sub: "sub", servers: ["animesama-ansembed-vo"], absent: ["frembed-vo"] })).status, 200);
  assert.ok(appels.some((a) => /avail:/.test(a) && a.includes("animesama-ansembed-vo")));
});

/* ── traduction, fonds, recherche, episodes ── */
await cas("traduction, langue inventee", async () => {
  assert.equal((await appelle(translate, { query: { q: "hello", target: "klingon" } })).status, 400);
  assert.equal(appels.length, 0);
});
await cas("traduction, langue en tableau", async () => {
  assert.equal((await appelle(translate, { method: "POST", body: { text: "hello", target: { a: 1 } } })).status, 400);
});
await cas("traduction normale", async () => {
  assert.equal((await appelle(translate, { query: { q: "hello", target: "fr" } })).status, 200);
});
await cas("fonds, page et id bornes", async () => {
  assert.equal((await appelle(wallhaven, { query: { anime: "1.5" } })).status, 400);
  assert.equal((await appelle(wallhaven, { query: { anime: "21", page: "1e12" } })).body.page, 500);
  assert.equal((await appelle(wallhaven, { query: { anime: "21", page: "2" } })).body.page, 2);
});
await cas("recherche, rafale freinee et sans detail d'erreur", async () => {
  const p = JSON.stringify({ search: "x", page: 1, genres: "piege" });
  const r: Rep[] = [];
  for (let i = 0; i < 125; i++) r.push(await appelle(recherche, { ip: "7.7.7.7", query: { p } }));
  assert.equal(r[0].status, 200);
  assert.equal(r[124].status, 429);
});
await cas("episodes, id invente", async () => {
  assert.equal((await appelle(episode, { query: { id: "undefined" } })).status, 400);
  assert.equal(appels.length, 0);
});
await cas("episodes, `refresh` n'efface plus la copie commune", async () => {
  await appelle(episode, { query: { id: "21", refresh: "true" } });
  assert.ok(!appels.some((a) => /"del"/i.test(a)));
});
await cas("admin/meta en GET", async () => {
  assert.equal((await appelle(meta, { body: undefined })).status, 405);
});

/* ── salons ── */
await cas("salon, contenu relaye borne", async () => {
  const { lectureBornee } = await import("../../lib/watch2gether/lectureBornee");
  assert.deepEqual(
    lectureBornee({ position: 1e99, rate: 900, aniId: "../x", epiNumber: "<b>", server: "pirate", dub: 1, snapshot: { hostId: "moi" }, html: "x".repeat(1e6) }),
    { position: 86400, rate: 4, dub: true },
  );
  const bon = { position: 12.5, aniId: "21", epiNumber: 3, server: "frembed", dub: false };
  assert.deepEqual(lectureBornee(bon), bon);
  assert.deepEqual(lectureBornee(null), {});
});
await cas("salon, la route relaie la version bornee", () => {
  const s = readFileSync(new URL("../../pages/api/v2/watch2gether/event.ts", import.meta.url), "utf8");
  assert.match(s, /const payload = lectureBornee\(brut\)/);
});

/* ── mot de passe ── */
await cas("mot de passe, hash factice", async () => {
  const { HASH_FACTICE, hashPassword, verifyPassword } = (await import("../../lib/auth/password")) as any;
  assert.equal(await verifyPassword("azertyuiop", HASH_FACTICE), false);
  assert.equal(await verifyPassword("azertyuiop", await hashPassword("azertyuiop")), true);
});

/* ── HTML ── */
await cas("synopsis jamais rendu en HTML", () => {
  const s = readFileSync(new URL("../../components/watch/primary/details.tsx", import.meta.url), "utf8");
  assert.ok(!s.includes("dangerouslySetInnerHTML"));
});

console.error = muet;
console.warn = muet2;
if (rates.length) {
  console.error(`check-securite : ${rates.length} rate(s) sur ${n + rates.length}\n  ${rates.join("\n  ")}`);
  process.exit(1);
}
console.log(`check-securite : ${n} cas, tout tient`);
process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
