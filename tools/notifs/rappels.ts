/**
 * Un passage des rappels d'episode : lib/notifications/envoiRappels.ts. Lance toutes les 10 min
 * par l'horloger (worker-veille), tache .github/workflows/rappels.yml.
 *   TURSO_NOTIFS_URL=… TURSO_NOTIFS_TOKEN=… NEXT_PUBLIC_VAPID_KEY=… VAPID_PRIVATE_KEY=… npx tsx tools/notifs/rappels.ts
 * Les journaux GitHub sont publics : seulement des nombres.
 */
import { envoieRappelsDus } from "../../lib/notifications/envoiRappels";

envoieRappelsDus().then(
  (b) => {
    console.log(JSON.stringify(b));
    process.exit(0);
  },
  (e) => {
    console.error("rappels :", e?.code ?? e?.name ?? "erreur");
    process.exit(1);
  },
);
