/**
 * LE TEXTE DU SYNOPSIS, une seule définition pour le site (Overview, via
 * components/anime/v2/helpers.ts) et le cron (tools/cache/refresh-cache.mjs),
 * qui traduit les synopsis en base (synopsis_tr) : les deux doivent traduire
 * et reconnaître exactement le même texte.
 */

/** @param {string | null | undefined} html @returns {string} */
export function stripHtml(html) {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>(\s*)/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

/* Parse an AniList description into (clean text, attribution).
   AniList stores source attribution as a literal "(Source: Crunchyroll)"
   suffix inside the description HTML, plus often a trailing italicized
   "Note: …" with a streaming caveat. We surface the source separately
   under the synopsis and strip both fragments from the body text. */
/** @param {string | null | undefined} html @returns {{ text: string; source: string | null }} */
export function parseDescription(html) {
  const raw = stripHtml(html);
  if (!raw) return { text: "", source: null };

  // Last "(Source: XXX)" wins — some descriptions have multiple (rare,
  // but happens for merged entries) and the trailing one is the
  // canonical attribution.
  const sourceMatches = Array.from(raw.matchAll(/\(Source:\s*([^)]+)\)/gi));
  const source = sourceMatches.length
    ? sourceMatches[sourceMatches.length - 1][1].trim()
    : null;

  const text = raw
    // Drop every "(Source: …)" occurrence.
    .replace(/\(Source:\s*[^)]+\)/gi, "")
    // Drop the trailing "Note: …" caveat — usually a streaming-schedule
    // disclaimer that doesn't belong in the synopsis body.
    .replace(/\bNote:\s*[^]*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return { text, source };
}

/**
 * Ce qui compte pour dire « le synopsis a changé » : les lettres et chiffres,
 * sans casse ni ponctuation. La page lit la description en HTML et le cron en
 * markdown (`asHtml:false`) : `__gras__` d'un côté, `<b>` de l'autre. Sans
 * cette forme, chacun aurait jugé la traduction de l'autre périmée et l'aurait
 * refaite, à tour de rôle.
 * @param {string} text @returns {string}
 */
export function synopsisKeyText(text) {
  return String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}
