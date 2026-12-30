/* Megaplay nomme ses sous-titres (« French », « Spanish (- Spanish(Latin America)) ») sans code de
   langue. Tous passaient pour de l'anglais : la preference tombait sur le premier de la liste,
   l'arabe (30/12/2026). On lit donc le code dans le nom. */
const CODES: Record<string, string> = {
  arabic: "ar", chinese: "zh", dutch: "nl", english: "en", french: "fr", german: "de", hindi: "hi",
  indonesian: "id", italian: "it", japanese: "ja", korean: "ko", malay: "ms", polish: "pl",
  portuguese: "pt", russian: "ru", spanish: "es", thai: "th", turkish: "tr", vietnamese: "vi",
};
export function codeLangue(nom?: string | null): string | null {
  const mot = String(nom || "").toLowerCase().match(/[a-z]+/)?.[0];
  return (mot && CODES[mot]) || null;
}
