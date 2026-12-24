/**
 * Redessine les images du bouton « Envoyer un essai » (public/notifs/essai-*.jpg).
 *   npx tsx tools/notifs/dessine.ts [dossier]   → PNG, a compresser en JPEG qualite 84
 */
import fs from "node:fs";
import { carteEnPng } from "../../lib/notifications/image";
import { ESSAI } from "../../lib/notifications/essai";
import { exemples } from "../../lib/notifications/exemples";

const ou = process.argv[2] ?? ".";
(async () => {
  for (const l of ["fr", "en"] as const) fs.writeFileSync(`${ou}/essai-${l}.png`, await carteEnPng(ESSAI, l, "english"));
  if (process.argv[3]) for (const n of exemples(Date.now()).slice(1, 5)) fs.writeFileSync(`${ou}/ex-${n.genre}-${n.n ?? 0}.png`, await carteEnPng(n, "fr", "english"));
})();
