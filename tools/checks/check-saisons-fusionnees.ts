// LES SAISONS QU'ON REUNIT (lib/anilist/saisonsFusionnees.ts) : Steel Ball Run, 1 + 11 episodes.
//   npx tsx tools/checks/check-saisons-fusionnees.ts        (aucun reseau, aucune base)
import assert from "node:assert/strict";
import {
  FUSIONS, assemble, dureeAmbigue, episodeReel, fusionDe, numeroAffiche, numeroReuni, partieDe,
  regroupeSaisons, sourceImages, totalAffiche, versionFiche, versionImages, voisinAilleurs,
} from "@/lib/anilist/saisonsFusionnees";

const [A, B, C] = [190327, 210482, 220622];

for (const f of FUSIONS) {
  const lignes = assemble(f, () => null, (id, number) => ({ id: `${id}-${number}`, number }));
  assert.deepEqual(lignes.map((l) => l.number), Array.from({ length: totalAffiche(f.principale)! }, (_, i) => i + 1), "numeros sans trou ni doublon");
  for (const l of lignes) {
    assert.equal(numeroAffiche(l.reel.id, l.reel.num), l.number);
    assert.deepEqual(episodeReel(f.principale, l.number), l.reel);
  }
  assert.ok(f.membres.some((m) => m.id === f.principale));
}
assert.equal(totalAffiche(B), 12);
assert.equal(numeroAffiche(B, 4), 5);
const garde = assemble(fusionDe(A)!, (id) => (id === B ? [{ number: 1, t: "x" }] : null), (_, number) => ({ number, t: "" }));
assert.equal(garde[1].t, "x", "l'episode 1 de la 2e fiche est la 2e ligne");

assert.deepEqual(voisinAilleurs(A, 1, 1), { id: B, num: 1 });
assert.deepEqual(voisinAilleurs(B, 1, -1), { id: A, num: 1 });
assert.equal(voisinAilleurs(B, 1, 1), null, "dans la meme fiche : la liste de la page suffit");
assert.equal(voisinAilleurs(B, 11, 1), null, "la partie 2 est une autre saison a l'ecran");
assert.equal(voisinAilleurs(A, 1, -1), null);
assert.ok(dureeAmbigue(A, 1) && dureeAmbigue(B, 1) && !dureeAmbigue(B, 2));

const s = (id: number, number: number, label = `Season ${number}`, episodes = 12) => ({ id, number, label, episodes, title: { english: String(id) } });
const jojo = [s(131942, 6), s(146722, 6, "Season 6 Part 2"), s(A, 7, "Season 7", 1), s(B, 8, "Season 8", 11), s(C, 9), s(999, 10)];
const vue = (ouverte?: number) => regroupeSaisons(jojo, ouverte).map((x) => `${x.id}:${x.number}:${x.label}:${x.episodes}`);
const suite = [`${C}:7:Season 7 Part 2:12`, "999:8:Season 8:12"];
const avant = ["131942:6:Season 6:12", "146722:6:Season 6 Part 2:12"];
assert.deepEqual(vue(131942), [...avant, `${A}:7:Season 7:12`, ...suite], "d'une autre saison : on entre par l'episode 1");
assert.deepEqual(vue(B), [...avant, `${B}:7:Season 7:12`, ...suite], "la fiche ouverte reste la ligne active");
const autre = [s(1, 1), s(2, 2)];
assert.equal(regroupeSaisons(autre, 1), autre, "les autres franchises : rien ne bouge");
assert.deepEqual(numeroReuni({ number: 8, total: 9 }, regroupeSaisons(jojo.slice(0, 5), B), B), { number: 7, total: 7 });
assert.deepEqual(numeroReuni({ number: 2, total: 2 }, autre, 2), { number: 2, total: 2 });

assert.equal(partieDe(C), 2);
assert.equal(partieDe(B), null);
assert.equal(numeroAffiche(21, 1100), 1100);
assert.equal(sourceImages(B)?.decalage, 1, "notre episode 1 est l'episode 2 de TMDB");
assert.equal(versionImages(21), "");
assert.equal(versionFiche(21), "");
for (const id of [A, B, C, 14719, 146722]) assert.equal(versionFiche(id), ":f1", "sa fiche gardee porte la liste des saisons");
console.log("check-saisons-fusionnees : OK");
