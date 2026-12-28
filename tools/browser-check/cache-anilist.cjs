/**
 * Garde sur le disque les reponses d'AniList du serveur LOCAL. AniList n'accorde
 * que 30 requetes par minute : au-dela, les pages d'un banc arrivent vides ou en
 * 404 et l'on prend la limite pour un defaut.
 *   NODE_OPTIONS="--require ./tools/browser-check/cache-anilist.cjs" npx next start -p 3124
 *   CACHE_ANILIST=<dossier>   (defaut : ~/.cache/aniscroll-anilist)
 */
const { createHash } = require("node:crypto");
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");
const ICI = process.env.CACHE_ANILIST || join(homedir(), ".cache", "aniscroll-anilist");
mkdirSync(ICI, { recursive: true });
let vrai = globalThis.fetch;
let suite = Promise.resolve();
const garde = async (u, o) => {
  const url = String(u?.url || u);
  if (!url.startsWith("https://graphql.anilist.co") || typeof o?.body !== "string") return vrai(u, o);
  // Les bornes de temps changent a chaque seconde : arrondies au jour.
  const cle = createHash("sha1").update(o.body.replace(/\b1[6-9]\d{8}\b/g, (n) => String(Math.floor(n / 86400)))).digest("hex");
  const f = join(ICI, cle + ".json");
  const rend = () => new Response(readFileSync(f), { status: 200, headers: { "content-type": "application/json" } });
  if (existsSync(f)) return rend();
  // Une a la fois, espacees, et on patiente sur un 429 au lieu de rendre du vide.
  const tour = suite.then(async () => {
    if (existsSync(f)) return rend();
    for (let i = 0; ; i++) {
      const r = await vrai(u, { ...o, signal: undefined });
      if (r.status === 429 && i < 3) { await new Promise((k) => setTimeout(k, (Number(r.headers.get("retry-after")) || 30) * 1000)); continue; }
      const t = await r.text();
      if (r.ok) writeFileSync(f, t);
      return new Response(t, { status: r.status, headers: { "content-type": "application/json" } });
    }
  });
  suite = tour.then(() => new Promise((k) => setTimeout(k, 1200)), () => {});
  return tour;
};
// Next remplace fetch au demarrage : on se remet dessous a chaque fois.
Object.defineProperty(globalThis, "fetch", { configurable: true, get: () => garde, set: (f) => { if (f !== garde) vrai = f; } });
