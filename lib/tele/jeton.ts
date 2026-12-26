import { createHmac } from "node:crypto";

/**
 * LES JETONS DE LA TELECOMMANDE DU COMPTE. Le site les signe, le relais les verifie
 * (worker-tele/src/index.js, `lisJeton`) avec la meme cle, TELE_SECRET.
 *   salon.role.finit.signature
 * `salon` ne dit rien du compte, et change quand toutes les sessions sont fermees (mot de passe
 * change) : les anciens jetons ouvrent alors une piece vide.
 */
export const JETON_MS = 24 * 3600_000;
export type Jetons = { tele: string; manette: string; finit: number };

export function jetonsDe(uid: string, version: number, cle = process.env.TELE_SECRET, maintenant = Date.now()): Jetons | null {
  if (!cle || cle.length < 32) return null;
  const signe = (x: string) => createHmac("sha256", cle).update(x).digest("base64url");
  const salon = signe(`salon:${uid}:${version}`);
  const finit = maintenant + JETON_MS;
  const un = (role: "tele" | "manette") => {
    const corps = `${salon}.${role}.${finit}`;
    return `${corps}.${signe(`jeton:${corps}`)}`;
  };
  return { tele: un("tele"), manette: un("manette"), finit };
}
