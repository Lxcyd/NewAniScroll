import { waitUntil } from "@/lib/http/waitUntil";
import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth/session";
import { touchLastSeen } from "@/lib/auth/users";
import { checkThrottle, memoryThrottle, refundThrottle } from "@/lib/auth/throttle";
import { rattrapeDemandes } from "@/lib/auth/friends";
import { lisBoite } from "@/lib/db/boite";
import { withoutSeals } from "@/lib/badges/serverClean";
import {
  getAllData,
  isDataKind,
  lisRevisions,
  MAX_PAYLOAD_BYTES,
  putData,
} from "@/lib/auth/userData";

/**
 * The cloud backup itself.
 *
 *   GET  → { data: [{ kind, payload, rev, updatedAt }, …] }
 *         et, avec `?boite=<date>`, `boite` : ce qui a bouge dans les notifications depuis
 *         (lib/notifications/boite.ts) ; null s'il n'y a pas de base, absent si elle tarde.
 *         Avec `?revs=list:12,…` (les revisions que l'appareil a deja), une categorie restee a
 *         cette revision revient sans contenu, marquee `same`.
 *   POST → { entries: { <kind>: payload } } — pushes only the categories the
 *          client actually changed, and answers with the new revisions.
 *
 * Per-category revisions are what let two devices each own the part they
 * touched; the client compares them (lib/list/cloudSync.ts) and only asks the
 * user to arbitrate when the same category moved on both sides.
 */
/* Plusieurs catégories partent dans UNE requête (liste, historique, réglages…) :
   chacune est bornée à MAX_PAYLOAD_BYTES par putData, mais leur somme pouvait
   dépasser le 1 Mo par défaut de Next, et tout l'envoi tombait en 413. */
export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

/** Les notifications ne retardent ni ne font echouer la sauvegarde. */
const boiteOuRien = (id: string, depuis: number) =>
  Promise.race([
    rattrapeDemandes(id)
      .catch((e) => console.error("[demandes]", e?.message))
      .then(() => lisBoite(id, depuis))
      .catch((e) => (console.error("[boite]", e?.message), undefined)),
    new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 2500)),
  ]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireUser(req, res);
  if (!user) return;

  /* D-5 (28/11/2026) : jusqu'à 4 Mo relus et réécrits par POST, sans limite.
     Le client remet en file ce qui a été refusé (cloudSync.pushKinds).
     V2-B-1 (28/11/2026) : le POST est pesé en OCTETS — 1 unité + 1 par 256 Ko
     reçus, 600 unités / 10 min. Un usage réel (poussée débouncée à 5 s, qui ne
     part qu'à la pause pendant la lecture) en reste très loin ; une boucle de
     4 Mo différents plafonne à ~35 envois / 10 min.
     V3-B-6 (29/11/2026) : un envoi identique à la base ne coûte que l'unité de
     base (le poids est rendu après coup), un gros import repris n'est plus
     bloqué par ses doublons. Une requête Turso (throttle.ts, V2-B-3), pas d'Upstash.
     V2-R-8 : le GET (un par chargement de page) n'écrit plus dans Turso ; un
     compteur en mémoire suffit contre une boucle. */
  const throttleKey = `sync:${user.id}`;
  /* Sans en-tête (envoi par morceaux, forgé), la taille du corps lu. */
  const sizeUnits =
    req.method === "POST"
      ? Math.floor((Number(req.headers["content-length"]) || JSON.stringify(req.body ?? null).length) / (256 * 1024))
      : 0;
  const gate =
    req.method === "POST"
      ? await checkThrottle(throttleKey, 600, 10 * 60 * 1000, 1 + sizeUnits)
      : memoryThrottle(`sync:get:${user.id}`, 120, 10 * 60 * 1000);
  if (!gate.ok) {
    res.setHeader("Retry-After", String(Math.ceil(gate.retryAfterMs / 1000)));
    return res.status(429).json({ error: "rate", retryAfterMs: gate.retryAfterMs });
  }

  if (req.method === "GET") {
    waitUntil(touchLastSeen(user.id));
    /* Le sceau des badges reste au serveur (lib/badges/seal.ts). */
    const depuis = Number(req.query.boite);
    const [tout, boite] = await Promise.all([
      getAllData(user.id, lisRevisions(req.query.revs)),
      req.query.boite === undefined || !Number.isFinite(depuis) ? undefined : boiteOuRien(user.id, depuis),
    ]);
    const data = tout.map((d) => (d.kind === "badges" && !d.same ? { ...d, payload: withoutSeals(d.payload) } : d));
    return res.status(200).json({ data, boite });
  }

  if (req.method === "POST") {
    const entries = req.body?.entries;
    if (!entries || typeof entries !== "object") {
      return res.status(400).json({ error: "entries" });
    }

    const revs: Record<string, number> = {};
    const rejected: string[] = [];
    let sameCount = 0;
    let sameBytes = 0;
    for (const [kind, payload] of Object.entries(entries)) {
      if (!isDataKind(kind)) {
        rejected.push(kind);
        continue;
      }
      const rev = await putData(user.id, kind, payload, {
        accountCreatedAt: user.createdAt ?? null,
        anilistName: user.anilistName ?? null,
        onSame: (bytes) => {
          sameCount++;
          sameBytes += bytes;
        },
      });
      // null means the payload blew past MAX_PAYLOAD_BYTES: report it rather
      // than silently dropping a category the user believes is backed up.
      if (rev == null) rejected.push(kind);
      else revs[kind] = rev;
    }
    /* V4-1 (29/11/2026) : le poids n'est rendu que si TOUTES les catégories
       (au moins une) sont identiques à la base, et à hauteur de leurs octets
       seulement (le remplissage autour reste payé). */
    const kinds = Object.keys(entries).length;
    const refund = Math.min(sizeUnits, Math.floor((sameBytes + 1024) / (256 * 1024)));
    if (kinds > 0 && sameCount === kinds && refund > 0) await refundThrottle(throttleKey, refund);

    waitUntil(touchLastSeen(user.id));
    return res.status(200).json({ revs, rejected, maxBytes: MAX_PAYLOAD_BYTES });
  }

  return res.status(405).json({ error: "method" });
}
