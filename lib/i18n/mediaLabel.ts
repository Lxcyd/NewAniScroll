import type { TFunction } from "i18next";
import i18n from "i18next";
import { genreLabel } from "./genreLabel";
import { translateTag } from "./animeTags";

/**
 * Les constantes d'AniList (« FINISHED », « Fall », « Movie ») dans la langue de
 * l'interface. L'anglais garde le mot d'origine, tel que le PC l'a toujours
 * affiche ; une valeur inconnue passe telle quelle.
 */
const fr = () => (i18n.language || "").toLowerCase().startsWith("fr");

const STATUS: Record<string, string> = {
  RELEASING: "status.airing",
  FINISHED: "status.finished",
  NOT_YET_RELEASED: "status.notYetReleased",
  CANCELLED: "status.cancelled",
  HIATUS: "status.hiatus",
};
const FORMAT_FR: Record<string, string> = {
  MOVIE: "Film",
  TV_SHORT: "TV courte",
  SPECIAL: "Spécial",
  MUSIC: "Clip",
  NOVEL: "Roman",
};

export const statusLabel = (t: TFunction, s?: string | null) => (s && fr() && STATUS[s] ? (t(STATUS[s]) as string) : s || "");

export const formatLabel = (f?: string | null) => (f && fr() && FORMAT_FR[f]) || f || "";

/** « FALL » → « Automne » ; en anglais, « Fall ». */
export const seasonLabel = (t: TFunction, s: string) =>
  fr() ? (t(`listMenu.seasons.${s.toUpperCase()}`) as string) : s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** Un choix de la recherche (genre, tag, format, saison, annee). */
export function optionLabel(t: TFunction, o?: { name: string; value: string } | null): string {
  if (!o) return "";
  if (!fr()) return o.name;
  if (/^(WINTER|SPRING|SUMMER|FALL)$/.test(o.value)) return seasonLabel(t, o.value);
  if (FORMAT_FR[o.value]) return FORMAT_FR[o.value];
  const g = genreLabel(t, o.name);
  return g !== o.name ? g : translateTag(o.name, "fr");
}

/** « Season 2 » (nom fabrique par la numerotation des saisons) → « Saison 2 ». */
export const seasonName = (s: string) => (fr() ? s.replace(/^Season (\d+)/, "Saison $1").replace(/\bPart (\d+)/, "Partie $1") : s);
