/**
 * Garde-fou mobile (docs/mobile/README.md). Echoue si un fichier gagne :
 *   - une fenetre plein ecran (`fixed inset-0`) sans passer par le kit ;
 *   - un flou en direct qui reste actif au doigt ;
 *   - un element cale sous la barre du haut en px fixes (elle grandit sous
 *     l'encoche : var(--as-nav-h), styles/mobile.css).
 *
 * L'existant est compte par fichier dans check-mobile.json : on peut faire
 * moins, jamais plus. Apres une baisse voulue : `--maj`.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const BASE = new URL("./check-mobile.json", import.meta.url);
const REGLES = {
  fenetre: { re: /fixed inset-0/g, kit: true, aide: "utiliser AdaptiveDialog ou Sheet (docs/mobile/KIT.md)" },
  // `backdrop-blur`, `-sm` et `-md` sont neutralises au doigt par styles/mobile.css.
  flou: { re: /backdrop-blur-(?:lg|xl|2xl|3xl|\[)|(?<!Webkit)[bB]ackdropFilter:/g, aide: "retirer le flou au doigt (docs/mobile/PERFORMANCE.md)" },
  barre: { re: /["'`][^"'`\n]*\b(?:fixed|sticky)\b[^"'`\n]*(?<![\w-])top-(?:1[2-9]|2\d|\[(?:4[89]|[5-9]\d|1[0-3]\d)px\])(?![\w.])|\b(?:navH|NAV_H)\s*=\s*\d+/g, aide: "utiliser var(--as-nav-h) (docs/mobile/README.md)" },
};
const fichiers = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "components", "pages"], { encoding: "utf8" })
  .split("\n").filter((f) => /\.(tsx|jsx|js)$/.test(f) && !/^(pages\/admin|components\/admin|components\/mobile)\//.test(f));

const vu = {};
for (const [nom, { re, kit }] of Object.entries(REGLES)) {
  vu[nom] = {};
  for (const f of fichiers) {
    let src;
    try { src = readFileSync(f, "utf8"); } catch { continue; } // supprime, pas encore indexe
    if (kit && /@\/components\/mobile\/(Sheet|AdaptiveDialog)/.test(src)) continue;
    const n = (src.match(re) || []).length;
    if (n) vu[nom][f] = n;
  }
}
if (process.argv.includes("--maj")) {
  writeFileSync(BASE, JSON.stringify(vu, null, 1) + "\n");
  console.log("check-mobile : reference mise a jour");
  process.exit(0);
}
const base = JSON.parse(readFileSync(BASE, "utf8"));
const ko = [];
for (const [nom, { aide }] of Object.entries(REGLES))
  for (const [f, n] of Object.entries(vu[nom])) {
    const max = base[nom]?.[f] ?? 0;
    if (n > max) ko.push(`${f} : ${nom} ${n} (reference ${max}) — ${aide}`);
  }
console.log(ko.length ? `check-mobile : ${ko.length} probleme(s)\n${ko.join("\n")}` : "check-mobile : OK");
process.exit(ko.length ? 1 : 0);
