// L'historique de visionnage (lib/profile/historique.ts) : les bons nombres, les bonnes lignes.
//   npx tsx tools/checks/check-historique.ts
import assert from "node:assert/strict";
import { cherche, duree, episodesVus, filtre, parAnime, parJour, totaux } from "../../lib/profile/historique";

const J = (j: number, h: number, m = 0) => new Date(2027, 0, j, h, m).getTime();
const now = J(10, 22);
const e = (at: number, watched: number | undefined, time = 1440, duration = 1440) => ({ time, duration, updatedAt: at, ...(watched === undefined ? {} : { watched }) });
const map = {
  "1:1": e(J(10, 18), 1300), "1:2": e(J(10, 18, 30), 1300), "1:3": e(J(10, 19), 600, 620), // le 3, a moitie
  "2:5": e(J(10, 20), 1200), // un autre anime entre deux
  "1:4": e(J(10, 21), 1400),
  "1:9": e(J(9, 23, 50), 1400), "1:10": e(J(10, 0, 10), 1400), // minuit passe entre les deux
  "3:1": e(J(10, 12), 10, 10), // ouvert dix secondes
  "3:2": e(J(10, 12), 12), // mene a la fin d'un clic
  "4:1": e(J(1, 12), undefined, 900, 1440), // d'avant `watched`
  "5:1": e(J(5, 12), 500, 1, 1), // termine sans duree connue
  "6:1": e(J(30, 12), 1400), // date future
  "6:99999": e(J(5, 12), 1400),
  "7:1": { time: 0, duration: 0, watched: 0, updatedAt: J(10, 21) }, // retire
  "8:1": e(new Date(2026, 5, 1).getTime(), 99_999), // temps absurde
  n_importe: e(J(5, 1), 900),
} as any;
const vus = episodesVus(map, now);
assert.deepEqual(vus.map((v) => `${v.aniId}:${v.ep}`), ["1:4", "2:5", "1:3", "1:2", "1:1", "1:10", "1:9", "5:1", "4:1", "8:1"]);
const t = totaux(vus);
assert.equal(t.animes, 5);
assert.equal(t.episodes, 8, "ni le 3 a moitie, ni la vieille entree a 62 %");
assert.equal(t.sec, 1300 * 2 + 600 + 1200 + 1400 * 3 + 900 + 500 + 6 * 3600);
assert.deepEqual([vus[2].fini, vus[2].reste], [false, 820]);

const jours = parJour(vus);
const lignes = (j: any) => j.lignes.map((l: any) => `${l.aniId}:${l.eps.map((v: any) => v.ep)}`);
assert.deepEqual(lignes(jours[0]), ["1:4", "2:5", "1:1,2,3", "1:10"], "coupe par un autre anime, et par un episode qui manque");
assert.equal(jours[0].episodes, 6);
assert.deepEqual(lignes(jours[1]), ["1:9"], "minuit coupe la ligne");
const anciens = parJour(vus, true);
assert.equal(anciens[0].cle, "2026-06-01");
assert.deepEqual(lignes(anciens.at(-1)), ["1:10", "1:1,2,3", "2:5", "1:4"]);

const nom = (id: number) => ["", "One Piece", "Élan", "Frieren", "Mob Psycho 100", "Zatch", "", "", "bleach"][id];
assert.deepEqual(parAnime(vus, "az", nom).map((l) => l.aniId), [8, 2, 4, 1, 5]);
assert.deepEqual(parAnime(vus, "regardes", nom).map((l) => l.aniId).slice(0, 2), [8, 1]);
assert.deepEqual(parAnime(vus, "az", nom)[3].eps.map((v) => v.ep), [1, 2, 3, 4, 9, 10]);

assert.deepEqual(filtre(vus, "afinir", "tout", now).map((v) => v.aniId), [1, 4]);
assert.equal(filtre(vus, "finis", "tout", now).length, 8);
assert.equal(filtre(vus, "tous", "7", now).length, 8, "du 4 au 10");
assert.equal(filtre(vus, "tous", "annee", now).length, 9);

const noms = (id: number) => [nom(id)];
const c = (q: string) => cherche(vus, q, noms).map((v) => `${v.aniId}:${v.ep}`);
assert.deepEqual(c("  ELAN "), ["2:5"]);
assert.deepEqual(c("one piece 3"), ["1:3"]);
assert.deepEqual(c("100"), ["4:1"], "un titre avec un nombre passe avant le numero");
assert.deepEqual(c("10"), ["4:1"]);
assert.deepEqual(c("9"), ["1:9"]);
assert.deepEqual(c("rien"), []);
assert.deepEqual(duree(5520), { h: 1, m: 32 });
assert.deepEqual(duree(3599), { h: 1, m: 0 });
console.log("check-historique : OK");
