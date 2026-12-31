#!/usr/bin/env node
/**
 * Sentinelle de parite : pour chaque anime AniList qu'anime-sama propose avec un
 * lien vidmoly VIVANT, notre player_map sert-elle EXACTEMENT ce panneau, au bon
 * decalage d'episodes ? Lit la copie (as_panneau, tools/anime-sama/copie.mjs),
 * player_map et AniList (par lots) — aucune requete au site.
 *
 * L'attente vient de l'ALIGNEMENT (tools/anime-sama/alignement.mjs) : la fiche
 * donne l'id AniList de l'oeuvre, ses saisons se remplissent avec la chaine
 * SEQUEL tant que les nombres d'episodes tombent juste.
 *
 * Chaque attente non servie est :
 *   - manquante : aucune ligne servie pour cet anime et cette langue ;
 *   - contredite : une ligne `verified` sert un autre panneau ou un autre
 *     decalage (le visiteur voit le mauvais contenu).
 * Avec --corriger=N, N attentes (tirees au sort) passent au verificateur avec
 * leur panneau attendu ; il n'ecrit que si le resolveur conclut pareil, ou —
 * avec --imposer — ecrit l'alignement quand le resolveur diverge.
 *
 *   node tools/anime-sama/parite.mjs                         rapport seul
 *   node tools/anime-sama/parite.mjs --corriger=100 [--imposer] [--dry]
 *   options : --site=https://dev.aniscroll.com (verificateur), --md=F (rapport)
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { sortSiDejaFait } from "../veille-lecteurs/deja-fait.mjs";

await sortSiDejaFait("anime-sama-parite.yml");
import {
  aligner, chaineSequel, saisonsOrdonnees, suitesPossibles,
  appliqueManuelles, morceauxManuels, panneauxPartages, GENRES_HORS_SAISON, LIENS_FRANCHISE, panneauxGenre, chaineGenre, longueurs, suitesDeFiche,
} from "./alignement.mjs";
import { AS_SUITE_SQL } from "../../lib/db/asSuiteSchema.js";

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, "").split("=");
  return [k, v ?? "1"];
}));
function env(nom) {
  if (process.env[nom]) return process.env[nom];
  try {
    const l = fs.readFileSync(new URL("../../.env", import.meta.url), "utf8").split(/\r?\n/).find((x) => x.startsWith(`${nom}=`));
    return l ? l.slice(nom.length + 1).replace(/^"|"$/g, "") : undefined;
  } catch { return undefined; }
}
/* --releve=F (tools/stats/releve-lecteurs.mjs) : tout rejouer sur le PC, sans base ;
   --media=F garde les fiches AniList lues ; --etat=F ecrit attentes et suites. */
const releve = args.releve ? JSON.parse(fs.readFileSync(args.releve, "utf8")) : null;
if (releve && (args.corriger || args["ecrire-suites"])) throw new Error("--releve n'ecrit rien");
const db = releve ? null : createClient({ url: env("TURSO_DATABASE_URL"), authToken: env("TURSO_AUTH_TOKEN") });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const langueMap = (l) => (l === "vostfr" ? "vostfr" : "vf"); // vf, vf1, vf2 -> vf
const sansVf = (s) => String(s || "").replace(/-vf$/, "");

// num_min : le premier numero du dossier ; 1 presque toujours, lu dans les cles sinon.
const panneaux = releve ? releve.as.map((p) => ({ ...p, num_min: p.eps[0] ?? null })) : (await db.execute(
  `SELECT slug, dossier, langue, libelle, anilist_fiche, nb_ep, nb_vivants, nb_morts,
     CASE WHEN json_type(liens, '$."1"') IS NOT NULL THEN 1 ELSE (SELECT min(CAST(key AS INTEGER)) FROM json_each(liens)) END num_min
     FROM as_panneau`,
)).rows;
const lignesMap = releve ? releve.pm.filter((r) => r.source === "animesama") : (await db.execute(
  "SELECT ani_id, lang, status, slug, season_dir, ep_offset, note, checked_at, expires_at FROM player_map WHERE source = 'animesama'",
)).rows;
const ligne = new Map(lignesMap.map((r) => [`${r.ani_id}:${r.lang}`, r]));

/* CORRESPONDANCES PROUVEES A LA MAIN, reappliquees chaque nuit (28/12/2026) : un
   correctif ponctuel ne tient pas. Celui du 01/11 a ete defait par la garde des
   hors-serie du site, et les « absent » expirent au bout de 30 jours. */
const PROUVEES = JSON.parse(fs.readFileSync(new URL("./correspondances-manuelles.json", import.meta.url), "utf8"));
const panneauxLang = panneaux.map((p) => ({ ...p, lang: langueMap(p.langue) }));
const manuelles = appliqueManuelles(PROUVEES.lignes, { panneaux: panneauxLang, ligne, maintenant: Math.floor(Date.now() / 1000) },
);
for (const s of manuelles.suspendues) console.error(`correspondance manuelle suspendue : ${s}`);
console.log(`${manuelles.cles.size} correspondance(s) manuelle(s), ${manuelles.aEcrire.length} a ecrire`);
if (manuelles.aEcrire.length && !args.dry && (args.corriger || args["ecrire-manuelles"])) {
  const t = Math.floor(Date.now() / 1000);
  const algo = Number(fs.readFileSync(new URL("../../lib/db/playerMap.ts", import.meta.url), "utf8").match(/SEASON_ALGO_VERSION\s*=\s*(\d+)/)[1]);
  await db.batch(manuelles.aEcrire.map((m) => ({
    sql: `INSERT INTO player_map (ani_id, source, lang, status, slug, season_dir, ep_offset, episode_count, confidence, fail_count, note, algo_version, checked_at, expires_at)
          VALUES (?, 'animesama', ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)
          ON CONFLICT(ani_id, source, lang) DO UPDATE SET status = excluded.status, slug = excluded.slug, season_dir = excluded.season_dir,
            ep_offset = excluded.ep_offset, episode_count = excluded.episode_count, confidence = 1, fail_count = 0, note = excluded.note,
            algo_version = excluded.algo_version, checked_at = excluded.checked_at, expires_at = excluded.expires_at`,
    args: [m.id, m.lang, m.status, m.slug, m.dossier, m.decalage, m.nbEp, m.note, algo, t, t + 60 * 86400],
  })), "write");
  console.log(`${manuelles.aEcrire.length} correspondance(s) manuelle(s) ecrite(s)`);
}
if (args["ecrire-manuelles"]) process.exit(0);
// La suite raisonne sur l'etat corrige.
for (const m of manuelles.aEcrire) {
  const k = `${m.id}:${m.lang}`;
  const r = ligne.get(k) || (() => { const n = { ani_id: m.id, lang: m.lang }; lignesMap.push(n); ligne.set(k, n); return n; })();
  Object.assign(r, { status: m.status, slug: m.slug, season_dir: m.dossier, ep_offset: m.decalage, note: m.note });
}

/* ── AniList par lots (50 ids par requete), niveau par niveau ───────────── */
const MEDIA = new Map(args.media && fs.existsSync(args.media) ? JSON.parse(fs.readFileSync(args.media, "utf8")) : []);
async function chargerLot(ids) {
  ids = [...new Set(ids)].filter((i) => i && !MEDIA.has(i));
  for (let i = 0; i < ids.length; i += 50) {
    const q = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id format episodes status startDate{year month day} relations{edges{relationType node{id format}}}}}}`;
    for (let essai = 0; essai < 4; essai++) {
      // Une coupure reseau (ECONNRESET, 30/10) ne doit pas tuer tout le rapport.
      const r = await fetch("https://graphql.anilist.co", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, variables: { ids: ids.slice(i, i + 50) } }),
        signal: AbortSignal.timeout(30000),
      }).catch(() => null);
      if (!r || r.status === 429) { await dors(30000); continue; }
      const j = await r.json().catch(() => null);
      for (const m of j?.data?.Page?.media || []) MEDIA.set(m.id, m);
      for (const id of ids.slice(i, i + 50)) if (!MEDIA.has(id)) MEDIA.set(id, null);
      break;
    }
    await dors(2500); // AniList : 30 a 90 requetes / minute
  }
}

// Fiches : saisons (nb d'episodes = le panneau le plus fourni) et langues vivantes.
const fiches = new Map();
for (const p of panneaux) {
  if (!p.anilist_fiche) continue;
  const f = fiches.get(p.slug) || fiches.set(p.slug, { id: Number(p.anilist_fiche), nbEp: new Map(), vivantes: new Map() }).get(p.slug);
  f.nbEp.set(p.dossier, Math.max(f.nbEp.get(p.dossier) || 0, Number(p.nb_ep)));
  if (p.nb_vivants > 0) {
    const k = `${p.dossier}/${langueMap(p.langue)}`;
    f.vivantes.set(k, Math.max(f.vivantes.get(k) || 0, Number(p.nb_vivants)));
  }
}
let frontiere = [...new Set([...fiches.values()].map((f) => f.id))];
for (let niveau = 0; niveau < 30 && frontiere.length; niveau++) {
  await chargerLot(frontiere);
  // Toutes les SEQUEL, pas seulement TV : un detour par un film mene a la saison suivante.
  frontiere = [...new Set(frontiere.flatMap((id) => suitesPossibles(MEDIA.get(id))))]
    .filter((id) => id && !MEDIA.has(id));
}

// Franchises (films, OAV) : parcours des relations d'histoire, niveau par niveau.
const franchise = new Map(); // slug -> Set(ids)
for (const [slug, f] of fiches) {
  if ([...f.nbEp.keys()].some((d) => GENRES_HORS_SAISON.some((g) => g.re.test(d)))) franchise.set(slug, new Set([f.id]));
}
frontiere = [...new Set([...franchise.values()].flatMap((s) => [...s]))];
for (let niveau = 0; niveau < 6 && frontiere.length; niveau++) {
  await chargerLot(frontiere);
  const suivants = [];
  for (const membres of franchise.values()) {
    for (const id of [...membres]) {
      for (const e of MEDIA.get(id)?.relations?.edges || []) {
        if (LIENS_FRANCHISE.has(e.relationType) && !membres.has(e.node.id) && membres.size < 80) {
          membres.add(e.node.id);
          suivants.push(e.node.id);
        }
      }
    }
  }
  frontiere = suivants;
}
await chargerLot([...franchise.values()].flatMap((s) => [...s]));

if (args.media) fs.writeFileSync(args.media, JSON.stringify([...MEDIA]));

/* ── Attentes ─────────────────────────────────────────────────────────────── */
const attentes = []; // {id, lang, slug, dossier, decalage, complet, etat, sert}
const suites = []; // {slug, id, lang, debut, fin, dossier, decalage} -> table as_suite
const MANUELLES = JSON.parse(fs.readFileSync(new URL("./suites-manuelles.json", import.meta.url), "utf8"));
const parSlug = Map.groupBy(panneaux, (p) => p.slug);
let panneauxVivants = 0, panneauxAlignes = 0;
/* NON RATTACHES (28/12/2026) : les panneaux vivants que l'alignement ne sait pas
   placer. La parite les comptait sans les nommer. `servi` = une ligne de
   player_map mene quand meme a ce panneau (le resolveur par titres l'a trouve) :
   seuls les autres sont des trous pour le visiteur. */
const nonRattaches = [];
const servis = new Set(lignesMap
  .filter((r) => r.status === "verified" || r.status === "heuristic")
  .map((r) => `${sansVf(r.slug)}/${r.season_dir}/${r.lang}`));
function raisonNonRattache(dossier, saisons, chaine, media) {
  if (!media) return "id AniList de la fiche inconnu";
  if (/hs/.test(dossier)) return "hors-serie";
  if (/^film/.test(dossier)) return "film : compte different";
  if (/^oav/.test(dossier)) return "OAV : compte different";
  const rang = saisons.findIndex((s) => s.dossier === dossier);
  if (rang < 0) return "dossier non numerote";
  if (!chaine.length) return "pas de saison AniList";
  const chezEux = saisons.reduce((a, s) => a + s.nbEp, 0);
  const chezAniList = chaine.reduce((a, c) => a + (c.episodes || 0), 0);
  if (saisons.length === 1 && saisons[0].nbEp < chezAniList) return "incomplet chez eux";
  return chezEux > chezAniList ? "plus d'episodes chez eux" : "decoupage different";
}
for (const [slug, f] of fiches) {
  const dossiers = [...f.nbEp.keys()];
  const ordre = saisonsOrdonnees(dossiers);
  const siens = parSlug.get(slug).map((p) => ({ dossier: p.dossier, langue: p.langue, libelle: p.libelle, nbEp: Number(p.nb_ep), numMin: Number(p.num_min) || 0 }));
  // Un dossier numerote a la suite du precedent compte ses episodes, pas son dernier numero.
  const long = longueurs(ordre, siens);
  const saisons = ordre.map((d) => ({ dossier: d, nbEp: [...long.get(d).base.values()].some((b) => b > 0) ? long.get(d).nbEp : f.nbEp.get(d) }));
  const chaine = await chaineSequel(f.id, async (id) => MEDIA.get(id));
  const alignees = aligner(saisons, chaine);
  const toutes = [...alignees].map(([id, a]) => ({ id, ...a, complet: alignees.complet }));
  // Films et OAV : seulement un alignement COMPLET (le compte exact de la franchise).
  const membres = [...(franchise.get(slug) || [])].map((id) => MEDIA.get(id));
  for (const g of GENRES_HORS_SAISON) {
    const pans = panneauxGenre(dossiers, g.re).map((d) => ({ dossier: d, nbEp: f.nbEp.get(d) }));
    if (!pans.length) continue;
    // Films : strict (un film ancien absent chez eux decalerait tous les suivants).
    const a = aligner(pans, chaineGenre(membres, g.formats), { decalageAuxBouts: false });
    if (a.complet) for (const [id, x] of a) toutes.push({ id, ...x, complet: true });
  }
  const morceaux = suitesDeFiche({ panneaux: siens, dossiers: ordre, chaine, suites: alignees.suites, manuel: MANUELLES[slug] });
  for (const m of morceaux) suites.push({ slug, ...m });
  const enSuite = new Set(morceaux.map((m) => `${m.dossier}/${m.lang}`));
  const dossiersAlignes = new Set(toutes.map((a) => a.dossier));
  for (const k of f.vivantes.keys()) {
    panneauxVivants++;
    const [dossier, lang] = k.split("/");
    if (dossiersAlignes.has(dossier) || enSuite.has(k)) { panneauxAlignes++; continue; }
    nonRattaches.push({
      slug, dossier, lang, id: f.id, nbEp: f.nbEp.get(dossier),
      raison: raisonNonRattache(dossier, saisons, chaine, MEDIA.get(f.id)),
      servi: servis.has(`${slug}/${dossier}/${lang}`),
      base: (() => { const r = ligne.get(`${f.id}:${lang}`); return r ? `${r.status} ${r.slug || "-"}/${r.season_dir || "-"}+${r.ep_offset || 0} ${r.note || ""}` : null; })(),
    });
  }
  for (const a of toutes) {
    const id = a.id;
    for (const lang of ["vostfr", "vf"]) {
      if (!f.vivantes.has(`${a.dossier}/${lang}`)) continue;
      const r = ligne.get(`${id}:${lang}`);
      const servie = r && (r.status === "verified" || r.status === "heuristic");
      const exacte = servie && sansVf(r.slug) === slug && r.season_dir === a.dossier && Number(r.ep_offset || 0) === a.decalage;
      attentes.push({
        id, lang, slug, dossier: a.dossier, decalage: a.decalage, complet: a.complet,
        etat: exacte ? "servie" : servie ? "contredite" : "manquante",
        sert: servie ? `${r.slug}/${r.season_dir}+${r.ep_offset || 0}` : r ? r.status : "aucune ligne",
        // Qui a ecrit la mauvaise ligne, et quand : c'est ce qui dit ou est la faute.
        ecrite: r ? `${r.status}, ${r.note || "sans note"}, ${new Date((Number(r.checked_at) || 0) * 1000).toISOString().slice(0, 16)}` : "",
      });
    }
  }
}
/* Un anime en plusieurs dossiers est servi par as_suite, qui passe avant player_map :
   rien a attendre de sa ligne. Revendique par deux fiches : on ne choisit pas. */
const fichesParSuite = new Map();
for (const s of suites) (fichesParSuite.get(`${s.id}:${s.lang}`) || fichesParSuite.set(`${s.id}:${s.lang}`, new Set()).get(`${s.id}:${s.lang}`)).add(s.slug);
for (let i = suites.length - 1; i >= 0; i--) if (fichesParSuite.get(`${suites[i].id}:${suites[i].lang}`).size > 1) suites.splice(i, 1);
const melanges = morceauxManuels(PROUVEES.episodes, panneauxLang);
for (const m of melanges) fichesParSuite.set(`${m.id}:${m.lang}`, new Set([m.slug]));
for (let i = suites.length - 1; i >= 0; i--) if (melanges.some((m) => m.id === suites[i].id && m.lang === suites[i].lang)) suites.splice(i, 1);
suites.push(...melanges);
for (let i = attentes.length - 1; i >= 0; i--) if (manuelles.cles.has(`${attentes[i].id}:${attentes[i].lang}`)) attentes.splice(i, 1);
for (let i = attentes.length - 1; i >= 0; i--) if (fichesParSuite.has(`${attentes[i].id}:${attentes[i].lang}`)) attentes.splice(i, 1);

/* Un meme anime attendu a DEUX endroits (un film present dans deux fiches,
   Naruto et Boruto) : on ne choisit pas, on n'attend rien. */
const parCle = new Map();
for (const a of attentes) {
  const k = `${a.id}:${a.lang}`;
  (parCle.get(k) || parCle.set(k, new Set()).get(k)).add(`${a.slug}/${a.dossier}+${a.decalage}`);
}
for (let i = attentes.length - 1; i >= 0; i--) {
  if (parCle.get(`${attentes[i].id}:${attentes[i].lang}`).size > 1) attentes.splice(i, 1);
}
/* USURPEES : une ligne servie qui pointe EXACTEMENT (fiche, saison, decalage)
   le panneau que l'alignement donne a UN AUTRE anime, alors que son propre
   anime n'a aucune attente. Le 31/10/2026 : Cyberpunk: Edgerunners 2 (195539)
   servait en VF la saison 1 (120377) — meme nombre d'episodes, la verification
   par comptage passait. Seules les attentes sures comptent : alignement complet,
   ou la saison qui porte l'id de la fiche elle-meme. */
const proprietaire = new Map(); // "slug/dossier+decalage" -> Set(ids)
const parAlignementComplet = new Set(); // memes cles, quand un proprietaire vient d'un alignement COMPLET
for (const a of attentes) {
  if (!a.complet && a.id !== fiches.get(a.slug)?.id) continue;
  const k = `${a.slug}/${a.dossier}+${a.decalage}`;
  (proprietaire.get(k) || proprietaire.set(k, new Set()).get(k)).add(a.id);
  if (a.complet) parAlignementComplet.add(k);
}
const attendus = new Set(attentes.map((a) => `${a.id}:${a.lang}`));
const usurpees = [];
for (const r of lignesMap) {
  if (r.status !== "verified" && r.status !== "heuristic") continue;
  if (attendus.has(`${r.ani_id}:${r.lang}`) || manuelles.cles.has(`${r.ani_id}:${r.lang}`)) continue; // deja jugee
  const k = `${sansVf(r.slug)}/${r.season_dir}+${Number(r.ep_offset || 0)}`;
  const proprios = proprietaire.get(k);
  if (proprios && !proprios.has(Number(r.ani_id))) usurpees.push({ id: Number(r.ani_id), lang: r.lang, sert: `${r.slug}/${r.season_dir}+${r.ep_offset || 0}`, proprios: [...proprios], de: [...proprios].join("/"), sur: parAlignementComplet.has(k) });
}
/* PARTAGEES (28/12/2026) : une video ne peut pas etre deux animes. Le verificateur
   compte les episodes, et un film en vaut toujours un : sept films de Ghost in the
   Shell servaient celui de 1995. Une ligne PROUVEE (alignement, manuel) sur le meme
   panneau, au meme decalage : l'autre est retiree. Aucune preuve : listee. */
const partages = panneauxPartages(lignesMap.map((r) => ({ ...r, slug: sansVf(r.slug) })));
for (const { ligne: r, proprios } of partages.voleuses) {
  if (attendus.has(`${r.ani_id}:${r.lang}`) || usurpees.some((u) => u.id === Number(r.ani_id) && u.lang === r.lang)) continue;
  usurpees.push({ id: Number(r.ani_id), lang: r.lang, sert: `${r.slug}/${r.season_dir}+${r.ep_offset || 0}`, proprios, de: proprios.join("/"), sur: true });
}
/* Meme franchise (relation AniList directe dans un sens ou l'autre) : ce peut
   etre le LIEN de la fiche anime-sama qui est faux (bungou-stray-dogs pointe
   « Wan! », hidan-no-aria pointe « AA »). Signalee, jamais retiree. Sans
   relation (Heibai Wushuang servant Ookami Shoujo to Kuro Ouji), c'est un
   reste de rapprochement par titre : retiree. */
await chargerLot(usurpees.map((u) => u.id));
const relies = (a, b) => [[a, b], [b, a]].some(([x, y]) => (MEDIA.get(x)?.relations?.edges || []).some((e) => e.node?.id === y));
// Un proprietaire etabli par un alignement COMPLET (toute la chaine de saisons
// tombe juste) confirme le lien de la fiche : la meme franchise n'excuse plus rien.
for (const u of usurpees) u.franchise = !u.sur && u.proprios.some((p) => relies(u.id, p));
const par = (e) => attentes.filter((a) => a.etat === e);
const resume = [
  `${panneauxVivants} saison(s)×langue avec un lien vidmoly vivant chez anime-sama, dont ${panneauxAlignes} alignee(s) sur AniList`,
  `${attentes.length} anime(s)×langue attendus : ${par("servie").length} servis exactement, ${par("manquante").length} manquants, ${par("contredite").length} servis sur un autre panneau ou decalage`,
  `${usurpees.length} ligne(s) servant le panneau d'UN AUTRE anime : ${usurpees.filter((u) => !u.franchise).length} sans lien avec lui (retirees avec --corriger), ${usurpees.filter((u) => u.franchise).length} de la meme franchise (a examiner)`,
  `${partages.sansPreuve.length} panneau(x) servant plusieurs animes sans preuve : ${partages.sansPreuve.slice(0, 40).map((g) => `${g.panneau} (${g.ids.join(", ")})`).join(" ; ") || "aucun"}`,
];
resume.forEach((l) => console.log(l));
const morts = panneaux.reduce((a, p) => a + Number(p.nb_morts || 0), 0);
console.log(`episodes dont tous les liens vidmoly sont morts chez anime-sama : ${morts}`);

console.log(`${new Set(suites.map((s) => `${s.id}:${s.lang}`)).size} anime(s)×langue en plusieurs dossiers (as_suite), ${suites.length} morceaux`);
if (args.etat) fs.writeFileSync(args.etat, JSON.stringify({ attentes, suites, usurpees }));

/* as_suite est REFAITE d'un bloc (une transaction) : une suite devenue fausse disparait.
   Garde : si plus de la moitie s'evanouit d'un coup, c'est la copie ou AniList qui a
   failli, pas anime-sama. */
if (!args.dry && (args.corriger || args["ecrire-suites"])) {
  await db.execute(AS_SUITE_SQL);
  const avant = Number((await db.execute("SELECT count(*) n FROM as_suite")).rows[0].n);
  if (suites.length * 2 < avant) console.error(`as_suite : ${suites.length} morceaux contre ${avant}, table gardee telle quelle`);
  else {
    const t = Math.floor(Date.now() / 1000);
    await db.batch(["DELETE FROM as_suite", ...suites.map((s) => ({
      sql: "INSERT INTO as_suite (ani_id, lang, debut, fin, slug, dossier, decalage, maj_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [s.id, s.lang, s.debut, s.fin, s.slug, s.dossier, s.decalage, t],
    }))], "write");
    console.log(`as_suite : ${suites.length} morceaux ecrits (${avant} avant)`);
  }
}
if (args["ecrire-suites"]) process.exit(0);

/* ── Corrections ──────────────────────────────────────────────────────────── */
const aCorriger = Number(args.corriger || 0);
// Ordre TIRE AU SORT : sinon chaque nuit reprend les memes cas, dont les echecs.
const aFaire = [...par("contredite"), ...par("manquante")].sort(() => Math.random() - 0.5).slice(0, aCorriger);
const lignesRapport = [...par("contredite"), ...par("manquante")].slice(0, 200).map((a) =>
  `| ${a.etat} | ${a.id} | ${a.lang} | ${a.slug}/${a.dossier}+${a.decalage} | ${a.sert} | ${a.ecrite} |`);
lignesRapport.slice(0, 30).forEach((l) => console.log(l));
const parRaison = {};
for (const x of nonRattaches) {
  const c = (parRaison[x.raison] ||= { total: 0, servis: 0 });
  c.total++; if (x.servi) c.servis++;
}
console.log(`non rattaches : ${JSON.stringify(parRaison)}`);
// Le detail part en fichier (artefact du passage), pas dans le journal.
if (args.trous) fs.writeFileSync(args.trous, JSON.stringify({ nonRattaches, sansId: [...new Set(panneaux.filter((p) => !p.anilist_fiche && p.nb_vivants > 0).map((p) => p.slug))] }));
const lignesUsurpees = usurpees.map((u) => `| ${u.franchise ? "usurpee ? (franchise)" : "usurpee"} | ${u.id} | ${u.lang} | (panneau de ${u.de}) | ${u.sert} | |`);
lignesUsurpees.slice(0, 30).forEach((l) => console.log(l));
const aRetirer = usurpees.filter((u) => !u.franchise);

/* Une usurpee est RETIREE (absent), pas reverifiee : le resolveur l'a deja
   choisie une fois, il la rechoisirait. Mieux vaut pas de lecteur que les
   episodes d'un autre anime ; si l'anime a sa propre fiche, l'ancrage lui
   donnera une attente et la correction suivante le servira. */
if (aCorriger && aRetirer.length && !args.dry) {
  const t = Math.floor(Date.now() / 1000);
  await db.batch(aRetirer.map((u) => ({
    sql: `UPDATE player_map SET status = 'absent', note = ?, checked_at = ?, expires_at = ?
          WHERE ani_id = ? AND source = 'animesama' AND lang = ? AND status IN ('verified', 'heuristic')`,
    args: [`parite:panneau-de-${u.de} (servait ${u.sert})`, t, t + 30 * 86400, u.id, u.lang],
  })), "write");
  console.log(`${aRetirer.length} ligne(s) usurpee(s) retiree(s)`);
}

if (aFaire.length) {
  console.log(`\nverification de ${aFaire.length} attente(s)…`);
  const r = spawnSync(process.execPath, [
    ...process.execArgv, // sous `npx tsx` (--site=local), le chargeur suit
    "tools/player-map/verify-player-map.mjs",
    `--site=${args.site || "https://dev.aniscroll.com"}`,
    // `id:langue@slug/dossier+decalage[!]` : le panneau attendu (cf. le verificateur) ;
    // `!` = fiche alignee de bout en bout, seule a pouvoir contredire le resolveur.
    `--ids=${aFaire.map((a) => `${a.id}:${a.lang}@${a.slug}/${a.dossier}+${a.decalage}${a.complet ? "!" : ""}`).join(",")}`,
    "--source=animesama", "--concurrency=2",
    ...(args.imposer ? ["--imposer-alignement"] : []),
    ...(args.dry ? ["--dry"] : []),
  ], { stdio: "inherit", env: { ...process.env, TURSO_DATABASE_URL: env("TURSO_DATABASE_URL"), TURSO_AUTH_TOKEN: env("TURSO_AUTH_TOKEN") } });
  if (r.status) console.error(`verificateur : code ${r.status}`);
}

if (args.md) {
  fs.appendFileSync(args.md, [
    "## Parite anime-sama (lecteurs valides)", "", ...resume.flatMap((l) => [l, ""]),
    `Episodes dont tous les liens vidmoly sont morts chez eux : ${morts}`, "",
    "| etat | id AniList | langue | attendu | sert aujourd'hui | ligne ecrite |", "| --- | --: | --- | --- | --- | --- |",
    ...lignesRapport, ...lignesUsurpees, "",
  ].join("\n"));
}
process.exit(par("manquante").length + par("contredite").length + usurpees.length ? 1 : 0);
