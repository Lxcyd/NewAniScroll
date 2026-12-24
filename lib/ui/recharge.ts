import { noteRecharge, trailerJoue } from "@/lib/player/trailerSobre";

/**
 * LE SEUL RECHARGEMENT QUE LE SITE S'AUTORISE DE LUI-MEME (24/12/2026, Luc : « bloque le
 * rechargement de la page »). Il dit pourquoi (/en/lab/trailer l'affiche), et attend qu'une
 * bande-annonce en lecture s'arrete, 30 s au plus. Le retour du reseau ne recharge plus rien
 * (`reloadOnOnline`, next.config.js).
 */
export function recharge(raison: string) {
  const limite = Date.now() + 30_000;
  const va = () => {
    if (trailerJoue() && Date.now() < limite) return void window.setTimeout(va, 500);
    noteRecharge(raison);
    window.location.reload();
  };
  va();
}
