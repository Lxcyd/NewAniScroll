import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { cardSrcSet, coverUrl, type CoverImage } from "@/lib/images/cover";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import InfosAffiche, { type Connu } from "@/components/shared/InfosAffiche";
import type { Info } from "@/lib/prefs/affichePrefs";
import { previewAnchor } from "@/lib/preview/anchor";
import { useImages } from "./Rangee";

/** Un anime, d'ou qu'il vienne : AniList (`coverImage`) ou une playlist (`cover`). */
export type Anime = {
  id: number;
  title: any;
  coverImage?: CoverImage | string;
  cover?: string | null;
  color?: string | null;
  large?: string | null;
} & Connu;

type Props = {
  a: Anime;
  /** Sous le titre. */
  sous?: ReactNode;
  /** Pose sur l'image. */
  sur?: ReactNode;
  /** Les infos d'affiche que la rangee dit deja. */
  sans?: readonly Info[];
  /** Sous la carte, hors du lien : un bouton. */
  pied?: ReactNode;
  titre?: boolean;
  /** A l'ecran des son arrivee : son image n'attend pas. */
  vite?: boolean;
  /** Une autre destination que la fiche ou la lecture. */
  href?: string;
  className?: string;
  style?: CSSProperties;
};

export const couleur = (a: Anime) => a.color || (typeof a.coverImage === "object" && a.coverImage?.color) || "#23252d";

/** La couleur d'attente, sous une image arrondie (`as-clip-bg`) : jamais en `background`, elle depasserait dans les coins. */
export const fondClip = (c: string) => ({ "--clip-bg": c }) as CSSProperties;

function Carte({ a, sous, sur, sans, pied, titre = true, vite, href, className = "", style, large }: Props & { large?: boolean }) {
  const pref = useTitlePref();
  const cible = useClickTarget();
  const nom = pickTitle(a.title, pref);
  const images = useImages();
  const cover = a.coverImage ?? a.cover;
  return (
    <div className={`${large ? "as-large" : "as-poster"} ${className}`} style={style} {...(large ? {} : previewAnchor(a.id))}>
      <Link href={href ?? animeHref(a.id, cible)} title={nom} draggable={false}>
        <span className="as-carte-image as-clip-bg" style={fondClip(couleur(a))}>
          {images && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={(large && a.large) || coverUrl(cover, large ? "full" : "card") || ""}
              srcSet={large ? undefined : cardSrcSet(cover)}
              alt=""
              loading={vite ? "eager" : "lazy"}
              {...(vite ? { fetchpriority: "high" } : {})}
              decoding="async"
              draggable={false}
            />
          )}
          {sur}
          {!large && <InfosAffiche id={a.id} a={a} sans={sans} />}
        </span>
        {titre && <b>{nom}</b>}
        {sous && <small>{sous}</small>}
      </Link>
      {pied}
    </div>
  );
}

/** L'affiche en hauteur, titre dessous (docs/COMPOSANTS.md). */
export const Affiche = (p: Props) => <Carte {...p} />;
/** La meme en image large : un episode, donc sans les infos d'affiche (Luc, 01/01/2027) ni la pop-up
    de bande-annonce (Luc, 02/01/2027) : on y vient pour regarder. */
export const Large = (p: Props) => <Carte {...p} large />;

/** Le titre dans la langue choisie. */
export function Titre({ a }: { a: Anime }) {
  const pref = useTitlePref();
  return <>{pickTitle(a.title, pref)}</>;
}

/** « ★ 8,7 » : la note AniList sur 10. */
export function Note({ note, l }: { note?: number | null; l: string }) {
  if (!note) return null;
  return <em className="as-note">{(note / 10).toLocaleString(l, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</em>;
}
