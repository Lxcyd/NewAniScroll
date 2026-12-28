/** ISO 639-2 → 639-1 for the codes frembed actually emits. */
export const FREMBED_LANG_ALIASES = { fra: "fr", fre: "fr", eng: "en", jpn: "ja" };

/**
 * Does this master actually carry the audio the chip stands for?
 *
 * Series are uniform — every one of the 12 sampled on 2026-08-31 answers with a
 * single `Premium` source whose master declares both `fr` and `ja` renditions,
 * which is why both chips could be painted unconditionally. FILMS are not: they
 * come as `Premium` (same dual-audio shape) OR as `Free VF`, a single muxed
 * French track with no rendition list and no subtitles at all (Your Name,
 * measured). Painting the VO chip on one of those hands a viewer who asked for
 * the Japanese original a French dub, silently — the player pins the `ja`
 * rendition, finds none, and plays what's there.
 *
 * So: trust the rendition list when the master publishes one, and fall back to
 * the source label when it doesn't. An unreadable label reads as French —
 * frembed is a French host and its single-track uploads are dubs…
 *
 * …SAUF (19/12/2026, Luc : Ragna Crimson ep. 3 en « VF », son japonais) quand
 * l'unique piste est de langue inconnue et que le fichier porte des sous-titres
 * francais COMPLETS : c'est une VOSTFR mal etiquetee (« Premium » tout court).
 * Releve sur les 26 043 reponses gardees : les 203 vraies VF a piste inconnue
 * s'appellent « Premium VF » et n'ont aucun sous-titre ; seuls les 14 episodes
 * de Ragna Crimson ont cette forme.
 */
export function frembedCarriesAudio(manifest, label, audioLang) {
  const langs = [];
  let pistes = 0;
  let stComplets = false;
  for (const line of manifest.split(/\r?\n/)) {
    if (!/^#EXT-X-MEDIA:/.test(line)) continue;
    // Les pistes audio observees portent "fr"/"ja", les sous-titres "fra"/"eng" :
    // le manifeste melange les deux normes, donc on passe par les memes alias
    // avant de comparer. Un `slice(0,2)` seul ferait de "jpn" un "jp" qui ne
    // vaut aucun `audioLang`, et effacerait le chip VO.
    const raw = (line.match(/LANGUAGE="([^"]*)"/)?.[1] || "").toLowerCase();
    const lang = FREMBED_LANG_ALIASES[raw] || raw.slice(0, 2);
    if (/TYPE=AUDIO/.test(line)) {
      pistes++;
      if (raw && raw !== "und") langs.push(lang);
    } else if (/TYPE=SUBTITLES/.test(line) && lang === "fr" && !/FORCED=YES/.test(line)) {
      stComplets = true;
    }
  }
  if (langs.length) return langs.includes(audioLang);
  const vo =
    /vostfr|\bvo\b|sub/i.test(label) || (pistes === 1 && stComplets && !/\bvf\b/i.test(label));
  return (vo ? "ja" : "fr") === audioLang;
}
