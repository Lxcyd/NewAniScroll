#!/usr/bin/env node
/**
 * Rechauffe le cache d'edge des quelques pages qui comptent, apres un deploiement.
 *
 * POURQUOI. Un nouveau deploiement Vercel repart avec un cache d'edge VIDE.
 * Les pages SSR portent pourtant de bons en-tetes — `s-maxage=21600` sur la
 * fiche anime, `7200` sur l'accueil, plus un jour de `stale-while-revalidate` —
 * mais `stale-while-revalidate` ne sert que s'il existe deja une copie a servir.
 * Sur un site a faible trafic, la premiere entree de chaque URL est donc payee
 * PLEIN TARIF par un visiteur, et il attend.
 *
 * Mesure du 20/09/2026, une heure apres un deploiement de prod :
 *
 *   /en                          MISS  2,33 s
 *   /en/anime/watch/154587/…     MISS  2,09 s
 *   /en/anime/154587/frieren     MISS  1,11 s
 *   /en/anime/21/one-piece       MISS  0,80 s
 *
 * Les memes URL, une fois l'entree posee : 75 a 120 ms. C'est exactement l'ecart
 * que ce script supprime.
 *
 * CE QUE CE SCRIPT N'EST PAS. La marche complete du catalogue
 * (tools/cache/warm-anime-pages, declenchee a la main) chauffe des milliers de
 * fiches et a ete, de l'aveu du workflow qui la porte, « le plus gros cout
 * Vercel auto-infflige du site ». Ici on chauffe quelques dizaines d'URL, une
 * fois par deploiement. Le budget est le `--limit`, et rien d'autre ne s'y
 * ajoute : ce n'est pas une boucle de sondage, c'est une passe unique et bornee.
 *
 * ORDRE DE PRIORITE. `last_accessed_at` d'abord — ce que NOS visiteurs ouvrent
 * reellement — et la popularite AniList seulement en secours, pour une base
 * fraichement deployee qui n'a pas encore d'historique.
 *
 * Usage :
 *   node tools/cache/warm-pages.mjs [--site=https://aniscroll.com]
 *                                     [--limit=40] [--concurrency=3] [--dry] [--tout]
 */

import { config } from "dotenv";
config({ path: ".env.local" });

import { createClient } from "@libsql/client";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
const SITE = (args.site || process.env.SITE_URL || "https://aniscroll.com").replace(/\/$/, "");
const LIMIT = Number(args.limit || 40);
/* UNE a la fois, par defaut. Mesure du 20/09/2026 sur la prod, a concurrence 3 :
   les premieres pages froides repondent en 0,4 a 2 s, puis le temps grimpe a
   5, 6, puis 12 s, avec un depassement de delai sur la derniere. Le rendu froid
   ne supporte pas d'etre concurrent de lui-meme — et pendant ce temps il
   degrade aussi les vrais visiteurs, c'est-a-dire exactement ce que cette passe
   est censee eviter. Une seule requete en vol tient largement dans le timeout du
   workflow (40 pages a ~1,5 s) et ne se remarque nulle part. */
const CONCURRENCY = Number(args.concurrency || 1);
const DRY = !!args.dry;

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

/* Les pages fixes, celles que tout le monde traverse. */
const FIXES = ["/en", "/en/schedule"];

/* DEV : les deux pages fixes seulement (31/12/2026). Le site de dev est redeploye
   jusqu'a 50 fois par jour pour un seul visiteur : ~115 rendus par passe, soit le
   premier poste des 4 h de CPU Vercel du mois. La prod, rarement deployee, garde tout. */
const COURT = /^https:\/\/dev\./.test(SITE) && !args.tout;

const r = COURT ? { rows: [] } : await db.execute({
  sql: `SELECT id FROM anime
         WHERE popularity IS NOT NULL
         ORDER BY COALESCE(last_accessed_at, 0) DESC, popularity DESC
         LIMIT ?`,
  args: [LIMIT],
});
/* `/en/anime/{id}` sans slug : c'est l'URL que le site fabrique lui-meme
   (lib/prefs/clickTarget → animeHref), donc la cle de cache que les visiteurs
   demanderont. Chauffer une variante avec slug remplirait une autre entree et
   ne servirait a personne. */
const urls = COURT ? FIXES : [...FIXES, ...r.rows.map((x) => `/en/anime/${Number(x.id)}`)];

console.log(`[warm-pages] ${urls.length} URL a chauffer sur ${SITE}`);
if (DRY) {
  urls.forEach((u) => console.log("  ", u));
  process.exit(0);
}

const bilan = { HIT: 0, MISS: 0, erreur: 0 };
let plusLent = { url: null, ms: 0 };

async function chauffe(chemin) {
  const t0 = Date.now();
  try {
    const res = await fetch(`${SITE}${chemin}`, {
      headers: { "User-Agent": "aniscroll-warm-pages" },
      signal: AbortSignal.timeout(30000),
    });
    const ms = Date.now() - t0;
    /* Le corps DOIT etre consomme : sans ca la connexion reste ouverte et,
       surtout, Vercel peut ne pas finir de remplir l'entree de cache. */
    await res.arrayBuffer();
    /* Vercel ou Cloudflare (auto-heberge) : chacun son en-tete. */
    const etat = res.headers.get("x-vercel-cache") || res.headers.get("cf-cache-status") || "?";
    bilan[etat] = (bilan[etat] || 0) + 1;
    if (ms > plusLent.ms) plusLent = { url: chemin, ms };
    return `${etat.padEnd(6)} ${String(ms).padStart(5)}ms  ${chemin}`;
  } catch (e) {
    bilan.erreur++;
    return `ERREUR       ${chemin} — ${e.message}`;
  }
}

/* Cloudflare limite a 20 pages /xx/anime/ par 10 s et par IP
   (tools/cloudflare/rules.mjs) : servies depuis son cache en ~0,1 s, 40 fiches
   d'affilee depasseraient la limite et la fin de la passe prendrait des 429.
   0,6 s entre deux requetes d'un ouvrier = 16 au plus par 10 s. */
const PAUSE_MS = 600;
const file = [...urls];
async function ouvrier() {
  for (;;) {
    const u = file.shift();
    if (!u) return;
    console.log("  " + (await chauffe(u)));
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, ouvrier));

console.log(`\n[warm-pages] ${JSON.stringify(bilan)}`);
console.log(`[warm-pages] la plus lente : ${plusLent.url} (${plusLent.ms} ms)`);
/* Un MISS ici est une BONNE nouvelle : c'est une entree qu'un visiteur n'aura
   pas a payer. Beaucoup de HIT veut dire que le cache tenait deja, donc que la
   passe n'etait pas necessaire — ce qui est aussi une information. */

/* ── LES FICHES EN POP-UP (05/12/2026, docs/PRECHARGEMENT-PLAN.md §8) ──────
   Le site précharge `/api/v2/fiche/<id>` (une URL par titre et par langue,
   commune à tous). Le vidage Cloudflare du déploiement les a effacées ; on
   remet celles des fiches ci-dessus ET des tendances (l'accueil), dans les deux
   langues. Un titre « manquant » (copie absente : 404) fait sa copie côté
   serveur au premier appel (`healLater`) : on le redemande une fois, après.
   Aucun appel AniList d'ici ; côté Vercel, au plus 2 appels par titre. */
if (COURT) process.exit(0);
import { readFileSync } from "node:fs";
const treeV = readFileSync(new URL("../../lib/anilist/franchiseTreeVersion.ts", import.meta.url), "utf8").match(
  /FRANCHISE_TREE_V = (\d+)/,
)?.[1];
const FICHE_V = `1.${treeV}`;
let tendances = [];
try {
  const t = await fetch(`${SITE}/api/v2/catalog/trending?page=1`, {
    headers: { "User-Agent": "aniscroll-warm-pages" },
    signal: AbortSignal.timeout(20000),
  });
  tendances = ((await t.json())?.media || []).map((m) => Number(m.id)).filter((n) => n > 0);
} catch (e) {
  console.log(`[warm-fiches] tendances illisibles : ${e.message}`);
}
const ficheIds = [...new Set([...r.rows.map((x) => Number(x.id)), ...tendances])];
const ficheBilan = {};
const manquantes = [];
const sansCopie = new Set();
async function chauffeFiche(id, lang) {
  try {
    const res = await fetch(`${SITE}/api/v2/fiche/${id}?lang=${lang}&v=${FICHE_V}`, {
      headers: { "User-Agent": "aniscroll-warm-pages" },
      signal: AbortSignal.timeout(20000),
    });
    const xf = res.headers.get("x-fiche") || "";
    const manque = /^missing/.test(xf);
    await res.arrayBuffer();
    const cle = `${manque ? "manquante" : res.status} ${res.headers.get("cf-cache-status") || res.headers.get("x-vercel-cache") || "?"}`;
    ficheBilan[cle] = (ficheBilan[cle] || 0) + 1;
    if (manque && /why=info/.test(xf)) sansCopie.add(id);
    return manque ? 404 : res.status;
  } catch {
    ficheBilan.erreur = (ficheBilan.erreur || 0) + 1;
    return 0;
  }
}
console.log(`\n[warm-fiches] ${ficheIds.length} titres (dont ${tendances.length} des tendances), v=${FICHE_V}`);
if (treeV && !DRY) {
  for (const id of ficheIds) {
    for (const lang of ["fr", "en"]) {
      if ((await chauffeFiche(id, lang)) === 404) manquantes.push([id, lang]);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  if (manquantes.length) {
    /* `why=info` : la copie AniList complète manque (le cron du catalogue la
       réécrit chaque nuit avec ses seuls champs courts pour les titres en
       diffusion — refresh-cache.mjs `upsertBatch`). La route n'appelle jamais
       AniList ; la vraie page, si : une ouverture par titre refait la copie. */
    for (const id of sansCopie) {
      try {
        const p = await fetch(`${SITE}/en/anime/${id}`, {
          headers: { "User-Agent": "aniscroll-warm-pages" },
          signal: AbortSignal.timeout(20000),
        });
        await p.arrayBuffer();
      } catch {}
      await new Promise((r) => setTimeout(r, 300));
    }
    if (sansCopie.size) console.log(`[warm-fiches] ${sansCopie.size} pages ouvertes pour refaire leur copie`);
    // Le temps des copies (healLater) ET de la réponse « manquante », gardée
    // 60 s par le bord : redemander avant, c'est relire le même manque.
    await new Promise((r) => setTimeout(r, 65_000));
    for (const [id, lang] of manquantes) {
      await chauffeFiche(id, lang);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  console.log(`[warm-fiches] ${JSON.stringify(ficheBilan)} · ${manquantes.length} manquantes redemandées`);
}
