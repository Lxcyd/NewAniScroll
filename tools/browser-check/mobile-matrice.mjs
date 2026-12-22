/**
 * mobile-audit.mjs sur plusieurs pages ET plusieurs ecrans, en parallele.
 *
 *   node tools/browser-check/mobile-matrice.mjs <base> <dossier> <chemin...>
 *   TAILLES=390x844,820x1180  (defaut : les six tailles de docs/mobile)
 *   POOL=4                    (navigateurs ouverts en meme temps)
 *
 * Un Chrome par couple taille x page, donc aucun etat partage entre deux
 * mesures. Captures dans <dossier>/<taille>/, resume trie a la fin. Sortie 1 si
 * une page deborde de l'ecran. Les autres variables de mobile-audit (ACTION,
 * SONDE, VUE, TRANCHES, COOKIE...) passent telles quelles.
 */
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const [base, dossier, ...chemins] = process.argv.slice(2);
if (!base || !dossier || !chemins.length) {
  console.error("usage : node tools/browser-check/mobile-matrice.mjs <base> <dossier> <chemin...>");
  process.exit(2);
}
const TAILLES = (process.env.TAILLES || "390x844,360x780,430x932,844x390,820x1180,1180x820").split(",");
const POOL = Number(process.env.POOL || 4);
const audit = join(dirname(fileURLToPath(import.meta.url)), "mobile-audit.mjs");
let port = 9500 + Math.floor(Math.random() * 300);
const taches = TAILLES.flatMap((t) => chemins.map((c) => ({ t, c })));
const sorties = [];

async function ouvrier() {
  for (let x; (x = taches.shift()); ) {
    const [w, h] = x.t.split("x");
    const slug = x.c.replace(/[^a-z0-9]+/gi, "_") || "racine";
    const out = join(dossier, x.t, slug);
    let texte = "";
    const code = await new Promise((fin) => {
      const p = spawn(process.execPath, [audit, base, out, x.c], {
        env: { TRANCHES: "2", ...process.env, MOBILE_W: w, MOBILE_H: h, CDP_PORT: String(port++) },
      });
      p.stdout.on("data", (d) => (texte += d));
      p.stderr.on("data", (d) => (texte += d));
      p.on("close", fin);
    });
    let r = null;
    try { r = JSON.parse(readFileSync(join(out, "rapport.json"), "utf8"))[0]; } catch {}
    sorties.push({ ...x, code, texte, r });
  }
}
await Promise.all(Array.from({ length: POOL }, ouvrier));
let mauvais = 0;
sorties.sort((a, b) => a.c.localeCompare(b.c) || a.t.localeCompare(b.t));
for (const s of sorties) {
  const ko = s.code !== 0 || !s.r || s.r.largeurDoc > s.r.ecran + 1;
  if (ko) mauvais++;
  console.log(`${ko ? "✗" : "✓"} ${s.t.padEnd(9)} ${s.c}` + (s.r ? `  doc ${s.r.largeurDoc}  hors-ecran ${s.r.nbDeborde}  cibles<40 ${s.r.ciblesPetites}  textes<11 ${s.r.texteMini}` : `  ECHEC ${s.texte.slice(-200)}`));
  const sonde = s.texte.match(/sonde → .*/g);
  if (sonde) console.log("     " + sonde.join("\n     "));
}
process.exit(mauvais ? 1 : 0);
