import { useRef } from "react";
import { Icone, type NomIcone } from "./icones";

export type IndicationClavier = { cle: number; icone: NomIcone; texte: string } | null;

/** Ce qu'une touche vient de changer (volume, vitesse, avance), au centre de la video. */
export default function Indication({ quoi }: { quoi: IndicationClavier }) {
  /* L'arrivee ne se joue qu'a la premiere touche : appuyer cinq fois ne la fait pas clignoter. */
  const premiere = useRef(quoi?.cle);
  if (!quoi) return null;
  return (
    <div key={quoi.cle} aria-hidden className="as-indication" data-suite={quoi.cle !== premiere.current || undefined}>
      <Icone name={quoi.icone} className="h-7 w-7" />
      <span>{quoi.texte}</span>
    </div>
  );
}
