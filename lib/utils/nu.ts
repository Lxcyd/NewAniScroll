/** Sans accents, majuscules ni ponctuation : « science fiction » trouve « Science-fiction ». Pour chercher. */
export const nu = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
