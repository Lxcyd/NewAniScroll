import type { NextApiRequest, NextApiResponse } from "next";
import { requireSession } from "@/lib/auth/session";
import { notePush } from "@/lib/auth/sessions";
import { checkThrottle, memoryThrottle } from "@/lib/auth/throttle";
import { abonne, appareilsDe, changeAppareil, ciblesDe, idAppareil, renomme } from "@/lib/notifications/appareils";
import { pousseA } from "@/lib/notifications/envoi";
import { depose } from "@/lib/db/boite";
import { essaiSuivant, imageDe } from "@/lib/notifications/essais";
import { chargeDe } from "@/lib/notifications/textes";

/**
 * Les appareils qui recoivent les notifications (docs/NOTIFICATIONS.md).
 *
 *   GET                                     → { appareils }
 *   POST { action: "abonne", sub, … }       → cet appareil recoit, pour CE compte
 *   POST { action: "retire"|"coupe"|"rallume", id }
 *   POST { action: "renomme", id, nom }
 *   POST { action: "essai", id?, sauf? }    → une vraie alerte, rangee aussi dans la cloche
 *
 * L'identite vient du cookie. JSON seulement : un formulaire d'un autre site ne passe pas.
 */
const ID = /^[0-9a-f]{32}$/;

function origine(req: NextApiRequest): string {
  const h = String(req.headers.host ?? "");
  return /^(?:[a-z0-9-]+\.)?aniscroll\.com$/.test(h) ? `https://${h}` : `http://${h}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "method" });
  if (req.method === "POST" && !String(req.headers["content-type"] ?? "").startsWith("application/json"))
    return res.status(415).json({ error: "json" });

  const s = await requireSession(req, res);
  if (!s) return;
  const moi = s.user;
  if (!memoryThrottle(`push:${moi.id}`, 60, 600_000).ok) return res.status(429).json({ error: "rate" });

  try {
    if (req.method === "POST") {
      const b = req.body ?? {};
      if (b.action === "abonne") {
        const r = await abonne(moi.id, b.sub, { nom: b.nom, sorte: b.sorte, langue: b.langue, fuseau: b.fuseau, auto: b.auto === true, ancien: b.ancien, origine: origine(req) });
        if (r === "retire") return res.status(200).json({ retire: true });
        if (r !== "ok") return res.status(r === "indisponible" ? 503 : 400).json({ error: r });
        await notePush(s.sid, moi.id, idAppareil(b.sub.endpoint)).catch(() => {});
        return res.status(200).json({ id: idAppareil(b.sub.endpoint), appareils: await appareilsDe(moi.id) });
      }
      if (b.id !== undefined && !ID.test(String(b.id))) return res.status(400).json({ error: "id" });
      if (b.action === "essai") {
        const t = await checkThrottle(`push-essai:${moi.id}`, 10, 600_000);
        if (!t.ok) return res.status(429).json({ error: "rate" });
        const cibles = await ciblesDe(moi.id, b.id);
        /* Cle neuve a chaque essai : sinon le second remplacerait le premier sans sonner. */
        const sauf: string[] = Array.isArray(b.sauf) ? b.sauf.slice(0, 60).map(String) : [];
        const pousse = Date.now();
        const n = essaiSuivant(pousse, sauf);
        await depose(moi.id, n, { pousse });
        const r = await pousseA(cibles, (c) => ({ ...chargeDe(n, c.langue, { pref: "english", image: imageDe(n, c.langue, c.origine) }), tag: n.cle, force: true }));
        return res.status(200).json({ ...r, notif: n, pousse });
      }
      if (!b.id || !["retire", "coupe", "rallume", "renomme"].includes(b.action)) return res.status(400).json({ error: "action" });
      if (b.action === "renomme") await renomme(moi.id, b.id, b.nom);
      else await changeAppareil(moi.id, b.id, b.action);
    }
    const appareils = await appareilsDe(moi.id);
    if (!appareils) return res.status(503).json({ error: "indisponible" });
    return res.status(200).json({ appareils });
  } catch (e) {
    console.error("[push]", (e as Error)?.message);
    return res.status(503).json({ error: "indisponible" });
  }
}
