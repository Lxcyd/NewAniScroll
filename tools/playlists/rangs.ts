/**
 * LES CLASSEMENTS DES PLAYLISTS, CALCULES LA NUIT (01/01/2027, Luc) : Tendances, Mieux notes, Nouveautes et la suite de
 * « Pour toi », pour que changer d'ordre ne demande plus rien a AniList.
 *     npx tsx tools/playlists/rangs.ts [--cles=action,ghibli] [--max-minutes=100] [--sec]
 * Lance par .github/workflows/refresh-cache.yml. Les plus vieux d'abord : un passage coupe reprend ou il en etait.
 * La regle des classements est celle du site (lib/playlists/suite.ts), pas une copie. `--sec` : n'ecrit rien.
 * AniList compte chaque etiquette : 20 demandes par minute au plus, environ 50 min en tout. Turso : ~370 lignes lues, autant ecrites.
 */
import { createClient } from "@libsql/client";
import { PLAYLISTS } from "../../lib/playlists";
import { contenu } from "../../lib/playlists/contenu";
import { aUneSuite, depart, remplis, type TriAnilist } from "../../lib/playlists/suite";
import { loadEnv } from "../turso/lib.mjs";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const cles = arg("cles")?.split(",");
const fin = Date.now() + Number(arg("max-minutes") ?? 100) * 60_000;
const sec = process.argv.includes("--sec");
const dors = (ms: number) => new Promise((r) => setTimeout(r, ms));
loadEnv();

/* Le rythme, pose sur `fetch` : chaque etiquette est une demande (`a0:`, `a1:`…), une toutes les 3 s. */
const reseau = globalThis.fetch;
let libre = 0, demandes = 0;
const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN, fetch: reseau });
globalThis.fetch = (async (url: any, init: any) => {
  const cout = String(init?.body).match(/\ba\d+:/g)?.length || 1;
  for (let essai = 0; ; essai++) {
    await dors(libre - Date.now());
    libre = Date.now() + cout * 3_000;
    demandes += cout;
    const r = await reseau(url, { ...init, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (r?.ok) return r;
    if (essai === 4) throw new Error(`AniList : ${r?.status ?? "muet"}`);
    libre = Date.now() + (Number(r?.headers.get("retry-after")) || 20 * (essai + 1)) * 1000;
  }
}) as typeof fetch;

const SUJET = 72;
async function tout() {
  await db.execute("CREATE TABLE IF NOT EXISTS playlist_rangs (cle TEXT NOT NULL, tri TEXT NOT NULL, maj INTEGER NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (cle, tri))");
  const avant = new Map((await db.execute("SELECT cle, tri, maj, n FROM playlist_rangs")).rows.map((r) => [`${r.cle} ${r.tri}`, { maj: Number(r.maj), n: Number(r.n) }]));
  const file = PLAYLISTS.filter((p) => aUneSuite(p) && (!cles || cles.includes(p.cle)))
    .flatMap((p) => (["tendances", "note", "recents", "toi"] as TriAnilist[]).map((tri) => ({ cle: p.cle, tri, vieux: avant.get(`${p.cle} ${tri}`) })))
    .sort((a, b) => (a.vieux?.maj ?? 0) - (b.vieux?.maj ?? 0));

  let faits = 0, octets = 0, rates = 0;
  for (const { cle, tri, vieux } of file) {
    if (Date.now() > fin) break;
    try {
      const montres = new Set(tri === "toi" ? contenu(cle).map((a) => a.id) : []);
      const c = await remplis(cle, tri, depart(), montres, tri === "toi" ? SUJET - montres.size : SUJET);
      const n = c.reste.length;
      // Une reponse vide ou tronquee n'efface pas un bon classement.
      if ((!n && tri !== "toi") || (vieux && n < vieux.n * 0.6)) throw new Error(`${n} animes, ${vieux?.n ?? 0} avant : garde l'ancien`);
      const data = JSON.stringify(c);
      octets += data.length;
      if (!sec) await db.execute({ sql: "INSERT INTO playlist_rangs (cle, tri, maj, n, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT (cle, tri) DO UPDATE SET maj = excluded.maj, n = excluded.n, data = excluded.data", args: [cle, tri, Date.now(), n, data] });
      faits++;
      console.log(`${cle} ${tri} : ${n} animes, page ${c.page - 1}${c.fini ? ", fini" : ""}, ${Math.round(data.length / 1024)} Ko`);
    } catch (e: any) {
      rates++;
      console.log(`RATE ${cle} ${tri} : ${e.message}`);
    }
  }
  console.log(`${faits} classements sur ${file.length}, ${rates} rates, ${demandes} demandes a AniList, ${Math.round(octets / 1024)} Ko`);
  process.exit(rates > file.length / 10 || !faits ? 1 : 0);
}
void tout();
