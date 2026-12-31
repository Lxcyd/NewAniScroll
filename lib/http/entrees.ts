import SERVERS from "@/lib/servers";

/** Controles d'entree des routes publiques, a faire AVANT Redis ou la base. */

/** Un entier (nombre ou chiffres en texte) entre deux bornes comprises. */
export function entierEntre(v: unknown, min: number, max: number): boolean {
  if (typeof v !== "number" && !(typeof v === "string" && /^\d{1,12}$/.test(v))) return false;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max;
}

const LECTEURS = new Set<string>(SERVERS.map((s: { id: string }) => s.id));
/** Un lecteur que le site affiche (lib/servers.js, derive de lib/lecteurs.json). */
export const lecteurConnu = (id: unknown): id is string => typeof id === "string" && LECTEURS.has(id);
