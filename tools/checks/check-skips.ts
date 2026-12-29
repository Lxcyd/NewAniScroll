/* Generiques : seulement nos mesures (Luc, 29/12/2026). Sans reseau.
   npx tsx tools/checks/check-skips.ts */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { skipsMemeDuree, type LigneMesure } from "@/lib/skip/memeDuree";
import { decoupe, getOutroStart, nettoieSkips } from "@/lib/watch/chapitres";

type X = Partial<LigneMesure>;
const l = (host: string, episode: number, op: number[] | null, ed: number[] | null, duration: number | null = 1400, x: X = {}): LigneMesure => ({
  host, lang: "vostfr", episode, op_start: op?.[0] ?? null, op_end: op?.[1] ?? null, ed_start: ed?.[0] ?? null, ed_end: ed?.[1] ?? null,
  duration, clock_offset: 0, serve: op || ed ? 1 : 0, ...x });
const OP = [60, 150], ED = [1300, 1390];
const decale = (b: number[], s: number) => b.map((v) => v + s);
/** Episodes 1 et 2 mesures sur les deux lecteurs, `d` = decalage entre eux. */
const preuve = (h: string, d = 0, n = 2) => Array.from({ length: n }, (_, i) => [l("anizone", i + 1, OP, ED), l(h, i + 1, decale(OP, d), decale(ED, d))]).flat();
/** L'episode 9, jamais mesure sur anizone. */
const joue = (lignes: LigneMesure[], duree = 1400) => skipsMemeDuree(lignes, { 9: duree }, "anizone", "vostfr")[9];
const neuf = (h: string, op: number[] | null = OP, ed: number[] | null = ED, duree = 1400, x: X = {}) => l(h, 9, op, ed, duree, x);

assert.deepEqual(joue([...preuve("ansembed"), neuf("ansembed")]), [60, 150, 1300, 1390, null, 1], "un seul lecteur, prouve identique");
assert.equal(joue([neuf("ansembed"), neuf("frembed")]), undefined, "deux lecteurs d'accord sans preuve : rien");
assert.equal(joue([...preuve("ansembed", 0, 1), neuf("ansembed")]), undefined, "un seul episode de preuve : rien");
// L'exemple de Luc : 1 s de moins au debut, 2 s de plus a la fin (duree +1 s), et le cas ou les deux se compensent.
assert.equal(joue([...preuve("ansembed"), neuf("ansembed", decale(OP, 1), decale(ED, 1), 1401)]), undefined, "duree a 1 s : rien");
assert.equal(joue([...preuve("ansembed", 1), neuf("ansembed", decale(OP, 1), decale(ED, 1))]), undefined, "duree egale mais tout decale d'1 s : rien");
assert.equal(joue([...preuve("ansembed"), neuf("ansembed", OP, ED, 1400.3)]), undefined, "duree a 0,3 s : rien");
assert.equal(joue([...preuve("ansembed", 0, 3), l("anizone", 5, OP, ED), l("ansembed", 5, OP, decale(ED, 3)), neuf("ansembed")]), undefined, "un contre-exemple annule la preuve");
assert.equal(joue([...preuve("ansembed"), neuf("ansembed"), neuf("megaplay", decale(OP, 4), decale(ED, 4))]), undefined, "un autre lecteur de meme duree dit autre chose");
assert.deepEqual(joue([...preuve("ansembed"), neuf("ansembed"), neuf("megaplay", OP, decale(ED, 4))]), [60, 150, null, null, null, 1], "intro sure, outro douteuse");
assert.ok(joue([...preuve("ansembed"), neuf("ansembed"), neuf("megaplay", decale(OP, 4), decale(ED, 4), 1410)]), "un lecteur d'une autre duree ne contredit rien");
assert.equal(joue([...preuve("ansembed"), neuf("ansembed"), neuf("anizone", null, null)]), undefined, "deja mesure ici sans rien trouver : on le croit");
assert.ok(joue([...preuve("ansembed"), neuf("ansembed"), l("anizone", 9, null, null, null)]), "mesure effacee (mauvaise video) : pas une mesure");
assert.equal(joue([...preuve("ansembed"), neuf("ansembed", OP, ED, 1400, { lang: "vf" })]), undefined, "la VF d'un lecteur n'est pas prouvee par sa VOSTFR");
assert.deepEqual(joue([...preuve("ansembed"), neuf("ansembed", decale(OP, 1.5), null, 1398.5, { clock_offset: 1.5 })])?.slice(0, 2), [60, 150], "bornes et duree ramenees a la bonne horloge");

/* L'intro jouee a la toute fin s'affiche « Outro » (lib/watch/chapitres.ts, introDeFin). */
type R = { start: number; end: number; type: string; pts?: number };
const op = (start: number, end: number, x: Partial<R> = {}): R => ({ start, end, type: "op", ...x });
const ed = (start: number, end: number): R => ({ start, end, type: "ed" });
const noms = (r: R[], duree = 1420, initPts: number | null = null) => nettoieSkips(r, duree, initPts).map((s) => s.type).join();
const chiiFuyo = [op(1331.1, 1419.9)]; // mal 63431 ep. 1, l'exemple de Luc
assert.equal(noms(chiiFuyo), "ed", "intro a la toute fin, sans outro : outro");
assert.equal(chiiFuyo[0].type, "op", "les reperes d'origine (memoire, base) restent « op »");
assert.deepEqual(decoupe(nettoieSkips(chiiFuyo, 1420), 1420)?.map((s) => s.type), ["episode", "ed"], "la barre suit");
assert.equal(getOutroStart(nettoieSkips(chiiFuyo, 1420), 1420), 1331.1, "l'episode compte comme vu a ce moment-la");
assert.equal(noms([op(1222.8, 1303.8)]), "ed", "85 a 92 %, 116 s apres : outro (Chii Fuyo 12)");
assert.equal(noms([op(60, 150)]), "op", "intro normale");
assert.equal(noms([op(683, 772)], 1451), "op", "intro a la moitie (Star Driver 12)");
assert.equal(noms([op(145, 235)], 298), "op", "episode de 5 min, intro a la moitie (High School DxD)");
assert.equal(noms([op(1134, 1221)], 1465), "op", "4 min d'histoire apres (Yagate Kimi 1)");
assert.equal(noms([op(1200, 1289)], 1410), "op", "121 s apres : dans le doute, intro");
assert.equal(noms([op(88, 117.5)], 120), "ed", "episode de 2 min (Teekyuu)");
assert.equal(noms([op(1240, 1329), ed(1330, 1415)]), "op,ed", "une vraie outro suit : les deux noms restent");
assert.equal(noms([op(1331, 1420), ed(1, 90)]), "op", "une outro mesuree puis ecartee compte quand meme");
assert.equal(noms([op(1341.1, 1429.9, { pts: 10 })]), "ed", "horloge du fichier recalee");
assert.equal(noms([op(1331, 1420)], 0), "", "duree inconnue : rien");

/* Pas de toute petite bulle d'episode : 8 s ou moins colles a un generique en font partie. */
const barre = (r: R[], duree = 1420) => decoupe(nettoieSkips(r, duree), duree)?.map((s) => `${s.type} ${s.start}-${s.end}`).join(", ");
const avecReste = [op(60, 150), ed(1300, 1414)];
assert.equal(barre(avecReste), "episode 0-60, op 60-150, episode 150-1300, ed 1300-1420", "6 s apres l'outro : dans l'outro");
assert.equal(avecReste[1].end, 1414, "les reperes d'origine gardent la vraie mesure");
assert.equal(barre([ed(1300, 1412)]), "episode 0-1300, ed 1300-1420", "8 s apres : dans l'outro");
assert.equal(barre([ed(1300, 1411)]), "episode 0-1300, ed 1300-1411, episode 1411-1420", "9 s apres : une vraie bulle");
assert.equal(barre([ed(1315, 1405)]), "episode 0-1315, ed 1315-1405, episode 1405-1420", "apercu de 15 s : garde");
assert.equal(barre([op(6, 96)]), "op 0-96, episode 96-1420", "6 s avant l'intro : dans l'intro");
assert.equal(barre([op(11, 101)]), "episode 0-11, op 11-101, episode 101-1420", "11 s avant : une vraie scene");
assert.equal(barre([op(1200, 1290), ed(1293, 1383)]), "episode 0-1200, op 1200-1293, ed 1293-1383, episode 1383-1420", "3 s entre deux generiques");
assert.equal(barre([op(1200, 1290), ed(1288, 1383)]), "episode 0-1200, op 1200-1290, ed 1290-1383, episode 1383-1420", "deux generiques qui se chevauchent : inchange");

let restes = "";
try { restes = execFileSync("git", ["grep", "-l", "-i", "-E", "ani-?skip\\.com", "--", "lib", "pages", "components"], { encoding: "utf8" }); } catch { /* aucun : code 1 */ }
try { restes += execFileSync("git", ["grep", "-l", "-i", "-E", "anime-?skip\\.com", "--", "lib", "pages", "components"], { encoding: "utf8" }); } catch { /* aucun */ }
assert.equal(restes, "", "AniSkip et Anime-Skip sont retires");
console.log("check-skips : OK");
