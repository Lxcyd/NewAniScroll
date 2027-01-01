import tout from "./sorties.json";

/** Un anime a venir. `mois`, `jour`, `an` : ce qui est annonce, `null` sinon. */
export type Sortie = {
  id: number;
  title: { english: string | null; romaji: string };
  /** « saison:3 », « film »… : une cle de `sorties.quoi` (locales). */
  quoi: string;
  an: number | null;
  mois: number | null;
  jour: number | null;
  pop: number;
  /** Sa note ; pas encore sorti, celle de la saison d'avant ou de la serie. */
  note: number | null;
  /** Largeur sur hauteur de son logo. */
  ratio: number;
  fond: string;
  couleur: string;
  /** Change avec ses images : elles restent une semaine dans le navigateur, une image refaite doit arriver tout de suite. */
  v: string;
  /** Peu attendu : sur la page, apres les autres ; jamais a l'accueil. */
  moins?: true;
};

/** L'adresse d'une de ses images : `b` le fond, `l` le logo, `m` la petite banniere. */
export const image = (s: Pick<Sortie, "id" | "v">, d: "b" | "l" | "m") => `/sorties/${d}/${s.id}.webp?v=${s.v}`;

/** L'annee montree par l'accueil et par la page des sorties. */
export const ANNEE = 2027;
/** Les plus attendus. Les moins connus (autres.json) ne se lisent que dans aJour.ts : l'accueil n'a pas a les telecharger. */
export const SORTIES = tout as Sortie[];

/* Sans jour : apres les dates connues du mois. Sans mois, puis sans annee : a la fin. */
const rang = (s: Sortie) => (s.an ? 0 : 10_000) + (s.mois ?? 13) * 100 + (s.jour ?? 40);
export const parDate = (a: Sortie, b: Sortie) => rang(a) - rang(b) || b.pop - a.pop;
export const parNote = (a: Sortie, b: Sortie) => (b.note ?? 0) - (a.note ?? 0) || b.pop - a.pop;
