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

/** Au-dela, le menu ne montre que le francais et l'anglais, le reste derriere « Autres langues ». */
const BEAUCOUP = 5;
/** Les pistes du menu, par leur rang dans la liste recue : francais, puis anglais, puis les autres
 *  (Luc, 30/12/2026). Peu de pistes, ou ni francais ni anglais : tout est montre d'un coup. */
export function partageLangues(pistes: Array<{ label?: string; language?: string }>): { premieres: number[]; autres: number[] } {
  const code = (i: number) => (pistes[i].language || codeLangue(pistes[i].label) || "").toLowerCase().split("-")[0];
  const rangs = pistes.map((_, i) => i);
  const premieres = [...rangs.filter((i) => code(i) === "fr"), ...rangs.filter((i) => code(i) === "en")];
  const nom = (i: number) => pistes[i].label || pistes[i].language || "";
  const autres = rangs.filter((i) => !premieres.includes(i)).sort((a, b) => nom(a).localeCompare(nom(b)));
  if (!premieres.length || pistes.length <= BEAUCOUP) return { premieres: [...premieres, ...autres], autres: [] };
  return { premieres, autres };
}
