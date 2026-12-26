import type { EpisodeRow } from "@/components/anime/v2/Episodes";
import { ESSAI } from "@/lib/notifications/essai";
import type { ProfileEntry } from "@/lib/profile/types";

/** L'exemple de toutes les explications : de vrais titres et de vraies images, aux adresses que le site
    utilise deja (AniList, ani.zip, YouTube). Rien n'est copie chez nous. */
const TVDB = "https://artworks.thetvdb.com/banners/v4/episode/";
const ANILIST = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/";
export const { affiche: AFFICHE, banniere: BANNIERE, titre: TITRE } = ESSAI.oeuvre as { affiche: string; banniere: string; titre: { english: string; romaji: string } };
export const TRAILER = "tR8YH0G67Rk";
export const LOGO = "https://artworks.thetvdb.com/banners/v4/series/424536/clearlogo/696a802a5aa22.png";

const ep = (number: number, title: string, img: string, aired: string, duration: number): EpisodeRow => ({ number, id: `demo-${number}`, title, ownTitle: true, duration, img: TVDB + img, aired });
export const EPISODES = [
  ep(1, "The Journey’s End", "9350138/screencap/6516db4c3a389.jpg", "2023-09-29", 26),
  ep(2, "It Didn’t Have to Be Magic…", "9993737/screencap/6516dba58b3fb.jpg", "2023-09-29", 26),
  ep(3, "Killing Magic", "9993738/screencap/6516dbf654876.jpg", "2023-09-29", 25),
  ep(4, "The Land Where Souls Rest", "9993739/screencap/6516dc5905a4d.jpg", "2023-09-29", 26),
  ep(5, "Phantoms of the Dead", "9993740/screencap/651c1d2bb51d0.jpg", "2023-10-06", 25),
  ep(8, "Frieren the Slayer", "9993743/screencap/6537f02d13812.jpg", "2023-10-27", 25),
];
/** `demo` n'est pas un numero : les listes ne demandent rien au serveur pour lui. */
export const INFO = { id: "demo", title: TITRE, bannerImage: BANNIERE, coverImage: { extraLarge: AFFICHE, large: AFFICHE }, duration: 24 } as any;

const entree = (mediaId: number, english: string, romaji: string, cover: string, total: number, year: number, studio: string, status: string, progress: number, score: number | null): ProfileEntry =>
  ({ mediaId, status, progress, score, total, title: { english, romaji }, cover, format: "TV", year, studio }) as ProfileEntry;
export const FRIEREN = entree(154587, TITRE.english, TITRE.romaji, AFFICHE, 28, 2023, "MADHOUSE", "CURRENT", 8, 9);
export const AUTRES = [
  entree(171018, "DAN DA DAN", "Dandadan", `${ANILIST}bx171018-60q1B6GK2Ghb.jpg`, 12, 2024, "Science SARU", "CURRENT", 5, 8),
  entree(130003, "BOCCHI THE ROCK!", "Bocchi the Rock!", `${ANILIST}bx130003-HTDmeL4RGeJ4.png`, 12, 2022, "CloverWorks", "COMPLETED", 12, 9),
  entree(176496, "Solo Leveling Season 2", "Ore dake Level Up na Ken 2", `${ANILIST}bx176496-9BDMjAZGEbq4.png`, 13, 2025, "A-1 Pictures", "PLANNING", 0, null),
];
