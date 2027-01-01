// Usage : node tools/checks/check-playlists.mjs
// Les playlists (lib/playlists) : images et titres la dans les deux langues, adresses uniques, aucun
// anime en double, aucune liste presque vide, `contenu.json` jamais envoye au navigateur.
import { existsSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";
const lis = (f) => JSON.parse(readFileSync(f, "utf8"));
const cat = lis("lib/playlists/catalogue.json"), { listes, animes } = lis("lib/playlists/contenu.json"), fautes = [];
const dit = (ok, m) => ok || fautes.push(m);
for (const cle of ["cle", "slug"]) dit(new Set(cat.map((p) => p[cle])).size === cat.length, `${cle} en double`);
for (const p of cat) {
  for (const f of [`t/${p.cle}.webp`, `g/${p.cle}.webp`, p.titre.fr[0], p.titre.en[0]]) dit(existsSync(`public/playlists/${f}`), `${p.cle} : ${f} manque`);
  for (const l of ["fr", "en"]) dit(p.nom[l] && p.phrase[l], `${p.cle} : texte ${l} manquant`);
  dit(/^[a-z0-9-]+$/.test(p.slug), `${p.cle} : adresse ${p.slug}`);
  const l = listes[p.cle] ?? [];
  dit(l.length >= (p.famille === "univers" ? 2 : 5), `${p.cle} : ${l.length} animes`);
  dit(new Set(l).size === l.length, `${p.cle} : anime en double`);
  for (const id of l) dit(animes[id]?.cover && animes[id]?.title?.romaji, `${p.cle} : anime ${id} incomplet`);
}
/* 350 Ko : seulement dans getStaticProps / getServerSideProps, que Next retire du navigateur. */
const pages = execSync('git grep -l --untracked "playlists/contenu" -- "*.ts" "*.tsx" || true').toString().split("\n").filter(Boolean);
for (const f of pages) dit(/^(pages|tools)\//.test(f), `${f} importe contenu.ts : a lire dans une page, cote serveur`);
if (fautes.length) { console.error(fautes.join("\n")); process.exit(1); }
console.log(`playlists : ${cat.length} listes, ${Object.keys(animes).length} animes, tout est la`);
