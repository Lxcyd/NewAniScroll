/* Generiques : seulement nos mesures (Luc, 29/12/2026). Sans reseau.
   npx tsx tools/checks/check-skips.ts */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { skipsMemeDuree, type LigneMesure } from "@/lib/skip/memeDuree";

const l = (host: string, op: number[] | null, ed: number[] | null, duration: number | null = 1400, x: Partial<LigneMesure> = {}): LigneMesure => ({
  host, lang: "vostfr", episode: 1, op_start: op?.[0] ?? null, op_end: op?.[1] ?? null, ed_start: ed?.[0] ?? null, ed_end: ed?.[1] ?? null,
  duration, clock_offset: 0, serve: op || ed ? 1 : 0, ...x });
const OP = [60, 150], ED = [1300, 1390];
const joue = (lignes: LigneMesure[], host = "megaplay", duree = 1400) => skipsMemeDuree(lignes, { 1: duree }, host, "vostfr")[1];

assert.deepEqual(joue([l("ansembed", OP, ED), l("frembed", OP, ED)]), [60, 150, 1300, 1390, null, 1], "deux lecteurs d'accord");
assert.equal(joue([l("ansembed", OP, ED)]), undefined, "un seul lecteur : rien");
assert.equal(joue([l("ansembed", OP, ED), l("ansembed", OP, ED, 1400, { lang: "vf" })]), undefined, "VF et VOSTFR d'un lecteur : un seul temoin");
assert.equal(joue([l("ansembed", OP, null), l("frembed", [66, 156], null)]), undefined, "desaccord : rien");
assert.equal(joue([l("ansembed", OP, null), l("frembed", [60, 156], null)]), undefined, "desaccord sur la fin : rien");
assert.deepEqual(joue([l("ansembed", OP, ED), l("frembed", OP, [1310, 1395])]), [60, 150, null, null, null, 1], "intro sure, outro douteuse");
assert.equal(joue([l("ansembed", OP, ED, 1402), l("frembed", OP, ED, 1402)]), undefined, "duree trop differente");
assert.ok(joue([l("ansembed", OP, ED, 1402), l("frembed", OP, ED, 1402)], "anizone"), "AniZone : 3 s de tolerance");
assert.equal(joue([l("ansembed", OP, ED), l("frembed", OP, ED), l("megaplay", null, null)]), undefined, "deja mesure ici sans rien trouver : on le croit");
assert.ok(joue([l("ansembed", OP, ED), l("frembed", OP, ED), l("megaplay", null, null, null)]), "mesure effacee (mauvaise video) : pas une mesure");
assert.deepEqual(joue([l("ansembed", [61.5, 151.5], null, 1400, { clock_offset: 1.5 }), l("frembed", OP, null)])?.slice(0, 2), [60, 150], "bornes ramenees a l'heure du lecteur");

let restes = "";
try { restes = execFileSync("git", ["grep", "-l", "-i", "-E", "ani-?skip\\.com", "--", "lib", "pages", "components"], { encoding: "utf8" }); } catch { /* aucun : code 1 */ }
try { restes += execFileSync("git", ["grep", "-l", "-i", "-E", "anime-?skip\\.com", "--", "lib", "pages", "components"], { encoding: "utf8" }); } catch { /* aucun */ }
assert.equal(restes, "", "AniSkip et Anime-Skip sont retires");
console.log("check-skips : OK");
