// LA GARDE ANILIST (lib/anilist/garde.ts) : un stop coupe toutes les lectures, une lecture en double ne part qu'une fois.
// npx tsx tools/checks/check-garde-anilist.ts
import assert from "node:assert/strict";
const range = new Map<string, string>();
const g = globalThis as any;
g.localStorage = { getItem: (k: string) => range.get(k) ?? null, setItem: (k: string, v: string) => void range.set(k, v) };
let envoyes = 0;
let prochain: () => Promise<Response> = async () => new Response('{"data":{"ok":1}}', { status: 200 });
g.window = g;
g.fetch = async () => (envoyes++, await new Promise((r) => setTimeout(r, 20)), prochain());
const AL = "https://graphql.anilist.co/";
const lis = (q: string, init: RequestInit = {}) => fetch(AL, { method: "POST", body: JSON.stringify({ query: q }), ...init });
const compte = async (f: () => Promise<unknown>) => { const n = envoyes; await f(); return envoyes - n; };

async function main() {
  const { poseGardeAnilist, pauseAnilist } = await import("../../lib/anilist/garde");
  poseGardeAnilist();
  const jeton = { headers: { Authorization: "Bearer a" } };

  assert.equal(await compte(() => Promise.all([lis("{a}"), lis("{a}"), lis("{a}")])), 1, "en double : une seule demande");
  assert.equal(await compte(() => lis("{a}")), 0, "sans compte : la copie");
  assert.equal(await compte(async () => { await lis("{b}", jeton); await lis("{b}", jeton); }), 2, "avec compte : toujours relu");
  const ac = new AbortController();
  const p = lis("{quitte}", { signal: ac.signal });
  ac.abort();
  await assert.rejects(p);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(await compte(() => lis("{quitte}")), 0, "page quittee : la reponse est gardee");

  prochain = async () => new Response('{"data":null}', { status: 429, headers: { "retry-after": "40" } });
  assert.equal(await compte(() => lis("{c}", jeton)), 1);
  assert.ok(pauseAnilist() > Date.now() + 30_000, "pause de la duree donnee par AniList");
  assert.equal(await compte(async () => { for (const q of ["{d}", "{e}", "{c}"]) assert.equal((await lis(q, jeton)).status, 429); }), 0, "en pause : rien ne part");
  assert.equal((await (await lis("{a}")).json()).data.ok, 1, "en pause : la copie sert encore");
  assert.equal(await compte(() => lis("\n mutation { x }", jeton)), 1, "une ecriture part toujours");
  assert.equal(await compte(() => fetch("https://aniscroll.com/api")), 1, "le reste du site n'est pas touche");
  console.log("check-garde-anilist : OK");
}
main().catch((e) => (console.error(e), process.exit(1)));
