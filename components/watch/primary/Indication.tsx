import { Icone, type NomIcone } from "./icones";

export type IndicationClavier = { cle: number; icone: NomIcone; texte: string } | null;

/** Ce qu'une touche vient de changer (volume, vitesse, avance), au centre de la video. */
export default function Indication({ quoi }: { quoi: IndicationClavier }) {
  if (!quoi) return null;
  return (
    <div key={quoi.cle} aria-hidden className="as-indication">
      <Icone name={quoi.icone} className="h-7 w-7" />
      <span>{quoi.texte}</span>
    </div>
  );
}
