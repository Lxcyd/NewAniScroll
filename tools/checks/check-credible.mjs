/** Une panne ne vide pas la base (tools/sondes/credible.mjs). Base en memoire, aucun reseau. */
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { etatLecteur, mesure, ouvreDoutes, suspect } from "../sondes/credible.mjs";

const H = 3600;
let t = 1_800_000_000;
const horloge = () => t;
const base = () => createClient({ url: ":memory:" });
const cent = (f) => Array.from({ length: 100 }, (_, i) => f(i));

{ // Un episode isole : retire au second echec, 6 h apres, pas avant.
  const db = base();
  let d = await ouvreDoutes(db, "x", { horloge });
  cent((i) => d.marche(`1:${i}`));
  assert.equal(d.chute("2:7", 2), false, "premier echec : garde");
  assert.equal(d.chute("2:7", 2), false, "reessaye aussitot : garde");
  await d.ferme();
  t += 2 * H;
  d = await ouvreDoutes(db, "x", { horloge });
  assert.equal(d.aRevoir("2:7"), false);
  assert.equal(d.chute("2:7", 2), false, "2 h apres : garde");
  await d.ferme();
  t += 7 * H;
  d = await ouvreDoutes(db, "x", { horloge });
  assert.equal(d.aRevoir("2:7"), true);
  assert.equal(d.chute("2:7", 2), true, "second echec : retire");
  assert.equal((await d.ferme()).chutes, 0);
}
{ // Cent d'un coup, vingt animes, reparties sur quatre machines : rien ne part, puis tout revient.
  const db = base();
  const passe = async (f) => {
    const r = [];
    for (let k = 0; k < 4; k++) {
      const d = await ouvreDoutes(db, "x", { horloge });
      for (let i = k; i < 100; i += 4) r.push(f(d, `${i % 20}:${i}`, i % 20));
      await d.ferme();
    }
    return r;
  };
  for (let j = 0; j < 20; j++) {
    assert.ok((await passe((d, c, g) => d.chute(c, g))).every((x) => x === false), `passage ${j} : rien retire`);
    const m = mesure(await etatLecteur(db, "x", t));
    assert.ok(m.suspect && m.chutes === 100 && m.groupes === 20);
    t += 7 * H;
  }
  await passe((d, c) => d.marche(c));
  const m = mesure(await etatLecteur(db, "x", t));
  assert.ok(!m.suspect && m.chutes === 0, "revenu : plus aucun doute");
}
{ // Une serie supprimee (un seul anime, 100 episodes) : plausible, retiree au second echec.
  const db = base();
  let d = await ouvreDoutes(db, "x", { horloge });
  cent((i) => d.chute(`9:${i}`, 9));
  await d.ferme();
  t += 7 * H;
  d = await ouvreDoutes(db, "x", { horloge });
  assert.ok(cent((i) => d.chute(`9:${i}`, 9)).every(Boolean));
}
{ // Des lecteurs separes, et un doute oublie.
  const db = base();
  const d = await ouvreDoutes(db, "x", { horloge });
  cent((i) => d.chute(`${i}:1`, i));
  await d.ferme();
  assert.equal(mesure(await etatLecteur(db, "y", t)).chutes, 0);
  assert.equal(mesure(await etatLecteur(db, "x", t + 6 * 24 * H)).chutes, 0, "plus recontrole : ne compte plus");
}
assert.ok(!suspect({ chutes: 19, groupes: 19, ok: 0 }));
assert.ok(!suspect({ chutes: 100, groupes: 50, ok: 600 }), "100 sur 700 : 14 %");
assert.ok(suspect({ chutes: 100, groupes: 50, ok: 500 }), "100 sur 600 : 17 %");
console.log("credibilite : ok");
process.exit(0);
