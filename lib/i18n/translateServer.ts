import crypto from "crypto";

/**
 * Traduction Google côté serveur, partagée par /api/v2/translate et le paquet
 * de fiches (/api/v2/fiche-bundle) : même clé Redis, même texte, donc une
 * traduction faite par l'un sert l'autre.
 */

export const CACHE_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const MAX_CHARS = 5000; // Google's single-request soft limit.

export function translationKey(text: string, target: string): string {
  const h = crypto.createHash("sha1").update(`${target}:${text}`).digest("hex");
  return `tr:${target}:${h}`;
}

export { translateText } from "./googleTranslate.mjs";
