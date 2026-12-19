/**
 * Banc de concordance : sonde megaplay legere (megaplay-leger.mts) contre la
 * route complete (source-locale.mts) sur des episodes deja connus d'ep_hosts.
 * Tout ecart = on ne lance pas le mode local avec la sonde legere.
 *
 *   npx tsx tools/sondes/banc-megaplay.mts [--n=300]
 * (charge .env ; retire REDIS/UPSTASH : la route doit lire l'hote, pas un cache)
 */
const { loadEnv } = await import("../turso/lib.mjs");
loadEnv();
for (const k of Object.keys(process.env)) if (/^(REDIS_|UPSTASH_)/.test(k)) delete process.env[k];
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const N = Number(args.n || 300);
const { createClient } = await import("@libsql/client");
const { source, lis } = await import("./source-locale.mts");
const { megaplayPage } = await import("./megaplay-leger.mts");
const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });

const lignes: any[] = [];
for (const ok of [1, 0]) {
  const r = await db.execute({
    sql: `SELECT e.ani_id, e.ep, e.ok, json_extract(a.data, '$.idMal') mal FROM ep_hosts e JOIN anime a ON a.id = e.ani_id
          WHERE e.server = 'megaplay' AND e.sub = 'sub' AND e.ok = ? AND (e.ani_id * 31 + e.ep) % 53 = 7 LIMIT ?`,
    args: [ok, Math.ceil(N / 2)],
  });
  lignes.push(...r.rows);
}
let i = 0;
const bilan: any = { n: 0, accord: 0, ecarts: [] as any[], legerAmbigu: 0, routeAmbigu: 0, changeDepuisBase: 0 };
await Promise.all(
  Array.from({ length: Number(args.conc || 2) }, async () => {
    while (i < lignes.length) {
      const l = lignes[i++];
      const ani = Number(l.ani_id), ep = Number(l.ep);
      let leger = await megaplayPage(ani, Number(l.mal) || null, ep);
      for (let k = 0; leger.refus && k < 4; k++) {
        await new Promise((r) => setTimeout(r, 15_000));
        leger = await megaplayPage(ani, Number(l.mal) || null, ep);
      }
      const route: any = await source("megaplay", ani, ep, "sub").then(lis, (e) => ({ verdict: null, detail: String(e?.message) }));
      bilan.n++;
      if (leger.verdict === null) bilan.legerAmbigu++;
      if (route.verdict === null) bilan.routeAmbigu++;
      if (route.verdict && (route.verdict === "ok" ? 1 : 0) !== Number(l.ok)) bilan.changeDepuisBase++;
      if (leger.verdict === route.verdict) bilan.accord++;
      else if (leger.verdict !== null && route.verdict !== null) bilan.ecarts.push({ ani, ep, base: Number(l.ok), leger, route });
      else bilan.indecis = (bilan.indecis || 0) + 1;
    }
  }),
);
console.log(JSON.stringify(bilan, null, 1));
process.exit(0);
