"use client";
/**
 * LE CONTENU S'EFFACE SOUS LA BARRE DE NAVIGATION (16/12/2026, Luc : piste 4
 * de l'artefact « Barre de navigation de la fiche : pistes », reprise le jour
 * meme).
 *
 * Sur la fiche, la barre reste TRANSPARENTE (globals.css, html.as-nav-fondu) :
 * pas de bande noire d'un coup. Sous elle, ce calque FIXE repeint le haut de
 * la banniere tel qu'il est a l'ecran (meme image, meme degrade, meme voile
 * pilote par le defilement) et s'efface vers le bas : le contenu qui monte se
 * dissout dans la banniere au lieu de passer net sous les liens.
 *
 * Premiere version (masque en degrade sur chaque bloc, recale en JS) : le
 * masque coupait la lueur de l'affiche au bord du bloc, et il suivait le
 * defilement avec une image de retard (le contenu apparaissait sous la barre
 * en defilant vite). Ici rien n'est recalcule : position fixe, masque fixe,
 * voile au compositeur.
 *
 * Exactitude : la banniere du Hero part du haut de la page et reste en place
 * sur 2000 px (as-hero-fixe) ; au-dela, le voile est noir plein depuis
 * longtemps, le calque n'est plus que la couleur du fond. Sans
 * animation-timeline (Firefox), la banniere defile avec la page : le calque
 * n'est pas affiche (globals.css).
 */
import { useEffect } from "react";
import { heroBannerSrcSet } from "@/lib/images/heroBannerSrc";
import { HERO_BANNER_H } from "@/lib/images/heroFade";

let porteurs = 0;

/** Garde la barre transparente tant que l'appelant est monte (aussi l'accueil). */
export function useNavFondu(actif = true) {
  useEffect(() => {
    if (!actif) return;
    const html = document.documentElement;
    if (porteurs++ === 0) html.classList.add("as-nav-fondu");
    return () => {
      if (--porteurs === 0) html.classList.remove("as-nav-fondu");
    };
  }, [actif]);
}

export default function CalqueBarre({ image, fade }: { image?: string | null; fade: string }) {
  useNavFondu();

  return (
    <div className="as-calque-barre" aria-hidden>
      <div style={{ position: "relative", height: HERO_BANNER_H, overflow: "hidden" }}>
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            srcSet={heroBannerSrcSet(image) ?? undefined}
            sizes="100vw"
            alt=""
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 35%" }}
          />
        )}
        <div style={{ position: "absolute", inset: 0, background: fade }} />
        <div className="as-hero-voile" />
      </div>
    </div>
  );
}
