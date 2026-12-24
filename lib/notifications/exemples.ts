import { ESSAI } from "./essai";
import type { Notif, Oeuvre } from "./types";

/** De quoi voir chaque forme de carte (apercu des reglages, /en/lab/notifs). */
const m = "https://s4.anilist.co/file/anilistcdn/media/anime/";
const o = (id: number, english: string, romaji: string, affiche: string, banniere?: string): Oeuvre => ({
  id, titre: { english, romaji }, affiche: `${m}cover/large/${affiche}`, banniere: banniere ? `${m}banner/${banniere}` : null,
});
export const OP = o(21, "ONE PIECE", "ONE PIECE", "bx21-ELSYx3yMPcKM.jpg", "21-wf37VakJmZqs.jpg");
export const KIMETSU = o(101922, "Demon Slayer: Kimetsu no Yaiba", "Kimetsu no Yaiba", "bx101922-WBsBl0ClmgYL.jpg", "101922-33MtJGsUSxga.jpg");
export const MUSHOKU = o(166873, "Mushoku Tensei: Jobless Reincarnation Season 2 Part 2", "Mushoku Tensei II: Isekai Ittara Honki Dasu Part 2", "bx166873-xO0BRPkmwFll.png", "166873-GTi5imE5skM2.jpg");
export const FRIEREN2 = o(182255, "Frieren: Beyond Journey’s End Season 2", "Sousou no Frieren 2nd Season", "bx182255-butzrqd4I0aC.jpg", "182255-wyHvp6zJbWsO.jpg");
const FRIEREN = ESSAI.oeuvre!;
const ami = { nom: "Haru", tag: "0000", avatar: "/icon-192.png" };

const H = 3_600_000;
export const exemples = (now: number): Notif[] => {
  const e = (x: Omit<Notif, "cle" | "creeLe">, h: number, lu = false): Notif => ({ cle: `ex-${x.genre}-${h}`, creeLe: now - h * H, luLe: lu ? now : null, ...x });
  return [
    e({ genre: "episode", oeuvre: FRIEREN, ep: 8, langue: "vostfr" }, 0.2),
    e({ genre: "suite-annoncee", oeuvre: FRIEREN2, avant: FRIEREN }, 2),
    e({ genre: "episode", oeuvre: OP, ep: 1160, n: 3, langue: "vf" }, 5),
    e({ genre: "avoir-debut", oeuvre: MUSHOKU, langue: "vostfr" }, 9),
    e({ genre: "saison-complete", oeuvre: { ...KIMETSU, banniere: null }, n: 26 }, 20),
    e({ genre: "ami-invite", oeuvre: KIMETSU, ami, lien: "/en" }, 22),
    e({ genre: "ami-demande", ami, lien: "/en" }, 23),
    e({ genre: "resume-soir", autres: [OP, KIMETSU, MUSHOKU], n: 3 }, 26),
    e({ genre: "suite-date", oeuvre: FRIEREN2, date: now + 40 * 24 * H }, 30, true),
    e({ genre: "episode", oeuvre: MUSHOKU, ep: 12, langue: "vostfr" }, 80, true),
  ];
};
