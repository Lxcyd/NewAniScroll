/**
 * LA SIGNATURE DES CARTES DE PARTAGE (V2-A-8, 28/11/2026).
 *
 * pages/api/og.tsx dessine une carte en plusieurs secondes de CPU (Satori +
 * resvg). Ses paramètres étaient libres : chaque variante d'URL était un cache
 * manqué, donc un rendu complet, à volonté. Seule la page anime (rendu serveur)
 * fabrique ces URL : elle les signe, la route renvoie le reste vers une image
 * statique avant tout rendu.
 *
 * V3-S-1 (29/11/2026) : la signature seule ne suffisait pas — réordonner,
 * réencoder ou répéter `sig=` donnait des millions d'URL valides, toutes non
 * cachées. La route n'accepte que la chaîne de requête BRUTE émise ici,
 * octet pour octet : `<paramètres triés>&sig=<hmac>`.
 *
 * HMAC-SHA-256 des paramètres TRIÉS, clé = NEXTAUTH_SECRET (déjà présent sur
 * les deux comptes Vercel, jamais envoyé au navigateur), préfixé « og: » pour
 * qu'une signature ne serve à rien d'autre. 16 caractères hex (64 bits) :
 * court dans l'URL, hors de portée d'une recherche à l'aveugle.
 *
 */

const SIG_LEN = 16;

/** Les paramètres sans `sig`, triés, réécrits : la forme signée. */
function canonical(params: URLSearchParams): string {
  const rows = [...params.entries()].filter(([k]) => k !== "sig");
  rows.sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0));
  /* Vercel réécrit `+` en `%20` avant d'appeler la fonction (constaté le
     29/11/2026 : toute carte au titre à espaces était refusée). La forme émise
     est donc celle qui arrive. Un `+` littéral est déjà `%2B` ici. */
  return new URLSearchParams(rows).toString().replace(/\+/g, "%20");
}

async function hmac(text: string): Promise<string | null> {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`og:${text}`)));
  let hex = "";
  for (const b of mac.subarray(0, SIG_LEN / 2)) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/**
 * L'URL absolue de la carte d'un anime, signée — appelée par le rendu serveur
 * de pages/en/anime/[...id].tsx (le secret ne va jamais au navigateur).
 * Mêmes paramètres qu'avant la signature.
 */
export async function ogCardUrl(baseUrl: string, info: any): Promise<string> {
  const params = new URLSearchParams();
  params.set("title", info?.title?.english || info?.title?.romaji || "Anime");
  const cover = info?.coverImage?.extraLarge || info?.coverImage?.large;
  if (cover) params.set("cover", cover);
  if (info?.bannerImage) params.set("banner", info.bannerImage);
  if (info?.averageScore) params.set("score", String(info.averageScore));
  const year = info?.seasonYear || info?.startDate?.year;
  if (year) params.set("year", String(year));
  if (info?.format) params.set("format", info.format);
  if (info?.episodes) params.set("episodes", String(info.episodes));
  if (info?.genres?.length) params.set("genres", info.genres.slice(0, 3).join(","));
  // Cache-buster: link unfurlers (Discord/X/Slack) cache the OG image by URL
  // forever. Bump this when the card design changes so they refetch instead
  // of serving the stale render (e.g. the old all-caps "ANISCROLL").
  params.set("v", "4");
  return `${baseUrl}/api/og?${await signedOgQuery(params)}`;
}

/** La forme canonique signée (sans secret, sans `sig` : la route redirigera). */
export async function signedOgQuery(params: URLSearchParams): Promise<string> {
  const text = canonical(params);
  const sig = await hmac(text);
  return sig ? `${text}&sig=${sig}` : text;
}

/** La chaîne de requête brute est-elle exactement celle de signedOgQuery ?
 *  Comparaison de la signature à temps constant. */
export async function verifyOgQuery(raw: string): Promise<boolean> {
  const params = new URLSearchParams(raw);
  const got = params.get("sig") || "";
  if (got.length !== SIG_LEN) return false;
  const text = canonical(params);
  if (raw !== `${text}&sig=${got}`) return false;
  const want = await hmac(text);
  if (!want) return false;
  let diff = 0;
  for (let i = 0; i < SIG_LEN; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}
