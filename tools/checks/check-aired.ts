// LE DERNIER EPISODE SORTI, quand la copie de la liste est plus vieille que la sortie.
//   npx tsx tools/checks/check-aired.ts        (aucun reseau, aucune base)
import assert from "node:assert/strict";
import { lastAired } from "@/lib/profile/aired";

const T = 1_800_000_000_000; // ms
const e = { nextEpisode: 9, airingAt: T, aired: 8 };

assert.equal(lastAired(e, T - 1), 8, "avant l'heure : le prochain n'est pas sorti");
assert.equal(lastAired(e, T), 9, "a l'heure : il est sorti");
assert.equal(lastAired(e, T + 86_400_000), 9, "copie de la veille : il est sorti");
assert.equal(lastAired(e, 0), 8, "avant l'hydratation : comme annonce");
assert.equal(lastAired({ nextEpisode: 9, airingAt: null }, T), 8, "sans date : comme annonce");
assert.equal(lastAired({ nextEpisode: 1, airingAt: T }, T - 1), 0, "rien de sorti");
assert.equal(lastAired({ nextEpisode: null, aired: 12 }, T), 12);
assert.equal(lastAired({}, T), null);
console.log("check-aired : OK");
