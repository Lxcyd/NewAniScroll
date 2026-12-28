/**
 * megaplay, SONDE LEGERE (19/12/2026) — mode local de la veille (veille.mts --local).
 *
 * La route (pages/api/v2/source/index.js, server === "megaplay") rend « ok »
 * des que la page de l'episode est valide, meme quand l'extraction du flux
 * echoue (repli iframe, que lis() compte ok). Le verdict ne depend donc que de
 * la page : on ne lit qu'elle (1 requete au lieu de 3-4), MAL d'abord puis
 * AniList, avec les deux memes marqueurs (`data-id`, titre « File N »).
 *
 * PLUS STRICTE que la route pour l'absent : seulement si TOUTES les routes
 * rendent LEUR page d'erreur (« Error - MegaPlay » + « Error Code ») ; toute
 * autre page (defi Cloudflare, vide, 5xx) est ambigue et n'ecrit rien.
 * Concordance avec la route verifiee par tools/sondes/banc-megaplay.mts.
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export type VerdictLeger = { verdict: "ok" | "absent" | null; detail: string; refus?: boolean; id?: string };

export async function megaplayPage(ani: number, mal: number | null, ep: number, f: typeof fetch = fetch): Promise<VerdictLeger> {
  const routes = [mal ? `https://megaplay.buzz/stream/mal/${mal}/${ep}/sub` : null, `https://megaplay.buzz/stream/ani/${ani}/${ep}/sub`].filter(
    Boolean,
  ) as string[];
  let erreurs = 0;
  let detail = "";
  for (const url of routes) {
    let r: Response;
    try {
      r = await f(url, {
        headers: { "User-Agent": UA, Referer: "https://megaplay.buzz/", Accept: "text/html,*/*", "Accept-Language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e: any) {
      detail = `reseau ${String(e?.message ?? e).slice(0, 40)}`;
      continue;
    }
    if (r.status === 403 || r.status === 429) return { verdict: null, detail: `http ${r.status}`, refus: true };
    if (!r.ok) {
      detail = `http ${r.status}`;
      continue;
    }
    const html = await r.text();
    const id = /data-id="(\d+)"/.exec(html)?.[1];
    if (id || /<title>\s*File\s+\d+/i.test(html)) return { verdict: "ok", detail: "page", id };
    if (/<title>\s*Error\s*-\s*MegaPlay/i.test(html) && /Error Code/i.test(html)) {
      erreurs++;
      continue;
    }
    if (/just a moment|cf-chl|challenge-platform/i.test(html)) return { verdict: null, detail: "defi Cloudflare", refus: true };
    detail = "page inconnue";
  }
  return erreurs === routes.length ? { verdict: "absent", detail: "page d'erreur" } : { verdict: null, detail };
}
