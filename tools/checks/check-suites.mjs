#!/usr/bin/env node
/* Un anime AniList coupe en plusieurs dossiers anime-sama (as_suite) : on n'enchaine
   que si les comptes tombent juste. Sans reseau. node tools/checks/check-suites.mjs */
import { aligner, longueurs, suitesDeFiche } from "../anime-sama/alignement.mjs";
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

if (rates) { console.error(`check-suites : ${rates} echec(s)`); process.exit(1); }
console.log("check-suites : OK");
