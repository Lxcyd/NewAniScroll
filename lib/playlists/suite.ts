/**
 * LES CLASSEMENTS D'UNE PLAYLIST et « Voir plus » (Luc, 01/01/2027) : tout le genre, le theme, le studio…, dans le vrai ordre
 * d'AniList, et pas seulement nos 24 animes remis en ordre. Calcules chaque nuit (tools/playlists/rangs.ts) : les 24 premiers
 * de chaque ordre sont deja dans la page, 72 dans /api/v2/playlist-rangs. Plus loin, ou sans eux : le navigateur demande a AniList.
 * Un univers est deja complet : pas de suite.
 */
import { ANILIST_ENDPOINT } from "@/lib/anilist/endpoint";
import { timeoutSignal } from "@/lib/net/timeoutSignal";
import type { AnimePlaylist, Playlist } from ".";

/** « Pour toi » : notre selection, la meme pour tous (Luc, 01/01/2027) ; puis les vrais classements d'AniList. `sortie` : un univers, dans l'ordre ou le regarder. */
export type Tri = "toi" | "tendances" | "note" | "recents" | "sortie";
type Filtre = Record<string, string | number | string[] | number[]> & { studio?: number };

const genre = (...g: string[]): Filtre => ({ genre_in: g });
const tag = (...t: string[]): Filtre => ({ tag_in: t, minimumTagRank: 55 });
/** AniList compare des dates AAAAMMJJ, bornes exclues. */
const ans = (de: number, a?: number): Filtre => ({ startDate_greater: (de - 1) * 10000 + 1231, ...(a && { startDate_lesser: a * 10000 }) });
export const FILTRES: Record<string, Filtre> = {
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

const TRIS: Record<Exclude<Tri, "sortie">, string> = { toi: "POPULARITY_DESC", tendances: "TRENDING_DESC", note: "SCORE_DESC", recents: "START_DATE_DESC" };
const MOTS = new Set(["format_in", "status_in"]);
const arg = ([k, v]: [string, unknown]) => `${k}:${MOTS.has(k) ? `[${(v as string[]).join()}]` : JSON.stringify(v)}`;
const CHAMPS = "id title{romaji english}coverImage{extraLarge color}averageScore popularity seasonYear startDate{year month day}trending episodes duration format status isAdult genres relations{edges{relationType node{format}}}";
/** Un anime trop peu suivi n'a pas de vraie note : il passerait devant tout le monde. */
const SUIVI: Record<Tri, number> = { toi: 0, tendances: 0, note: 3000, recents: 500, sortie: 0 };

/** De quoi remettre ensemble plusieurs classements : AniList range dans cet ordre. */
const RANG: Record<Exclude<Tri, "sortie">, (m: any) => number> = {
  toi: (m) => m.popularity ?? 0, tendances: (m) => m.trending ?? 0, note: (m) => m.averageScore ?? 0,
  recents: (m) => (m.startDate?.year ?? 0) * 10000 + (m.startDate?.month ?? 0) * 100 + (m.startDate?.day ?? 0),
};
type Recu = { media: any[]; encore: boolean; seuil: number };
/**
 * Une page du classement. Pour AniList, `tag_in: [a, b]` veut dire a ET b (mesure le 01/01/2027 : « Strategie » n'avait
 * aucun anime) : un classement par tag, puis tout ensemble. `seuil` : en dessous, un autre tag peut encore passer devant.
 */
async function page({ studio, tag_in, ...reste }: Filtre, tri: Exclude<Tri, "sortie">, n: number): Promise<Recu> {
  const filtre = { format_in: ["TV", "TV_SHORT", "MOVIE", "ONA"], status_in: ["FINISHED", "RELEASING"], ...(SUIVI[tri] && { popularity_greater: SUIVI[tri] }), ...reste } as Filtre;
  const un = (f: object) => `Page(page:${n},perPage:50){pageInfo{hasNextPage}media(type:ANIME,isAdult:false,sort:${TRIS[tri]},${Object.entries(f).map(arg).join()}){${CHAMPS}}}`;
  const query = studio
    ? `{a0:Studio(id:${studio}){media(sort:${TRIS[tri]},isMain:true,page:${n},perPage:50){pageInfo{hasNextPage}nodes{type ${CHAMPS}}}}}`
    : `{${(tag_in ? (tag_in as string[]).map((t) => ({ ...filtre, tag_in: [t] })) : [filtre]).map((f, i) => `a${i}:${un(f)}`).join()}}`;
  const r = await fetch(ANILIST_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }), signal: timeoutSignal(12_000) });
  const { data } = await r.json();
  const pages = Object.values(data ?? {}).map((x: any) => (studio ? x?.media : x));
  if (!r.ok || !pages.length || pages.some((x) => !x)) throw new Error("AniList muet");
  const suivent = pages.filter((x) => x.pageInfo.hasNextPage && x.media?.length);
  const media = pages.flatMap((x) => x.nodes ?? x.media ?? []);
  if (pages.length > 1) media.sort((a, b) => RANG[tri](b) - RANG[tri](a));
  return { media, encore: pages.some((x) => x.pageInfo.hasNextPage), seuil: pages.length > 1 ? Math.max(-1, ...suivent.map((x) => RANG[tri](x.media.at(-1)))) : -1 };
}

/** Une deuxieme saison n'est pas un autre anime : la premiere suffit. Sauf dans ce qui vient de sortir ou se regarde en ce moment. */
const suiteDe = (m: any) => m.relations.edges.some((e: any) => e.relationType === "PREQUEL" && e.node.format !== "MOVIE");
const garde = (m: any, tri: Tri) =>
  (!m.type || m.type === "ANIME") &&
  !m.isAdult &&
  !["MUSIC", "SPECIAL", "OVA"].includes(m.format) &&
  ["FINISHED", "RELEASING"].includes(m.status) &&
  m.popularity > SUIVI[tri] &&
  (tri === "tendances" || tri === "recents" || !suiteDe(m));

const versCarte = (m: any, tri: Tri): AnimePlaylist => {
  /* L'annee de sortie, pas celle de la saison : un anime d'hiver sorti fin decembre aurait l'air mal range. */
  const annee = tri === "recents" ? (m.startDate?.year ?? m.seasonYear) : (m.seasonYear ?? m.startDate?.year);
  return { id: m.id, title: m.title, cover: m.coverImage.extraLarge, color: m.coverImage.color, note: m.averageScore, pop: m.popularity, annee: annee ?? null, eps: m.episodes, duree: m.duration, format: m.format, status: m.status, genres: m.genres.slice(0, 3) };
};

/* ── AniList muet : le meme classement, tire de notre base (pages/api/v2/playlist-secours.ts). ── */
/** Ce que les noms de plateformes veulent dire dans la base. */
const SITES: Record<number, string> = { 5: "Crunchyroll", 10: "Netflix", 21: "Amazon Prime Video", 261: "Prime Video", 118: "Disney Plus" };
/** Le filtre d'AniList, applique a un anime de la base. */
function correspond(m: any, f: Filtre): boolean {
  const g: string[] = m.genres ?? [];
  const date = RANG.recents(m);
  const tests: Record<string, (v: any) => boolean> = {
    genre_in: (v) => v.every((x: string) => g.includes(x)), genre_not_in: (v) => !v.some((x: string) => g.includes(x)),
    tag_in: (v) => (m.tags ?? []).some((t: any) => v.includes(t.name) && t.rank >= ((f.minimumTagRank as number) ?? 18)), minimumTagRank: () => true,
    studio: (v) => (m.studios?.edges ?? []).some((e: any) => e.isMain && e.node?.id === v),
    licensedById_in: (v) => (m.externalLinks ?? []).some((e: any) => v.some((id: number) => SITES[id] === e.site)),
    format_in: (v) => v.includes(m.format), averageScore_greater: (v) => m.averageScore > v,
    episodes_lesser: (v) => m.episodes && m.episodes < v, episodes_greater: (v) => m.episodes > v, duration_lesser: (v) => m.duration && m.duration < v,
    popularity_lesser: (v) => m.popularity < v, startDate_greater: (v) => date > v, startDate_lesser: (v) => date < v,
  };
  return Object.entries({ format_in: ["TV", "TV_SHORT", "MOVIE", "ONA"], ...f }).every(([k, v]) => tests[k]?.(v));
}
export const secours = (cle: string, tri: Exclude<Tri, "sortie">, base: any[]): AnimePlaylist[] =>
  base
    .filter((m) => m.coverImage?.extraLarge && garde(m, tri) && correspond(m, FILTRES[cle]))
    .sort((a, b) => RANG[tri](b) - RANG[tri](a))
    .slice(0, 120)
    .map((m) => versCarte(m, tri));

/** Ou l'on en est, pour une playlist et un classement. `k` : son rang, pour ceux qui attendent leur tour ; `seuil` : voir `page` ;
    `bas` : le dernier montre ; `nuit` : la suite est dans le classement calcule la nuit (lib/db/playlistRangs.ts). */
type Attend = { a: AnimePlaylist; k: number };
export type Curseur = { page: number; reste: Attend[]; fini: boolean; seuil: number; bas?: AnimePlaylist; nuit?: boolean };
export type TriAnilist = Exclude<Tri, "sortie">;
export const depart = (): Curseur => ({ page: 1, reste: [], fini: false, seuil: -1 });
/** Plus rien a montrer : ni chez AniList (`fini`), ni en attente. */
export const epuise = (c: Curseur) => c.fini && !c.reste.length;
/** Combien de ceux qui attendent ont deja leur place definitive. */
const surs = (c: Curseur) => (c.fini ? c.reste.length : c.reste.filter((x) => x.k >= c.seuil).length);

/** Demande a AniList, trois pages au plus (il compte les demandes), jusqu'a ce que `n` animes attendent a leur place. Leve s'il est muet. */
export async function remplis(cle: string, tri: TriAnilist, c: Curseur, montres: Set<number>, n: number): Promise<Curseur> {
  const pris = new Set(montres);
  const reste = c.reste.filter((x) => !pris.has(x.a.id));
  reste.forEach((x) => pris.add(x.a.id));
  const r: Curseur = { page: c.page, reste, fini: c.fini, seuil: c.seuil, bas: c.bas };
  for (let i = 0; i < 3 && !r.fini && surs(r) < n; i++) {
    const recu = await page(FILTRES[cle], tri, r.page++);
    r.fini = !recu.encore;
    for (const m of recu.media) {
      if (pris.has(m.id) || !garde(m, tri)) continue;
      pris.add(m.id);
      reste.push({ a: versCarte(m, tri), k: RANG[tri](m) });
    }
    r.seuil = recu.seuil;
    if ((FILTRES[cle].tag_in as string[] | undefined)?.[1]) reste.sort((a, b) => b.k - a.k);
  }
  return r;
}
/** Les `n` suivants, et ou l'on en est apres. */
export function tire(c: Curseur, n = 24): { l: AnimePlaylist[]; c: Curseur } {
  const montre = Math.min(n, surs(c) || c.reste.length);
  const l = c.reste.slice(0, montre).map((x) => x.a);
  return { l, c: { ...c, reste: c.reste.slice(montre), bas: l.at(-1) ?? c.bas } };
}

/** Le classement de la nuit, demande une fois par page ouverte ; le bord de Vercel le garde un jour. */
const nuits = new Map<string, Promise<Curseur>>();
export function prepare(cle: string, tri: TriAnilist): Promise<Curseur> {
  const id = `${cle} ${tri}`;
  let p = nuits.get(id);
  if (!p) {
    p = fetch(`/api/v2/playlist-rangs?cle=${cle}&tri=${tri}`, { signal: timeoutSignal(8_000) }).then(async (r) => {
      const c = r.ok && (await r.json()).c;
      if (!c) throw new Error("pas de classement de la nuit");
      return c;
    });
    nuits.set(id, p);
    p.catch(() => nuits.delete(id));
  }
  return p;
}

/** Les `n` animes suivants du classement, sans ceux deja montres (`montres`, dans l'ordre). Leve si ni AniList ni notre base ne repondent. */
export async function suite(p: Playlist, tri: TriAnilist, c: Curseur, montres: Set<number>, n = 24): Promise<{ l: AnimePlaylist[]; c: Curseur }> {
  try {
    const ici = c.nuit ? { ...(await prepare(p.cle, tri).catch(depart)), bas: c.bas } : c;
    return tire(await remplis(p.cle, tri, ici, montres, n), n);
  } catch {
    const r = await fetch(`/api/v2/playlist-secours?cle=${p.cle}&tri=${tri}`, { signal: timeoutSignal(15_000) });
    const base: AnimePlaylist[] = r.ok ? (await r.json()).animes : [];
    if (!base.length) throw new Error("AniList et la base muets");
    // « Voir plus » reprend apres le dernier montre : les dates et les notes restent dans l'ordre.
    const dernier = tri === "toi" ? -1 : base.map((a) => montres.has(a.id)).lastIndexOf(true);
    const apres = (a: AnimePlaylist) => !c.bas || (tri === "note" ? (a.note ?? 0) <= (c.bas.note ?? 0) : tri !== "recents" || (a.annee ?? 0) <= (c.bas.annee ?? 0));
    const suivants = base.slice(dernier + 1).filter((a) => !montres.has(a.id) && apres(a));
    return { l: suivants.slice(0, n), c: { seuil: -1, page: 1, reste: suivants.slice(n).map((a) => ({ a, k: 0 })), fini: true } };
  }
}
