/**
 * LES HÔTES D'IMAGES QU'UN PROFIL PEUT MONTRER À SES VISITEURS (28/11/2026,
 * campagne de sécurisation : S-2, D-3).
 *
 * L'historique (`image`, `cover`), la pochette de la musique et l'image du fond
 * vidéo sont écrits par le navigateur du propriétaire puis chargés chez chaque
 * visiteur : une URL libre est une balise de pistage (l'IP du visiteur part
 * chez un tiers). On ne les charge plus que depuis les hôtes que le site
 * produit lui-même. Une URL refusée n'est PAS effacée du stockage : elle n'est
 * simplement pas affichée, et l'élément retombe sur son visuel par défaut.
 *
 * Aucune dépendance (lu côté navigateur) : la liste des bannières de
 * lib/profile/banner.ts vit ici pour la même raison.
 */
import { isImageUpload } from "../upload/media";

/** Les bannières (lib/profile/banner.ts `isAllowedBannerUrl`). */
export const BANNER_HOSTS = [
  "assets.fanart.tv",
  "fanart-proxy.aniscroll.com",
  "s4.anilist.co",
  "img.anili.st",
  "image.tmdb.org",
  "media.kitsu.io",
  "media.kitsu.app",
  /* Les fonds d'ecran que le studio propose depuis le 13/09/2026. Absents
     d'ici, le PUT rendait 400 et le choix disparaissait au rechargement. */
  "w.wallhaven.cc",
  "th.wallhaven.cc",
];

/** En plus des bannières : ce que les vignettes et les pochettes produisent. */
const IMAGE_HOSTS = new Set([
  ...BANNER_HOSTS,
  /* Vignettes d'épisode : AniList streamingEpisodes (Crunchyroll), ani.zip (TVDB). */
  "img1.ak.crunchyroll.com",
  "imgsrv.crunchyroll.com",
  "static.crunchyroll.com",
  "artworks.thetvdb.com",
  "thetvdb.com",
  "cdn.myanimelist.net",
  /* Bandes-annonces et vidéos YouTube. */
  "i.ytimg.com",
  "img.youtube.com",
  /* Pochettes de musique : Cover Art Archive, AniPlaylist, AnimeThemes. */
  "coverartarchive.org",
  "cdn.aniplaylist.com",
  "a.animethemes.moe",
  /* V2-R-6 (28/11/2026) : vignettes d'épisode des anciennes lignes
     d'historique (cf. pages/api/v2/episode/[id].tsx, v7). */
  "simkl.in",
  /* Les fonds animés (lib/profile/fonds.ts) : leurs affiches servent de
     pochette à la case musique / vidéo. */
  "fonds.aniscroll.com",
]);
/** Familles d'hôtes de fournisseurs (personne d'autre n'y crée de sous-domaine) :
    Deezer, Apple Music.
    V2-S-3/S-4 (28/11/2026) : retirés `.aniscroll.com` (tout chemin du site,
    /api/ compris, chargé avec les cookies du visiteur ; le proxy vidéo du
    Worker), `aniscroll.com`, `.archive.org` (Cover Art Archive y redirige mais
    on range l'adresse coverartarchive.org) et cdn.discordapp.com (les cadres
    passent par isFrameAsset, jamais par ici) : aucun n'est produit pour ces
    champs par le code. */
const IMAGE_SUFFIXES = [".dzcdn.net", ".mzstatic.com"];

/** V2-S-2 (28/11/2026) : les seuls chemins relatifs admis — les fonds en
    développement (`/fonds/…`, lib/profile/fonds.ts) et les fichiers statiques
    de public/. Pas de `..`, pas de requête, une extension d'image. */
const RELATIVE_RE = /^\/(?:fonds|svg|emojis)\/(?:[\w-]+\/)*[\w-]+\.(?:jpe?g|png|webp|gif|avif|svg)$/;

/** V2-R-6 : CloudFront (vignettes HIDIVE… des streamingEpisodes d'AniList)
    n'est jamais chargé en direct — n'importe qui y ouvre une distribution. */
const CLOUDFRONT_RE = /^d[a-z0-9]{8,20}\.cloudfront\.net$/;

const WSRV = "https://wsrv.nl/";
/** Les paramètres que lib/images/imgProxy.ts écrit, et rien d'autre. */
const WSRV_KEYS = new Set(["url", "output", "q", "default"]);

/** Un hôte de la liste, en https, sans identifiants ni port. */
function directOk(u: URL): boolean {
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const h = u.hostname;
  return IMAGE_HOSTS.has(h) || IMAGE_SUFFIXES.some((s) => h.endsWith(s));
}

/** V2-S-4 : wsrv.nl seulement sous la forme que le site génère, et l'image
    qu'il enveloppe passe elle-même le filtre (CloudFront compris). */
function wsrvOk(u: URL): boolean {
  if (u.pathname !== "/") return false;
  /* V3-S-5 : une clé répétée (`url=` ×2) laisserait wsrv choisir l'autre. */
  const keys = [...u.searchParams.keys()];
  if (keys.some((k) => !WSRV_KEYS.has(k)) || new Set(keys).size !== keys.length) return false;
  const inner = u.searchParams.get("url");
  const def = u.searchParams.get("default");
  if (!inner || (def !== null && def !== inner) || /[\s\\]/.test(inner)) return false;
  try {
    const v = new URL(inner);
    return directOk(v) || (v.protocol === "https:" && CLOUDFRONT_RE.test(v.hostname));
  } catch {
    return false;
  }
}

export function isAllowedImageUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url || url.length > 1000) return false;
  /* V2-S-2 (28/11/2026) : `/\hôte`, une tabulation ou un saut de ligne font
     résoudre un chemin « relatif » vers un hôte externe. */
  if (/[\s\\\u0000-\u001f\u007f]/.test(url)) return false;
  /* V3-S-2 (29/11/2026) : guillemets, parenthèses et chevrons fermaient un
     `url("…")` CSS et ouvraient une seconde image chez un tiers. */
  if (/["'()<>]/.test(url)) return false;
  if (url.startsWith("/")) return RELATIVE_RE.test(url);
  /* Les aperçus locaux du studio (fichier pas encore envoyé) : rien ne sort. */
  if (url.startsWith("blob:") || url.startsWith("data:image/")) return true;
  if (isImageUpload(url)) return true;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    if (url.startsWith(WSRV)) return wsrvOk(u);
    return directOk(u);
  } catch {
    return false;
  }
}

/** L'URL si elle est montrable, sinon `null` (le visuel par défaut prend le relais).
    V2-R-6 : une vignette CloudFront passe par wsrv.nl (sans `default` : un
    échec ne renvoie pas le visiteur chez l'hôte d'origine). */
export function safeImage(url: unknown): string | null {
  if (isAllowedImageUrl(url)) return url;
  if (typeof url === "string" && url.length <= 1000 && !/[\s\\\u0000-\u001f\u007f"'()<>]/.test(url)) {
    try {
      const u = new URL(url);
      if (u.protocol === "https:" && !u.username && !u.password && !u.port && CLOUDFRONT_RE.test(u.hostname)) {
        return `${WSRV}?${new URLSearchParams({ url, output: "webp", q: "85" }).toString()}`;
      }
    } catch {}
  }
  return null;
}

/** V2-S-5 (28/11/2026) : la carte de partage (pages/api/og.tsx) ne dessine que
    les images de fiche que la page anime lui passe — AniList et TMDB
    (lib/images/heroBanner.ts), en https absolu. Ni relatif, ni data:, ni proxy. */
const OG_HOSTS = new Set(["s4.anilist.co", "img.anili.st", "image.tmdb.org"]);
export function safeOgImage(url: unknown): string | null {
  if (typeof url !== "string" || !url || url.length > 500 || /[\s\\\u0000-\u001f\u007f]/.test(url)) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && OG_HOSTS.has(u.hostname) ? url : null;
  } catch {
    return null;
  }
}
