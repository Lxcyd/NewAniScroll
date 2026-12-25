/**
 * Un element, un fichier (docs/COMPOSANTS.md). Refuse toute barre de defilement habillee hors de
 * styles/scrollbar.css. La cacher (`scrollbar-width: none`, `display: none`) reste permis partout.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const REGLES = [
  /scrollbar-width\s*:\s*(?!none)[\w-]+/g,
  /scrollbar-color\s*:/g,
  /::-webkit-scrollbar-(?:thumb|track|corner|button)/g,
  /scrollbarColor\s*:|scrollbarWidth\s*:\s*["'`](?!none)/g,
  /(?<![\w-])scrollbar-(?:thin|thumb|track)(?![\w])/g,
];
const fichiers = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "styles", "components", "pages", "lib"], { encoding: "utf8" })
  .split("\n").filter((f) => /\.(css|tsx?|jsx?)$/.test(f) && f !== "styles/scrollbar.css");
const ko = [];
for (const f of fichiers) {
  let src;
  try { src = readFileSync(f, "utf8"); } catch { continue; } // supprime, pas encore indexe
  src = src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")); // un commentaire n'habille rien
  for (const re of REGLES)
    for (const m of src.matchAll(re)) ko.push(`${f}:${src.slice(0, m.index).split("\n").length} : « ${m[0]} »`);
}
console.log(ko.length ? `check-composants : ${ko.length} probleme(s), la barre de defilement vit dans styles/scrollbar.css (docs/COMPOSANTS.md)\n${ko.join("\n")}` : "check-composants : OK");
process.exit(ko.length ? 1 : 0);
