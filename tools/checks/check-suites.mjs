#!/usr/bin/env node
/* Un anime AniList coupe en plusieurs dossiers anime-sama (as_suite) : on n'enchaine
   que si les comptes tombent juste. Sans reseau. node tools/checks/check-suites.mjs */
import fs from "node:fs";
import { aligner, appliqueManuelles, longueurs, morceauxManuels, panneauxPartages, suitesDeFiche } from "../anime-sama/alignement.mjs";
import { fusionne } from "../oped/fusionne-liste.mjs";
import { contredits } from "../oped/lib/contradictions.mjs";
import { ancreManuelle } from "../voir-anime/empreinte.mjs";

let rates = 0;
const verifie = (nom, vu, voulu) => {
  const a = JSON.stringify(vu), b = JSON.stringify(voulu);
  if (a !== b) { rates++; console.error(`✗ ${nom}\n  vu     ${a}\n  voulu  ${b}`); }
};
/** Une fiche : dossiers [libelle, nbEp, numMin?], chaine [episodes, status?]. Rend « id:debut-fin>dossier+decalage ». */
function joue(dossiers, chaine, manuel) {
  const noms = dossiers.map((_, i) => `saison${i + 1}`);
  const panneaux = dossiers.map(([libelle, nbEp, numMin = 1], i) => ({ dossier: noms[i], langue: "vostfr", libelle, nbEp, numMin }));
  const c = chaine.map(([episodes, status = "FINISHED"], i) => ({ id: i + 1, episodes, status, format: "TV" }));
  const long = longueurs(noms, panneaux);
  const r = aligner(noms.map((d) => ({ dossier: d, nbEp: long.get(d).nbEp })), c);
  return suitesDeFiche({ panneaux, dossiers: noms, chaine: c, suites: r.suites, manuel })
    .map((m) => `${m.id}:${m.debut}-${m.fin ?? ""}>${m.dossier.slice(6)}${m.decalage < 0 ? "" : "+"}${m.decalage}`);
}

verifie("D.Gray-man, puis Hallow", joue([["S1", 51], ["S2", 52], ["Hallow", 13]], [[103], [13]]), ["1:1-51>1+0", "1:52-103>2-51"]);
verifie("JoJo 2012", joue([["", 9], ["", 17], ["", 48]], [[26], [48]]), ["1:1-9>1+0", "1:10-26>2-9"]);
verifie("Kilari", joue([["", 51], ["", 51], ["", 51]], [[153]]), ["1:1-51>1+0", "1:52-102>2-51", "1:103-153>3-102"]);
verifie("Card Captor Sakura, numeros absolus", joue([["", 35], ["", 46, 36], ["", 70, 47]], [[70]]), ["1:1-35>1+0", "1:36-46>2+0", "1:47-70>3+0"]);
verifie("sagas, dont une au compte faux", joue([["[Episode 1 à 61]", 61], ["[Episode 62 à 143]", 80], ["[Episode 144 à 206]", 63], ["[Episode 207 à ...]", 9]], [[null, "RELEASING"]]),
  ["1:1-61>1+0", "1:144-206>3-143", "1:207->4-206"]);
verifie("saga au libelle faux, remise par ses voisines", joue([["[Episode 1 à 10]", 10], ["[Episode 111 à 20]", 10], ["[Episode 21 à 30]", 10]], [[30]]).length, 3);
verifie("Saiki : 24 + 24 pour 120", joue([["", 24], ["", 24]], [[120], [24]]), []);
verifie("Pokemon : 7 episodes manquent", joue([["", 51], ["", 60], ["", 41], ["", 52], ["", 65]], [[276]]), []);
verifie("un seul dossier par anime : rien a enchainer", joue([["", 24], ["", 13], ["", 14]], [[24], [13], [14]]), []);
verifie("anime en cours, sans libelle : on ne devine pas", joue([["", 12], ["", 12]], [[24, "RELEASING"]]), []);
const manuel = { vostfr: [{ debut: 1, fin: 10, dossier: "saison1", decalage: 0, nbEp: 9 }] };
verifie("morceau manuel ignore si le dossier a change", joue([["[Episode 1 à 10]", 8], ["[Episode 11 à 20]", 10], ["[Episode 21 à 30]", 10]], [[30]], manuel).length, 2);

const page = { slug: "x", romaji: "A", natif: null, debut: "2001-01-01" };
const m = { x: { anilist: 7, romaji: "A", natif: null, debut: "2001-01-01", preuves: "p" } };
verifie("ancre manuelle", ancreManuelle(page, m)?.id, 7);
verifie("ancre manuelle, page changee", ancreManuelle({ ...page, debut: "2002-01-01" }, m), null);

/* Correspondances manuelles : ecrites une fois, gardees, suspendues si le dossier change. */
const pan = [{ slug: "s", dossier: "saison1hs", lang: "vostfr", nb_ep: 12 }, { slug: "s", dossier: "film", lang: "vostfr", nb_ep: 3 }];
const lig = (r) => new Map(r.map((x) => [`${x.ani_id}:vostfr`, x]));
const M = [{ id: 1, lang: "vostfr", vers: "s/saison1hs+0", nbEp: 12, preuve: "p" }, { id: 2, lang: "vostfr", vers: null, preuve: "q" }, { id: 3, lang: "vostfr", vers: "s/film+1", nbEp: 2, preuve: "r" }];
const un = appliqueManuelles(M, { panneaux: pan, ligne: lig([{ ani_id: 1, status: "verified", slug: "s", season_dir: "saison1", ep_offset: 0, note: "verify:ok" }]), maintenant: 0 });
verifie("manuelles : ecrites", un.aEcrire.map((x) => [x.id, x.status, x.dossier]), [[1, "verified", "saison1hs"], [2, "absent", null]]);
verifie("manuelles : compte change, suspendue", un.suspendues.length, 1);
const apres = un.aEcrire.map((x) => ({ ani_id: x.id, status: x.status, slug: x.slug, season_dir: x.dossier, ep_offset: x.decalage, note: x.note, expires_at: 60 * 86400 }));
verifie("manuelles : rien a reecrire ensuite", appliqueManuelles(M, { panneaux: pan, ligne: lig(apres), maintenant: 0 }).aEcrire, []);
const f = (id, note) => ({ ani_id: id, status: "verified", slug: "g", season_dir: "film", ep_offset: 0, lang: "vf", note });
verifie("panneau partage : le prouve garde, l'autre part", panneauxPartages([f(1, "manuel : x"), f(2, "verify:ok")]).voleuses.map((v) => v.ligne.ani_id), [2]);
verifie("panneau partage sans preuve : liste", panneauxPartages([f(1, "verify:ok"), f(2, "verify:ok")]).sansPreuve.length, 1);
const liste = JSON.parse(fs.readFileSync(new URL("../anime-sama/correspondances-manuelles.json", import.meta.url), "utf8")).lignes;
verifie("manuelles : une seule ligne par anime et langue", new Set(liste.map((x) => `${x.id}:${x.lang}`)).size, liste.length);
verifie("manuelles : format", liste.filter((x) => !x.preuve || !["vf", "vostfr"].includes(x.lang) || !(x.vers === null || /^[^/]+\/[^/+]+\+\d+$/.test(x.vers))), []);
const cibles = liste.filter((x) => x.vers).map((x) => `${x.vers} ${x.lang}`);
verifie("manuelles : deux animes sur la meme video", cibles.filter((x, i) => cibles.indexOf(x) !== i), []);

const mel = [{ id: 1, lang: "vostfr", dans: "s/film", nbEp: 3, numeros: [1, 3] }, { id: 2, lang: "vostfr", dans: "s/saison1hs", nbEp: 12, numeros: [4, 5, 6] }];
verifie("dossier melange : un morceau par suite", morceauxManuels(mel, pan).map((m) => `${m.id}:${m.debut}-${m.fin}+${m.decalage}`), ["1:1-1+0", "1:2-2+1", "2:1-3+3"]);
verifie("dossier melange qui a change", morceauxManuels(mel, [{ ...pan[1], nb_ep: 4 }]), []);

/* Le lot : une correction change le panneau attendu, donc rouvre le lecteur. */
const lot = (exige) => [{ mal_id: 1, slug: "s", seasons: [{ season_dir: "saison1", lang: "vf", ep_start: 1, ep_end: 2, ...(exige ? { exige: { ansembed: exige } } : {}) }] }];
verifie("lot : panneau corrige", Object.keys(fusionne(lot(), lot("s/film+0"), "T").liste[0].seasons[0].cles_depuis || {}), ["ansembed"]);
verifie("lot : panneau inchange", fusionne(lot("s/film+0"), lot("s/film+0"), "T").liste[0].seasons[0].cles_depuis, undefined);

/* OP/ED : deux lecteurs qui se contredisent. */
const g = (s, e, ref) => ({ start: s, end: e, ref: `X-${ref}` });
const qui = (ph) => { const c = contredits(ph); return [[...c.op].sort().join(), [...c.ed].sort().join()]; };
verifie("contredits : memes bornes, version differente", qui({ a: { duration: 1400, ed: g(1300, 1390, "ED1") }, b: { duration: 1400, ed: g(1300.2, 1390, "ED1v3") } }), ["", ""]);
verifie("contredits : debut ou fin", qui({ a: { duration: 1400, op: g(48, 132, "OP1"), ed: g(1300, 1390, "ED1") }, b: { duration: 1400, op: g(42, 132, "OP1"), ed: g(1300, 1385, "ED1") } }), ["a,b", "a,b"]);
verifie("contredits : deux montages", qui({ a: { duration: 1400, op: g(100, 190, "OP1"), ed: g(1300, 1390, "ED1") }, b: { duration: 1400, op: g(103.3, 193.3, "OP1"), ed: g(1303.3, 1393.3, "ED1") } }), ["", ""]);
const film = (dOp, dEd) => ({ a: { duration: 7803.7, op: { ...g(122, 227, "OP1"), music: [122, 235] }, ed: { ...g(7556, 7803.7, "ED1"), music: [7556, 7773] } },
  b: { duration: 7803.7, op: { ...g(122 + dOp, 225 + dOp, "OP1"), music: [122 + dOp, 235 + dOp] }, ed: { ...g(7556 + dEd, 7803.7, "ED1"), music: [7556 + dEd, 7773 + dEd] } } });
verifie("contredits : film a deux montages, outro jusqu'au bout", qui(film(21, 21)), ["", ""]);
verifie("contredits : film, une seule chanson decalee", qui(film(0, 21)), ["", "a,b"]);
verifie("contredits : chanson jouee dans l'episode", qui({ a: { duration: 1419, ed: g(1324, 1414, "ED9") }, b: { duration: 1423, ed: g(134, 220, "ED10") } }), ["", "b"]);

if (rates) { console.error(`check-suites : ${rates} echec(s)`); process.exit(1); }
console.log("check-suites : OK");
