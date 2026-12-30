import Image from "next/image";
import MediaThumb from "@/components/profile/MediaThumb";
import { isVideoUpload } from "@/lib/upload/media";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { frameAnimUrl, frameThumbUrl, frameUrl } from "@/lib/profile/frames";
import { AVATAR_FOCUS_Y } from "@/lib/profile/avatarFocus";
import type { AvatarCrop } from "@/lib/profile/dressing";

/** Le style qui cadre une photo dans son rond : le point visé et le zoom, en
    pourcentages — donc le même cadrage à toute taille d'avatar. */
export function cropStyle(crop: AvatarCrop | null | undefined): CSSProperties {
  const x = crop?.x ?? 50;
  const y = crop?.y ?? AVATAR_FOCUS_Y;
  const z = (crop?.zoom ?? 100) / 100;
  return {
    objectPosition: `${x}% ${y}%`,
    transform: z !== 1 ? `scale(${z})` : undefined,
    transformOrigin: `${x}% ${y}%`,
  };
}

/**
 * La source animée d'un cadre, dans l'ordre du plus léger au plus lourd :
 *
 *   1. la miniature FIXE de Discord (~6 Ko), affichée tout de suite ;
 *   2. l'AVIF animé de notre Worker (~55 Ko en 160 px, cf. `frameAnimUrl`),
 *      téléchargé ET décodé avant d'être montré, donc fluide dès sa première
 *      image ;
 *   3. s'il n'existe pas encore (cadre sorti dans la nuit, pas encore encodé),
 *      l'APNG d'origine de Discord (~800 Ko), même règle.
 *
 * `start` retarde le téléchargement (une case de grille attend d'être à
 * l'écran) ; l'avatar du profil part tout de suite. `urgent` passe la requête
 * devant les autres : la case est déjà à l'écran, pas seulement en approche.
 */
function useFrameSrc(
  asset: string | null | undefined,
  size: 160 | 256,
  start: boolean,
  urgent = true,
) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!asset || !start) return;
    let alive = true;
    const tente = (url: string) => {
      const probe = new window.Image();
      /* `fetchPriority` manque aux types DOM de ce TypeScript. */
      if (urgent) probe.setAttribute("fetchpriority", "high");
      probe.src = url;
      return probe.decode().then(() => url);
    };
    tente(frameAnimUrl(asset, size))
      .catch(() => tente(frameUrl(asset)))
      .then((url) => alive && setSrc(url))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `urgent` ne vaut qu'au départ
  }, [asset, size, start]);
  return asset ? src ?? frameThumbUrl(asset, size) : null;
}

/** Un cadre toujours à l'écran (barre de navigation) : animé tout de suite,
    sans attendre de croiser l'écran comme une case de grille. */
export function FrameImage({ asset, className }: { asset: string; className?: string }) {
  const src = useFrameSrc(asset, 160, true, false);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src ?? undefined} alt="" aria-hidden draggable={false} className={className} />;
}

/** Le premier ancêtre qui défile, ou `null` (la fenêtre). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/**
 * Un cadre de GRILLE : miniature fixe tout de suite, animé léger dès que la
 * case approche de l'écran (cf. `useFrameSrc`). Les cases jamais atteintes au
 * défilement ne téléchargent rien de plus que leur miniature.
 */
export function FrameTileImage({
  asset,
  className,
  size = 160,
}: {
  asset: string;
  className?: string;
  size?: 160 | 256;
}) {
  const ref = useRef<HTMLImageElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [urgent, setUrgent] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = scrollParent(el);
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        /* Déjà à l'écran (ouverture du panneau) : priorité haute. Sans elle, à
           l'ouverture, les cases visibles attendaient derrière la file des
           cases en approche (mesure du 09/10/2026 : 2 à 8 s au lieu de ~1 s). */
        const r = el.getBoundingClientRect();
        const b = root ? root.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
        setUrgent(r.bottom > b.top && r.top < b.bottom);
        setVisible(true);
      },
      /* Large : l'AVIF est assez léger pour partir AVANT que la case arrive,
         et elle s'anime alors dès qu'on la voit. `root` = le panneau qui
         défile : sur la fenêtre, la marge ne servait à rien, le panneau
         rogne ses cases et elles ne « croisaient » qu'une fois à l'écran. */
      { root, rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [asset]);
  const src = useFrameSrc(asset, size, visible, urgent);
  return (
    /* `loading="lazy"` : sans lui, les 688 miniatures fixes partaient toutes à
       l'ouverture et encombraient la connexion des animés visibles. */
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={src ?? undefined}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      className={className}
    />
  );
}

/**
 * L'avatar du profil : TOUJOURS rond, et coiffé de son cadre quand il en porte
 * un.
 *
 * Rond partout (bandeau, centré, médaillon, colonne, aperçu du studio) parce
 * que les cadres sont dessinés pour un cercle : ce sont les décorations de
 * Discord, et un carré arrondi en dessous laissait dépasser ses coins sous la
 * couronne.
 *
 * LE CADRE DÉBORDE DE 20 % DE CHAQUE CÔTÉ, la géométrie de Discord : la
 * décoration y fait 1,2 fois l'avatar, centrée sur lui. Il est posé PAR-DESSUS
 * (`pointer-events-none`) et ne change pas la boîte de l'avatar : la mise en
 * page autour ne bouge pas d'un pixel qu'on porte un cadre ou non.
 *
 * Un `<img>` et pas `next/image` pour le cadre : l'optimiseur réencoderait
 * l'animation en image fixe, et nos AVIF sont déjà à la bonne taille.
 */
export default function FramedAvatar({
  src,
  name,
  frame,
  sizeClass,
  textClass = "text-3xl",
  px = 160,
  priority,
  crop,
}: {
  src?: string | null;
  name: string;
  frame?: string | null;
  /** Le cadrage de la photo (studio, onglet Avatar), ou le cadrage par défaut. */
  crop?: AvatarCrop | null;
  /** Taille de l'avatar SANS l'anneau, p. ex. « h-24 w-24 md:h-36 md:w-36 ». */
  sizeClass: string;
  textClass?: string;
  /** Largeur demandée à l'optimiseur pour la photo. */
  px?: number;
  priority?: boolean;
}) {
  /* Version 256 px : l'avatar du profil monte à ~170 px, cadre compris.
     Miniature fixe d'abord, animé une fois décodé (plus de saccade au
     rechargement), cf. `useFrameSrc`. */
  const frameSrc = useFrameSrc(frame, 256, true);

  return (
    /* L'anneau d'accent s'efface sous un cadre (le cadre EST la bordure), mais
       son padding reste : la boîte garde sa taille et la mise en page autour ne
       bouge pas. */
    <div
      className={`shrink-0 rounded-full p-[3px] ${
        frame ? "" : "bg-gradient-to-br from-as-accent to-as-accent2 shadow-glow"
      }`}
    >
      {/* LE CADRE EST POSÉ SUR LA PHOTO ELLE-MÊME, dans cette boîte qui n'a
          qu'elle : -10 % de chaque côté = 1,2 fois la photo, la géométrie de
          Discord (l'anneau de « Summoning Circle » s'ouvre sur 83 % de l'image,
          soit 1/1,2). Mesuré sur une boîte plus grande que la photo (padding,
          puis marge qui fuyait en hauteur mais pas en largeur), le cadre sortait
          trop grand, puis écrasé, et la photo débordait de l'anneau. */}
      <div className="relative">
        {src ? (
          /* Le rond rogne : la photo zoomée déborde dedans, pas dehors. */
          <div className={`${sizeClass} overflow-hidden rounded-full`}>
            {isVideoUpload(src) ? (
              /* Un avatar VIDÉO importé au studio (lib/upload/media.ts) : muet,
                 en boucle, cadré comme une photo. */
              <MediaThumb src={src} alt={name} className="h-full w-full object-cover" style={cropStyle(crop)} />
            ) : (
            <Image
              src={src}
              alt={name}
              /* Zoomée, la photo doit tenir sa netteté. */
              width={crop && crop.zoom > 150 ? Math.min(640, px * 2) : px}
              height={crop && crop.zoom > 150 ? Math.min(640, px * 2) : px}
              priority={priority}
              className="h-full w-full object-cover"
              style={cropStyle(crop)}
            />
            )}
          </div>
        ) : (
          <div
            className={`${sizeClass} ${textClass} flex items-center justify-center rounded-full bg-primary font-bold text-white/80`}
          >
            {name.charAt(0).toUpperCase() || "?"}
          </div>
        )}
        {frame ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={frameSrc ?? undefined}
            alt=""
            aria-hidden
            draggable={false}
            className="pointer-events-none absolute -left-[10%] -top-[10%] h-[120%] w-[120%] max-w-none select-none"
          />
        ) : null}
      </div>
    </div>
  );
}
