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

/**
 * Call Google's public translate endpoint (the one the Translate website's
 * widget uses). Returns the concatenated translated segments, or null on any
 * failure. `client=gtx` + `dt=t` yields a JSON array of [translatedChunk,
 * originalChunk, …] tuples.
 */
async function translateUpstream(
  text: string,
  target: string,
): Promise<string | null> {
  const url =
    "https://translate.googleapis.com/translate_a/single" +
    `?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    const data = await res.json();
    // data[0] is an array of [translated, original, …] segment tuples.
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const out = data[0]
      .map((seg: any) => (Array.isArray(seg) ? seg[0] : ""))
      .join("");
    return out || null;
  } catch {
    return null;
  }
}

/**
 * LE REPLI (08/11/2026) : l'adresse de l'extension Chrome de Google Traduction.
 * `translate.googleapis.com` répond 429 (« Sorry… ») à certaines adresses IP —
 * le serveur local de Luc l'a eu — quand celle-ci passe encore. Réponse :
 * `[["traduction","langue source"]]` (ou `["traduction"]`).
 */
async function translateFallback(text: string, target: string): Promise<string | null> {
  const url =
    "https://clients5.google.com/translate_a/t" +
    `?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(target)}&q=${encodeURIComponent(text)}`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    const data = await res.json();
    const first = Array.isArray(data) ? data[0] : null;
    const out = Array.isArray(first) ? first[0] : first;
    return typeof out === "string" && out ? out : null;
  } catch {
    return null;
  }
}


/** Google (gtx), puis l'adresse de l'extension Chrome en repli. */
export async function translateText(text: string, target: string): Promise<string | null> {
  return (await translateUpstream(text, target)) ?? (await translateFallback(text, target));
}
