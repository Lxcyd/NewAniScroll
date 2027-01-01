/**
 * LES CLASSEMENTS D'UNE PLAYLIST et « Voir plus » (Luc, 01/01/2027) : tout le genre, le theme, le studio…, dans le vrai ordre
 * d'AniList, et pas seulement nos 24 animes remis en ordre. Demandes par le navigateur, sans passer par Vercel.
 * Un univers est deja complet : pas de suite.
 */
import { anilist, plairait, type Gouts } from "./gouts";
import type { AnimePlaylist, Playlist } from ".";

/** « Pour toi » (ou « Selection » sans liste), et les vrais classements d'AniList. `sortie` : un univers, dans l'ordre ou le regarder. */
export type Tri = "toi" | "tendances" | "note" | "recents" | "sortie";
type Filtre = Record<string, string | number | string[] | number[]> & { studio?: number };

const genre = (...g: string[]): Filtre => ({ genre_in: g });
const tag = (...t: string[]): Filtre => ({ tag_in: t, minimumTagRank: 55 });
/** AniList compare des dates AAAAMMJJ, bornes exclues. */
const ans = (de: number, a?: number): Filtre => ({ startDate_greater: (de - 1) * 10000 + 1231, ...(a && { startDate_lesser: a * 10000 }) });
const FILTRES: Record<string, Filtre> = {
  action: genre("Action"), aventure: genre("Adventure"), comedie: genre("Comedy"), drame: genre("Drama"), fantastique: genre("Fantasy"),
  horreur: genre("Horror"), romance: genre("Romance"), scifi: genre("Sci-Fi"), sport: genre("Sports"), musique: genre("Music"),
  mecha: genre("Mecha"), mystere: genre("Mystery"), psy: genre("Psychological"), magical: genre("Mahou Shoujo"),
  surnat: genre("Supernatural"), thriller: genre("Thriller"), tranche: genre("Slice of Life"),

  incont: { averageScore_greater: 79 }, debuter: { averageScore_greater: 77, episodes_lesser: 30 }, film: { format_in: ["MOVIE"] },
  court: { episodes_lesser: 14, format_in: ["TV", "ONA"] }, deux: genre("Romance"),
  ensemble: { ...genre("Adventure"), genre_not_in: ["Horror", "Thriller", "Psychological", "Ecchi"], format_in: ["MOVIE"] },
  nuit: { ...genre("Thriller", "Mystery"), format_in: ["TV", "ONA"] }, rire: genre("Comedy"), pleurer: tag("Tragedy"),
  boost: genre("Sports"), detente: tag("Iyashikei"), beau: { format_in: ["MOVIE"], averageScore_greater: 77 },
  twist: genre("Mystery", "Psychological"), saga: { episodes_greater: 60 }, dix: { duration_lesser: 16, format_in: ["TV", "TV_SHORT", "ONA"] },
  pepites: { averageScore_greater: 77, popularity_lesser: 80000 },

  isekai: tag("Isekai"), martiaux: tag("Martial Arts"), samourai: tag("Samurai"), ninja: tag("Ninja"), pirate: tag("Pirates"),
  heros: tag("Superhero"), guerre: tag("War"), mafia: tag("Mafia", "Yakuza", "Gangs"), vengeance: tag("Revenge"), magie: tag("Magic"),
  vampire: tag("Vampire"), demon: tag("Demons"), yokai: tag("Youkai"), mytho: tag("Mythology", "Gods"), espace: tag("Space", "Space Opera"),
  cyber: tag("Cyberpunk"), postapo: tag("Post-Apocalyptic"), temps: tag("Time Manipulation", "Time Loop"),
  jeu: tag("Video Games", "Virtual World"), survie: tag("Survival", "Death Game"), enquete: tag("Detective"), lycee: tag("School"),
  idol: tag("Idol"), cuisine: tag("Food"), assassin: tag("Assassins"), surpuissant: tag("Super Power"), antiheros: tag("Anti-Hero"),
  zombie: tag("Zombie"), dragon: tag("Dragons"), donjon: tag("Dungeon"), alien: tag("Aliens"),
  androide: tag("Robots", "Artificial Intelligence", "Cyborg"), voyage: tag("Travel"), famille: tag("Family Life", "Parenthood"),
  foot: tag("Football"), strategie: tag("Gambling", "Board Game", "Shogi", "Card Battle", "Go"),

  ghibli: { studio: 21 }, mappa: { studio: 569 }, ufotable: { studio: 43 }, wit: { studio: 858 }, kyoani: { studio: 2 }, bones: { studio: 4 },
  madhouse: { studio: 11 }, cloverworks: { studio: 6222 }, a1: { studio: 561 }, trigger: { studio: 803 }, toei: { studio: 18 },
  ig: { studio: 10 }, pierrot: { studio: 1 }, sunrise: { studio: 14 }, saru: { studio: 6145 }, comix: { studio: 291 },

  crunchyroll: { licensedById_in: [5] }, netflix: { licensedById_in: [10] }, prime: { licensedById_in: [21, 261] }, disney: { licensedById_in: [118] },

  a90: ans(1990, 2000), a00: ans(2000, 2010), a10: ans(2010, 2020), a20: ans(2020),
};
/** Un anime de notre selection passe devant un autre qui plairait autant. */
const CHOISI = 0.06;
export const aUneSuite = (p: Playlist) => p.cle in FILTRES;

const TRIS: Record<Exclude<Tri, "sortie">, string> = { toi: "POPULARITY_DESC", tendances: "TRENDING_DESC", note: "SCORE_DESC", recents: "START_DATE_DESC" };
const MOTS = new Set(["format_in", "status_in"]);
const arg = ([k, v]: [string, unknown]) => `${k}:${MOTS.has(k) ? `[${(v as string[]).join()}]` : JSON.stringify(v)}`;
const CHAMPS = "id title{romaji english}coverImage{extraLarge color}averageScore popularity seasonYear startDate{year}episodes duration format status isAdult genres relations{edges{relationType node{id format}}}";
/** De quoi juger si un anime ressemble a ceux qu'on a aimes. */
const GOUTS = `${CHAMPS} tags{name rank isMediaSpoiler}studios(isMain:true){nodes{name}}`;
/** Un anime trop peu suivi n'a pas de vraie note : il passerait devant tout le monde. */
const SUIVI: Record<Tri, number> = { toi: 0, tendances: 0, note: 3000, recents: 500, sortie: 0 };

type Page = { media: any[]; encore: boolean; choisis: any[] };
/** Une seule demande : une page du classement et, pour « Pour toi », les animes de notre selection avec leurs details. */
async function page(f: Filtre | undefined, tri: Exclude<Tri, "sortie">, n: number, choisis: number[]): Promise<Page> {
  const champs = tri === "toi" ? GOUTS : CHAMPS;
  const { studio, ...reste } = f ?? {};
  const filtre = { format_in: ["TV", "TV_SHORT", "MOVIE", "ONA"], status_in: ["FINISHED", "RELEASING"], ...(SUIVI[tri] && { popularity_greater: SUIVI[tri] }), ...reste } as Filtre;
  const query = `{${choisis.length ? `c:Page(perPage:50){media(type:ANIME,id_in:[${choisis.join()}]){${champs}}}` : ""}${
    !f
      ? ""
      : studio
        ? `Studio(id:${studio}){media(sort:${TRIS[tri]},isMain:true,page:${n},perPage:50){pageInfo{hasNextPage}nodes{type ${champs}}}}`
        : `Page(page:${n},perPage:50){pageInfo{hasNextPage}media(type:ANIME,isAdult:false,sort:${TRIS[tri]},${Object.entries(filtre).map(arg).join()}){${champs}}}`
  }}`;
  const d = await anilist(query);
  const l = studio ? d.Studio.media : d.Page;
  return { media: l?.nodes ?? l?.media ?? [], encore: !!l?.pageInfo.hasNextPage, choisis: d.c?.media ?? [] };
}

/** Une deuxieme saison n'est pas un autre anime : la premiere suffit. Sauf dans ce qui vient de sortir ou se regarde en ce moment. */
const avant = (m: any): number[] => m.relations.edges.filter((e: any) => e.relationType === "PREQUEL" && e.node.format !== "MOVIE").map((e: any) => e.node.id);
const suiteDe = (m: any) => avant(m).length > 0;
const garde = (m: any, tri: Tri) =>
  (!m.type || m.type === "ANIME") &&
  !m.isAdult &&
  !["MUSIC", "SPECIAL", "OVA"].includes(m.format) &&
  ["FINISHED", "RELEASING"].includes(m.status) &&
  m.popularity > SUIVI[tri] &&
  (tri === "tendances" || tri === "recents" || !suiteDe(m));

/** Ou l'on en est, pour une playlist et un classement. `s` : combien il plairait, pour « Pour toi ». */
export type Curseur = { page: number; reste: (AnimePlaylist & { s?: number })[]; fini: boolean };
export const depart = (): Curseur => ({ page: 1, reste: [], fini: false });

/**
 * Les `n` animes suivants du classement, sans ceux deja montres. Leve si AniList ne repond pas.
 * « Pour toi » : notre selection (`choisis`) et les plus connus du sujet, ranges selon les gouts, sans ce qui est deja vu.
 */
export async function suite(p: Playlist, tri: Exclude<Tri, "sortie">, c: Curseur, montres: Set<number>, gouts?: Gouts | null, choisis: number[] = [], n = 24): Promise<{ l: AnimePlaylist[]; c: Curseur }> {
  let { page: k, fini } = c;
  const pris = new Set(montres);
  let l = c.reste.filter((a) => !pris.has(a.id));
  l.forEach((a) => pris.add(a.id));
  const ajoute = (m: any, choisi: boolean) => {
    if (pris.has(m.id) || gouts?.vus.has(m.id) || !(choisi || garde(m, tri))) return;
    // De notre selection, une suite seulement s'il a vu la saison d'avant.
    if (gouts && choisi && suiteDe(m) && !avant(m).some((id) => gouts.vus.has(id))) return;
    pris.add(m.id);
    /* L'annee de sortie, pas celle de la saison : un anime d'hiver sorti fin decembre aurait l'air mal range. */
    const annee = tri === "recents" ? (m.startDate?.year ?? m.seasonYear) : (m.seasonYear ?? m.startDate?.year);
    l.push({ id: m.id, title: m.title, cover: m.coverImage.extraLarge, color: m.coverImage.color, note: m.averageScore, pop: m.popularity, annee: annee ?? null, eps: m.episodes, duree: m.duration, format: m.format, status: m.status, genres: m.genres.slice(0, 3), ...(gouts && { s: plairait(gouts, m) + (choisi ? CHOISI : 0) }) });
  };
  // Trois pages au plus par appui : AniList compte les demandes.
  for (let i = 0; i < 3 && l.length < n && !fini; i++) {
    const r = await page(FILTRES[p.cle], tri, k, k === 1 ? choisis : []);
    k++;
    fini = !r.encore;
    r.choisis.forEach((m) => ajoute(m, true));
    r.media.forEach((m) => ajoute(m, false));
  }
  if (gouts) l.sort((a, b) => b.s! - a.s!);
  return { l: l.slice(0, n), c: { page: k, reste: l.slice(n), fini: fini && l.length <= n } };
}
