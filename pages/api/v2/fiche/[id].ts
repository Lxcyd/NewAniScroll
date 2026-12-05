import type { NextApiRequest, NextApiResponse } from "next";
import { clientIp, memoryThrottle } from "@/lib/auth/throttle";
import { FICHE_LANGS, apiUri, baseUrlOf, getFicheEntries } from "@/lib/anime/ficheEntries";

/**
 * GET /api/v2/fiche/<id>?lang=fr&v=1.6
 *
 * UNE FICHE PRÉCHARGÉE (04/12/2026, docs/PRECHARGEMENT-PLAN.md) : tout ce que
 * la fiche en pop-up demande à l'ouverture (lib/anime/ficheEntries.ts).
 *
 * Une URL par titre et par langue, la même pour toutes les pages et tous les
 * visiteurs : Cloudflare la garde 24 h (6 h pour un titre en diffusion), et
 * Vercel ne voit qu'un manqué par titre et par durée de vie. `v` n'est pas lu
 * ici : c'est la clé du bord (FICHE_V), changée avec la forme d'une fiche.
 *
 * 200 `{ missing: true, why }` : le titre ne peut pas être servi sans appel
 * externe (copie absente). Gardé 60 s au bord, le temps que `healLater` fasse
 * la copie ; le client passe alors par les données de la page. 200 et non 404
 * (05/12/2026) : un planning plein de titres en diffusion sans copie remplissait
 * la console de lignes rouges pour un cas prévu.
 */
export const config = { maxDuration: 15 };

/** Par IP et par instance : une page en demande ~100 au plus ; au-delà c'est
    une boucle ou un aspirateur, pas une navigation. */
const THROTTLE_MAX = 300;
const THROTTLE_WINDOW_MS = 60_000;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const cpu0 = process.cpuUsage();
  const id = Number(Array.isArray(req.query.id) ? req.query.id[0] : req.query.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "id" });
  const lang = typeof req.query.lang === "string" ? req.query.lang.toLowerCase() : "en";
  if (!FICHE_LANGS.has(lang)) return res.status(400).json({ error: "lang" });

  const gate = memoryThrottle(`fiche:${clientIp(req)}`, THROTTLE_MAX, THROTTLE_WINDOW_MS);
  if (!gate.ok) {
    res.setHeader("Retry-After", String(Math.ceil(gate.retryAfterMs / 1000)));
    res.setHeader("Cache-Control", "no-store");
    return res.status(429).json({ error: "throttled" });
  }

  const r = await getFicheEntries([id], lang, { baseUrl: baseUrlOf(req.headers), api: apiUri() });
  const cpu = process.cpuUsage(cpu0);
  res.setHeader(
    "Server-Timing",
    [...r.marks, `cpu;dur=${Math.round((cpu.user + cpu.system) / 1000)}`].join(", "),
  );
  const entry = r.entries[id];
  if (!entry) {
    res.setHeader("Cache-Control", "public, max-age=30");
    res.setHeader("CDN-Cache-Control", "public, s-maxage=60");
    res.setHeader("x-fiche", `missing why=${r.why[id] ?? "?"}`);
    return res.status(200).json({ missing: true, why: r.why[id] ?? null });
  }
  const ttl = r.ttl[id];
  res.setHeader("Cache-Control", "public, max-age=600");
  res.setHeader("CDN-Cache-Control", `public, s-maxage=${ttl}, stale-while-revalidate=${ttl >= 86400 ? 7 * 86400 : ttl}`);
  res.setHeader("x-fiche", r.hits ? "entry" : "built");
  return res.status(200).json(entry);
}
