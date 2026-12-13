/**
 * Traduction Google, en JavaScript simple : partagée par le serveur
 * (lib/i18n/translateServer.ts) et le cron de rafraîchissement
 * (tools/cache/refresh-cache.mjs), qui traduit les synopsis à leur arrivée.
 */

/**
 * Call Google's public translate endpoint (the one the Translate website's
 * widget uses). Returns the concatenated translated segments, or null on any
 * failure. `client=gtx` + `dt=t` yields a JSON array of [translatedChunk,
 * originalChunk, …] tuples.
 */
async function translateUpstream(text, target) {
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
      .map((seg) => (Array.isArray(seg) ? seg[0] : ""))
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
async function translateFallback(text, target) {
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
export async function translateText(text, target) {
  return (await translateUpstream(text, target)) ?? (await translateFallback(text, target));
}
