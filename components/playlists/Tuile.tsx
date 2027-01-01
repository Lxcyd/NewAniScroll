import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { adresse, image, langue, type Playlist } from "@/lib/playlists";
import { decolle, enCache, prepare } from "@/lib/playlists/envol";

/** Le titre dessine, a la taille voulue : `ref` = largeur de tuile dont il est un pourcentage. */
export function TitrePlaylist({ p, className = "", ref_ = "100%", tard }: { p: Playlist; className?: string; ref_?: string; tard?: boolean }) {
  const { i18n } = useTranslation();
  const l = langue(i18n.language);
  const [f, ratio, w, dx, dy] = p.titre[l];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      data-titre=""
      src={`/playlists/${f}`}
      alt={p.nom[l]}
      draggable={false}
      decoding="async"
      loading={tard ? "lazy" : undefined}
      className={className}
      style={{ width: `calc(${ref_} * ${w / 100})`, aspectRatio: String(ratio), translate: ref_ === "100%" ? `${dx}% ${dy}%` : undefined }}
    />
  );
}

/**
 * LA TUILE D'UNE PLAYLIST (docs/COMPOSANTS.md) : image, voile, titre centre a l'oeil. Un clic la fait
 * grandir jusqu'a la page (lib/playlists/envol.ts).
 */
export default function Tuile({ p, className = "", attend = false, densite }: { p: Playlist; className?: string; attend?: boolean; densite?: number }) {
  const { i18n } = useTranslation();
  const ref = useRef<HTMLAnchorElement>(null);
  // Vue une seconde : sa grande image arrive d'avance, le clic ne l'attend pas.
  useEffect(() => {
    // Trois fois plus de petites tuiles a l'ecran : la grande image attend le survol.
    if (attend || densite === 3) return;
    let timer = 0;
    const o = new IntersectionObserver(
      ([e]) => {
        window.clearTimeout(timer);
        if (e.isIntersecting) timer = window.setTimeout(() => (o.disconnect(), enCache(p.cle)), 1000);
      },
      { threshold: 0.9 },
    );
    o.observe(ref.current!);
    return () => (window.clearTimeout(timer), o.disconnect());
  }, [attend, densite, p.cle]);
  return (
    <Link
      ref={ref}
      href={adresse(p)}
      /* Pas de prechargement a l'affichage : 214 tuiles = 214 requetes. Au survol, Next le fait. */
      prefetch={false}
      data-playlist={p.cle}
      className={`as-tuile ${className}`}
      style={{ "--fond": p.c } as CSSProperties}
      draggable={false}
      onPointerEnter={(e) => e.pointerType === "mouse" && prepare(p.cle)}
      onPointerDown={() => prepare(p.cle)}
      onClick={(e) => {
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        // La page change un peu plus tard, quand l'accueil est cache (envol.ts).
        e.preventDefault();
        decolle(e.currentTarget, p, langue(i18n.language), adresse(p));
      }}
    >
      {!attend && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="as-tuile-image" src={image(p.cle, "t")} alt="" loading="lazy" decoding="async" draggable={false} style={{ objectPosition: `${p.cadre[0]}% ${p.cadre[1]}%` }} />
      )}
      {/* Deux par rangee sur PC : 640 px ne suffisent plus. La grande se pose sur la petite, sans trou en attendant. */}
      {!attend && densite === 1 && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="as-tuile-image max-lg:hidden" src={image(p.cle, "g")} alt="" loading="lazy" decoding="async" draggable={false} style={{ objectPosition: `${p.cadre[0]}% ${p.cadre[1]}%` }} />
      )}
      {/* `tard` : 220 titres et logos pesaient 6 Mo et passaient avant les images qu'on voit (01/01/2027). */}
      <TitrePlaylist p={p} tard />
    </Link>
  );
}
