/**
 * LES SAISONS QU'ANILIST COUPE ET QU'ON REUNIT (30/12/2026, Luc).
 *
 * AniList a trois fiches pour Steel Ball Run : « 1st STAGE » (un episode de 47 min),
 * « 2nd & 3rd STAGE » (onze) et « 4th-6th STAGE » (a venir). Une saison d'un seul episode
 * n'a pas de sens : on montre UNE saison 7 de 12 episodes, puis sa partie 2.
 *
 * C'EST UN AFFICHAGE. Lecture, progression, listes et notes gardent le vrai couple (fiche
 * AniList, numero) ; `numeroAffiche` ne sert qu'a l'ecran. Ne JAMAIS l'appliquer dans
 * `resolveSeasonChain` ni `fribbMap` : /api/v2/source y lit la saison et l'id TMDB pour
 * choisir le fichier video.
 *
 * Sans dependance : lu par le serveur, le navigateur et tools/veille.
 */

export type Membre = {
  id: number;
  episodes: number;
  /** Minutes par episode : AniList, sauf 190327 (il dit 47, la video fait 48:44). */
  duree: number;
};

export type Fusion = {
  saison: number;
  titre: string;
  /** Dans l'ordre de lecture. */
  membres: Membre[];
  /** La fiche qui porte l'affiche et la note de la saison. */
  principale: number;
  /** Les parties suivantes de la MEME saison, chacune sur sa ligne. */
  parties: { id: number; partie: number }[];
  /** Les autres saisons de la franchise : leur fiche montre la meme liste. */
  soeurs: number[];
};

export const FUSIONS: Fusion[] = [
  {
    saison: 7,
    titre: "STEEL BALL RUN JoJo's Bizarre Adventure",
    membres: [
      { id: 190327, episodes: 1, duree: 49 },
      { id: 210482, episodes: 11, duree: 23 },
    ],
    principale: 210482,
    parties: [{ id: 220622, partie: 2 }],
    soeurs: [14719, 20474, 20799, 21450, 102883, 131942, 146722],
  },
];

/** Ou lire images et titres quand Fribb ou ani.zip ignorent la fiche : notre episode N est
 *  leur episode N + decalage. 220622 suppose que TMDB continue sa saison 6 (ses parties
 *  precedentes y sont) ; sinon, corriger ici. */
const IMAGES: Record<number, { tmdb: { tv: number; saison: number }; anizip: number; decalage: number }> = {
  190327: { tmdb: { tv: 45790, saison: 6 }, anizip: 190327, decalage: 0 },
  210482: { tmdb: { tv: 45790, saison: 6 }, anizip: 190327, decalage: 1 },
  220622: { tmdb: { tv: 45790, saison: 6 }, anizip: 190327, decalage: 12 },
};

export const sourceImages = (id: number) => IMAGES[id] ?? null;

/** A coller aux cles de cache des images : a monter quand IMAGES change. Vide ailleurs, le
 *  reste du catalogue garde ses caches. */
export const versionImages = (id: number | string) => (IMAGES[Number(id)] ? ":f1" : "");

/** A coller aux cles des fiches GARDEES TOUTES FAITES (Redis `fentry`, bord) : elles portent
 *  la liste des saisons. Dev et prod partagent Redis, donc une prod restee sur l'ancien code y
 *  remettrait l'ancienne liste. A monter quand FUSIONS change. */
export const versionFiche = (id: number | string) =>
  FUSIONS.some((f) => [...f.membres, ...f.parties].some((m) => m.id === Number(id)) || f.soeurs.includes(Number(id))) ? ":f1" : "";

/** La saison reunie dont cette fiche est un morceau, ou null. */
export const fusionDe = (id: unknown): Fusion | null =>
  FUSIONS.find((f) => f.membres.some((m) => m.id === Number(id))) ?? null;

/** « 2 » si la fiche est la partie 2 d'une saison reunie. */
export const partieDe = (id: unknown): number | null =>
  FUSIONS.flatMap((f) => f.parties).find((p) => p.id === Number(id))?.partie ?? null;

const total = (f: Fusion) => f.membres.reduce((n, m) => n + m.episodes, 0);

/** Le nombre d'episodes de la saison reunie, ou null. */
export const totalAffiche = (id: unknown): number | null => {
  const f = fusionDe(id);
  return f && total(f);
};

/** Les minutes d'un episode ordinaire de la saison reunie, ou null. */
export const dureeSaison = (id: unknown): number | null => {
  const f = fusionDe(id);
  return f?.membres.find((m) => m.id === f.principale)?.duree ?? null;
};

/** Le numero a l'ecran. Une fiche ordinaire rend le sien. */
export function numeroAffiche(id: unknown, ep: number): number {
  let avant = 0;
  for (const m of fusionDe(id)?.membres ?? []) {
    if (m.id === Number(id)) return avant + ep;
    avant += m.episodes;
  }
  return ep;
}

export type Reel = { id: number; num: number };

/** La vraie fiche et le vrai numero d'un numero affiche. */
export function episodeReel(id: unknown, affiche: number): Reel {
  let n = affiche;
  for (const m of fusionDe(id)?.membres ?? []) {
    if (n >= 1 && n <= m.episodes) return { id: m.id, num: n };
    n -= m.episodes;
  }
  return { id: Number(id), num: affiche };
}

/** L'episode d'avant ou d'apres quand il est dans une AUTRE fiche de la meme saison. */
export function voisinAilleurs(id: unknown, ep: number, ecart: 1 | -1): Reel | null {
  const f = fusionDe(id);
  if (!f) return null;
  const n = numeroAffiche(id, ep) + ecart;
  if (n < 1 || n > total(f)) return null;
  const r = episodeReel(id, n);
  return r.id === Number(id) ? null : r;
}

/** Deux fiches de la meme saison reunie partagent leur id MAL : un numero que les deux ont
 *  (l'episode 1) melange leurs durees dans notre base. On ne s'y fie pas. */
export const dureeAmbigue = (id: unknown, ep: number): boolean =>
  (fusionDe(id)?.membres.filter((m) => m.episodes >= ep).length ?? 0) > 1;

/** Les lignes de la saison reunie. `lignes` rend celles d'une fiche (numeros reels), ou
 *  rien si elle n'est pas chargee : ses episodes sont alors poses nus. */
export function assemble<T extends { number: number }>(
  f: Fusion,
  lignes: (id: number) => T[] | null | undefined,
  nue: (id: number, num: number) => T,
): (T & { reel: Reel })[] {
  return f.membres.flatMap((m) => {
    const parNumero = new Map((lignes(m.id) ?? []).map((l) => [Number(l.number), l]));
    return Array.from({ length: m.episodes }, (_, i) => ({
      ...(parNumero.get(i + 1) ?? nue(m.id, i + 1)),
      number: numeroAffiche(m.id, i + 1),
      reel: { id: m.id, num: i + 1 },
    }));
  });
}

type Saison = {
  id: number;
  number: number;
  label: string;
  episodes: number | null;
  title?: any;
  coverImage?: any;
  averageScore?: number | null;
};

/** La liste des saisons d'une franchise, morceaux reunis. La ligne reunie porte l'id de la
 *  fiche ouverte si c'en est un morceau, sinon le premier : y entrer, c'est l'episode 1. */
export function regroupeSaisons<T extends Saison>(liste: T[], ouverte?: number): T[] {
  let out = liste;
  for (const f of FUSIONS) {
    const estMembre = (s: T) => f.membres.some((m) => m.id === s.id);
    const touchees = out.filter((s) => estMembre(s) || f.parties.some((p) => p.id === s.id));
    const premiere = out.find(estMembre);
    if (!premiere) continue;
    const base = out.find((s) => s.id === f.principale) ?? premiere;
    const dernier = Math.max(...touchees.map((s) => s.number));
    out = out.flatMap((s) => {
      if (estMembre(s)) {
        if (s !== premiere) return [];
        return [
          {
            ...base,
            id: f.membres.some((m) => m.id === ouverte) ? (ouverte as number) : f.membres[0].id,
            number: f.saison,
            label: `Season ${f.saison}`,
            episodes: total(f),
            ...(base.title ? { title: { ...base.title, english: f.titre, romaji: f.titre, userPreferred: f.titre } } : null),
          },
        ];
      }
      const p = f.parties.find((x) => x.id === s.id);
      if (p) return [{ ...s, number: f.saison, label: `Season ${f.saison} Part ${p.partie}` }];
      return s.number > dernier
        ? [{ ...s, number: s.number - dernier + f.saison, label: s.label.replace(/^Season \d+/, `Season ${s.number - dernier + f.saison}`) }]
        : [s];
    });
  }
  return out;
}

/** « Saison n sur N » relu dans la liste reunie, pour les franchises concernees seulement. */
export function numeroReuni<I extends { number: number | null; total: number | null }>(info: I, reunie: Saison[], id: number): I {
  if (!reunie.some((s) => fusionDe(s.id))) return info;
  const ici = reunie.find((s) => s.id === id);
  return { ...info, number: ici?.number ?? info.number, total: Math.max(...reunie.map((s) => s.number)) };
}
