import { useTranslation } from "react-i18next";

/**
 * LA PASTILLE DE DIFFUSION (docs/COMPOSANTS.md) : verte qui brille, en cours ; rouge qui brille, pas
 * encore sorti ; termine : rien. Les couleurs du premier AniScroll (Luc, 01/01/2027). C'est la SEULE
 * pastille qui brille : celle d'une liste est fixe.
 */
export default function PastilleDiffusion({ status, className = "" }: { status?: string | null; className?: string }) {
  const { t } = useTranslation();
  if (status !== "RELEASING" && status !== "NOT_YET_RELEASED") return null;
  const enCours = status === "RELEASING";
  return <span role="img" aria-label={t(enCours ? "affiche.enCours" : "affiche.aVenir")} className={`as-diffusion ${enCours ? "" : "est-a-venir"} ${className}`} />;
}
