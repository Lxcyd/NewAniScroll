/**
 * Un passage des alertes, site ferme : les rappels d'episode (lib/notifications/envoiRappels.ts), puis
 * les nouveautes de chaque liste suivie (envoiSuivis.ts). Lance toutes les 10 min
 * par l'horloger (worker-veille), tache .github/workflows/rappels.yml.
 *   TURSO_NOTIFS_URL=… TURSO_NOTIFS_TOKEN=… NEXT_PUBLIC_VAPID_KEY=… VAPID_PRIVATE_KEY=… npx tsx tools/notifs/rappels.ts
 * Les journaux GitHub sont publics : seulement des nombres.
 */
import { envoieRappelsDus } from "../../lib/notifications/envoiRappels";
import { envoieSuivis } from "../../lib/notifications/envoiSuivis";

(async () => {
  let ko = 0;
  // Une partie en panne n'empeche pas l'autre.
  for (const [nom, f] of [["rappels", envoieRappelsDus], ["suivis", envoieSuivis]] as const)
    try {
      console.log(nom, JSON.stringify(await f()));
    } catch (e: any) {
      ko = 1;
      console.error(nom, ":", e?.code ?? e?.name ?? "erreur");
    }
  process.exit(ko);
})();
