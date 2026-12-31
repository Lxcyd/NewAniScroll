#!/usr/bin/env node
/**
 * Sentinelle de parite voir-anime : pour chaque anime AniList que voir-anime
 * propose avec un lien myTV VIVANT, notre player_map (source `voiranime`)
 * sert-elle EXACTEMENT cette page, au bon decalage ? Lit la copie (va_page,
 * tools/voir-anime/copie.mjs), player_map et AniList — aucune requete au site.
 *
 * L'attente vient de l'ALIGNEMENT (tools/anime-sama/alignement.mjs) : l'ancre
 * de la page (meme titre et meme date de debut sur AniList), puis la chaine
 * SEQUEL tant que les nombres d'episodes tombent juste — une page qui reunit
 * deux entrees AniList les sert toutes les deux, la seconde avec un decalage.
 * Le decalage est dans la NUMEROTATION DE LA PAGE (le site cherche l'episode
 * « numero + decalage ») : une page qui commence a 13 decale tout de 12.
 *
 *   node tools/voir-anime/parite.mjs                         rapport seul
 *   node tools/voir-anime/parite.mjs --corriger=100 [--imposer] [--dry]
 *   options : --site=https://dev.aniscroll.com (verificateur), --md=F (rapport)
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { sortSiDejaFait } from "../veille-lecteurs/deja-fait.mjs";

await sortSiDejaFait("anime-sama-parite.yml");
import { aligner, chaineSequel, suitesPossibles } from "../anime-sama/alignement.mjs";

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
const db = createClient({ url: env("TURSO_DATABASE_URL"), authToken: env("TURSO_AUTH_TOKEN") });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

const pages = (await db.execute(
  "SELECT slug, langue, anilist, num_min, num_max, nb_ep, nb_vivants, nb_morts FROM va_page",
)).rows;
const ligne = new Map((await db.execute(
  "SELECT ani_id, lang, status, slug, ep_offset, note FROM player_map WHERE source = 'voiranime'",
)).rows.map((r) => [`${r.ani_id}:${r.lang}`, r]));

/* PAGES FUSIONNEES prouvees a la main, reappliquees chaque nuit. La note est celle de
   l'alignement : le site prend alors ce decalage au lieu de le recalculer. Une page dont
   le dernier numero a change n'est plus ecrite. */
const PROUVEES = JSON.parse(fs.readFileSync(new URL("./correspondances-manuelles.json", import.meta.url), "utf8")).lignes;
const clesProuvees = new Set();
{
  const t = Math.floor(Date.now() / 1000);
  const ALGO = Number(fs.readFileSync(new URL("../../lib/db/playerMap.ts", import.meta.url), "utf8").match(/SEASON_ALGO_VERSION\s*=\s*(\d+)/)[1]);
  const ecrire = [];
  for (const m of PROUVEES) {
    const p = pages.find((x) => x.slug === m.slug && x.langue === m.lang), k = `${m.id}:${m.lang}`, r = ligne.get(k);
    if (!p || Number(p.num_max) !== m.numMax) { console.error(`page manuelle suspendue : ${k} ${m.slug} (dernier numero ${p?.num_max ?? "-"}, ${m.numMax} au controle)`); continue; }
    clesProuvees.add(k);
    if (r?.status === "verified" && r.slug === m.slug && Number(r.ep_offset || 0) === m.decalage && String(r.note || "").startsWith("verify:alignement-voir-anime")) continue;
    const note = `verify:alignement-voir-anime (manuel : ${m.preuve})`;
    ecrire.push({ sql: `INSERT INTO player_map (ani_id, source, lang, status, slug, season_dir, ep_offset, episode_count, confidence, fail_count, note, algo_version, checked_at, expires_at)
          VALUES (?, 'voiranime', ?, 'verified', ?, NULL, ?, NULL, 1, 0, ?, ?, ?, ?)
          ON CONFLICT(ani_id, source, lang) DO UPDATE SET status = 'verified', slug = excluded.slug, season_dir = NULL,
            ep_offset = excluded.ep_offset, episode_count = NULL, confidence = 1, fail_count = 0, note = excluded.note,
            algo_version = excluded.algo_version, checked_at = excluded.checked_at, expires_at = excluded.expires_at`,
      args: [m.id, m.lang, m.slug, m.decalage, note, ALGO, t, t + 60 * 86400] });
    ligne.set(k, { ani_id: m.id, lang: m.lang, status: "verified", slug: m.slug, ep_offset: m.decalage, note });
  }
  if (ecrire.length && args.corriger && !args.dry) await db.batch(ecrire, "write");
  console.log(`${clesProuvees.size} page(s) fusionnee(s) prouvee(s) a la main, ${ecrire.length} a ecrire`);
}

/* ── AniList par lots (50 ids par requete), niveau par niveau ───────────── */
const MEDIA = new Map();
async function chargerLot(ids) {
  ids = [...new Set(ids)].filter((i) => i && !MEDIA.has(i));
  for (let i = 0; i < ids.length; i += 50) {
    const q = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id format episodes status startDate{year month day} relations{edges{relationType node{id format}}}}}}`;
    for (let essai = 0; essai < 4; essai++) {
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
    await dors(2500);
  }
}

/* Groupes : les pages d'une meme ancre (en general la VOSTFR et la VF). */
const groupes = new Map();
for (const p of pages) {
  if (!p.anilist || !Number(p.nb_ep)) continue;
  const g = groupes.get(Number(p.anilist)) || groupes.set(Number(p.anilist), []).get(Number(p.anilist));
  g.push(p);
}
let frontiere = [...groupes.keys()];
for (let niveau = 0; niveau < 30 && frontiere.length; niveau++) {
  await chargerLot(frontiere);
  frontiere = [...new Set(frontiere.flatMap((id) => suitesPossibles(MEDIA.get(id))))].filter((id) => id && !MEDIA.has(id));
}

/* ── Attentes ─────────────────────────────────────────────────────────────── */
const attentes = [];
let pagesVivantes = 0, pagesAlignees = 0, groupesDoubles = 0;
// Les pages jouables que l'alignement ne place pas (cf. tools/anime-sama/parite.mjs).
const nonRattaches = [];
const servies = new Set([...ligne.values()].filter((r) => r.status === "verified" || r.status === "heuristic").map((r) => r.slug));
// Ce que la base dit de l'anime de la page : `servi` = CETTE page, `base` = l'anime.
const enBase = (p) => { const r = p.anilist && ligne.get(`${p.anilist}:${p.langue}`); return r ? `${r.status} ${r.slug || "-"}+${r.ep_offset || 0} ${r.note || ""}` : null; };
const trou = (p, raison) => nonRattaches.push({ slug: p.slug, lang: p.langue, id: Number(p.anilist) || null, nbEp: Number(p.nb_ep), min: Number(p.num_min), max: Number(p.num_max), raison, servi: servies.has(p.slug), base: enBase(p) });
for (const p of pages) if (!p.anilist && Number(p.nb_vivants) > 0) trou(p, "sans ancre AniList");
for (const [ancre, g] of groupes) {
  // Deux pages de la meme langue sur la meme ancre : on ne choisit pas.
  if (new Set(g.map((p) => p.langue)).size !== g.length) { groupesDoubles++; for (const p of g) if (Number(p.nb_vivants) > 0) trou(p, "deux pages pour le meme anime"); continue; }
  const debut = Math.min(...g.map((p) => Number(p.num_min)));
  const nbEp = Math.max(...g.map((p) => Number(p.num_max))) - debut + 1;
  const chaine = await chaineSequel(ancre, async (id) => MEDIA.get(id));
  const a = aligner([{ dossier: "page", nbEp }], chaine);
  const vivantes = g.filter((p) => Number(p.nb_vivants) > 0);
  pagesVivantes += vivantes.length;
  if (!a.complet) {
    const attendu = MEDIA.get(ancre)?.episodes;
    for (const p of vivantes) trou(p, !attendu ? "AniList ne dit pas combien d'episodes" : nbEp < attendu ? "incomplet chez eux" : "plus d'episodes chez eux");
    continue;
  }
  pagesAlignees += vivantes.length;
  for (const [id, x] of a) {
    for (const p of vivantes) {
      const decalage = x.decalage + debut - 1;
      const r = ligne.get(`${id}:${p.langue}`);
      const servie = r && (r.status === "verified" || r.status === "heuristic");
      /* Exacte = la ligne d'ALIGNEMENT elle-meme : une autre ligne au meme
         slug et au decalage 0 laisse le site recalculer un decalage (cf.
         voiranimeChainOffset), donc ne garantit pas le bon episode. */
      const exacte = servie && r.slug === p.slug && Number(r.ep_offset || 0) === decalage &&
        r.status === "verified" && String(r.note || "").startsWith("verify:alignement-voir-anime");
      attentes.push({
        id, lang: p.langue, slug: p.slug, decalage,
        etat: exacte ? "servie" : servie ? "contredite" : "manquante",
        // Une AUTRE page : le visiteur voit peut-etre un autre anime. Meme page : seul le decalage est a confirmer.
        autrePage: !!(servie && r.slug !== p.slug),
        sert: servie ? `${r.slug}+${r.ep_offset || 0}` : r ? r.status : "aucune ligne",
      });
    }
  }
}
for (let i = attentes.length - 1; i >= 0; i--) if (clesProuvees.has(`${attentes[i].id}:${attentes[i].lang}`)) attentes.splice(i, 1);
// Un meme anime attendu sur deux pages : on n'attend rien.
const parCle = new Map();
for (const a of attentes) {
  const k = `${a.id}:${a.lang}`;
  (parCle.get(k) || parCle.set(k, new Set()).get(k)).add(`${a.slug}+${a.decalage}`);
}
for (let i = attentes.length - 1; i >= 0; i--) if (parCle.get(`${attentes[i].id}:${attentes[i].lang}`).size > 1) attentes.splice(i, 1);

/* ── Lignes sur la page d'un AUTRE anime ──────────────────────────────────
   Une ligne servie dont la page est ancree sur un autre id, et que l'alignement
   n'attend pas : le visiteur voit un autre anime (« Blade » servi par Fate UBW,
   Petit Clover par Black Clover, une suite par une page saison 1 seule ; 16
   lignes de l'ancien verificateur par titre le 31/10). Seule exception : une
   page FUSIONNEE (plus d'episodes que son ancre) qui porte une suite de la
   chaine SEQUEL de son ancre — le site y calcule lui-meme le decalage. Les
   lignes `manuel` et les pages sans ancre ne sont pas jugees. */
const pageDe = new Map(pages.map((p) => [p.slug, p]));
const attendue = new Set(attentes.map((a) => `${a.id}:${a.lang}@${a.slug}`));
const intruses = [];
for (const r of ligne.values()) {
  if (r.status !== "verified" && r.status !== "heuristic") continue;
  const p = pageDe.get(r.slug);
  const proprio = Number(p?.anilist) || 0;
  const x = Number(r.ani_id);
  if (!proprio || proprio === x || clesProuvees.has(`${x}:${r.lang}`) || String(r.note || "").startsWith("manuel")) continue;
  if (attendue.has(`${x}:${r.lang}@${r.slug}`)) continue;
  const chaine = await chaineSequel(proprio, async (id) => { await chargerLot([id]); return MEDIA.get(id); });
  const epAncre = MEDIA.get(proprio)?.episodes;
  const fusionnee = chaine.some((c) => c.id === x) && epAncre && Number(p.num_max) > epAncre;
  if (!fusionnee) intruses.push({ id: x, lang: r.lang, slug: r.slug, proprio, note: r.note });
}

const par = (e) => attentes.filter((a) => a.etat === e);
const sansAncre = pages.filter((p) => !p.anilist && Number(p.nb_vivants) > 0).length;
const resume = [
  `${pagesVivantes} page(s) avec un lien myTV vivant et une ancre AniList, dont ${pagesAlignees} alignee(s) ; ${sansAncre} page(s) jouable(s) sans ancre ; ${groupesDoubles} ancre(s) portee(s) par deux pages de meme langue`,
  `${attentes.length} anime(s)×langue attendus : ${par("servie").length} servis exactement, ${par("manquante").length} manquants, ${par("contredite").length} servis sur une autre page ou un autre decalage`,
  `${intruses.length} ligne(s) servie(s) sur la page d'un AUTRE anime${intruses.length && args.corriger ? " (retirees)" : ""}`,
];
resume.forEach((l) => console.log(l));
const morts = pages.reduce((a, p) => a + Number(p.nb_morts || 0), 0);
console.log(`episodes dont le lien myTV est mort chez voir-anime : ${morts}`);

const parRaison = {};
for (const x of nonRattaches) {
  const c = (parRaison[x.raison] ||= { total: 0, servis: 0 });
  c.total++; if (x.servi) c.servis++;
}
console.log(`non rattaches : ${JSON.stringify(parRaison)}`);
if (args.trous) fs.writeFileSync(args.trous, JSON.stringify({ nonRattaches }));

/* ── Corrections ──────────────────────────────────────────────────────────── */
/* Priorites : d'abord les lignes qui servent une AUTRE page (le visiteur voit
   peut-etre un autre anime, cf. Cyberpunk 2 cote anime-sama le 31/10), puis
   les autres. Au hasard dans chaque groupe : chaque nuit ne reprend pas les memes echecs. */
const auHasard = (l) => l.sort(() => Math.random() - 0.5);
const aFaire = [
  ...auHasard(attentes.filter((a) => a.autrePage)),
  ...auHasard(attentes.filter((a) => a.etat !== "servie" && !a.autrePage)),
].slice(0, Number(args.corriger || 0));
console.log(`dont ${attentes.filter((a) => a.autrePage).length} servi(s) sur une AUTRE page (corriges en premier)`);
const lignesRapport = [...par("contredite"), ...par("manquante")].slice(0, 200).map((a) =>
  `| ${a.etat} | ${a.id} | ${a.lang} | ${a.slug}+${a.decalage} | ${a.sert} |`);
lignesRapport.slice(0, 30).forEach((l) => console.log(l));
const lignesIntruses = intruses.map((i) => `| intruse | ${i.id} | ${i.lang} | page de ${i.proprio} | ${i.slug} (${i.note || "-"}) |`);
lignesIntruses.slice(0, 30).forEach((l) => console.log(l));
/* Retrait (avec --corriger) : statut absent pour 30 jours, la note dit
   pourquoi ; un verificateur qui la reposerait sera re-retire la nuit suivante. */
if (intruses.length && args.corriger && !args.dry) {
  const t = Math.floor(Date.now() / 1000);
  for (let i = 0; i < intruses.length; i += 100) {
    await db.batch(intruses.slice(i, i + 100).map((x) => ({
      sql: "UPDATE player_map SET status = 'absent', note = ?, checked_at = ?, expires_at = ? WHERE ani_id = ? AND source = 'voiranime' AND lang = ?",
      args: [`parite:page-de-${x.proprio} (servait ${x.slug})`, t, t + 30 * 86400, x.id, x.lang],
    })), "write");
  }
}
/* --direct (avec --imposer) : ecrire l'alignement SANS passer par le site.
   Avec un alignement complet et --imposer, le verificateur ecrit l'alignement
   quoi que dise le resolveur : l'appel au site n'y change rien, il coute du CPU
   Vercel et echoue par moments (13 sur 22 le 31/10, « transient »). La copie
   (va_page) EST la page ; seules les attentes completes arrivent ici. */
if (aFaire.length && args.direct && args.imposer) {
  const t = Math.floor(Date.now() / 1000);
  const ALGO = Number(fs.readFileSync(new URL("../../lib/db/playerMap.ts", import.meta.url), "utf8").match(/SEASON_ALGO_VERSION\s*=\s*(\d+)/)[1]);
  let ecrites = 0;
  for (let i = 0; i < aFaire.length && !args.dry; i += 100) {
    await db.batch(aFaire.slice(i, i + 100).map((a) => ({
      sql: `INSERT INTO player_map (ani_id, source, lang, status, slug, season_dir, ep_offset, episode_count, confidence, fail_count, note, algo_version, checked_at, expires_at)
            VALUES (?, 'voiranime', ?, 'verified', ?, NULL, ?, NULL, 1, 0, 'verify:alignement-voir-anime (copie)', ?, ?, ?)
            ON CONFLICT(ani_id, source, lang) DO UPDATE SET status = 'verified', slug = excluded.slug, season_dir = NULL,
              ep_offset = excluded.ep_offset, episode_count = NULL, confidence = 1, fail_count = 0, note = excluded.note,
              algo_version = excluded.algo_version, checked_at = excluded.checked_at, expires_at = excluded.expires_at`,
      args: [a.id, a.lang, a.slug, a.decalage, ALGO, t, t + 30 * 86400],
    })), "write");
    ecrites += Math.min(100, aFaire.length - i);
  }
  console.log(`\n${args.dry ? "(dry) " : ""}${ecrites || aFaire.length} alignement(s) ecrit(s) directement depuis la copie`);
} else if (aFaire.length) {
  console.log(`\nverification de ${aFaire.length} attente(s)…`);
  const r = spawnSync(process.execPath, [
    ...process.execArgv, // sous `npx tsx` (--site=local), le chargeur suit
    "tools/player-map/verify-player-map.mjs",
    `--site=${args.site || "https://dev.aniscroll.com"}`,
    // `id:langue@slug+decalage!` : la page attendue ; `!` = alignement complet.
    `--ids=${aFaire.map((a) => `${a.id}:${a.lang}@${a.slug}+${a.decalage}!`).join(",")}`,
    "--source=voiranime", "--concurrency=2",
    ...(args.imposer ? ["--imposer-alignement"] : []),
    ...(args.dry ? ["--dry"] : []),
  ], { stdio: "inherit", env: { ...process.env, TURSO_DATABASE_URL: env("TURSO_DATABASE_URL"), TURSO_AUTH_TOKEN: env("TURSO_AUTH_TOKEN") } });
  if (r.status) console.error(`verificateur : code ${r.status}`);
}
if (args.md) {
  fs.appendFileSync(args.md, [
    "## Parite voir-anime (myTV)", "", ...resume.flatMap((l) => [l, ""]),
    `Episodes dont le lien myTV est mort chez eux : ${morts}`, "",
    "| etat | id AniList | langue | attendu | sert aujourd'hui |", "| --- | --: | --- | --- | --- |",
    ...lignesRapport, ...lignesIntruses, "",
  ].join("\n"));
}
process.exit(par("manquante").length + par("contredite").length + intruses.length ? 1 : 0);
