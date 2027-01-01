/**
 * Incremental player_map verifier — the maintenance loop of the player
 * infrastructure. Re-derives due mappings with the CURRENT resolver code and
 * promotes/demotes them:
 *
 *   node --env-file=.env.local tools/player-map/verify-player-map.mjs \
 *        [--site=http://localhost:3000] [--limit=200] [--concurrency=6] \
 *        [--ids=123,456] [--from=due|seed|mydublist] [--dry]
 *
 * What gets picked up (oldest deadline first, capped by --limit so a run has a
 * BOUNDED worker budget):
 *   • --from=due (defaut)     — status='heuristic' (ecritures d'execution en
 *                               attente de leur premier controle) et
 *                               expires_at < now (verified RELEASING, broken,
 *                               absent : les catalogues grandissent)
 *   • --from=seed             — les lignes `verified` d'un algorithme perime.
 *                               Elles VIENNENT d'un semis, pas d'un controle,
 *                               et le chemin de lecture les honore sans
 *                               reserve : c'est la classe a drainer en premier.
 *   • --from=mydublist        — les titres doubles en francais qu'on n'a jamais
 *                               sondes en VF (aucune ligne `lang='vf'`)
 *   • --ids                   — re-controles explicites (apres un signalement)
 *
 * CE SCRIPT EST LE SEUL A POUVOIR ECRIRE `verified`. Un semis produit une
 * hypothese, donc `heuristic` ; seul un controle avec le code du jour promeut.
 * Jusqu'au 20/09/2026 les deux ecrivaient `verified`, et 2 246 lignes semees
 * depuis un audit ancien portaient donc une autorite qu'elles n'avaient jamais
 * gagnee — trois lignes seulement, sur 2 325, etaient passees par ici.
 *
 * Verdicts (same safety gates as the seed — KEEP IN SYNC, a une exception pres :
 * la porte MyDubList est volontairement absente du resolveur d'execution, voir
 * son commentaire plus bas) :
 *   verified — inspect found slug(+dir), episode count consistent with
 *              AniList (±1, behind-ok for RELEASING, or merged with offset),
 *              title confidence > 0, no S1-collapse shape, langs consistent.
 *   broken   — found but failing a gate (would serve wrong content).
 *   absent   — inspect found nothing. Trustworthy here (unlike the historic
 *              audit) because we run with the current, fixed resolver.
 */
import fs from "node:fs";
import { createClient } from "@libsql/client";
import { sortSiDejaFait } from "../veille-lecteurs/deja-fait.mjs";
import { lireData } from "../../lib/db/animeData.mjs";

await sortSiDejaFait("anime-sama-parite.yml");

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
/* --site=local (31/12/2026) : le resolveur tourne ICI (tools/sondes/inspect-locale.mts),
   sans une invocation Vercel. Demande `npx tsx` et les dependances du site. */
const SITE = (args.site || process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
const LIMIT = Number(args.limit || 200);
const CONCURRENCY = Number(args.concurrency || 6);
const DRY = !!args.dry;
/* --ids=123,456 ou --ids=123:vf,456:vostfr. La forme `id:langue` (sentinelle
   de parite anime-sama) demande AUSSI la ligne animesama de cette langue
   quand elle n'existe pas : avant le 30/10/2026, un anime sans aucune ligne
   etait ignore en silence, et 184 ecarts de parite ne pouvaient jamais etre
   corriges. */
/* `id:langue@slug/dossier` : le panneau que la PARITE attend (la fiche
   anime-sama affiche l'id AniList, la saison suit les SEQUEL). Si le resolveur
   conclut a un autre panneau, on n'ecrit RIEN : essai du 30/10/2026, Major S3
   (1842) sortait `verified` sur major/saison1 — meme nombre d'episodes, mauvais
   contenu. Deux methodes independantes qui divergent = on ne sait pas. */
const ID_PAIRES = args.ids
  ? String(args.ids).split(",").map((x) => {
    const [avantArobase, attendu] = x.split("@");
    const [i, lang] = avantArobase.split(":");
    return [i, lang, attendu];
  }).filter(([i]) => Number(i))
  : [];
const ONLY_IDS = args.ids ? new Set(ID_PAIRES.map(([i]) => Number(i))) : null;
const PANNEAU_ATTENDU = new Map(
  ID_PAIRES.filter(([, l, a]) => l && a).map(([i, l, a]) => [`${Number(i)}:${l}`, a]),
);
// --source=animesama : ne retravailler que cette source (la parite ne sait rien de voir-anime).
const SEULE_SOURCE = args.source ? String(args.source) : null;
/* --imposer-alignement : quand le resolveur diverge du panneau attendu, ecrire
   l'ALIGNEMENT (tools/anime-sama/alignement.mjs) plutot que rien. L'alignement
   part de l'id AniList que la fiche anime-sama affiche elle-meme et ne conclut
   que si TOUS les nombres d'episodes de la fiche tombent juste, saison apres
   saison ; le resolveur, lui, devine par les titres (Major S3 sur saison1,
   les « Part 2 » au decalage 0). */
const IMPOSER = !!args["imposer-alignement"];
function lireAttendu(a) {
  // `!` final : fiche alignee de bout en bout (cf. `complet` dans alignement.mjs).
  const m = String(a || "").match(/^(.+)\/([^/+!]+)(?:\+(\d+))?(!)?$/);
  if (m) return { slug: m[1], dossier: m[2], decalage: Number(m[3] || 0), complet: !!m[4] };
  // voir-anime : `slug+decalage[!]`, pas de dossier (une page = une saison, une langue).
  const v = String(a || "").match(/^([^/+!]+)(?:\+(\d+))?(!)?$/);
  return v ? { slug: v[1], dossier: null, decalage: Number(v[2] || 0), complet: !!v[3] } : null;
}
/* Quelle liste de travail : les lignes echues (defaut), les lignes semees que
   personne n'a jamais controlees (`seed`), ou les titres que MyDubList donne
   doubles en francais et qu'on n'a jamais sondes en VF (`mydublist`). */
const FROM = String(args.from || "due");

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

/* ── gating helpers (KEEP IN SYNC with seed-player-map.mjs + source/index.js) ── */
const SLUG_STOPWORDS = new Set([
  "the", "les", "des", "une", "der", "die", "das", "and", "for", "you", "her",
  "his", "day", "new", "of", "my", "no", "to", "wa", "ga", "ni", "de", "la",
  "le", "wo", "san", "kun", "chan", "season", "part", "tv", "ova", "ona", "aux",
  "sur",
]);
const normalize = (s) =>
  (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const titleToSlug = (t) => normalize(t).replace(/\s+/g, "-");
const significantTokens = (s) => [
  ...new Set(normalize(String(s).replace(/-/g, " ")).split(" ").filter((t) => t.length >= 3 && !SLUG_STOPWORDS.has(t))),
];
function slugTitleConfidence(slug, titles) {
  const slugSig = significantTokens(slug);
  if (slugSig.length === 0) return 1;
  const slugLen = slugSig.reduce((a, t) => a + t.length, 0);
  let best = 0;
  for (const t of (titles || []).filter(Boolean)) {
    const ts = titleToSlug(t);
    if (ts === slug || ts.replace(/-/g, "") === slug.replace(/-/g, "")) return 1;
    const titleSig = new Set(significantTokens(t));
    if (titleSig.size === 0) continue;
    const matched = slugSig.filter((tok) => titleSig.has(tok)).reduce((a, tok) => a + tok.length, 0);
    /* On divise par la longueur du SLUG, pas par `Math.min(slugLen, titleLen)`.
       Diviser par le plus court des deux faisait qu'un synonyme d'un seul mot
       certifiait n'importe quel slug le contenant : Kaitou Joker porte le
       synonyme « JOKER », donc `joker-game` sortait a 1,00 et « game » n'etait
       demande a personne. Meme mecanique pour `isekai-ojisan` contre le
       synonyme « Isekai no Yu ». Au 20/09/2026 la colonne affichait 1,00 sur
       6 496 lignes de 6 962 : elle ne discriminait plus rien.
       La porte `<= 0` des appelants ne bouge PAS : `matched` vaut zero dans les
       deux formules ou dans aucune, donc ce changement n'accepte ni ne refuse
       un slug de plus. Il rend seulement la valeur relisible, pour qu'un seuil
       puisse un jour se choisir sur des mesures plutot qu'au jugé. */
    const cov = matched / slugLen;
    if (cov > best) best = cov;
  }
  return best;
}
/**
 * La version d'algorithme sous laquelle ce script estampille ce qu'il ecrit.
 *
 * Lue dans lib/db/playerMap.ts plutot que recopiee : une constante dupliquee
 * derive, et celle-ci decide de ce que le chemin de lecture accepte encore.
 * Jusqu'au 20/09/2026 ce script n'ecrivait PAS la colonne du tout — ni dans la
 * liste, ni dans le DO UPDATE SET — si bien qu'une ligne qu'il venait de
 * confirmer avec le code du jour restait a `algo_version = 0`, indiscernable
 * d'une ligne semee depuis un audit ancien. Toute garde fondee sur la version
 * aurait donc rejete aussi les lignes legitimement verifiees, pour toujours.
 * On echoue bruyamment plutot que de retomber sur un defaut : se tromper ici ne
 * se voit nulle part et se paie partout.
 */
const SEASON_ALGO_VERSION = (() => {
  const src = fs.readFileSync(new URL("../../lib/db/playerMap.ts", import.meta.url), "utf8");
  const m = src.match(/export const SEASON_ALGO_VERSION\s*=\s*(\d+)/);
  if (!m) throw new Error("SEASON_ALGO_VERSION introuvable dans lib/db/playerMap.ts");
  return Number(m[1]);
})();

/**
 * Le juge EXTERIEUR : les titres que MyDubList donne doubles en francais.
 *
 * Nos propres scores ne peuvent pas voir qu'un slug pointe vers un autre anime
 * quand il RESSEMBLE au titre : `joker-game` pour Kaitou Joker, `youjo-senki`
 * pour le court Youjo Shenki — cinq des douze erreurs trouvees le 20/09/2026
 * portaient `confidence: 1`. Croise avec les lignes VF reellement constatees,
 * MyDubList concorde a 97,8 % (541 sur 553) ; les douze desaccords etaient
 * douze vraies erreurs.
 *
 * Deliberement HORS LIGNE, contrairement aux autres portes de ce fichier : le
 * resolveur d'execution ne doit jamais dependre d'une liste tierce pour servir
 * une page. Et si le telechargement echoue, la porte est INERTE — une ignorance
 * ne ferme pas une porte, c'est la meme regle que `frembedPossible`.
 */
const MYDUBLIST_FR =
  "https://raw.githubusercontent.com/Joelis57/MyDubList/main/dubs/confidence/low/dubbed_french.json";
const dubFr = await (async () => {
  try {
    const r = await fetch(MYDUBLIST_FR, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    if (!Array.isArray(j?.dubbed) || j.dubbed.length < 500) {
      throw new Error(`liste suspecte (${j?.dubbed?.length ?? 0} entrees)`);
    }
    return new Set(j.dubbed.map(Number));
  } catch (e) {
    console.warn(`[verify] MyDubList indisponible (${e.message}) — porte VF inerte`);
    return null;
  }
})();

/**
 * Les fiches ETRANGERES a leur propre slug, jugees par CONTRASTE.
 *
 * Plusieurs fiches AniList partagent legitimement un slug et un panneau : les
 * treize films Conan vivent tous dans `detective-conan/film`. Une collision
 * n'est donc pas une faute en soi, et la compter comme telle retirerait des
 * mappings parfaitement justes.
 *
 * Ce qui juge, c'est le contraste A L'INTERIEUR du groupe : quand certaines
 * fiches partagent un token significatif avec le slug et qu'une autre n'en
 * partage AUCUN, celle-la ne s'est pas rangee la par parente. Mesure du
 * 20/09/2026 : 69 groupes au contraste net, 83 fiches etrangeres, et
 * l'echantillon ne laisse aucun doute — « RED », « Quote », « FLAG », « Ys »,
 * « Journey », des titres d'un seul mot que le scorer accroche par accident.
 *
 * Pourquoi ce juge-la marche quand la confiance seule echoue : un slug francais
 * (`shirayuki-aux-cheveux-rouges`) partage peu avec son titre anglais, donc une
 * confiance basse ne prouve rien. Mais si ses VOISINS de panneau, eux,
 * correspondent et pas lui, ce n'est plus une question de traduction.
 *
 * Cout mesure avant d'ecrire : les 83 sont TOUTES `heuristic`, aucune
 * `verified`. On n'en retrograde donc pas une ; on les empeche d'etre promues.
 */
const etrangeres = await (async () => {
  const r = await db.execute(`
    SELECT ani_id, source, lang, slug, COALESCE(season_dir,'-') dir, ep_offset
      FROM player_map WHERE slug IS NOT NULL AND status IN ('verified','heuristic')`);
  const parGroupe = new Map();
  for (const x of r.rows) {
    const k = `${x.source}|${x.lang}|${x.slug}|${x.dir}|${x.ep_offset}`;
    if (!parGroupe.has(k)) parGroupe.set(k, []);
    parGroupe.get(k).push({ aniId: Number(x.ani_id), slug: String(x.slug) });
  }
  return parGroupe;
})();

/** `true` si cette fiche est etrangere a son slug alors que ses voisines ne le
 *  sont pas. `false` des qu'il n'y a pas de groupe, pas de contraste, ou pas de
 *  titres pour juger — une ignorance ne ferme pas une porte. */
function etrangereDansSonGroupe(aniId, source, lang, slug, dir, offset, titresPar) {
  const membres = etrangeres.get(`${source}|${lang}|${slug}|${dir || "-"}|${offset || 0}`);
  if (!membres || membres.length < 2) return false;
  const jetons = new Set(significantTokens(String(slug).replace(/-vf$/i, "")));
  if (!jetons.size) return false;
  /* `null` quand on n'a pas les titres : ni « correspond » ni « ne correspond
     pas ». La distinction compte des deux cotes — un sujet sans titres ne doit
     pas etre accuse, et un VOISIN sans titres ne doit pas servir de preuve a
     charge. Compter l'inconnu comme correspondant ferait tirer la porte sur une
     ignorance, soit l'inverse exact de ce qu'on veut. */
  const correspond = (id) => {
    const t = titresPar(id);
    if (!t.length) return null;
    return t.some((x) => significantTokens(x).some((j) => jetons.has(j)));
  };
  if (correspond(aniId) !== false) return false; // inconnu ou correspondant : on n'accuse pas
  return membres.some((m) => m.aniId !== aniId && correspond(m.aniId) === true);
}

const DAY = 86400;
const ttl = (status, animeStatus) => {
  switch (status) {
    case "verified":  return animeStatus === "RELEASING" ? 7 * DAY : 90 * DAY;
    case "broken":    return 7 * DAY;
    case "absent":    return 30 * DAY;
    default:          return 14 * DAY;
  }
};

/* ── pick work ──────────────────────────────────────────────────────────── */
const now = Math.floor(Date.now() / 1000);
let rows;
if (ONLY_IDS) {
  const ids = [...ONLY_IDS];
  const ph = ids.map(() => "?").join(",");
  rows = (await db.execute({
    sql: `SELECT * FROM player_map WHERE ani_id IN (${ph})`,
    args: ids,
  })).rows;
  if (SEULE_SOURCE) rows = rows.filter((r) => r.source === SEULE_SOURCE);
  /* Une paire `id:langue` demandee = CETTE langue seulement. Avant le
     31/10/2026, l'autre langue de l'anime etait rejugee avec les anciennes
     regles et retrogradee a tort (film Gintama VOSTFR : « count 4/1 » ; VF de
     You and I S2 en cours de diffusion : « count 10/13 »). */
  const avecLangue = new Set(ID_PAIRES.filter(([, l]) => l).map(([i]) => Number(i)));
  const paires = new Set(ID_PAIRES.filter(([, l]) => l).map(([i, l]) => `${Number(i)}:${l}`));
  rows = rows.filter((r) => !avecLangue.has(Number(r.ani_id)) || paires.has(`${Number(r.ani_id)}:${r.lang}`));
  const existe = new Set(rows.map((r) => `${r.ani_id}:${r.source}:${r.lang}`));
  const sourceDemandee = SEULE_SOURCE || "animesama";
  for (const [i, lang] of ID_PAIRES) {
    if (lang && !existe.has(`${Number(i)}:${sourceDemandee}:${lang}`)) {
      rows.push({ ani_id: Number(i), source: sourceDemandee, lang });
      existe.add(`${Number(i)}:${sourceDemandee}:${lang}`);
    }
  }
} else if (FROM === "seed") {
  /* Les lignes SEMEES : `verified` en apparence, mais estampillees par un audit
     unique et ancien, jamais passees par ce script. Elles sont lues AVANT toute
     heuristique, donc une ligne fausse d'algorithme 0 masque un resolveur qui a
     raison — c'est la classe a drainer en premier. */
  rows = (await db.execute({
    sql: `SELECT * FROM player_map
           WHERE status = 'verified' AND algo_version < ?
           ORDER BY expires_at ASC LIMIT ?`,
    args: [SEASON_ALGO_VERSION, LIMIT],
  })).rows;
} else if (FROM === "mydublist") {
  /* Les titres que MyDubList donne doubles en francais et pour lesquels on n'a
     AUCUNE ligne VF : des doublages que le site pourrait offrir et n'offre pas,
     faute d'avoir jamais regarde. On fabrique les groupes de travail, puisqu'il
     n'existe pas encore de ligne a relire. */
  if (!dubFr) {
    console.error("[verify] --from=mydublist exige la liste, qui n'a pas pu etre lue");
    process.exit(1);
  }
  const cands = (await db.execute({
    sql: `SELECT f.anilist_id AS ani_id, f.mal_id
            FROM fribb_map f
           WHERE f.mal_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM player_map p
                              WHERE p.ani_id = f.anilist_id AND p.lang = 'vf')`,
  })).rows.filter((r) => dubFr.has(Number(r.mal_id)));
  rows = [];
  for (const c of cands.slice(0, LIMIT)) {
    for (const source of ["animesama", "voiranime"]) {
      rows.push({ ani_id: c.ani_id, source, lang: "vf" });
    }
  }
  console.log(`[verify] --from=mydublist : ${cands.length} titres candidats, ${Math.min(cands.length, LIMIT)} pris`);
} else {
  /* Les lignes d'ALIGNEMENT (anime-sama, voir-anime) appartiennent a la
     parite de nuit (tools/anime-sama et tools/voir-anime, parite.mjs), qui les recontrole contre la copie :
     le resolveur par titres n'a pas a les rejuger. Une correction `manuel`
     verifiee non plus : il la casserait (Steel Ball Run saison7, que le
     resolveur compte « S8 », 10/11/2026). */
  rows = (await db.execute({
    sql: `SELECT * FROM player_map
           WHERE (expires_at < ? OR status = 'heuristic')
             AND (note IS NULL OR note NOT LIKE 'verify:alignement-%')
             AND NOT (status = 'verified' AND COALESCE(note, '') LIKE 'manuel%')
           ORDER BY expires_at ASC LIMIT ?`,
    args: [now, LIMIT],
  })).rows;
}
// Group by (aniId, source) so we verify both langs together (cross-lang gate).
const groups = new Map();
for (const r of rows) {
  const k = `${r.ani_id}:${r.source}`;
  if (!groups.has(k)) groups.set(k, { aniId: Number(r.ani_id), source: String(r.source), langs: new Set() });
  groups.get(k).langs.add(String(r.lang));
}
/* L'etat AVANT, garde pour que `--dry` puisse montrer ce qui changerait. Lire
   un verdict sans savoir ce qu'il remplace ne dit rien : c'est l'ECART qui se
   relit. */
const avant = new Map(
  rows.map((r) => [
    `${r.ani_id}:${r.source}:${r.lang}`,
    { status: r.status ?? "(aucune)", slug: r.slug ?? null, dir: r.season_dir ?? null },
  ]),
);
console.log(`[verify] ${rows.length} rows due → ${groups.size} (anime,source) groups  site=${SITE}`);
if (groups.size === 0) process.exit(0);

/* ── anime meta (episodes, status, titles) from local cache ─────────────── */
const aniIds = [...new Set([...groups.values()].map((g) => g.aniId))];
const metaById = new Map();
for (let i = 0; i < aniIds.length; i += 500) {
  const chunk = aniIds.slice(i, i + 500);
  const ph = chunk.map(() => "?").join(",");
  const r = await db.execute({
    sql: `SELECT id, status, format,
                 json_extract(data,'$.idMal')          AS mal,
                 json_extract(data,'$.episodes')       AS eps,
                 json_extract(data,'$.title.english')  AS en,
                 json_extract(data,'$.title.romaji')   AS ro,
                 json_extract(data,'$.title.native')   AS na,
                 json_extract(data,'$.synonyms')       AS syn
            FROM anime WHERE id IN (${ph})`,
    args: chunk,
  });
  for (const row of r.rows) {
    let syn = []; try { syn = JSON.parse(row.syn || "[]"); } catch {}
    metaById.set(Number(row.id), {
      status: row.status,
      format: row.format ?? null,
      idMal: row.mal == null ? null : Number(row.mal),
      episodes: row.eps == null ? null : Number(row.eps),
      titles: [row.en, row.ro, row.na, ...syn].filter(Boolean),
    });
  }
}

/* ── LA FICHE D'UN AUTRE ANIME (28/12/2026) ─────────────────────────────────
   Le resolveur par titres rendait `verified` le panneau d'un autre anime de meme
   longueur : 3D Kanojo, Kanojo mo Kanojo et une suite sur `rent-a-girlfriend`,
   Hamatora sur `city-the-animation`. La copie d'anime-sama (as_panneau) dit quel
   anime AniList chaque fiche affiche. On refuse un slug dont la fiche affiche un
   AUTRE id quand cet anime, ou une de ses saisons d'avant, a SA fiche ailleurs.
   Sans fiche a lui, on ne sait pas : rien ne change. */
const ficheIds = new Map(); // slug -> ids AniList affiches
const fichesDe = new Map(); // id AniList -> slugs
if (!SEULE_SOURCE || SEULE_SOURCE === "animesama") {
  try {
    for (const r of (await db.execute("SELECT DISTINCT slug, anilist_fiche FROM as_panneau WHERE anilist_fiche IS NOT NULL")).rows) {
      const s = String(r.slug), i = Number(r.anilist_fiche);
      (ficheIds.get(s) || ficheIds.set(s, new Set()).get(s)).add(i);
      (fichesDe.get(i) || fichesDe.set(i, new Set()).get(i)).add(s);
    }
  } catch (e) { console.log(`[verify] as_panneau illisible, pas de controle des fiches : ${e.message}`); }
}
const prequels = new Map(); // id -> ids PREQUEL
async function famille(aniId) {
  const vus = new Set([aniId]);
  let bord = [aniId];
  for (let saut = 0; saut < 8 && bord.length; saut++) {
    const suite = [];
    for (const id of bord) {
      if (!prequels.has(id)) {
        const r = (await db.execute({ sql: "SELECT data, br FROM anime WHERE id = ?", args: [id] })).rows[0];
        const edges = (r && lireData(r.data, r.br)?.relations?.edges) || [];
        prequels.set(id, edges.filter((e) => ["PREQUEL", "PARENT"].includes(e?.relationType)).map((e) => Number(e.node?.id)).filter(Boolean));
      }
      for (const p of prequels.get(id)) if (!vus.has(p)) { vus.add(p); suite.push(p); }
    }
    bord = suite;
  }
  return vus;
}
/** Le slug (sans -vf) de la fiche d'un AUTRE anime ? Rend la bonne fiche, ou null. */
async function ficheVolee(aniId, slug) {
  const s = String(slug || "").replace(/-vf$/, "");
  const ids = ficheIds.get(s);
  if (!ids || ids.has(aniId)) return null;
  const f = await famille(aniId);
  if ([...ids].some((i) => f.has(i))) return null;
  for (const i of f) if (fichesDe.has(i)) return [...fichesDe.get(i)][0];
  return null;
}

/* ── verification ───────────────────────────────────────────────────────── */
let locale = null;
if (SITE === "local") {
  process.env.INSPECT_DB_FIRST = "1";
  locale = (await import("../sondes/inspect-locale.mts")).inspecte;
}
async function inspect(aniId, source, lang) {
  if (locale) {
    let t;
    const delai = new Promise((ok) => { t = setTimeout(() => ok(null), 45000); });
    return Promise.race([locale(aniId, source, lang).catch(() => null), delai]).finally(() => clearTimeout(t));
  }
  const u = `${SITE}/api/v2/source/inspect?aniId=${aniId}&source=${source}&lang=${lang}`;
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

function judge(aniId, source, lang, insp, sibling, meta) {
  if (!insp) return null; // transient — leave the row alone
  /* Metadonnees AniList illisibles ou panne en route : rien n'est prouve. Avant le
     31/12/2026, un refus passager d'AniList passait la ligne en `absent`. */
  if (insp.indetermine || (insp.error && !insp.found)) return null;
  /* voir-anime : un slug trouve SANS liste d'episodes, c'est une page qu'on n'a
     pas pu lire (voir-anime repond 503 au Worker depuis fin octobre 2026), pas
     une page vide — une vraie page anime en porte toujours. Avant, chaque nuit
     passait ces lignes en `absent` (229 le 30/10), ce qui bloquait le chip. */
  if (source === "voiranime" && insp.slug && !insp.found) return null;
  if (!insp.found || !insp.slug) return { status: "absent", note: "verify:not-found" };
  if (source === "animesama" && !insp.chosenSeasonDir) return { status: "absent", note: "verify:no-panel" };

  /* Un CLIP n'est pas un episode. Les fiches AniList de format MUSIC portent
     des titres d'un seul mot — « Clover », « Universe », « Nexus », « RED » —
     que le scorer accroche par sous-chaine sur le premier slug venu :
     `black-clover-vf`, `steven-universe`, `scarlet-nexus`. Anime-sama
     n'heberge pas de clips, donc aucun de ces mappings ne peut etre bon.
     Mesure du 20/09/2026 : 111 lignes MUSIC, toutes `heuristic`, aucune
     `verified` — les bloquer ne retire rien et ferme une classe entiere. */
  if (meta?.format === "MUSIC") {
    return { status: "absent", note: "verify:format-musique" };
  }

  const conf = slugTitleConfidence(insp.slug.replace(/-vf$/i, ""), meta?.titles || []);
  /* Sauf PREUVE PAR ID (30/10/2026) : la fiche anime-sama affiche l'id AniList
     de l'oeuvre, et l'inspection a verifie qu'il est dans la chaine des
     saisons. Un slug francais sans un mot commun avec les titres AniList
     (`les-carnets-de-lapothicaire` / « Kusuriya no Hitorigoto ») est alors
     certain, pas suspect. */
  if (conf <= 0 && !insp.idProof) return { status: "broken", note: "verify:zero-title-confidence" };

  /* Le juge exterieur. Une VF sur un titre que MyDubList ne donne pas double en
     francais signale presque toujours un slug qui pointe ailleurs — verifie une
     a une sur les douze cas du 20/09/2026, zero faux positif. On rétrograde
     plutot que de laisser passer : une ligne `verified` fausse sert le MAUVAIS
     CONTENU, ce qui est pire qu'un chip manquant.
     La note est explicite pour que les ~2 % de desaccords legitimes (VF non
     officielle sur anime-sama) se retrouvent d'une requete et se signalent en
     amont. Inerte si la liste manque, ou si l'anime n'a pas d'id MAL. */
  if (lang === "vf" && dubFr && meta?.idMal && !dubFr.has(meta.idMal)) {
    return { status: "broken", note: "verify:vf-inconnue-de-mydublist" };
  }

  /* Le juge par CONTRASTE : cette fiche est-elle la seule de son panneau a
     n'avoir aucun mot en commun avec le slug ? Voir le commentaire long de
     `etrangereDansSonGroupe`. `heuristic` et non `broken` : la fiche est
     douteuse, pas prouvee morte — elle reste servie, elle n'est simplement
     jamais certifiee, et le prochain passage la re-derivera. */
  if (
    etrangereDansSonGroupe(
      aniId, source, lang, insp.slug,
      source === "animesama" ? insp.chosenSeasonDir : null,
      insp.mergedOffset || 0,
      (id) => metaById.get(id)?.titles || [],
    )
  ) {
    /* On GARDE le slug et le panneau : la ligne reste servie, elle perd
       seulement son droit a etre certifiee. Les effacer reviendrait a la
       declarer absente, ce qu'on ne sait pas. */
    return {
      status: "heuristic",
      note: "verify:etrangere-a-son-panneau",
      slug: insp.slug,
      seasonDir: source === "animesama" ? insp.chosenSeasonDir : null,
      epOffset: insp.mergedOffset || 0,
      episodeCount: insp.episodeCount ?? null,
      confidence: Math.round(conf * 100) / 100,
    };
  }

  // S1-collapse shape: a later season on saison1 with no merged offset.
  if (
    source === "animesama" &&
    (insp.seasonNum || 1) > 1 &&
    /^saison1($|\b|hs)/.test(insp.chosenSeasonDir || "") &&
    !(insp.mergedOffset > 0)
  ) {
    return { status: "broken", note: "verify:s1-collapse" };
  }

  // Cross-lang: the sibling lang resolving the SAME slug to a broken shape
  // poisons this one too (count coincidences can't be trusted).
  //
  // Sauf quand la soeur n'est tombee que sur la porte MyDubList. Celle-ci dit
  // « pas de doublage francais pour ce titre », ce qui a DEUX lectures : le slug
  // pointe ailleurs, ou la VF existe sans etre officielle. Propager a la VOSTFR
  // choisit la premiere sans preuve — et sur les ~2 % ou c'est la seconde, ca
  // retirerait un VOSTFR parfaitement valable, dans la langue principale du
  // site. On retrograde donc ce que MyDubList soutient reellement (la ligne VF)
  // et rien de plus ; un slug faux cote VOSTFR se corrige par sa propre
  // re-derivation, le resolveur actuel le resolvant deja correctement.
  if (
    sibling &&
    sibling.judged?.status === "broken" &&
    sibling.judged?.note !== "verify:vf-inconnue-de-mydublist" &&
    sibling.insp?.slug === insp.slug
  ) {
    return { status: "broken", note: "verify:sibling-broken" };
  }

  // Episode count consistency. effectiveEpisodes (merged panels) wins.
  const got = insp.merged && insp.effectiveEpisodes != null ? insp.effectiveEpisodes : insp.episodeCount;
  const ani = meta?.episodes ?? null;
  if (ani && got) {
    const diff = got - ani;
    const releasing = meta?.status === "RELEASING";
    /* Un panneau PLUS GROS que la fiche est legitime quand il couvre plusieurs
       cours d'une serie — mais la clause acceptait n'importe quel depassement,
       y compris celui qui trahit un mauvais mappage. Mesure du 20/09/2026 :
       AniList 20779 (« Beyond the Boundary: Daybreak », UN episode) tombait sur
       `beyond-the-boundary/saison1` et ses douze episodes, et cette clause
       repondait « contenu correct ».
       Une fiche minuscule — OVA, special, film, clip — posee sur un panneau bien
       plus gros n'est pas un cours fusionne : c'est une confusion d'entree. Sauf
       quand un `ep_offset` designe explicitement sa place dedans, ce qui est
       precisement le cas du film range dans un panneau `/film`.
       Cout du resserrement, mesure avant de l'ecrire : 490 lignes entrent dans
       ce cas, et AUCUNE n'est `verified` aujourd'hui. On n'en retrograde donc
       pas une ; on empeche seulement de les certifier a tort. */
    const grosPanneauPlausible =
      diff > 1 && !insp.merged && (ani >= 6 || (insp.mergedOffset || 0) > 0);
    const countOk =
      Math.abs(diff) <= 1 ||
      grosPanneauPlausible ||
      (diff < 0 && releasing);           // source behind on an airing show
    if (!countOk) return { status: "broken", note: `verify:count ${got}/${ani}` };
  }

  return {
    status: "verified",
    note: "verify:ok",
    slug: insp.slug,
    seasonDir: source === "animesama" ? insp.chosenSeasonDir : null,
    epOffset: insp.mergedOffset || 0,
    episodeCount: insp.episodeCount ?? null,
    confidence: Math.round(conf * 100) / 100,
  };
}

const tally = {};
/* Pourquoi une ligne est laissee telle quelle : sans ca, un resolveur en panne et des
   pages illisibles donnaient le meme bilan (« 10 passagers sur 10 », 31/12/2026). */
const sauts = {};
const raisonDuSaut = (insp) =>
  !insp ? "resolveur en echec ou trop lent"
  : insp.indetermine ? "AniList muet"
  : insp.error ? `erreur ${String(insp.error).slice(0, 80)}`
  : "page trouvee, episodes illisibles";
const queue = [...groups.values()];
let active = 0, done = 0;

async function worker() {
  for (;;) {
    const g = queue.shift();
    if (!g) return;
    const langs = [...g.langs];
    const inspections = {};
    for (const lang of langs) inspections[lang] = { insp: await inspect(g.aniId, g.source, lang) };
    // two passes so the cross-lang gate sees the sibling's verdict
    for (const lang of langs) {
      const sib = langs.find((l) => l !== lang);
      inspections[lang].judged = judge(g.aniId, g.source, lang, inspections[lang].insp, sib ? inspections[sib] : null, metaById.get(g.aniId));
    }
    for (const lang of langs) {
      const v = inspections[lang].judged;
      if (!v) {
        tally["skipped:transient"] = (tally["skipped:transient"] || 0) + 1;
        const r = `${g.source} : ${raisonDuSaut(inspections[lang].insp)}`;
        sauts[r] = (sauts[r] || 0) + 1;
        if (DRY) console.log(`SAUTEE ${g.aniId} ${g.source} ${lang} ${inspections[lang].insp?.slug || "—"}`);
        continue;
      }
      const attendu = lireAttendu(PANNEAU_ATTENDU.get(`${g.aniId}:${lang}`));
      if (!attendu && g.source === "animesama" && v.status === "verified") {
        const bonne = await ficheVolee(g.aniId, v.slug);
        if (bonne) {
          console.log(`AUTRE ANIME ${g.aniId} ${lang} : ${v.slug} refuse (sa fiche est ${bonne})`);
          Object.assign(v, { status: "broken", note: `verify:fiche-d-un-autre (${v.slug})`, slug: null, seasonDir: null, epOffset: 0, episodeCount: null });
        }
      }
      const sansVf = (s) => String(s || "").replace(/-vf$/, "");
      const va = g.source === "voiranime";
      /* voir-anime : la page VF a son propre slug (`-vf`), il se compare tel
         quel ; et l'inspection ne rend pas de decalage (le site le calcule a
         l'execution), donc seul un attendu SANS decalage peut lui donner raison. */
      const pareil = attendu && v.status === "verified" && (va
        ? v.slug === attendu.slug && attendu.decalage === 0
        : sansVf(v.slug) === sansVf(attendu.slug) && v.seasonDir === attendu.dossier && Number(v.epOffset || 0) === attendu.decalage);
      const lu = (x) => (x.dossier ? `${x.slug}/${x.dossier}+${x.decalage}` : `${x.slug}+${x.decalage}`);
      /* voir-anime, resolveur d'accord : on ecrit quand meme la ligne
         d'ALIGNEMENT. Seule sa note dit au site de prendre le decalage tel quel
         (0 compris) au lieu de le recalculer (pages/api/v2/source). */
      if (va && attendu?.complet && pareil) {
        inspections[lang].judged = {
          status: "verified", note: "verify:alignement-voir-anime",
          slug: attendu.slug, seasonDir: null, epOffset: attendu.decalage, episodeCount: null, confidence: 1,
        };
      }
      /* voir-anime : seule l'ancre AniList de la page prouve que c'est le bon anime. Un
         film a toujours « 1 episode = 1 episode » : sans elle, Vampire Hunter D (1985)
         sortait `verified` sur sa suite Bloodlust (essai du 01/01/2027, 8 titres sur 18).
         Page d'un autre anime : la ligne hors service attend 30 jours. Page sans ancre, ou
         d'une autre saison : on ne certifie pas, et on ne touche a rien (une ligne perimee
         laisse le site chercher lui-meme). Une ligne servie n'est jamais retiree ici. */
      const page = inspections[lang].insp;
      if (!attendu && va && page?.slug && page.idPage !== g.aniId) {
        const etat = avant.get(`${g.aniId}:${g.source}:${lang}`)?.status;
        const servie = etat !== "absent" && etat !== "broken";
        if (servie || (v.status === "verified" && !page.autreAnime)) {
          tally["gardee:page-non-prouvee"] = (tally["gardee:page-non-prouvee"] || 0) + 1;
          if (DRY) console.log(`GARDEE  ${g.aniId} ${lang} : ${etat}, page ${page.slug} (anime ${page.idPage ?? "inconnu"})`);
          continue;
        }
        if (page.autreAnime) Object.assign(v, {
          status: "absent", note: `verify:page-de-${page.idPage} (${page.slug})`,
          slug: null, seasonDir: null, epOffset: 0, episodeCount: null, confidence: null,
        });
      }
      /* Le resolveur a ouvert un AUTRE anime et n'y a rien trouve : ca ne dit rien du
         panneau deja verifie. Garouden (177106), en ligne chez anime-sama, passait en
         `absent` parce qu'un seul mot de son sous-titre (« way ») accrochait un autre
         slug (31/12/2026). Un panneau vraiment parti est signale a la lecture
         (flagPlayerMap, « mapped panel unreachable »). */
      const deja = avant.get(`${g.aniId}:${g.source}:${lang}`);
      const ouvert = inspections[lang].insp?.slug;
      if (!attendu && !va && v.status === "absent" && deja?.status === "verified" && deja.slug
          && ouvert && sansVf(ouvert) !== sansVf(deja.slug)) {
        tally["gardee:autre-anime-ouvert"] = (tally["gardee:autre-anime-ouvert"] || 0) + 1;
        console.log(`GARDEE  ${g.aniId} ${lang} : ${deja.slug}/${deja.dir} (le resolveur a ouvert ${ouvert}, vide)`);
        continue;
      }
      if (attendu && !pareil) {
        const dit = v.status === "verified" ? lu({ slug: v.slug, dossier: v.seasonDir, decalage: v.epOffset || 0 }) : `${v.status} (${v.note})`;
        if (!IMPOSER || !attendu.complet) {
          tally["conflit-parite"] = (tally["conflit-parite"] || 0) + 1;
          console.log(`CONFLIT ${g.aniId} ${lang} : resolveur ${dit}, alignement ${attendu.complet ? "" : "partiel "}${lu(attendu)} — rien d'ecrit`);
          continue;
        }
        console.log(`ALIGNEMENT ${g.aniId} ${lang} : resolveur ${dit} -> ${lu(attendu)}`);
        inspections[lang].judged = {
          status: "verified", note: va ? "verify:alignement-voir-anime" : "verify:alignement-anime-sama",
          slug: attendu.slug, seasonDir: attendu.dossier, epOffset: attendu.decalage,
          episodeCount: null, confidence: 1,
        };
      }
      const v2 = inspections[lang].judged;
      if (v2 !== v) Object.assign(v, v2);
      tally[v.status] = (tally[v.status] || 0) + 1;
      if (DRY) {
        const a = avant.get(`${g.aniId}:${g.source}:${lang}`) || {};
        const ou = (s, d) => (s ? `${s}${d ? "/" + d : ""}` : "—");
        const de = ou(a.slug, a.dir);
        const vers = ou(v.slug, v.seasonDir);
        const bouge = a.status !== v.status || de !== vers;
        console.log(
          `${bouge ? "CHANGE" : "  =   "} ${String(g.aniId).padEnd(7)} ${g.source.padEnd(10)} ${String(lang).padEnd(7)}` +
            ` ${String(a.status).padEnd(10)} -> ${String(v.status).padEnd(10)} ${de.padEnd(34)} -> ${vers.padEnd(34)} ${v.note}`,
        );
      }
      if (!DRY) {
        const meta = metaById.get(g.aniId);
        await db.execute({
          sql: `INSERT INTO player_map
                  (ani_id, source, lang, status, slug, season_dir, ep_offset,
                   episode_count, confidence, fail_count, note, algo_version,
                   checked_at, expires_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
                ON CONFLICT(ani_id, source, lang) DO UPDATE SET
                  status        = excluded.status,
                  slug          = excluded.slug,
                  season_dir    = excluded.season_dir,
                  ep_offset     = excluded.ep_offset,
                  episode_count = excluded.episode_count,
                  confidence    = excluded.confidence,
                  fail_count    = 0,
                  note          = excluded.note,
                  algo_version  = excluded.algo_version,
                  checked_at    = excluded.checked_at,
                  expires_at    = excluded.expires_at`,
          args: [
            g.aniId, g.source, lang, v.status,
            v.slug ?? null, v.seasonDir ?? null, v.epOffset ?? 0,
            v.episodeCount ?? null, v.confidence ?? null, v.note,
            SEASON_ALGO_VERSION,
            now, now + ttl(v.status, meta?.status),
          ],
        });
      }
    }
    done++;
    if (done % 20 === 0) process.stdout.write(`\r[verify] ${done}/${groups.size} groups`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`\n[verify] done — ${JSON.stringify(tally)}`);
if (Object.keys(sauts).length) console.log(`[verify] sautes — ${JSON.stringify(sauts)}`);
if (locale) process.exit(0); // les minuteries du site tiendraient le processus ouvert
