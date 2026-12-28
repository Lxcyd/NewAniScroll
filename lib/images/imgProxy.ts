/**
 * wsrv.nl — proxy d'images public et gratuit (open source, weserv/images),
 * servi par le CDN de Cloudflare et mis en cache un an.
 *
 * Pourquoi il est la : notre propre proxy fanart (fanart-proxy.aniscroll.com)
 * convertit en AVIF via les Image Transformations de Cloudflare, limitees a
 * 5 000 variantes uniques par mois sur l'offre gratuite. Une fois le quota
 * mange, chaque nouvelle image repondait 429 et le site retombait sur
 * l'ORIGINAL de fanart.tv : un PNG/JPEG de plusieurs Mo, servi par une seule
 * origine lente. wsrv s'intercale entre les deux — meme image, reencodee en
 * WebP, sans quota — et l'original ne reste que le dernier recours.
 *
 * Pas de redimensionnement d'office : l'image doit rester celle qu'on affichait.
 * `largeur` ne sert qu'aux vignettes (vignetteEpisode). `default=` fait rediriger wsrv vers l'original s'il echoue.
 *
 * PAS LES IMAGES D'ANILIST : wsrv les refuse depuis fin decembre 2026 (« Domain or TLD
 * blocked by policy ») ; chacune attendait ce refus jusqu'a 8 s avant de repartir vers
 * l'original. En direct, leur CDN repond en 0,2 s.
 *
 * Interrupteur : NEXT_PUBLIC_IMG_PROXY=off le coupe partout, sans code.
 * Limite connue : 2 500 images NON cachees par IP de visiteur toutes les
 * 10 min — hors de portee d'une navigation humaine.
 */

const HOST = "https://wsrv.nl/";
const REFUSES = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:anilist\.co|anili\.st)\//i;
const ENABLED = process.env.NEXT_PUBLIC_IMG_PROXY !== "off";

/**
 * L'URL wsrv pour `url`, ou null si le proxy est coupe / l'URL absente.
 *
 * Un PNG (logo, clearart : aplats et transparence) passe en WebP SANS PERTE
 * (05/12/2026, Luc : jamais de perte de qualite). Mesure sur 10 logos
 * fanart.tv : PNG 4 553 Ko, WebP q85 827 Ko, WebP sans perte 2 803 Ko (-38 %
 * sur le PNG). Les photos (JPEG) restent en q85.
 */
export function wsrvUrl(url: string | null | undefined, largeur?: number): string | null {
  if (!ENABLED || !url || REFUSES.test(url)) return null;
  const lossless = /\.png(?:[?#]|$)/i.test(url);
  const p = new URLSearchParams({
    url,
    output: "webp",
    ...(lossless ? { ll: "1" } : { q: "85" }),
    ...(largeur ? { w: String(largeur) } : {}),
    default: url,
  });
  return `${HOST}?${p.toString()}`;
}

/** Si `src` est une URL wsrv, l'URL d'origine qu'elle enveloppe ; sinon null. */
export function unwrapWsrv(src: string | null | undefined): string | null {
  if (!src || !src.startsWith(HOST)) return null;
  try {
    return new URL(src).searchParams.get("url");
  } catch {
    return null;
  }
}
