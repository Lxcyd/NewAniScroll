// La langue d'un fichier frembed (lib/watch/frembedAudio.js) : formes reelles relevees le 19/12/2026.
//   npx tsx tools/checks/check-frembed-audio.ts        (aucun reseau, aucune base)
import assert from "node:assert/strict";
import { frembedCarriesAudio } from "../../lib/watch/frembedAudio.js";

const son = (l?: string) => `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",${l ? `LANGUAGE="${l}",` : ""}NAME="${l || "und"}",DEFAULT=NO`;
const st = (l: string, force = false) => `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",LANGUAGE="${l}",NAME="x",FORCED=${force ? "YES" : "NO"}`;
const cas: [string, string[], string, string][] = [
  ["Ragna Crimson : piste inconnue, st complets", [son(), st("fra")], "Premium", "ja"],
  ["la meme, etiquetee", [son(), st("fra")], "Premium VOSTFR", "ja"],
  ["la meme, langue « und » ecrite", [son("und"), st("fra")], "Premium", "ja"],
  ["VF annoncee, piste inconnue, st complets", [son(), st("fra")], "Premium VF", "fr"],
  ["VF, piste inconnue, sans st", [son()], "Premium VF", "fr"],
  ["piste inconnue, st forces seulement", [son(), st("fra", true)], "Premium", "fr"],
  ["deux pistes inconnues (One Piece 62)", [son(), son(), st("fra")], "Premium", "fr"],
  ["son melange a l'image", [], "Free VF", "fr"],
  ["son melange, st complets, sans etiquette", [st("fre")], "", "fr"],
  ["japonais seul", [son("jpn"), st("fra")], "Premium", "ja"],
  ["francais seul, st complets", [son("fr"), st("fra")], "Premium", "fr"],
];
for (const [nom, lignes, label, attendu] of cas)
  for (const l of ["fr", "ja"])
    assert.equal(frembedCarriesAudio(["#EXTM3U", ...lignes].join("\n"), label, l), l === attendu, `${nom} (${l})`);
const bi = ["#EXTM3U", son("fr"), son("ja"), st("fra")].join("\n");
assert.ok(frembedCarriesAudio(bi, "Premium", "fr") && frembedCarriesAudio(bi, "Premium", "ja"), "bilingue : les deux chips");
console.log("check-frembed-audio : OK");
