/**
 * « VOIR PLUS » AU BAS D'UNE PLAYLIST (Luc, 01/01/2027) : d'autres animes du meme genre, theme, studio… Demandes a AniList
 * par le navigateur, sans passer par Vercel. Un univers est deja complet : pas de suite.
 */
import { ANILIST_ENDPOINT } from "@/lib/anilist/endpoint";
import type { AnimePlaylist, Playlist } from ".";

export type Tri = "pop" | "note" | "recents" | "sortie";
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
export const aUneSuite = (p: Playlist) => p.cle in FILTRES;

const TRIS: Record<Tri, string> = { pop: "POPULARITY_DESC", note: "SCORE_DESC", recents: "START_DATE_DESC", sortie: "START_DATE" };
const MOTS = new Set(["format_in", "status_in"]);
const arg = ([k, v]: [string, unknown]) => `${k}:${MOTS.has(k) ? `[${(v as string[]).join()}]` : JSON.stringify(v)}`;
const CHAMPS = "id title{romaji english}coverImage{extraLarge color}averageScore popularity seasonYear startDate{year}episodes duration format status isAdult genres relations{edges{relationType node{format}}}";
/** Un anime trop peu suivi n'a ni vraie note ni date sure : il passerait devant tout le monde. */
const SUIVI = 3000;

async function page({ studio, ...f }: Filtre, tri: Tri, n: number): Promise<{ media: any[]; encore: boolean }> {
  const communs = `sort:${TRIS[tri]}`;
  const filtre = { format_in: ["TV", "TV_SHORT", "MOVIE", "ONA"], status_in: ["FINISHED", "RELEASING"], ...(tri !== "pop" && { popularity_greater: SUIVI }), ...f } as Filtre;
  const query = studio
    ? `{Studio(id:${studio}){media(${communs},isMain:true,page:${n},perPage:50){pageInfo{hasNextPage}nodes{type ${CHAMPS}}}}}`
    : `{Page(page:${n},perPage:50){pageInfo{hasNextPage}media(type:ANIME,isAdult:false,${communs},${Object.entries(filtre).map(arg).join()}){${CHAMPS}}}}`;
  const r = await fetch(ANILIST_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(12_000) });
  const d = (await r.json()).data;
  const l = studio ? d.Studio.media : d.Page;
  return { media: l.nodes ?? l.media, encore: l.pageInfo.hasNextPage };
}

/** Une deuxieme saison n'est pas un autre anime : la premiere suffit. */
const suiteDe = (m: any) => m.relations.edges.some((e: any) => e.relationType === "PREQUEL" && e.node.format !== "MOVIE");
const garde = (m: any, tri: Tri) =>
  (!m.type || m.type === "ANIME") && !m.isAdult && !["MUSIC", "SPECIAL", "OVA"].includes(m.format) && m.status !== "NOT_YET_RELEASED" && (tri === "pop" || m.popularity > SUIVI) && !suiteDe(m);

/** Ou l'on en est, pour une playlist et un tri. */
export type Curseur = { page: number; reste: AnimePlaylist[]; fini: boolean };
export const depart = (): Curseur => ({ page: 1, reste: [], fini: false });

/** Les `n` animes suivants, sans ceux deja montres. Leve si AniList ne repond pas. */
export async function suite(p: Playlist, tri: Tri, c: Curseur, montres: Set<number>, n = 24): Promise<{ l: AnimePlaylist[]; c: Curseur }> {
  let { page: k, fini } = c;
  let l = c.reste.filter((a) => !montres.has(a.id));
  // Trois pages au plus par appui : AniList compte les demandes.
  for (let i = 0; i < 3 && l.length < n && !fini; i++) {
    const { media, encore } = await page(FILTRES[p.cle], tri, k++);
    fini = !encore;
    l = l.concat(
      media
        .filter((m) => garde(m, tri) && !montres.has(m.id))
        .map((m) => ({ id: m.id, title: m.title, cover: m.coverImage.extraLarge, color: m.coverImage.color, note: m.averageScore, pop: m.popularity, annee: m.seasonYear ?? m.startDate?.year ?? null, eps: m.episodes, duree: m.duration, format: m.format, status: m.status, genres: m.genres.slice(0, 3) })),
    );
  }
  return { l: l.slice(0, n), c: { page: k, reste: l.slice(n), fini: fini && l.length <= n } };
}
