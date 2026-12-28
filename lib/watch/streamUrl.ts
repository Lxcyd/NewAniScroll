/* L'adresse a laquelle un flux se lit REELLEMENT.
   Le lecteur, la page de lecture et le prechauffage doivent tomber sur la meme
   chaine, sinon on chauffe le cache d'un chemin que personne ne lit — c'est
   deja arrive : `warmStream` tirait l'URL brute d'un hote qui refuse les
   requetes du navigateur pendant que la lecture passait par le Worker. */

/** Le Worker de proxy video, base resolue. L'env var n'est qu'un remplacement
 *  de build : quand elle manque, le lecteur retombe de toute facon sur cette
 *  adresse-la, donc elle est ecrite ici aussi. */
export const PROXY_BASE =
  (typeof process !== "undefined" &&
    (process as any).env?.NEXT_PUBLIC_PROXY_BASE) ||
  "https://proxy.aniscroll.com";

export function proxied(url: string, referer?: string | null): string {
  if (!url) return url;
  const ref = referer ? `&referer=${encodeURIComponent(referer)}` : "";
  return `${PROXY_BASE}?url=${encodeURIComponent(url)}${ref}`;
}

/** L'adresse de lecture d'un flux : telle quelle s'il est direct, par le
 *  Worker sinon. `null` pour un flux local (playlist blob d'un episode en
 *  plusieurs parties), qui n'existe que dans ce document. */
export function playbackUrl(
  stream: any,
  refererDeSecours?: string | null,
): string | null {
  const url: string | undefined = stream?.url;
  if (!url || stream?.localFile) return null;
  return stream.directUrl
    ? url
    : proxied(url, stream.referer || refererDeSecours);
}

/** Ouvre la connexion vers l'origine d'une adresse, une fois par origine.
 *  Le DNS + TCP + TLS d'un CDN inconnu coute 100 a 300 ms, payes jusqu'ici au
 *  moment ou le flux etait demande. Les preconnect ecrits en dur dans la page
 *  ne peuvent pas couvrir un CDN dont le nom change (vidmoly tourne entre
 *  `prx-am-o-1.vmpx.online`, `prx-1546-ant.vmpx.online`…), celui-ci si. */
const origines = new Set<string>();
export function preconnectOrigin(url: string | null | undefined): void {
  if (!url || typeof document === "undefined") return;
  let origine: string;
  try {
    origine = new URL(url).origin;
  } catch {
    return;
  }
  if (!/^https?:$/.test(new URL(origine).protocol)) return;
  if (origines.has(origine)) return;
  origines.add(origine);
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = origine;
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

/* Les hotes connus de chaque lecteur (banc de lecture, 15/12/2026) : la
   connexion s'ouvre au survol, avant de savoir l'adresse du flux. frembed change
   de domaine, le sien vient de la carte. megaplay : notre Worker, une connexion
   n'est pas un appel facture. */
const HOTES: [string, string][] = [
  ["anizone", "https://seiryuu.vid-cdn.xyz"],
  ["animesama-ansembed", "https://ansembed.net"],
  ["voiranime-vidmoly", "https://voembed.net"],
  ["megaplay", PROXY_BASE],
];
/** Sans argument : tous les lecteurs (survol, on ne sait pas encore lequel). */
export function preconnecteLecteur(lecteur?: string): void {
  if (typeof document === "undefined") return;
  for (const [famille, hote] of HOTES) {
    if (lecteur ? !lecteur.startsWith(famille) : famille === "megaplay") continue;
    if (famille !== "anizone") preconnectOrigin(hote);
    /* Le <video> natif charge SANS CORS : une connexion anonyme serait d'un
       autre lot, Chrome en rouvrirait une. */
    else if (!document.querySelector(`link[rel=preconnect][href="${hote}"]:not([crossorigin])`)) {
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = hote;
      document.head.appendChild(l);
    }
  }
}

/* LES CDN DEJA VUS (15/12/2026, diagnostic C). Le CDN d'ansembed/vidmoly
   (prx-1566-ant-r.vmpx.online…) n'est connu qu'apres l'extraction de l'embed, et
   il parle HTTP/1.1 : ~180 ms de connexion payes a ce moment-la. Mais d'un
   episode a l'autre ce sont souvent LES MEMES hotes : on garde les derniers vus,
   et le survol leur ouvre la connexion d'avance. */
const CLE_CDN = "aniscroll:cdn-vus";
const CDN_GARDES = 4;
export function retiensCdn(url: string | null | undefined): void {
  if (!url || typeof localStorage === "undefined") return;
  try {
    const o = new URL(url).origin;
    const vus: string[] = JSON.parse(localStorage.getItem(CLE_CDN) || "[]");
    if (vus[0] === o) return;
    localStorage.setItem(CLE_CDN, JSON.stringify([o, ...vus.filter((x) => x !== o)].slice(0, CDN_GARDES)));
  } catch {
    /* stockage plein ou interdit : rien de grave */
  }
}
export function preconnecteCdnVus(): void {
  if (typeof localStorage === "undefined") return;
  try {
    for (const o of JSON.parse(localStorage.getItem(CLE_CDN) || "[]")) preconnectOrigin(o);
  } catch {
    /* rien */
  }
}
