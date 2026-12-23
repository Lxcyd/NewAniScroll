/* ── TMDB SANS FLOU SUR GRAND ÉCRAN (05/12/2026, docs/PRECHARGEMENT-PLAN.md §9) ──
   Le Hero prend la largeur de la fenêtre. `w1280` étiré sur un écran de 1920 px
   est flou (Luc : jamais de basse qualité). La source `original` (1920 à
   3840 px) seulement quand elle sert : largeur réelle × densité > 1280. Le
   préchargement (lib/fiche/store `heroImages`) demande la MÊME URL que celle
   que le navigateur choisira dans ce srcset. */
const TMDB_W1280 = /^(https:\/\/image\.tmdb\.org\/t\/p\/)w1280(\/.+)$/;

/** Le srcset d'une bannière (null : une seule taille, `src` suffit). */
export function heroBannerSrcSet(url: string | null | undefined): string | null {
  const m = url?.match(TMDB_W1280);
  return m ? `${url} 1280w, ${m[1]}original${m[2]} 3840w` : null;
}

/** Le carrousel de l'accueil : 1 920 px au plus, l'original fait souvent 3 840. */
export function heroAccueilSrcSet(url: string | null | undefined): string | null {
  const m = url?.match(TMDB_W1280);
  return m ? `${url} 1280w, ${m[1]}w1920${m[2]} 1920w` : null;
}

/** L'URL que le navigateur prendra dans ce srcset, avec `sizes="100vw"`. */
export function heroBannerChosen(url: string): string {
  const m = url.match(TMDB_W1280);
  if (!m || typeof window === "undefined") return url;
  return window.innerWidth * (window.devicePixelRatio || 1) > 1280 ? `${m[1]}original${m[2]}` : url;
}
