#!/usr/bin/env node
/** L'alarme « cette tache ne part plus » (tools/stats/horaires.mjs), rejouee sur une journee. */
import assert from "node:assert/strict";
import { horaires, manque } from "../stats/horaires.mjs";

const T = Date.parse("2027-01-06T14:05:00Z");
const plan = horaires(T);
const run = (iso, fin = iso, status = "completed") => ({ created_at: iso, updated_at: fin, status });

assert.equal(plan.get("veille.yml").rythme, 600);
assert.equal(plan.get("refresh-cache.yml").rythme, 86400);
assert.ok(!plan.has("bilan-vitesse.yml"), "une tache a la demande n'a pas d'horaire");
for (const [f, p] of plan) {
  const ok = p.creneaux.slice(-20).reverse().map((t) => run(new Date(t + 5000).toISOString()));
  assert.equal(manque(p, ok, T), false, `${f} : tout est parti`);
  assert.equal(manque(p, [], T), true, `${f} : rien n'est parti`);
}
const cache = plan.get("refresh-cache.yml");
assert.equal(manque(cache, [run("2027-01-05T00:30:37Z")], T), true, "la nuit derniere manque");
/* Parti hier, modifie aujourd'hui : ca ne compte pas comme un passage d'aujourd'hui. */
assert.equal(manque(cache, [run("2027-01-05T00:30:37Z", "2027-01-06T09:00:00Z")], T), true);
const lot = plan.get("oped-lot.yml");
assert.equal(manque(lot, [run("2027-01-06T05:20:37Z", "2027-01-06T05:21:00Z", "in_progress")], T), false, "le lot tourne encore");
assert.equal(manque(lot, [run("2027-01-06T05:20:37Z", "2027-01-06T10:55:00Z")], T), false, "le lot tournait au creneau");
assert.equal(manque(lot, [run("2027-01-05T21:50:37Z", "2027-01-05T22:10:00Z")], T), true, "deux creneaux sans lot");
console.log("check-horaires : ok");
