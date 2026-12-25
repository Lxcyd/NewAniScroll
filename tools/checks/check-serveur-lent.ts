/** La regle « serveur vraiment trop lent » (lib/watch/serveurLent.ts). Lancer : npx tsx tools/checks/check-serveur-lent.ts */
import assert from "node:assert/strict";
import { debitMoyen, niveauTenable, tropLent } from "@/lib/watch/serveurLent";

const M = 1e6;
const hk = [{ bitrate: 0.55 * M, height: 480 }, { bitrate: 6.5 * M, height: 1080 }];
const besoin = debitMoyen(hk[1]);
const seg = (besoin * 10) / 8;
const cas = (bps: number, reserve: number) => tropLent({ bps, besoin, reserve, restantOctets: seg });

assert.equal(cas(0.8 * M, 0), true, "Heavy Knight 8 : 0,8 Mbit/s, rien en reserve");
assert.equal(cas(0.8 * M, 30), false, "30 s d'avance : rien ne presse");
assert.equal(cas(50 * M, 0), false, "Blue Box 5 : 50 Mbit/s");
assert.equal(cas(3.5 * M, 0), false, "juste assez : la qualite d'abord");
assert.equal(cas(0, 0), false, "rien n'arrive : une panne, pas une lenteur");
assert.equal(niveauTenable(hk, 0.8 * M), 0);
assert.equal(niveauTenable(hk, 0.1 * M), 0, "le plus bas, faute de mieux");
assert.equal(niveauTenable([...hk, { bitrate: 2 * M, height: 720 }], 2 * M), 2, "720p s'il tient");
console.log("check-serveur-lent : OK (8 cas)");
