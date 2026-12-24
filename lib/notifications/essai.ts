import type { Notif } from "./types";

/** La notification du bouton « Envoyer un essai » : une vraie, avec une image deja dessinee
    (tools/notifs/dessine-essai.mts). */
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
export const imageEssai = (langue: "fr" | "en") => `/notifs/essai-${langue}.jpg`;
