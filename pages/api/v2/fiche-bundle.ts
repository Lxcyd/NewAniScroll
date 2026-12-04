import type { NextApiRequest, NextApiResponse } from "next";
import { clientIp, memoryThrottle } from "@/lib/auth/throttle";
import { FICHE_LANGS, TTL_DONE_S, apiUri, baseUrlOf, getFicheEntries, parseIds } from "@/lib/anime/ficheEntries";

/**
 * GET /api/v2/fiche-bundle?ids=1,2,3&lang=fr
 *
 * LE PAQUET DU LAB (/fr/lab/fiche-popup) : jusqu'à 12 fiches préchargées en
 * une requête. Depuis le 04/12/2026 il n'est qu'une enveloppe de
 * lib/anime/ficheEntries.ts, dont la copie est PAR TITRE (`fentry`) : un lot
 * dont la composition change réutilise les fiches déjà bâties. Le site, lui,
 * passe par /api/v2/fiche/<id> (une clé du bord par titre, voir
 * docs/PRECHARGEMENT-PLAN.md) ; ce paquet disparaîtra avec le lab.
 */
export const config = { maxDuration: 20 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const cpu0 = process.cpuUsage();
  const ids = parseIds(req.query.ids);
  if (!ids.length) return res.status(400).json({ error: "ids" });
  const langRaw = typeof req.query.lang === "string" ? req.query.lang.toLowerCase() : "en";
  const lang = FICHE_LANGS.has(langRaw) ? langRaw : "en";
  if (!memoryThrottle(`fiche-bundle:${clientIp(req)}`, 60, 60_000).ok) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(429).json({ error: "throttled" });
  }

  const r = await getFicheEntries(ids, lang, { baseUrl: baseUrlOf(req.headers), api: apiUri() });
  const built = Object.keys(r.entries).length;
  /* Le lot vit comme sa fiche la plus courte ; 10 min s'il en manque. */
  const ttl = r.missing.length ? 600 : Math.min(TTL_DONE_S, ...Object.values(r.ttl));
  res.setHeader("Cache-Control", "public, max-age=600");
  res.setHeader("CDN-Cache-Control", `public, s-maxage=${ttl}, stale-while-revalidate=${ttl}`);
  const cpu = process.cpuUsage(cpu0);
  res.setHeader("Server-Timing", [...r.marks, `cpu;dur=${Math.round((cpu.user + cpu.system) / 1000)}`].join(", "));
  res.setHeader("x-bundle", `built=${built} hits=${r.hits} missing=${r.missing.length}`);
  return res.status(200).json({ entries: r.entries, missing: r.missing, why: r.why });
}
