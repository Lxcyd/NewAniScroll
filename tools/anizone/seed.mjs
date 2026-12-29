#!/usr/bin/env node
/**
 * Remplit anizone_ep / anizone_sub (base cache) depuis une IP qu'anizone
 * ACCEPTE. Vercel et le Worker sont refuses (403) : sans ce remplissage, le
 * site ne peut servir aucun episode anizone. Pourquoi et quoi :
 * lib/anizone/core.mjs.
 *
 *   node tools/anizone/seed.mjs --auto --budget 45   ce que fait le cron horaire
 *   node tools/anizone/seed.mjs --ids 154587,182255  titres AniList precis
 *   node tools/anizone/seed.mjs --top 50             les 50 plus populaires
 *   node tools/anizone/seed.mjs --map                tous les titres connus
 *   node tools/anizone/seed.mjs --oublies            titres relies sans aucun episode
 *   node tools/anizone/seed.mjs --sonde              anizone joignable d'ici ?
 *   options : --force (relit les episodes deja ranges), --dry (n'ecrit rien),
 *             --sans-index (recherche titre par titre),
 *             --budget N (minutes, arret propre avant)
 *
 * L'acces passe par tools/anizone/transport.mjs : direct avec des en-tetes de
 * Chrome, sinon un vrai Chrome (test anti-robot de Cloudflare).
 *
 * --auto, dans l'ordre, jusqu'a epuisement du budget :
 *   1. la file `anizone_demande` (episodes ouverts par un visiteur, absents) :
 *      le titre ENTIER est range, pas seulement l'episode ;
 *   2. les SUITES : l'episode d'apres le dernier range, pour les titres en
 *      cours (AniList) ou incomplets (serie coupee par un budget precedent) ;
 *   3. la DECOUVERTE : les titres de NOTRE catalogue qui s'apparient a l'index
 *      complet d'anizone (2 424 titres, 38 387 episodes au 16/12/2026), par
 *      popularite. Sans index lisible : recherche titre par titre comme avant.
 *   4. les OUBLIES : titres relies a une fiche mais sans aucun episode range ;
 *   5. la RELECTURE : les episodes ranges depuis plus de 20 jours, les plus anciens d'abord.
 *
 * Rythme : une page toutes les 4 s (cf. PAUSE_MS), une minute de pause sur un
 * 429. Turso : l'etape 2 lit anizone_ep en entier (1 ligne par
 * episode range, ~10 000 a terme) ; le reste lit par cle primaire.
 */

import { execSync } from "node:child_process";
import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import { createClient } from "@libsql/client";
import { loadEnv } from "../turso/lib.mjs";
import { apparie, base, Bloque, capture, ecrisEpisode, indexComplet, lisEpisode, norm, reglages, tables, trouve } from "../../lib/anizone/core.mjs";
import { cleLien, dureeListe, ecrisLiens } from "../sondes/duree.mjs";
import { ouvreDoutes } from "../sondes/credible.mjs";
import { installe } from "./transport.mjs";

loadEnv();
reglages.ms = 20_000;
const argv = process.argv.slice(2);
const opt = (n) => {
  const i = argv.indexOf(`--${n}`);
  return i < 0 ? null : argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true;
};
const FORCE = !!opt("force");
const DRY = !!opt("dry");
const MAX_EP = Number(opt("max-ep")) || 3000;
const FIN = Date.now() + (Number(opt("budget")) || 24 * 60) * 60_000;
/* 4 s entre deux pages (25/11/2026). A 1,2 s (~18 pages/min, toutes hors de
   leur cache, donc rendues par leur serveur PHP), anizone est tombe 20 min
   apres le debut du remplissage et ne s'en est pas remis d'une heure. Rien ne
   prouve que c'etait nous ; on ne prend pas le risque. */
const PAUSE_MS = 4000;
const dort = (ms) => new Promise((r) => setTimeout(r, ms));
const reste = () => Date.now() < FIN;

const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

// ── AniList ──────────────────────────────────────────────────────────────

const MEDIA = `id format status episodes seasonYear startDate { year } synonyms
  title { romaji english native }`;

async function anilist(query, variables) {
  for (let essai = 0; essai < 3; essai++) {
    const r = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (r.status === 429) {
      await dort(65_000);
      continue;
    }
    if (!r.ok) throw new Error(`AniList ${r.status}`);
    await dort(2500); // 30 points/min
    return (await r.json()).data;
  }
  throw new Error("AniList 429 persistant");
}

async function medias(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const d = await anilist(
      `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){${MEDIA}}}}`,
      { ids: ids.slice(i, i + 50) },
    );
    out.push(...d.Page.media);
  }
  return out;
}

// ── Correspondance et episodes ───────────────────────────────────────────

async function ecrisMap(aniId, t) {
  if (DRY) return;
  const now = Math.floor(Date.now() / 1000);
  await db.execute({
    sql: `INSERT INTO anizone_map (ani_id, slug, title, checked_at, expires_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(ani_id) DO UPDATE SET slug = excluded.slug, title = excluded.title,
            checked_at = excluded.checked_at, expires_at = excluded.expires_at`,
    args: [aniId, t?.slug ?? null, t?.title ?? null, now, now + (t ? 60 : 7) * 86400],
  });
}

async function slugDe(media) {
  const r = await db.execute({
    sql: "SELECT slug, expires_at FROM anizone_map WHERE ani_id = ?",
    args: [media.id],
  });
  const row = r.rows[0];
  if (row && Number(row.expires_at) > Date.now() / 1000) return row.slug ?? null;
  let t;
  if (index) {
    // Appariement local sur l'index complet : aucune requete chez anizone.
    const it = apparie(media, index);
    t = it ? { slug: it.slug, title: it.main_title || null, episodes: Number(it.episode_count) || null } : null;
  } else {
    t = await trouve(media);
    await dort(PAUSE_MS);
  }
  await ecrisMap(media.id, t);
  return t?.slug ?? null;
}

let ranges = 0;

/* COUPE-CIRCUIT (25/11/2026). anizone est parfois instable — 502 et pages qui
   ne repondent plus, y compris depuis une connexion domestique, pendant que
   d'autres pages repondent en 0,3 s. Sans ce garde, un passage enchainait les
   delais depasses sur tout le catalogue pendant 45 min pour rien. Six echecs
   d'affilee arretent le passage, proprement : l'heure suivante reprend. */
class Arret extends Error {}
let echecs = 0;
const ECHECS_MAX = 6;
const succes = () => {
  echecs = 0;
};
/* NAVIGATEUR MORT (16/12/2026). Depuis le 15/12 17:25, un episode (pxi2ewau/11)
   faisait depasser le delai puis fermer la page de Chrome ; chaque requete
   suivante echouait alors sur une page morte (« Target page, context or browser
   has been closed »), le coupe-circuit comptait 6 echecs et le passage
   s'arretait — a chaque heure, puisque ce titre ouvre la file des suites. Ces
   echecs-la ne disent rien d'anizone : on relance Chrome (RELANCES_MAX fois par
   passage au plus) et on continue. L'episode fautif reste un trou, repris au passage
   suivant, sans plus bloquer les autres titres. */
/* « Failed to fetch » (29/12/2026) : la page passe mais une lecture depuis elle echoue ; d'une
   sortie Tor, c'est leur CDN qui la refuse (403 sans CORS). Les memes titres se lisent du PC. */
const NAVIGATEUR_MORT =
  /Target page, context or browser has been closed|delai depasse \(navigateur\)|TypeError: Failed to fetch|anizone 403/;
const REFUS = /TypeError: Failed to fetch|anizone 403/; // la sortie, pas l'episode
const RELANCES_MAX = 8;
let relances = 0;
async function relanceNavigateur(e) {
  if (acces.mode === "direct" || !NAVIGATEUR_MORT.test(e?.message || "") || relances >= RELANCES_MAX) return false;
  relances++;
  console.log(`  ↻ navigateur relance (${relances}/${RELANCES_MAX}) apres : ${e.message.slice(0, 80)}`);
  await acces.fermer().catch(() => {});
  const neuf = await ouvreAcces(true);
  if (!neuf) throw new Arret("anizone refuse le navigateur relance");
  acces = neuf;
  echecs = 0;
  return true;
}

/* UNE SORTIE TOR DOIT PASSER PARTOUT (29/12/2026). Acceptee par anizone.to, elle peut etre
   refusee par leurs CDN : le passage partait, puis tout echouait. On lit donc un episode deja
   range de chaque CDN avant de s'y fier. Une reponse, meme 404, suffit : un refus n'en est pas une. */
let temoins = null;
async function cdnRepondent() {
  if (!temoins) {
    const { rows } = await db.execute("SELECT json_extract(data, '$.src') src FROM anizone_ep LIMIT 300").catch(() => ({ rows: [] }));
    temoins = [...new Map(rows.filter((x) => x.src).map((x) => [new URL(String(x.src)).hostname, String(x.src)])).values()];
  }
  for (const u of temoins) {
    const r = await fetch(u, { signal: AbortSignal.timeout(20_000) }).catch((e) => ({ status: 403, m: e.message }));
    if (r.status !== 403) continue;
    console.log(`  ✗ sortie refusee par ${new URL(u).hostname}${r.m ? ` (${r.m.slice(0, 60)})` : ""}`);
    return false;
  }
  return true;
}

const SORTIES_MAX = 6;
function sortieTor() {
  try {
    const o = execSync("curl -s --max-time 10 --socks5-hostname 127.0.0.1:9050 https://check.torproject.org/api/ip", { encoding: "utf8" });
    return JSON.parse(o).IP;
  } catch {
    return "?";
  }
}

/** Un acces qui passe sur le site ET les CDN. `neuve` : changer de sortie d'abord. */
async function ouvreAcces(neuve = false) {
  if (!process.env.ANIZONE_PROXY) return installe();
  for (let i = 0; i < SORTIES_MAX; i++) {
    if (neuve || i) {
      const avant = sortieTor();
      try {
        execSync("sudo -n systemctl restart tor", { stdio: "ignore", timeout: 60_000 });
      } catch (e) {
        console.log(`  Tor non relance : ${e.message.split("\n")[0]}`);
      }
      await dort(12_000);
      console.log(`  ↻ sortie Tor ${avant} → ${sortieTor()} (${i + 1}/${SORTIES_MAX})`);
    }
    const neuf = await installe();
    if (neuf && (await cdnRepondent())) return neuf;
    await neuf?.fermer().catch(() => {});
  }
  return null;
}

/** Rend true si le navigateur a ete relance (l'episode en cause n'est pas reessaye). */
const echec = async (e) => {
  if (await relanceNavigateur(e)) return true;
  if (++echecs >= ECHECS_MAX) throw new Arret(`${ECHECS_MAX} echecs d'affilee : anizone instable`);
  // 429 : leur limiteur parle, on lui laisse une minute.
  if (/429/.test(e?.message || "")) await dort(60_000);
};

/** Range les episodes `depuis`.. jusqu'au premier absent (ou au budget). */
async function serie(slug, depuis = 1) {
  let n = 0;
  for (let ep = depuis; ep <= MAX_EP && reste(); ep++) {
    if (!FORCE && (await lisEpisode(db, slug, ep))) continue;
    /* UN ECHEC ARRETE LA SERIE, il ne la saute pas : un trou ne serait jamais
       comble, les suites reprenant apres le dernier episode range. Le passage
       suivant reprend d'ici. Une seconde chance d'abord (anizone met parfois
       10 s a repondre). */
    let cap;
    for (let essai = 0; !cap; essai++) {
      try {
        cap = await capture(slug, ep, { duree: true });
        succes();
      } catch (e) {
        console.log(`  ✗ ${slug}/${ep} : ${e.message}`);
        const relance = await echec(e);
        if (e instanceof Bloque && !relance) throw e;
        // Un episode qui a tue le navigateur n'est pas reessaye dans ce passage ; une sortie
        // refusee n'y est pour rien : le meme episode repart par la nouvelle.
        if (essai || (relance && !REFUS.test(e.message))) return { n, complet: false };
        if (!relance) await dort(10_000);
      }
    }
    await dort(PAUSE_MS);
    if (cap.absent) return { n, complet: true }; // fin de la serie (ou episode pas encore sorti)
    /* Une ecriture Turso ratee arrete la SERIE, jamais le passage
       (10/12/2026) : non attrapee, elle tuait tout le seed a chaque heure,
       toujours sur le meme episode, et `decouverte` ne tournait plus. */
    if (!DRY) {
      let ecrit = false;
      for (let essai = 0; !ecrit && essai < 2; essai++) {
        try {
          await ecrisEpisode(db, slug, ep, cap);
          ecrit = true;
          const s = dureeListe(cap.liste);
          if (s) await ecrisLiens(db, new Map([[cleLien(cap.ep.src), s]]));
        } catch (e) {
          console.log(`  ✗ ${slug}/${ep} : ecriture Turso (${e?.cause?.code || e?.code || e.message})`);
          if (!essai) await dort(5_000);
        }
      }
      if (!ecrit) return { n, complet: false };
    }
    n++;
    ranges++;
  }
  return { n, complet: false }; // budget ou borne atteints
}

async function titre(media) {
  const nom = media.title?.romaji || media.id;
  let slug;
  try {
    slug = await slugDe(media);
    succes();
  } catch (e) {
    // Une recherche ratee ne coute que ce titre ; il reste a chercher.
    if (e instanceof Bloque) throw e;
    console.log(`✗ ${nom} : ${e.message}`);
    await echec(e);
    return false;
  }
  if (!slug) {
    console.log(`· ${nom} : pas sur anizone`);
    return true;
  }
  const { n, complet } = await serie(slug);
  console.log(`${complet ? "✓" : "…"} ${nom} (${slug}) : ${n} episode(s) range(s)${complet ? "" : ", incomplet"}`);
  return complet;
}

// ── Les modes ────────────────────────────────────────────────────────────

async function file() {
  const r = await db.execute("SELECT DISTINCT ani_id FROM anizone_demande LIMIT 100");
  const ids = r.rows.map((x) => Number(x.ani_id));
  if (!ids.length) return;
  console.log(`\n— file : ${ids.length} titre(s) demande(s)`);
  const trouves = await medias(ids);
  for (const m of trouves) {
    if (!reste()) return;
    /* La demande ne quitte la file que si le titre est alle AU BOUT (ou
       n'est pas sur anizone) : un passage coupe par une panne d'anizone la
       supprimait, et les episodes restants n'etaient plus jamais demandes. */
    const fini = await titre(m);
    if (fini && !DRY) await db.execute({ sql: "DELETE FROM anizone_demande WHERE ani_id = ?", args: [m.id] });
  }
  // Ids inconnus d'AniList : rien a en faire.
  const inconnus = ids.filter((id) => !trouves.some((m) => m.id === id));
  if (inconnus.length && !DRY)
    await db.execute({
      sql: `DELETE FROM anizone_demande WHERE ani_id IN (${inconnus.map(() => "?").join(",")})`,
      args: inconnus,
    });
}

/* Pas TOUS les titres ranges : a terme ~2 000, soit 40 min de requetes par
   passage pour des series finies. Seulement ceux qu'AniList dit en cours, et
   ceux dont il manque des episodes (serie coupee par un budget precedent). */
async function suites() {
  const r = await db.execute(
    `SELECT m.ani_id, m.slug, MAX(e.ep) dernier FROM anizone_map m
       JOIN anizone_ep e ON e.slug = m.slug GROUP BY m.ani_id`,
  );
  const parId = new Map(r.rows.map((x) => [Number(x.ani_id), x]));
  const vus = new Set();
  const aSuivre = (await medias([...parId.keys()])).filter((m) => {
    const x = parId.get(m.id);
    if (vus.has(x.slug)) return false; // deux fiches AniList, un slug
    vus.add(x.slug);
    return (
      m.status === "RELEASING" || m.status === "NOT_YET_RELEASED" || (m.episodes && Number(x.dernier) < m.episodes)
    );
  });
  console.log(`\n— suites : ${aSuivre.length} titre(s) en cours ou incomplets sur ${parId.size}`);
  for (const m of aSuivre) {
    if (!reste()) return;
    const x = parId.get(m.id);
    const { n } = await serie(String(x.slug), Number(x.dernier) + 1);
    if (n) console.log(`✓ ${m.title?.romaji} : ${n} nouvel(s) episode(s)`);
  }
}

/* INDEX (16/12/2026). Chercher titre par titre coutait jusqu'a 4 recherches par
   titre AniList, et la plupart des titres au-dela des plus populaires ne sont
   pas sur anizone : la decouverte du catalogue entier aurait pris ~4 mois. Leur
   index A-Z (lib/anizone/core.mjs indexComplet) donne tous leurs titres en
   ~N/24 appels legers ; l'appariement se fait ensuite en local. S'il ne se lit
   pas, la recherche d'avant reprend (--sans-index la force). */
let index = null;
/* Le parcours prend ~4 min (101 pages a 2 s) : il est garde en base, compresse
   (une ligne, ~200 Ko), et refait une fois par jour seulement. */
const INDEX_MAX_S = 20 * 3600;
async function chargeIndex() {
  if (opt("sans-index")) return;
  try {
    await db.execute("CREATE TABLE IF NOT EXISTS anizone_index (k TEXT PRIMARY KEY, br BLOB NOT NULL, maj INTEGER NOT NULL)");
    const r = await db.execute("SELECT br, maj FROM anizone_index WHERE k = 'tout'");
    const row = r.rows[0];
    if (row && Date.now() / 1000 - Number(row.maj) < INDEX_MAX_S) {
      index = JSON.parse(brotliDecompressSync(Buffer.from(row.br)).toString("utf8"));
      console.log(`  index anizone : ${index.length} titres (en base, ${Math.round((Date.now() / 1000 - Number(row.maj)) / 3600)} h)`);
      return;
    }
    const t0 = Date.now();
    index = await indexComplet({ log: console.log });
    console.log(`  index anizone : ${index.length} titres en ${Math.round((Date.now() - t0) / 1000)} s`);
    // Le strict utile a l'appariement (pas les tags ni les couvertures).
    const leger = index.map(({ slug, main_title, title_list, type, start_year, episode_count, is_ongoing }) => ({
      slug, main_title, title_list, type, start_year, episode_count, is_ongoing,
    }));
    if (!DRY)
      await db.execute({
        sql: "INSERT OR REPLACE INTO anizone_index (k, br, maj) VALUES ('tout', ?, ?)",
        args: [brotliCompressSync(Buffer.from(JSON.stringify(leger))), Math.floor(Date.now() / 1000)],
      });
  } catch (e) {
    if (e instanceof Bloque) throw e;
    console.log(`  index anizone illisible (${e.message}) : recherche titre par titre`);
    index = null;
  }
}

/* Avec l'index, la decouverte part de NOTRE catalogue (table anime, ~23 000
   lignes lues par passage, mesure du 16/12 : ~1 % du quota Turso a 8 passages
   par jour) et non de l'API AniList (400 pages a 2,5 s) : seuls les titres qui
   s'apparient a l'index passent par `titre`. Les autres ne coutent rien et ne
   sont pas ecrits (ils seront reessayes gratuitement au passage suivant). */
async function decouverteIndex(connus, max) {
  const parCle = new Map();
  for (const it of index)
    for (const t of [it.main_title, ...Object.values(it.title_list || {})])
      for (const k of [norm(t), base(t)]) if (k) (parCle.get(k) || parCle.set(k, new Set()).get(k)).add(it);
  const r = await db.execute(`SELECT id, json_extract(data,'$.title') t, json_extract(data,'$.synonyms') s,
      json_extract(data,'$.seasonYear') y, json_extract(data,'$.startDate.year') sy, json_extract(data,'$.format') f,
      json_extract(data,'$.episodes') e, json_extract(data,'$.status') st, json_extract(data,'$.popularity') p
    FROM anime WHERE COALESCE(json_extract(data,'$.isAdult'), 0) = 0`);
  const lis = (x) => {
    try {
      return JSON.parse(x);
    } catch {
      return null;
    }
  };
  const aFaire = [];
  for (const x of r.rows) {
    const id = Number(x.id);
    if (connus.has(id)) continue;
    const title = lis(x.t) || {};
    const synonyms = lis(x.s) || [];
    const m = { id, title, synonyms, seasonYear: x.y, startDate: { year: x.sy }, format: x.f, episodes: x.e, status: x.st };
    const cand = new Set();
    for (const t of [title.romaji, title.english, title.native, ...synonyms])
      for (const k of [norm(t), base(t)]) for (const it of parCle.get(k) || []) cand.add(it);
    if (cand.size && apparie(m, [...cand])) aFaire.push({ m, p: Number(x.p) || 0 });
  }
  aFaire.sort((a, b) => b.p - a.p);
  console.log(`  ${aFaire.length} titre(s) du catalogue s'apparient a l'index et restent a ranger`);
  let faits = 0;
  for (const { m } of aFaire) {
    if (!reste() || faits >= max) return;
    await titre(m);
    faits++;
  }
}

async function decouverte(max = Infinity) {
  await chargeIndex();
  const r = await db.execute("SELECT ani_id, expires_at FROM anizone_map");
  const now = Date.now() / 1000;
  const connus = new Set(r.rows.filter((x) => Number(x.expires_at) > now).map((x) => Number(x.ani_id)));
  console.log(`\n— decouverte (${connus.size} titres deja cherches${index ? ", par l'index" : ""})`);
  if (index) return decouverteIndex(connus, max);
  let faits = 0;
  for (let page = 1; reste() && faits < max; page++) {
    const d = await anilist(
      `query($p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage} media(type:ANIME,sort:POPULARITY_DESC,isAdult:false){${MEDIA}}}}`,
      { p: page },
    );
    for (const m of d.Page.media) {
      if (!reste() || faits >= max) return;
      if (connus.has(m.id)) continue;
      await titre(m);
      faits++;
    }
    if (!d.Page.pageInfo.hasNextPage) return;
  }
}

/* OUBLIES (29/12/2026) : un titre relie (par le site, ou par un passage coupe avant son
   premier episode) n'etait plus jamais visite : `decouverte` saute les titres relies, `suites`
   ne lit que ceux qui ont deja un episode. 182 titres, 2 442 episodes, dont Dragon Ball Super. */
async function oublies() {
  const { rows } = await db.execute(
    `SELECT m.slug, MIN(m.title) title FROM anizone_map m LEFT JOIN anime a ON a.id = m.ani_id
      WHERE m.slug IS NOT NULL AND NOT EXISTS (SELECT 1 FROM anizone_ep e WHERE e.slug = m.slug)
      GROUP BY m.slug ORDER BY MAX(a.popularity) DESC`,
  );
  // Leur index annonce 0 episode : rien a lire. Sans index, on essaie tout.
  const vides = new Set((index || []).filter((t) => !Number(t.episode_count)).map((t) => t.slug));
  const aFaire = rows.filter((x) => !vides.has(String(x.slug)));
  console.log(`\n— oublies : ${aFaire.length} titre(s) relies sans aucun episode`);
  for (const x of aFaire) {
    if (!reste()) return;
    const { n } = await serie(String(x.slug));
    if (n) console.log(`✓ ${x.title || x.slug} : ${n} episode(s) range(s)`);
  }
}

/* RELECTURE (25/12/2026) : un episode range n'etait jamais revu. Une requete a leur CDN (la liste
   d'une variante, qui donne aussi la duree) ; leur site n'est lu que si elle ne repond plus : le
   fichier a pu changer d'adresse. Rien n'est retire hors des regles de credible.mjs. Un episode
   retire revient par `suites` ou la file des visiteurs s'il reparait. */
const RELUS_MAX = 220;
async function relecture() {
  const lignes = (
    await db.execute({
      sql: `SELECT slug, ep, json_extract(data, '$.src') src, json_extract(data, '$.natif.variants[0].uri') v
              FROM anizone_ep WHERE checked_at < ? ORDER BY checked_at LIMIT ?`,
      args: [Math.floor(Date.now() / 1000) - 20 * 86400, RELUS_MAX],
    })
  ).rows;
  if (!lignes.length) return;
  const doutes = await ouvreDoutes(DRY ? null : db, "anizone");
  const durees = new Map();
  const b = { lus: 0, bons: 0, deplaces: 0, tombes: 0, rates: 0 };
  let ratesDeSuite = 0;
  for (const x of lignes) {
    if (!reste() || ratesDeSuite >= 6) break;
    const [slug, ep, cle] = [String(x.slug), Number(x.ep), `${x.slug}/${x.ep}`];
    if (doutes.doutes.has(cle) && !doutes.aRevoir(cle)) continue;
    b.lus++;
    let statut = 0;
    let liste = null;
    try {
      const r = x.v && (await fetch(String(x.v), { headers: { Referer: "https://anizone.to/" }, signal: AbortSignal.timeout(20_000) }));
      statut = r ? r.status : 404;
      if (r?.ok) liste = await r.text();
    } catch {}
    await dort(700);
    try {
      let bon = !!liste && /#EXTINF/.test(liste);
      if (!bon && statut === 404) {
        const cap = await capture(slug, ep, { duree: true });
        await dort(PAUSE_MS);
        bon = !cap.absent;
        if (bon) {
          if (!DRY) await ecrisEpisode(db, slug, ep, cap);
          liste = cap.liste;
          x.src = cap.ep.src;
          b.deplaces++;
        }
      } else if (!bon) {
        b.rates++; // refus, delai : rien a en conclure
        ratesDeSuite++;
        continue;
      }
      ratesDeSuite = 0;
      if (bon) {
        b.bons++;
        doutes.marche(cle);
        const s = dureeListe(liste);
        if (s) durees.set(cleLien(x.src), s);
        if (!DRY) await db.execute({ sql: "UPDATE anizone_ep SET checked_at = ? WHERE slug = ? AND ep = ?", args: [Math.floor(Date.now() / 1000), slug, ep] });
      } else {
        b.tombes++;
        if (doutes.chute(cle, slug) && !DRY) await db.execute({ sql: "DELETE FROM anizone_ep WHERE slug = ? AND ep = ?", args: [slug, ep] });
      }
    } catch (e) {
      if (e instanceof Bloque) break;
      b.rates++;
      ratesDeSuite++;
    }
  }
  if (!DRY) await ecrisLiens(db, durees);
  console.log(`\n— relecture : ${JSON.stringify({ ...b, ...(await doutes.ferme()) })}`);
}

async function principal() {
  const ids = opt("ids");
  if (typeof ids === "string") {
    for (const m of await medias(ids.split(",").map(Number).filter((n) => n > 0))) await titre(m);
  } else if (Number(opt("top")) > 0) {
    await decouverte(Number(opt("top")));
  } else if (opt("map")) {
    const r = await db.execute("SELECT DISTINCT slug FROM anizone_map WHERE slug IS NOT NULL");
    for (const x of r.rows) {
      if (!reste()) break;
      const { n } = await serie(String(x.slug));
      console.log(`✓ ${x.slug} : ${n} episode(s) range(s)`);
    }
  } else if (opt("auto")) {
    await file();
    if (reste()) await suites();
    if (reste()) await decouverte();
    if (reste()) await oublies();
    if (reste()) await relecture();
  } else if (opt("oublies")) {
    await oublies();
  } else if (opt("relecture")) {
    await relecture();
  } else {
    console.error("usage : --auto | --ids a,b | --top N | --map | --oublies  [--budget min] [--force] [--dry]");
    process.exit(2);
  }
}

console.log("— acces a anizone");
let acces = await (opt("sonde") ? installe() : ouvreAcces());
if (!acces) {
  console.error("\n⛔ anizone refuse cette machine par tous les moyens essayes (voir ci-dessus).");
  process.exit(1);
}
console.log(`  → mode ${acces.mode}`);
if (opt("sonde")) {
  await acces.fermer();
  process.exit(0);
}

try {
  await tables(db);
  /* 403 EN COURS DE PASSAGE (16/12/2026) : en mode chrome, le passage de 13:00
     a range ~160 episodes puis pris un 403 apres ~35 min — le cookie du test
     Cloudflare (cf_clearance) a expire. Le passage repasse alors le MEME test
     (nouveau navigateur), deux fois au plus, et reprend ou il en etait (les
     episodes ranges sont sautes). Un 403 des le depart reste un arret net. */
  for (let reprise = 0; ; reprise++) {
    try {
      await principal();
      break;
    } catch (e) {
      if (!(e instanceof Bloque) || acces.mode === "direct" || reprise >= 2 || !reste()) throw e;
      console.log(`\n↻ ${e.message} en cours de passage : nouveau test anti-robot (${reprise + 1}/2)`);
      await acces.fermer().catch(() => {});
      const neuf = await ouvreAcces(true);
      if (!neuf) throw e;
      acces = neuf;
    }
  }
} catch (e) {
  if (e instanceof Bloque) {
    console.error(`\n⛔ ${e.message} en cours de passage (mode ${acces.mode}).`);
    await acces.fermer();
    process.exit(1);
  }
  if (e instanceof Arret) {
    console.log(`\n⏸ ${e.message} — arret du passage, reprise a l'heure suivante.`);
  } else throw e;
} finally {
  await acces.fermer().catch(() => {});
}
console.log(`\n${ranges} episode(s) range(s)${DRY ? " (--dry : rien ecrit)" : ""}${reste() ? "" : " — budget epuise"}`);
