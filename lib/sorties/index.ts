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
};

/** Annonce pour l'annee, sans banniere : une affiche en bas de la page. */
export type Autre = Pick<Sortie, "id" | "title" | "an" | "mois" | "jour" | "pop" | "note"> & { cover: string | null; color: string | null };

/** L'annee montree par l'accueil et par la page des sorties. */
export const ANNEE = 2027;
export const SORTIES = tout as Sortie[];

/* Sans jour : apres les dates connues du mois. Sans mois, puis sans annee : a la fin. */
type Datee = Pick<Sortie, "an" | "mois" | "jour" | "pop" | "note">;
const rang = (s: Datee) => (s.an ? 0 : 10_000) + (s.mois ?? 13) * 100 + (s.jour ?? 40);
export const parDate = (a: Datee, b: Datee) => rang(a) - rang(b) || b.pop - a.pop;
export const parNote = (a: Datee, b: Datee) => (b.note ?? 0) - (a.note ?? 0) || b.pop - a.pop;
