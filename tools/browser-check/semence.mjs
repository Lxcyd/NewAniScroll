/** Donnees fictives d'un invite (liste, historique, progression) pour les bancs.
 *  node tools/browser-check/semence.mjs > fichier.json   → STOCKAGE de mobile-boites.mjs */
const TITRES = [[154587, "Frieren: Beyond Journey’s End", "CURRENT", 12, 28], [21, "ONE PIECE", "CURRENT", 1100, null], [16498, "Attack on Titan", "COMPLETED", 25, 25], [101922, "Demon Slayer: Kimetsu no Yaiba", "COMPLETED", 26, 26], [113415, "JUJUTSU KAISEN", "COMPLETED", 24, 24], [1535, "Death Note", "PAUSED", 10, 37], [21459, "My Hero Academia", "PLANNING", 0, 13], [5114, "Fullmetal Alchemist: Brotherhood", "COMPLETED", 64, 64], [9253, "Steins;Gate", "COMPLETED", 24, 24], [20605, "Tokyo Ghoul", "DROPPED", 6, 12], [20, "Naruto", "REPEATING", 40, 220], [21519, "Your Name.", "COMPLETED", 1, 1]];
export const LISTE = Object.fromEntries(TITRES.map(([id, nom, status, progress, total], i) => [id, { mediaId: id, status, score: status === "COMPLETED" ? 7.5 + (i % 3) : null, progress, total, title: { english: nom, romaji: nom, userPreferred: nom }, coverImage: null, startedAt: null, completedAt: null, notes: null, updatedAt: 1.78e12 - i * 864e5, genres: ["Action", i % 2 ? "Drama" : "Fantasy"], tags: ["Shounen", "Magic"], year: 2000 + i * 2, format: i === 11 ? "MOVIE" : "TV", mediaStatus: total ? "FINISHED" : "RELEASING", studio: "MADHOUSE" }]));
export const HISTORIQUE = Object.fromEntries(TITRES.slice(0, 4).map(([id, nom], i) => [`x-${id}-${i + 2}`, { watchId: `x-${id}-${i + 2}`, aniId: String(id), aniTitle: nom, title: `Episode ${i + 2}`, image: "", episode: i + 2, duration: 1440, timeWatched: 300 * (i + 1), provider: "x", dub: false, createdAt: new Date(Date.now() - i * 864e5).toISOString(), nextId: `x-${id}-${i + 3}`, nextNumber: i + 3 }]));
const jour = 864e5;
export const STOCKAGE = {
  "aniscroll:localList": LISTE,
  artplayer_settings: HISTORIQUE,
  "aniscroll:progress": Object.fromEntries(TITRES.slice(0, 4).map(([id], i) => [`${id}:${i + 2}`, { time: 300 * (i + 1), duration: 1440, updatedAt: Date.now() - i * jour }])),
};
if (process.argv[1]?.endsWith("semence.mjs")) console.log(JSON.stringify(STOCKAGE));
