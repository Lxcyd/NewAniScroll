/**
 * Redessine les images des alertes d'essai (public/notifs/essai-<n>-<langue>.jpg), une par
 * modele de lib/notifications/essais.ts (ALERTES).
 *   npx tsx tools/notifs/dessine.ts [dossier]      (il faut ImageMagick)
 */
import { execFileSync } from "node:child_process";
import { ALERTES } from "../../lib/notifications/essais";
import { carteEnPng } from "../../lib/notifications/image";

const ou = process.argv[2] ?? "public/notifs";
(async () => {
  for (const [i, a] of ALERTES.entries())
    for (const l of ["fr", "en"] as const)
      execFileSync("magick", ["png:-", "-strip", "-quality", "82", `${ou}/essai-${i}-${l}.jpg`], { input: await carteEnPng({ ...a, cle: "x", creeLe: 0 }, l, "english") });
})();
