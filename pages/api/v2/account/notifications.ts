import type { NextApiRequest, NextApiResponse } from "next";
import { rattrapeDemandes } from "@/lib/auth/friends";
import { requireUser } from "@/lib/auth/session";
import { checkThrottle, memoryThrottle } from "@/lib/auth/throttle";
import { deposeTout, effaceTests, lisBoite, LOT, rangeBoite } from "@/lib/db/boite";
import { changeRappels } from "@/lib/db/rappels";
import { rangeSuivi, suiviDe } from "@/lib/db/suivi";
import { waitUntil } from "@/lib/http/waitUntil";
import { alerte } from "@/lib/notifications/alerte";
import { essaisDe, imageDe, remplissage } from "@/lib/notifications/essais";
import { FILTRES, type Filtre } from "@/lib/notifications/types";

/**
 * La boite des notifications (lib/notifications/boite.ts). La LECTURE est jointe a la synchro
 * du compte (sync.ts, `?boite=`) : pas d'appel de plus par page.
 *
 *   GET ?boite=<date> → { boite }   ce qui a bouge, seul : l'iPhone au retour dans l'app (arbitre.ts)
 *   POST { lignes: [{ cle, lu, retire, n? }] }   lu, enleve, ou une sortie calculee ici
 *   POST { action: "effaceTests" }
 *   POST { action: "essais", famille, combien, sauf, depuis }   de fausses cartes (Reglages), et leurs alertes → { boite }
 *   POST { action: "remplis", depuis }                    une cloche bien remplie → { boite }
 *   POST { action: "rappels", pose, ote, dits, appareil } « Ajouter un rappel » (lib/db/rappels)
 *   POST { action: "suivi", pref, reglages, liste }        de quoi alerter site ferme (lib/db/suivi) → { garde }
 *
 * Une sortie rangee ici part aussi aux AUTRES appareils (`appareil` = celui-ci, alerte.ts).
 * L'identite vient du cookie : on n'ecrit que dans SA boite.
 */
/** L'envoi ne retarde ni ne fait echouer la reponse. */
const sonne = (p: Promise<unknown>) => waitUntil(p.catch((e) => console.error("[alerte]", e?.message)));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  const lit = req.method === "GET";
  if (!lit && req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!lit && !String(req.headers["content-type"] ?? "").startsWith("application/json")) return res.status(415).json({ error: "json" });
  const moi = await requireUser(req, res);
  if (!moi) return;
  if (!memoryThrottle(`boite:${moi.id}`, 120, 600_000).ok) return res.status(429).json({ error: "rate" });
  if (lit) {
    await rattrapeDemandes(moi.id).catch((e) => console.error("[demandes]", e?.message));
    const boite = await lisBoite(moi.id, Number(req.query.boite) || 0).catch((e) => (console.error("[boite]", e?.message), undefined));
    return boite === undefined ? res.status(500).json({ error: "erreur" }) : res.status(200).json({ boite });
  }
  const { action, lignes } = req.body ?? {};
  if (action === undefined && (!Array.isArray(lignes) || lignes.length > LOT)) return res.status(400).json({ error: "lignes" });
  try {
    if (action === "essais" || action === "remplis") {
      if (!(await checkThrottle(`essais:${moi.id}`, 20, 600_000)).ok) return res.status(429).json({ error: "rate" });
      const { famille, combien, depuis } = req.body;
      const sauf: string[] = Array.isArray(req.body.sauf) ? req.body.sauf.slice(0, 60).map(String) : [];
      const f: Filtre = FILTRES.includes(famille) ? famille : "tout";
      const now = Date.now();
      const essais = action === "essais" ? essaisDe(f, combien === 3 ? 3 : 1, now, sauf) : [];
      await deposeTout(moi.id, action === "remplis" ? remplissage(now) : essais.map((n) => ({ n })));
      sonne(alerte(moi.id, essais.map((n) => n.cle), { force: true, image: (n, c) => imageDe(n, c.langue, c.origine) }));
      /* La relecture s'arrete 2 s avant maintenant : sans recul, elle manquerait ces cartes. */
      const boite = await lisBoite(moi.id, Math.min(Number(depuis) || 0, now - 1));
      return boite ? res.status(200).json({ boite }) : res.status(503).json({ error: "indisponible" });
    }
    if (action === "suivi") {
      const garde = await rangeSuivi(moi.id, req.body);
      return garde === null ? res.status(400).json({ error: "suivi" }) : res.status(200).json({ garde });
    }
    const faire = { effaceTests: () => effaceTests(moi.id), rappels: () => changeRappels(moi.id, req.body) }[action as string] ?? (action === undefined ? () => rangeBoite(moi.id, lignes) : null);
    if (!faire) return res.status(400).json({ error: "action" });
    const ok = await faire();
    const neuves = action === undefined ? lignes.filter((l: any) => typeof l?.cle === "string" && l.n && !l.lu && !l.retire && !l.cle.startsWith("test:")).map((l: any) => l.cle) : [];
    /* Sans resume depose, rien n'est encore en route : la cloche se remplit pour la premiere fois. */
    if (ok && neuves.length) sonne(suiviDe(moi.id).then((s) => s && alerte(moi.id, neuves, { suivi: s, sauf: [String(req.body.appareil ?? "")] })));
    return ok ? res.status(200).json({ ok: true }) : res.status(503).json({ error: "indisponible" });
  } catch (e) {
    console.error("[boite]", (e as Error)?.message);
    return res.status(500).json({ error: "erreur" });
  }
}
