/**
 * LA ROUTE /api/v2/source, EXECUTEE ICI (16/12/2026) — sans Vercel.
 *
 * La veille des lecteurs demandait a dev.aniscroll.com si un lecteur sert un
 * episode : une invocation Vercel (Fluid CPU) par sonde. Ce module appelle le
 * MEME code (pages/api/v2/source/index.js) dans le processus courant, avec une
 * requete et une reponse simulees : memes regles, memes correspondances, memes
 * controles du flux que la page — donc les memes verdicts, sans aucun appel au
 * site. Les hotes sont joints comme par le site (en direct ou par le Worker).
 *
 * Sans UPSTASH_* / REDIS_URL dans l'environnement, la route tourne sans cache ni
 * verrou (redis = null) : aucune commande Upstash, et aucune reponse en cache ne
 * peut masquer l'etat reel de l'hote. Turso (TURSO_*) reste lu et ecrit comme
 * sur le site (player_map, as_lien, frembed_ep…).
 *
 *   npx tsx tools/sondes/source-locale.mts <server> <aniId> <ep> [sub|dub]
 */
import { pathToFileURL } from "node:url";

export type Verdict = "ok" | "absent" | null;
export type Reponse = { status: number; body: any; ms: number };

let handler: ((req: any, res: any) => Promise<unknown>) | null = null;
async function route() {
  if (!handler) handler = (await import("../../pages/api/v2/source/index.js")).default as any;
  return handler!;
}

/** Une requete GET a la route, comme le navigateur (X-Warmer : pas de limiteur). */
export async function source(server: string, aniId: number, ep: number, sub = "sub", delaiMs = 45_000): Promise<Reponse> {
  const h = await route();
  const debut = Date.now();
  return new Promise<Reponse>((fini, rate) => {
    let status = 200;
    const res: any = {
      statusCode: 200,
      headersSent: false,
      setHeader: () => res,
      getHeader: () => undefined,
      removeHeader: () => res,
      status(s: number) {
        status = s;
        res.statusCode = s;
        return res;
      },
      json(b: any) {
        res.headersSent = true;
        fini({ status, body: b, ms: Date.now() - debut });
        return res;
      },
      send(b: any) {
        return res.json(b);
      },
      end() {
        res.headersSent = true;
        fini({ status, body: null, ms: Date.now() - debut });
        return res;
      },
    };
    const req = {
      method: "GET",
      url: `/api/v2/source?server=${server}&aniId=${aniId}&episode=${ep}&sub=${sub}`,
      query: { server, aniId: String(aniId), episode: String(ep), sub },
      headers: { "x-warmer": "1", "user-agent": "aniscroll-sondes" },
      socket: { remoteAddress: "127.0.0.1" },
    };
    const t = setTimeout(() => rate(new Error(`delai ${delaiMs} ms depasse`)), delaiMs);
    h(req, res)
      .catch(rate)
      .finally(() => clearTimeout(t));
  });
}

/** Meme lecture que tools/veille-lecteurs/veille.mjs et la page (sourceRequest.ts). */
export function lis(r: Reponse): { verdict: Verdict; detail: string } {
  if (r.status === 204 || r.status === 404) return { verdict: "absent", detail: `http ${r.status}` };
  if (r.status !== 200) return { verdict: null, detail: `http ${r.status}` };
  const b = r.body;
  if (!b) return { verdict: null, detail: "corps vide" };
  if (b.provisoire) return { verdict: null, detail: "provisoire" };
  if (b.absent) return { verdict: "absent", detail: b.hard ? "absent (prouve)" : "absent" };
  if (b.error) return { verdict: null, detail: `erreur : ${String(b.error).slice(0, 80)}` };
  return { verdict: "ok", detail: b.streams?.length ? "flux" : b.clientExtract ? "embed" : b.iframe ? "iframe" : "ok" };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const [server, ani, ep, sub = "sub"] = process.argv.slice(2);
  const r = await source(server, Number(ani), Number(ep), sub);
  console.log(JSON.stringify({ ...lis(r), status: r.status, ms: r.ms }), JSON.stringify(r.body).slice(0, 300));
  process.exit(0);
}
