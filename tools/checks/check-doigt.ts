// Usage : npx tsx tools/checks/check-doigt.ts
// Le filtre du doigt sur la barre du profil (lib/mobile/doigt.ts).
import assert from "node:assert/strict";
import { bilan, suitDoigt } from "../../lib/mobile/doigt";

/** Joue un geste ; `faux(i, y, s, avant)` : ce que Safari annonce. Rend le pire ecart au doigt. */
function joue(geste: (i: number) => number, n: number, rapport: number, faux: (i: number, y: number, s: number, avant: number) => number = (_i, y) => y) {
  const f = suitDoigt(geste(0), 0, geste(0) * rapport, rapport);
  let vu = geste(0);
  let pire = 0;
  const pages = [vu * rapport];
  for (let i = 1; i <= n; i++) {
    const t = i * 16;
    const s = pages[pages.length - 1];
    vu = f.lis(faux(i, geste(i), s, pages[Math.max(0, pages.length - 3)]), t, s);
    pages.push(vu * rapport);
    f.defile(vu * rapport);
    pire = Math.max(pire, Math.abs(vu - geste(i)));
  }
  return { pire, fin: Math.abs(vu - geste(n)) };
}
const lent = (i: number) => 100 + i * 0.7;
const vif = (i: number) => 100 + i * 20;

for (const r of [2, 5, 100]) {
  assert.equal(joue(lent, 300, r).pire, 0, `geste lent intact, rapport ${r}`);
  assert.equal(joue(vif, 30, r).pire, 0, `geste vif intact, rapport ${r}`);
}
assert.ok(joue(lent, 300, 100, (i, y) => (i % 60 ? y : 900)).pire < 6, "saut isole ignore, a la precision du filtre pres");
assert.ok(joue(lent, 300, 100, (i, y) => (i % 60 < 6 && i > 6 ? (i % 2 ? 0 : 900) : y)).pire < 6, "va-et-vient haut/bas ignore");
const retard = joue(lent, 300, 100, (i, y, s, avant) => (i % 7 ? y : y + avant - s));
assert.ok(retard.pire < 2 && bilan.corrigees > 20, "retard de defilement corrige " + JSON.stringify([retard, bilan]));
// Un faux saut moyen (30 a 80 px) est cru, mais il ne lance plus la suite dans le vide.
{
  const saut = joue(lent, 300, 100, (i, y) => (i % 60 === 30 ? y + 60 : y));
  assert.ok(saut.pire < 100 && saut.fin < 1, "saut moyen : pas de suite " + JSON.stringify(saut));
}
// Depart arrete puis vif : jamais retenu.
assert.equal(joue((i) => 100 + Math.max(0, i - 20) * 25, 40, 100).pire, 0, "depart brusque intact");
// Un telephone qui rame : 100 ms entre deux positions, un doigt normal n'est jamais retenu.
{
  const f = suitDoigt(100, 0, 0, 100);
  for (let i = 1, s = 0; i < 40; i++, s += 9000) {
    const y = 100 + (i % 20 < 10 ? i % 20 : 20 - (i % 20)) * 60;
    f.defile(s);
    assert.ok(Math.abs(f.lis(y, i * 100, s) - y) <= 8, "page lente, geste normal");
  }
}
// La page a gele, le doigt est vraiment loin : on le rejoint au troisieme mouvement.
const gel = joue((i) => (i < 10 ? 100 : 600 + i), 13, 100);
assert.equal(gel.fin, 0, "jamais bloquee");
console.log("check-doigt : OK");
