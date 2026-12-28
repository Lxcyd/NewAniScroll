/**
 * Un element, un fichier (docs/COMPOSANTS.md). Refuse une ligne de reglage dessinee hors de
 * components/settings/Lignes.tsx, un `<input type="range">` hors de
 * components/shared/Curseur.tsx, et toute barre de defilement habillee hors de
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
const CURSEURS = ["components/shared/Curseur.tsx"];
const ko = [];
for (const f of fichiers) {
  let src;
  try { src = readFileSync(f, "utf8"); } catch { continue; } // supprime, pas encore indexe
  src = src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")); // un commentaire n'habille rien
  if (!CURSEURS.includes(f) && !f.endsWith(".css"))
    for (const m of src.matchAll(/type=(?:\{?["'])range["']/g)) ko.push(`${f}:${src.slice(0, m.index).split("\n").length} : curseur hors de components/shared/Curseur.tsx`);
  for (const re of REGLES)
    for (const m of src.matchAll(re)) ko.push(`${f}:${src.slice(0, m.index).split("\n").length} : « ${m[0]} »`);
}
/* Les parametres : leurs lignes, leurs curseurs et leurs boutons ne se dessinent que dans Lignes.tsx. */
for (const f of fichiers.filter((f) => /^components\/settings\/(?!Lignes|Reglages|FenetreLecteurs)/.test(f)))
  for (const m of readFileSync(f, "utf8").matchAll(/<(?:Curseur|CaseNombre)\b|divide-y|role="(?:switch|radiogroup)"/g)) ko.push(`${f} : « ${m[0]} », a prendre dans components/settings/Lignes.tsx`);
/* Deux pertes deja arrivees (25/12/2026) : la fine transparente au repos, la fiche sans sa barre. */
if (/::-webkit-scrollbar-thumb[^{]*\{[^}]*background:\s*(transparent|none)/.test(readFileSync("styles/scrollbar.css", "utf8"))) ko.push("styles/scrollbar.css : une barre invisible");
for (const f of ["pages/en/anime/[...id].tsx", "pages/en/profile/[user].tsx", "components/profile/LocalProfile.tsx"])
  if (!readFileSync(f, "utf8").includes("<PageScrollbar")) ko.push(`${f} : sa barre de page (<PageScrollbar />) a disparu`);
console.log(ko.length ? `check-composants : ${ko.length} probleme(s). La barre de defilement vit dans styles/scrollbar.css, le curseur dans Curseur.tsx (docs/COMPOSANTS.md)\n${ko.join("\n")}` : "check-composants : OK");
process.exit(ko.length ? 1 : 0);
