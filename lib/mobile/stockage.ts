import { cetAppareil } from "@/lib/notifications/push";
import { apresChargement } from "@/lib/ui/afterLoad";

/**
 * CE QUE L'APP GARDE NE DOIT PAS ETRE EFFACE (26/12/2026, Luc). Fermer l'app ne perd rien,
 * mais le telephone peut faire le menage quand la place manque ou apres une longue absence.
 * On lui demande de proteger tout le stockage du site ; il accepte ou non, sans question a
 * l'ecran. App installee seulement : Firefox pose une question pour un simple onglet.
 * La reponse se lit sur /en/lab/mobile.
 */
export function protegeStockage() {
  if (!navigator.storage?.persist || !cetAppareil().app) return;
  void apresChargement()
    .then(() => navigator.storage.persisted())
    .then((oui) => oui || navigator.storage.persist())
    .catch(() => {});
}
