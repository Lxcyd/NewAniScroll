import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { fondClip } from "@/components/home/Cartes";
import { ANNEE, type Sortie } from "@/lib/sorties";

/** « Saison 3 • 10 janv. » : ce que c'est, puis le jour ou le mois s'ils sont annonces. */
export function useQuand() {
  const { t, i18n } = useTranslation();
  return (s: Sortie) => {
    const [cle, n] = s.quoi.split(":");
    const quoi = t(`sorties.quoi.${cle}`, { n });
    if (!s.mois) return quoi;
    const date = new Date(Date.UTC(ANNEE, s.mois - 1, s.jour ?? 1)).toLocaleDateString(i18n.language, { timeZone: "UTC", month: "short", ...(s.jour && { day: "numeric" }) });
    return `${quoi} • ${s.jour ? date : date[0].toUpperCase() + date.slice(1)}`;
  };
}

/** Le logo et le fond en une seule petite image (`petite`, bandeau de l'accueil), ou les deux en grand. */
export default function Banniere({ s, petite, sur }: { s: Sortie; petite?: boolean; sur?: ReactNode }) {
  const { t } = useTranslation();
  const quand = useQuand();
  return (
    <span className="as-so-ban as-clip-bg" style={{ ...fondClip(s.fond), "--c": s.couleur, "--r": s.ratio } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="as-so-fond" src={`/sorties/${petite ? "m" : "b"}/${s.id}.webp`} alt="" loading={petite ? "eager" : "lazy"} decoding="async" draggable={false} />
      {!petite && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="as-so-logo" src={`/sorties/l/${s.id}.webp`} alt="" loading="lazy" decoding="async" draggable={false} />
      )}
      <span className="as-so-date">
        <span className="as-so-quoi">{sur ?? quand(s)}</span>
        <span className="as-so-an" data-sans={!s.an || undefined}>
          {s.an ?? t("sorties.sansDate")}
        </span>
      </span>
    </span>
  );
}
