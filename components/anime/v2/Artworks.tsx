import { useTouchUI } from "@/lib/mobile/useTouchUI";
import ImageViewer from "@/components/mobile/ImageViewer";
import { CSSProperties, useEffect, useState } from "react";
import { collectArtworks } from "./helpers";
import { useFanarts } from "@/lib/hooks/useFanarts";
import { useTmdbArtworks } from "@/lib/hooks/useTmdbArtworks";
import { useWallhaven } from "@/lib/hooks/useWallhaven";
import { byQuality } from "@/lib/images/artQuality";
import styles from "./styles.module.css";
import { useTranslation } from "react-i18next";
import { useFanartProxyDown, originalFanartUrl, resolveFanartSrc, onFanartError } from "@/lib/images/fanartFallback";
import { unwrapWsrv, wsrvUrl } from "@/lib/images/imgProxy";

type Props = {
  /** AniList id — the gallery rows are fetched on mount (i.e. on tab click)
   *  rather than shipped in the page payload. See FanartsMeta. */
  animeId: number;
  /** Cover from AniList — always include as a default artwork. */
  coverFallback?: string | null;
  bannerFallback?: string | null;
};

const TYPE_LABEL: Record<string, string> = {
  background: "Key Visual",
  poster: "Poster",
  banner: "Banner",
  thumb: "Thumbnail",
  seasonposter: "Season Poster",
  seasonbanner: "Season Banner",
  seasonthumb: "Season Thumb",
  logo: "Logo",
  clearart: "Clear Art",
  character: "Character Art",
  disc: "Disc",
  wallpaper: "Wallpaper",
};

/* Merge the two providers into one gallery, keeping a single copy of anything
   that appears twice.

   TMDB's own duplicates are already collapsed server-side (lib/tmdb/artworks.ts
   dedupes by file_path, and by dimensions for logos, where TMDB really does
   host the same asset under two paths). What is left to do here is the merge
   itself: an exact-URL pass, which is enough because fanart.tv and TMDB live on
   different hosts and cannot collide by accident — it only guards against the
   same list being appended twice.

   fanart.tv comes first: its rows are likes-ranked by real votes, edge-cached
   through fanart-proxy.aniscroll.com, and already NSFW-filtered server-side —
   which matters here, unlike for logos, because this gallery shows character
   art and key visuals. TMDB extends the tail, and covers the many titles
   fanart.tv has nothing for at all. */
function mergeArtworks<T extends { url: string }>(primary: T[], extra: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const a of [...primary, ...extra]) {
    if (!a?.url || seen.has(a.url)) continue;
    seen.add(a.url);
    out.push(a);
  }
  return out;
}

export default function Artworks({
  animeId,
  coverFallback,
  bannerFallback,
}: Props) {
  const { t } = useTranslation();
  const touch = useTouchUI();
  /* This body only mounts once the Artworks tab is selected, so fetching here
     IS the lazy load. Shared memo with <Episodes>, so opening both costs one
     request. */
  const { fanarts } = useFanarts(animeId);
  /* Separate hook, separate endpoint: fanart.tv is a Turso row and TMDB may
     cost an upstream call, so the gallery paints the first without waiting on
     the second. See lib/hooks/useTmdbArtworks.ts. */
  const { tmdbArts } = useTmdbArtworks(animeId);
  /* Wallhaven en DERNIER, et c'est délibéré. Ses images sont trouvées par
     recherche texte, pas par identifiant : elles sont donc les seules des trois
     qui puissent appartenir à un autre anime. Elles viennent après les visuels
     officiels, sous un type à elles — que le filtre par type de la barre
     transforme gratuitement en « ne me montre que les fonds d'écran », ou en
     l'inverse. */
  const {
    wallpapers,
    hasMore: wallHasMore,
    loading: wallLoading,
    loadMore: loadMoreWall,
    facettes,
    facette,
    setFacette,
  } = useWallhaven(animeId);
  const typeLabel = (type: string) =>
    TYPE_LABEL[type] ? t(`anime.artType.${type}`) : type;
  /* PUIS CLASSÉES PAR RÉSOLUTION. L'ordre de fusion ci-dessus ne décide plus
     que du dédoublonnage — qui garde quelle copie d'une image présente deux
     fois — et non plus de ce qu'on voit en premier.

     C'est un renversement assumé : la galerie menait avec fanart.tv classé par
     votes, ce qui revenait à classer par PROVENANCE, puisque les trois sources
     ne comptent pas la même chose sous le nom de « likes ». Le nombre de
     pixels, lui, veut dire la même chose partout. Les votes restent, en
     départage. Voir lib/images/artQuality.ts.

     La barre de filtres par type reste le moyen de revenir aux visuels
     officiels d'un clic. */
  const arts = mergeArtworks<any>(
    mergeArtworks<any>(collectArtworks(fanarts), tmdbArts),
    wallpapers,
  ).sort(byQuality);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string>("all");
  // false on SSR + first client render (markup matches), true after mount
  // when the CF transformation quota is flagged exhausted.
  const proxyDown = useFanartProxyDown();

  // Augment with the AniList cover / banner if we have basically nothing else.
  const augmented =
    arts.length === 0
      ? [
          ...(coverFallback
            ? [
                {
                  url: coverFallback,
                  type: "poster",
                  language: null,
                  likes: 0,
                  season: null,
                  label: "safe",
                },
              ]
            : []),
          ...(bannerFallback
            ? [
                {
                  url: bannerFallback,
                  type: "background",
                  language: null,
                  likes: 0,
                  season: null,
                  label: "safe",
                },
              ]
            : []),
        ]
      : arts;

  // Distinct artwork types present, in a stable order (first-seen).
  const availableTypes = augmented.reduce<string[]>((acc, a) => {
    if (!acc.includes(a.type)) acc.push(a.type);
    return acc;
  }, []);

  // Reset the active filter if the current selection vanishes (e.g. the
  // title changed and no longer has that type).
  useEffect(() => {
    if (selectedType !== "all" && !availableTypes.includes(selectedType)) {
      setSelectedType("all");
    }
  }, [selectedType, availableTypes]);

  const visible =
    selectedType === "all"
      ? augmented
      : augmented.filter((a) => a.type === selectedType);

  // Close lightbox on Escape + lock page scroll while it's open.
  // We can't just set body.overflow=hidden because the site already sets
  // body { overflow-x: hidden } globally — so the actual scroll
  // container is <html>. Lock both axes on the html element, and pin
  // the body in place with `position: fixed; top: -scrollY` so iOS
  // Safari doesn't keep scrolling under the modal either.
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
    };
    window.addEventListener("keydown", onKey);
    /* Au doigt, rien a figer : lib/mobile/dialogLock retient deja la page. `position: fixed` la
       ramenait en haut puis la remettait d'un coup, sous la fiche ouverte (26/12/2026, Luc :
       « ca fait completement bugger la page »). */
    if (touch) return () => window.removeEventListener("keydown", onKey);

    const scrollY = window.scrollY;
    const html = document.documentElement;
    const body = document.body;
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
    };

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "calc(100% - var(--as-dock, 0px))";

    return () => {
      window.removeEventListener("keydown", onKey);
      html.style.overflow = prev.htmlOverflow;
      body.style.overflow = prev.bodyOverflow;
      body.style.position = prev.bodyPosition;
      body.style.top = prev.bodyTop;
      body.style.left = prev.bodyLeft;
      body.style.right = prev.bodyRight;
      body.style.width = prev.bodyWidth;
      // Restore scroll position — `position: fixed` resets it to 0.
      window.scrollTo(0, scrollY);
    };
  }, [lightbox, touch]);

  if (augmented.length === 0) {
    return (
      <div
        style={{
          padding: 16,
          background: "var(--bg-2)",
          border: "1px solid var(--line)",
          borderRadius: 10,
          color: "var(--txt-3)",
          fontSize: 13,
        }}
      >
        {t("anime.noArtworks")}
      </div>
    );
  }

  return (
    <>
      {/* Type filter — only shown when there's more than one type to
          choose from. "All" is always first, then each present type. */}
      {availableTypes.length > 1 && (
        <div style={aStyles.filterBar}>
          <button
            onClick={() => setSelectedType("all")}
            style={{
              ...aStyles.filterChip,
              ...(selectedType === "all" ? aStyles.filterChipActive : null),
            }}
          >
            {t("anime.artFilterAll")}
          </button>
          {availableTypes.map((type) => (
            <button
              key={type}
              onClick={() => setSelectedType(type)}
              style={{
                ...aStyles.filterChip,
                ...(selectedType === type ? aStyles.filterChipActive : null),
              }}
            >
              {typeLabel(type)}
            </button>
          ))}
        </div>
      )}

      {/* Sous-filtre des fonds d'écran, par NATURE de l'image.

          Il n'apparaît que quand l'utilisateur a déjà restreint aux fonds
          d'écran : ce sont les seules images qui portent des facettes — elles
          viennent des tags Wallhaven, et ni fanart.tv ni TMDB n'ont de
          vocabulaire. L'afficher sur « toutes » laisserait croire qu'il filtre
          aussi les visuels officiels.

          Un bouton n'est proposé que s'il mène quelque part : un « Captures »
          vide est un bouton qui ment. Les décomptes portent sur le titre
          entier, pas sur la page affichée. */}
      {selectedType === "wallpaper" && facettes.tout > 0 && (
        <div style={aStyles.filterBar}>
          {(["tout", "illustration", "capture", "personnage", "paysage"] as const)
            .filter((f) => f === "tout" || facettes[f] > 0)
            .map((f) => (
              <button
                key={f}
                onClick={() => setFacette(f)}
                style={{
                  ...aStyles.filterChip,
                  ...(facette === f ? aStyles.filterChipActive : null),
                }}
              >
                {t(`anime.artFacet.${f}`)}
                <span style={{ opacity: 0.55, marginLeft: 6, fontSize: 11 }}>
                  {facettes[f]}
                </span>
              </button>
            ))}
        </div>
      )}

      {/* CSS column masonry: each image keeps its natural aspect ratio
          (width:100%; height:auto), and the browser packs them into
          balanced columns top-to-bottom, then left-to-right.
          A landscape banner naturally takes ~2 column-rows of space; a
          square poster takes ~1; a tall key visual takes ~1.5. No JS
          measurement, no row-span heuristics, no cropping. */}
      <div className={styles.artworkCols}>
        {visible.map((a, i) => (
          <button
            key={`${a.type}-${a.url}-${i}`}
            onClick={() => setLightbox((a as any).fullUrl || a.url)}
            style={aStyles.card}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolveFanartSrc(a.url, proxyDown)}
              alt={typeLabel(a.type)}
              style={aStyles.img}
              loading="lazy"
              decoding="async"
              onError={onFanartError}
            />
            <div style={aStyles.gradient} />
            <div style={aStyles.label}>
              <span
                className="mono"
                style={{ fontSize: 10, color: "rgba(255,255,255,0.65)" }}
              >
                ART · {String(i + 1).padStart(2, "0")}
              </span>
              <span
                style={{ fontSize: 13, fontWeight: 600, color: "white" }}
              >
                {typeLabel(a.type)}
              </span>
            </div>
            <span className="as-no-live-blur" style={aStyles.expand}>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              </svg>
            </span>
          </button>
        ))}
      </div>

      {/* DÉROULER WALLHAVEN. Seule des trois sources à ne pas tenir en une
          réponse — 1 445 images pour One Piece — donc seule à avoir un bouton.
          Il n'apparaît que quand ses images sont à l'écran : sous « Tout » (où
          elles sont mêlées aux autres) et sous son propre filtre, jamais sous
          « Affiche » ou « Logo », où charger des fonds d'écran ne montrerait
          rien de nouveau. */}
      {wallHasMore && (selectedType === "all" || selectedType === "wallpaper") && (
        <div style={aStyles.moreRow}>
          <button
            onClick={loadMoreWall}
            disabled={wallLoading}
            style={{ ...aStyles.moreBtn, opacity: wallLoading ? 0.5 : 1 }}
          >
            {wallLoading ? t("anime.artLoading") : t("anime.artMore")}
          </button>
        </div>
      )}

      {lightbox && touch && (
        <ImageViewer
          images={visible.map((a) => ({ src: tailleEcran(resolveFanartSrc((a as any).fullUrl || a.url, proxyDown) as string), alt: typeLabel(a.type) }))}
          index={Math.max(0, visible.findIndex((a) => ((a as any).fullUrl || a.url) === lightbox))}
          onClose={() => setLightbox(null)}
          onError={onFanartError}
        />
      )}
      {lightbox && !touch && (
        <div
          onClick={() => setLightbox(null)}
          style={aStyles.lightbox}
          role="dialog"
          aria-modal="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveFanartSrc(lightbox, proxyDown)}
            alt=""
            style={aStyles.lightboxImg}
            onError={onFanartError}
          />
          <button
            onClick={(e) => {
              e.stopPropagation();
              setLightbox(null);
            }}
            style={aStyles.lightboxClose}
            aria-label={t("anime.close")}
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
}

/* Trois images sont montees a la fois : en taille reelle (jusqu'a 5120 px, ~60 Mo chacune une fois
   decodee), l'iPhone fermait la page. 1600 px suffisent a zoomer sur un telephone. */
function tailleEcran(url: string): string {
  if (/^https:\/\/image\.tmdb\.org\/t\/p\/original\//.test(url)) return url.replace("/original/", "/w1280/");
  // Fanart : 1920 px au plus, deja compressee par notre proxy.
  if (originalFanartUrl(url) || unwrapWsrv(url)) return url;
  return wsrvUrl(url, 1600) ?? url;
}

const aStyles: Record<string, CSSProperties> = {
  filterBar: {
    display: "flex",
    gap: 6,
    alignItems: "center",
    flexWrap: "wrap",
    marginBottom: 16,
  },
  filterChip: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "8px 12px",
    fontSize: 12,
    color: "var(--txt-1)",
    background: "var(--bg-2)",
    border: "1px solid var(--line)",
    borderRadius: 8,
    cursor: "pointer",
  },
  filterChipActive: {
    background: "var(--accent-soft)",
    color: "var(--accent)",
    borderColor: "color-mix(in srgb, var(--accent) 30%, transparent)",
  },
  moreRow: {
    display: "flex",
    justifyContent: "center",
    marginTop: 16,
  },
  moreBtn: {
    padding: "10px 20px",
    fontSize: 13,
    fontWeight: 600,
    color: "var(--txt-1)",
    background: "var(--bg-2)",
    border: "1px solid var(--line)",
    borderRadius: 8,
    cursor: "pointer",
  },
  card: {
    /* `break-inside: avoid` keeps a card from being split across
       columns. `display: inline-block` is required for column flow
       items so block-level <button> doesn't break the layout. */
    display: "inline-block",
    width: "100%",
    marginBottom: 12,
    breakInside: "avoid",
    position: "relative",
    borderRadius: 12,
    overflow: "hidden",
    border: "1px solid var(--line)",
    padding: 0,
    background: "var(--bg-2)",
    cursor: "zoom-in",
    verticalAlign: "top",
  },
  img: {
    display: "block",
    width: "100%",
    height: "auto",
    /* Whole image visible, no cropping — preserves the original
       aspect ratio of each fanart (banner, poster, thumb…). */
    objectFit: "contain",
  },
  gradient: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "35%",
    background:
      "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.7) 80%)",
    pointerEvents: "none",
  },
  label: {
    position: "absolute",
    left: 12,
    bottom: 10,
    display: "flex",
    flexDirection: "column",
    gap: 2,
    /* Hard shadow so text stays readable against any artwork content
       below it now that the bottom scrim is gone. */
    textShadow: "0 1px 4px rgba(0,0,0,0.9), 0 0 12px rgba(0,0,0,0.8)",
  },
  expand: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 26,
    height: 26,
    borderRadius: 6,
    display: "grid",
    placeItems: "center",
    background: "rgba(0,0,0,0.4)",
    backdropFilter: "blur(6px)",
    WebkitBackdropFilter: "blur(6px)",
    color: "rgba(255,255,255,0.85)",
    border: "1px solid rgba(255,255,255,0.1)",
  },
  /* Lightbox layout: the site navbar is fixed at the top with z-index
     9999, so a full-screen modal would render *behind* it and clip the
     image's top edge. We push the modal down by NAV_OFFSET so the image
     centers in the visible area below the navbar, and cap its height
     accordingly. The backdrop still spans the full viewport. */
  lightbox: {
    position: "fixed",
    top: 0,
    left: 0,
    right: "var(--as-dock, 0px)",
    bottom: 0,
    /* Darker tint + blur. The page behind the modal stays scroll-locked
       (cf. the body.overflow=hidden in the effect), so the backdrop is
       a static snapshot — blurring it makes the focused artwork pop
       without competing with the neighbouring tiles. */
    background: "rgba(0,0,0,0.75)",
    backdropFilter: "blur(18px)",
    WebkitBackdropFilter: "blur(18px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 100,
    /* Top padding leaves room for the fixed navbar (~64px) + a small
       buffer; bottom matches so the image stays vertically balanced. */
    padding: "80px 24px 32px",
    cursor: "zoom-out",
  },
  lightboxImg: {
    maxWidth: "min(1400px, calc(100vw - var(--as-dock, 0px) - 48px))",
    /* Subtract the same top+bottom padding that the lightbox container
       reserves so the bitmap never overflows underneath the navbar. */
    maxHeight: "calc(100vh - 112px)",
    objectFit: "contain",
    borderRadius: 8,
    boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
    /* Browsers default <img>'s intrinsic baseline to text — that adds a
       few px of phantom height that lets the image bleed under the
       navbar at exact viewport heights. block kills it. */
    display: "block",
  },
  lightboxClose: {
    position: "fixed",
    /* Sit just below the navbar so it's always reachable, even when the
       lightboxImg is tall and pushes against the top padding. */
    top: 80,
    right: "calc(16px + var(--as-dock, 0px))",
    width: 40,
    height: 40,
    borderRadius: 20,
    background: "rgba(255,255,255,0.1)",
    border: "1px solid rgba(255,255,255,0.2)",
    color: "white",
    fontSize: 16,
    cursor: "pointer",
    zIndex: 101,
  },
};
