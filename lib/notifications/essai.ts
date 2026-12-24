import type { Notif } from "./types";

/** L'exemple montre par la fenetre d'activation, et premiere des alertes d'essai. */
export const ESSAI: Notif = {
  cle: "essai",
  genre: "episode",
  creeLe: 0,
  ep: 8,
  langue: "vostfr",
  oeuvre: {
    id: 154587,
    titre: { english: "Frieren: Beyond Journey’s End", romaji: "Sousou no Frieren" },
    affiche: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg",
    banniere: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg",
  },
};
