/**
 * Le test du système de badges. `node tools/badges/check-catalog.mjs`
 *
 * Le projet n'a pas de runner de tests ; la convention locale est le script
 * auto-vérifiant — une table de cas, un verdict — sur le modèle de
 * tools/quota-guard/test-boucles.mjs. On la suit.
 *
 * Sans réseau. Deux moitiés :
 *   1. L'INTÉGRITÉ du catalogue : ids uniques, libellés présents dans les deux
 *      langues, icônes connues, échelles croissantes.
 *   2. LE COMPORTEMENT, sur des instantanés FABRIQUÉS. C'est là que se prouvent
 *      les cas d'heure locale de lib/badges/localtime.ts — minuit, la fenêtre
 *      nocturne qui traverse minuit, le changement d'heure, l'horloge fausse,
 *      la liste importée sans horodatage — parce qu'aucun d'eux n'est
 *      atteignable sur un profil de test réel.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/* Les modules à tester sont en TypeScript. Plutôt que d'ajouter un transpileur
   au projet, on les passe par le compilateur déjà présent (`typescript` est une
   devDependency, tsc sert à `npm run type-check`).

   Le résultat est écrit dans node_modules/.cache : il FAUT des vrais fichiers
   sur disque, et sous la racine du projet. Une data: URL ne sait pas résoudre
   un import relatif, et un dossier hors du dépôt ne trouverait pas `react` —
   Node remonte l'arborescence depuis le fichier pour chercher node_modules. */
const ts = (await import(pathToFileURL(join(ROOT, "node_modules", "typescript", "lib", "typescript.js")).href)).default;
const CACHE = join(ROOT, "node_modules", ".cache", "badges-check");

/** Les imports relatifs sans extension deviennent des `.mjs` du cache. */
function rewrite(src) {
  return src.replace(
    /(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.\.?\/[^"']+)\2/g,
    (_, head, q, spec) => `${head}${q}${spec}.mjs${q}`,
  );
}

/** Le chemin sans son extension : la sortie du cache est toujours un .mjs. */
const bare = (rel) => rel.replace(/\.(tsx?|m?js)$/, "");

const compiled = new Set();
function compile(rel) {
  if (compiled.has(rel)) return;
  compiled.add(rel);
  const src = readFileSync(join(ROOT, rel), "utf8");
  const js = rel.endsWith(".ts")
    ? ts.transpileModule(src, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      }).outputText
    : src;
  const out = join(CACHE, bare(rel)) + ".mjs";
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, rewrite(js));

  /* Et ses dépendances relatives, récursivement : l'extension d'origine est
     retrouvée sur disque (.ts ou .js — lib/hostRegistry.js en est un). */
  for (const m of js.matchAll(/\bfrom\s*["'](\.\.?\/[^"']+)["']/g)) {
    const base = resolve(dirname(join(ROOT, rel)), m[1]);
    for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
      if (existsSync(base + ext)) {
        compile(base.slice(ROOT.length + 1).replace(/\\/g, "/") + ext);
        break;
      }
    }
  }
}

const loaded = new Map();
async function load(rel) {
  if (loaded.has(rel)) return loaded.get(rel);
  compile(rel);
  const mod = await import(pathToFileURL(join(CACHE, bare(rel)) + ".mjs").href);
  loaded.set(rel, mod);
  return mod;
}

/* ── Le harnais ───────────────────────────────────────────────────────────── */

let pass = 0;
const failures = [];
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass += 1;
  else failures.push(`${label}\n      attendu ${JSON.stringify(want)}, obtenu ${JSON.stringify(got)}`);
}
function ok(label, cond) {
  check(label, !!cond, true);
}

/* ══ 1. Intégrité du catalogue ═════════════════════════════════════════════ */

const { CATALOG, LADDERS, FAMILIES } = await import("./catalog.data.mjs");
const fr = JSON.parse(readFileSync(join(ROOT, "locales", "fr.json"), "utf8"));
const en = JSON.parse(readFileSync(join(ROOT, "locales", "en.json"), "utf8"));

const all = Object.entries(CATALOG).flatMap(([family, rows]) =>
  rows.map((r) => ({ family, id: r[0], rarity: r[1], icon: r[2], tag: r[3], metric: r[4] })),
);

ok("ids uniques", new Set(all.map((b) => b.id)).size === all.length);
ok("107 badges principaux", all.filter((b) => b.family !== "secret").length === 107);
ok("familles connues", all.every((b) => FAMILIES.includes(b.family)));

for (const b of all) {
  ok(`fr.badges.${b.id}.name`, typeof fr.badges?.[b.id]?.name === "string" && fr.badges[b.id].name);
  ok(`fr.badges.${b.id}.cond`, typeof fr.badges?.[b.id]?.cond === "string" && fr.badges[b.id].cond);
  ok(`en.badges.${b.id}.name`, typeof en.badges?.[b.id]?.name === "string" && en.badges[b.id].name);
  ok(`en.badges.${b.id}.cond`, typeof en.badges?.[b.id]?.cond === "string" && en.badges[b.id].cond);
}
ok(
  "aucun libellé orphelin",
  Object.keys(fr.badges ?? {}).filter((k) => k !== "ui").every((k) => all.some((b) => b.id === k)),
);

const iconSrc = readFileSync(join(ROOT, "lib", "badges", "icons.ts"), "utf8");
const iconKeys = new Set(
  [...iconSrc.slice(iconSrc.indexOf("BADGE_ICONS")).matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]),
);
for (const b of all) ok(`icône ${b.icon} (${b.id})`, iconKeys.has(b.icon));

/* « Tous les autres badges » est le dernier palier de l'échelle des badges
   obtenus : sa cible, calculée à l'exécution, vaut le total principal moins
   lui-même (measure.ts). */
const mainCount = all.filter((b) => b.family !== "secret").length;
const ladderN = (b) => (b.metric.k === "allBadges" ? mainCount - 1 : b.metric.n);
for (const [name, ids] of Object.entries(LADDERS)) {
  let prev = -Infinity;
  for (const id of ids) {
    const b = all.find((x) => x.id === id);
    ok(`échelle ${name} contient ${id}`, !!b);
    if (b) {
      ok(`échelle ${name} : ${id} > ${prev}`, ladderN(b) > prev);
      prev = ladderN(b);
    }
  }
}

/* ══ 1 bis. Chaque geste a-t-il un point d'accroche ? ══════════════════════
   Un badge dont la metrique est un drapeau ou un compteur ne se debloque que si
   QUELQU'UN l'enregistre. Rien dans le catalogue ne le garantit, et un badge
   inerte ressemble exactement a un badge difficile — on ne s'en apercoit
   jamais. Cette passe balaie le code a la recherche de l'appel correspondant.

   Les lignes de COMMENTAIRE sont ecartees : un exemple dans une docstring a
   deja fait passer un compteur pour branche alors qu'il ne l'etait pas. Les
   exceptions connues sont listees, nommement, avec leur raison. */
{
  const { readdirSync, statSync } = await import("node:fs");
  const walk = (dir, out = []) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (/\.(tsx?|jsx?|mjs)$/.test(name)) out.push(full);
    }
    return out;
  };

  let code = "";
  for (const dir of ["lib", "components", "pages"]) {
    for (const f of walk(join(ROOT, dir))) {
      /* Seul `facts.ts` est ecarte, et pas tout lib/badges : c'est lui qui
         DEFINIT `recordFlag`/`bumpCounter`, et ses exemples de documentation
         ont deja fait passer un compteur pour branche alors qu'il ne l'etait
         pas. `gestures.ts`, lui, est un appelant legitime — la sequence de
         touches et la console y sont enregistrees. */
      if (f.endsWith(join("lib", "badges", "facts.ts"))) continue;
      code += readFileSync(f, "utf8")
        .split("\n")
        .filter((l) => !/^\s*(\*|\/\/)/.test(l))
        .join("\n");
    }
  }
  const called = new Set(
    [...code.matchAll(/(?:recordFlag|bumpCounter|bumpDistinct|dwell)\(\s*["']([A-Za-z0-9]+)["']/g)]
      .map((m) => m[1]),
  );
  if (/recordNoPause\(/.test(code)) called.add("noPause");
  if (/noteLang\(/.test(code)) called.add("bothLangs");

  /* Les badges qui attendent une fonctionnalite qui n'existe pas encore. Les
     laisser ici plutot que de faire echouer la passe est un choix : ils sont
     au catalogue, on sait qu'ils sont inertes, et le jour ou la
     fonctionnalite arrive c'est cette liste qu'on vient raccourcir. */
  /* Vide depuis le 09/11/2026 : « Au hasard » est leve par le bouton du menu
     de tri de la liste, « Frimeur » par le choix des badges mis en avant. */
  const PENDING = new Map();

  for (const b of all) {
    const k = b.metric.k;
    if (k !== "flag" && k !== "counter") continue;
    const name = b.metric.name;
    if (PENDING.has(name)) continue;
    /* « Final le jour même » se calcule depuis les dates de diffusion (derive.ts). */
    if (name === "dayOne") continue;
    ok(`geste « ${name} » enregistre quelque part (${b.id})`, called.has(name));
  }
  const stale = [...PENDING.keys()].filter((n) => called.has(n));
  ok(
    `aucun geste en attente n'est en fait branche (${stale.join(", ") || "—"})`,
    stale.length === 0,
  );
  console.log(
    `  (${PENDING.size} badge(s) en attente d'une fonctionnalite : ` +
      [...PENDING].map(([n, why]) => `${n} — ${why}`).join(" ; ") + ")",
  );
}

/* ══ 2. Comportement ═══════════════════════════════════════════════════════ */

const { derive } = await load("lib/badges/derive.ts");
const { measure } = await load("lib/badges/measure.ts");
const { BY_ID } = await load("lib/badges/catalog.ts");
const lt = await load("lib/badges/localtime.ts");

const EMPTY_FACTS = {
  v: 1, flags: {}, counters: {}, hosts: [], noPause: [], opSkipped: [], bothLangs: [],
};

/** Un épisode terminé : `time >= duration - 30` est ce que lit `isCompleted`. */
const ep = (aniId, n, at, minutes = 24) => [
  `${aniId}:${n}`,
  { time: minutes * 60, duration: minutes * 60, updatedAt: at },
];

/** Une date LOCALE, pour que les cas d'heure ne dépendent pas du fuseau du CI. */
const local = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0).getTime();

function snap(over = {}) {
  return {
    progress: {}, list: {}, facts: EMPTY_FACTS, favourites: null, vocab: null,
    accountCreatedAt: null, displayedHosts: ["a", "b", "c"],
    now: local(2026, 9, 16, 12), ...over,
  };
}
const state = (got = {}) => ({ v: 1, got, backfilled: true });
const m = (id, s, st = state()) => measure(BY_ID[id], derive(s), st);

/* ── Les paliers : 9 épisodes montrent bien 9/10, pas 0/10 ─────────────────── */
{
  const progress = Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => ep(1, i + 1, local(2026, 9, 10, 20) + i * 1800_000)),
  );
  check("9 épisodes → ep-25 à 9/25", m("ep-25", snap({ progress })), [9, 25]);
  check("9 épisodes → ep-1 atteint", m("ep-1", snap({ progress })), [9, 1]);
}

/* ── Minuit pile : la MINUTE, pas la seconde ──────────────────────────────── */
check("00:00:30 donne minuit", m("midnight", snap({ progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 0, 0))]) })), [1, 1]);
check("00:01 ne donne pas minuit", m("midnight", snap({ progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 0, 1))]) })), [0, 1]);
check("23:59 ne donne pas minuit", m("midnight", snap({ progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 23, 59))]) })), [0, 1]);

/* ── La fenêtre 2 h–5 h, bornes comprises/exclues ──────────────────────────── */
check("01:59 hors fenêtre nocturne", m("late-night", snap({ progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 1, 59))]) })), [0, 1]);
check("02:00 dans la fenêtre", m("late-night", snap({ progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 2, 0))]) })), [1, 1]);
check("04:59 dans la fenêtre", m("late-night", snap({ progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 4, 59))]) })), [1, 1]);
check("05:00 hors fenêtre", m("late-night", snap({ progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 5, 0))]) })), [0, 1]);

/* ── Une fenêtre qui TRAVERSE minuit ──────────────────────────────────────── */
ok("23 h est dans [22 h, 2 h[", lt.inHourWindow(local(2026, 9, 10, 23), 22, 2));
ok("01 h est dans [22 h, 2 h[", lt.inHourWindow(local(2026, 9, 11, 1), 22, 2));
ok("12 h n'est pas dans [22 h, 2 h[", !lt.inHourWindow(local(2026, 9, 11, 12), 22, 2));

/* ── Le changement d'heure ne casse pas une série ──────────────────────────── */
ok("29 → 30 mars 2026 = 1 jour (heure d'été)", lt.dayDiff("2026-03-29", "2026-03-30") === 1);
ok("25 → 26 octobre 2026 = 1 jour (heure d'hiver)", lt.dayDiff("2026-10-25", "2026-10-26") === 1);
{
  /* Trois jours à cheval sur le passage à l'heure d'été : la série vaut 3. */
  const days = ["2026-03-28", "2026-03-29", "2026-03-30"];
  check("série de 3 jours malgré le changement d'heure", lt.longestRun(days), 3);
}

/* ── L'horloge en avance est ignorée, pas ramenée ──────────────────────────── */
{
  const now = local(2026, 9, 16, 12);
  const progress = Object.fromEntries([
    ep(1, 1, now - 3600_000),
    ep(1, 2, now + 30 * 86_400_000), // un mois dans le futur
  ]);
  const d = derive(snap({ progress, now }));
  check("les deux épisodes comptent", d.episodes, 2);
  check("mais un seul est daté", d.stamps.length, 1);
  check("et il ne fabrique pas de jour", d.days.size, 1);
}

/* ── La nuit est une grappe, pas une date ─────────────────────────────────── */
{
  /* 12 épisodes de 23 h à 3 h : une seule nuit, deux dates civiles. */
  const start = local(2026, 9, 10, 23, 0);
  const progress = Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => ep(1, i + 1, start + i * 1500_000)),
  );
  check("12 épisodes à cheval sur minuit = une nuit", m("night-12", snap({ progress })), [12, 12]);
  check("...et 12 en 24 h glissantes", derive(snap({ progress })).best24h, 12);
}
{
  /* Les mêmes 12 épisodes étalés sur six jours ne font pas une nuit. */
  const progress = Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => ep(1, i + 1, local(2026, 9, 1, 20) + i * 12 * 3600_000)),
  );
  check("12 épisodes sur 6 jours ≠ une nuit", m("night-12", snap({ progress })), [1, 12]);
}

/* ── Une liste importée sans horodatage n'alimente aucun badge horaire ─────── */
{
  const list = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => [
      i + 1,
      { mediaId: i + 1, status: "COMPLETED", score: 8, progress: 12, total: 12,
        startedAt: null, completedAt: null, notes: null, updatedAt: local(2026, 9, 16, 11) },
    ]),
  );
  const s = snap({ list });
  check("30 anime importés comptent comme terminés", m("fin-25", s), [30, 25]);
  /* LES ÉPISODES D'UNE LISTE IMPORTÉE COMPTENT (corrigé le 17/09/2026).
     Ils ne comptaient pas, et un compte à cinq mille épisodes sur son profil
     n'avait que le badge du premier — le profil et l'onglet Badges affichaient
     deux chiffres contradictoires sur la même page. Ce qu'une liste importée ne
     donne toujours pas, ce sont les badges qui demandent une HEURE : elle porte
     des dates, pas des horodatages de lecture. */
  check("...et donnent bien leurs épisodes", derive(s).episodes, 360);
  check("...ni minuit", m("midnight", s), [0, 1]);
  check("...ni la fenêtre nocturne", m("late-night", s), [0, 1]);
  check("...ni de série de jours", m("streak-7", s), [0, 7]);
  /* Sans durée connue, aucune minute inventée. */
  check("...ni la moindre minute sans durée connue", Math.round(derive(s).minutes), 0);
}
{
  /* LE DOUBLE COMPTAGE, qui est le piège de ce calcul : un épisode lu ici est
     aussi, en principe, dans le `progress` de la liste. On prend le plus grand
     des deux par anime, jamais la somme. */
  const list = {
    1: { mediaId: 1, status: "CURRENT", score: null, progress: 10, total: 24,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1, duration: 24 },
  };
  const progress = Object.fromEntries(
    Array.from({ length: 4 }, (_, i) => ep(1, i + 1, local(2026, 9, 16, 20))),
  );
  const d = derive(snap({ list, progress }));
  check("4 lus ici + 10 dans la liste = 10, pas 14", d.episodes, 10);
  /* Les 6 épisodes vus AILLEURS comptent la durée qu'AniList donne ; les 4 lus
     ici gardent leur durée mesurée (ep() pose 24 min). */
  check("les minutes suivent la même règle", Math.round(d.minutes), 10 * 24);
}
{
  /* LES RELECTURES COMPTENT (corrigé le 17/09/2026). Le profil affichait 5261
     épisodes et le badge « 4917 / 5000 » sur la même page : `episodesWatched`
     d'AniList ajoute `repeat × épisodes`, pas nous. Ici : 24 vus + 2 relectures
     complètes d'une série de 24 = 72. */
  const list = {
    1: { mediaId: 1, status: "COMPLETED", score: null, progress: 24, total: 24, repeat: 2,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1, duration: 24 },
  };
  const d = derive(snap({ list }));
  check("deux relectures d'une série de 24 = 72 épisodes", d.episodes, 72);
  check("...et les minutes suivent", Math.round(d.minutes), 72 * 24);
  /* Sans `total` connu, une relecture vaut ce qui a été vu — jamais davantage. */
  const sansTotal = {
    1: { mediaId: 1, status: "CURRENT", score: null, progress: 10, total: null, repeat: 1,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1 },
  };
  check("sans total connu, la relecture vaut l'avancement", derive(snap({ list: sansTotal })).episodes, 20);
}
{
  /* LE PLANCHER RECOPIÉ DU PROFIL (17/09/2026). AniList affiche un total que sa
     propre liste ne permet pas de recalculer — 5261 contre 5195 sur un compte
     réel. La page le recopie dans les faits, l'évaluateur le prend comme
     plancher, et le calcul local garde la main quand il est plus haut. */
  const facts = { ...EMPTY_FACTS, counters: { listEpisodes: { n: 5261, at: 1 } } };
  const list = {
    1: { mediaId: 1, status: "COMPLETED", score: null, progress: 12, total: 12, repeat: 0,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1 },
  };
  check("le chiffre du profil sert de plancher", derive(snap({ list, facts })).episodes, 5261);
  const gros = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => [
      i + 1,
      { mediaId: i + 1, status: "COMPLETED", score: null, progress: 300, total: 300, repeat: 0,
        startedAt: null, completedAt: null, notes: null, updatedAt: 1 },
    ]),
  );
  check("...mais ne plafonne pas le calcul local", derive(snap({ list: gros, facts })).episodes, 9000);
}
{
  /* Et l'avance locale n'est pas perdue quand la synchro n'a pas encore eu
     lieu : la liste dit 2, on en a lu 5 ici. */
  const list = {
    1: { mediaId: 1, status: "CURRENT", score: null, progress: 2, total: 24,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1 },
  };
  const progress = Object.fromEntries(
    Array.from({ length: 5 }, (_, i) => ep(1, i + 1, local(2026, 9, 16, 20))),
  );
  check("l'avance locale gagne sur une liste en retard", derive(snap({ list, progress })).episodes, 5);
}

/* ── Les badges dérivés de la liste, qui n'observent rien en direct ────────── */
{
  const entry = (over) => ({
    mediaId: 1, status: "COMPLETED", score: 8, progress: 12, total: 12,
    startedAt: null, completedAt: null, notes: null, updatedAt: 1, ...over,
  });
  /* « Par la fin » : le dernier épisode, et aucun autre. */
  check("seul le dernier épisode vu → obtenu",
    m("by-the-end", snap({ list: { 1: entry({ status: "CURRENT", startedAt: { year: 2026, month: 9, day: 10 } }) }, progress: Object.fromEntries([ep(1, 12, local(2026, 9, 10, 20))]) })), [1, 1]);
  check("les épisodes 1 et 12 → pas « par la fin »",
    m("by-the-end", snap({ list: { 1: entry({ status: "CURRENT" }) }, progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 19)), ep(1, 12, local(2026, 9, 10, 20))]) })), [0, 1]);
  check("le seul épisode d'un one-shot ne compte pas",
    m("by-the-end", snap({ list: { 1: entry({ total: 1 }) }, progress: Object.fromEntries([ep(1, 1, local(2026, 9, 10, 20))]) })), [0, 1]);

  /* « D'une traite » : les deux dates sur la même journée. */
  const d1 = { year: 2026, month: 9, day: 10 };
  const d2 = { year: 2026, month: 9, day: 11 };
  check("commencé et terminé le même jour → obtenu",
    m("one-sitting", snap({ list: { 1: entry({ startedAt: d1, completedAt: d1 }) } })), [1, 1]);
  check("deux jours différents → pas obtenu",
    m("one-sitting", snap({ list: { 1: entry({ startedAt: d1, completedAt: d2 }) } })), [0, 1]);
  check("un film d'un seul épisode ne compte pas",
    m("one-sitting", snap({ list: { 1: entry({ total: 1, startedAt: d1, completedAt: d1 }) } })), [0, 1]);
  check("une date incomplète ne compte pas",
    m("one-sitting", snap({ list: { 1: entry({ startedAt: { year: 2026, month: null, day: null }, completedAt: d1 }) } })), [0, 1]);

  /* Ce qui vient d'une liste importée, sans aucune trace de lecture ici. */
  check("un OAV de la liste → « Épisode bonus »",
    m("oav", snap({ list: { 1: entry({ format: "OVA" }) } })), [1, 1]);
  check("un OAV seulement prévu ne compte pas",
    m("oav", snap({ list: { 1: entry({ format: "OVA", status: "PLANNING", progress: 0 }) } })), [0, 1]);
  check("One Piece dans la liste → « Big Three »",
    m("big-three", snap({ list: { 21: entry({ mediaId: 21, status: "CURRENT", progress: 3 }) } })), [3, 1]);
  check("une horreur finie un 31/10 dans la liste → Halloween",
    m("halloween", snap({ list: { 1: entry({ genres: ["Horror"], completedAt: { year: 2024, month: 10, day: 31 } }) } })), [1, 1]);
  check("une comédie finie un 31/10 ne compte pas",
    m("halloween", snap({ list: { 1: entry({ genres: ["Comedy"], completedAt: { year: 2024, month: 10, day: 31 } }) } })), [0, 1]);

  /* « Termine N anime » suit la liste Terminé d'AniList : pas les revisionnages. */
  check("un titre en revisionnage ne compte pas dans « Termine N anime »",
    m("fin-5", snap({ list: { 1: entry(), 2: entry({ mediaId: 2, status: "REPEATING" }) } })), [1, 5]);

  /* Le fil AniList : les badges de rythme le lisent, sans les coches à la chaîne. */
  const t0 = Math.floor(local(2026, 9, 10, 12) / 1000);
  const fil = (n, pas) => Array.from({ length: n }, (_, i) => [t0 + i * pas, 7, i + 1]);
  check("20 épisodes du fil en 24 h → Streaming Intensif",
    m("burst-20", snap({ feedEvents: fil(20, 1800) })), [20, 20]);
  check("20 épisodes cochés à la chaîne ne font pas une rafale",
    m("burst-20", snap({ feedEvents: fil(20, 5) })), [1, 20]);
  check("12 épisodes du fil d'affilée → Nuit blanche",
    m("night-12", snap({ feedEvents: fil(12, 1500) })), [12, 12]);
  check("un anime repris après 40 jours dans le fil → Repris en main",
    m("comeback", snap({ feedEvents: [[t0 - 40 * 86400, 7, 1], [t0, 7, 2]] })), [1, 1]);
  check("le premier et le dernier épisode le même jour → D'un coup",
    m("one-sitting", snap({ list: { 7: entry({ mediaId: 7 }) }, feedEvents: fil(12, 1500) })), [1, 1]);

  /* « Premier pas » : une entrée dans la liste suffit, quel que soit le statut. */
  check("liste vide → 0 / 1", m("first-add", snap()), [0, 1]);
  check("un titre en projet suffit",
    m("first-add", snap({ list: { 1: entry({ status: "PLANNING", progress: 0 }) } })), [1, 1]);
}

/* ── Le contrat du `null` : pas encore mesurable ≠ zéro ────────────────────── */
{
  const list = {
    1: { mediaId: 1, status: "COMPLETED", score: 9, progress: 12, total: 12,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1 },
  };
  check("sans genres, un badge de genre est null", m("g-action", snap({ list })), null);
  check("sans année, « Fonds d'archive » est null", m("archive-1990", snap({ list })), null);
  check("sans vocabulaire, « Tous les genres » est null", m("all-genres", snap({ list })), null);
  check("sans favoris AniList, « Coups de cœur » est null", m("fav-1", snap({ list })), null);

  const withMeta = {
    1: { ...list[1], genres: ["Action", "Comedy"], tags: [], year: 1988, format: "TV",
         studio: "Madhouse", popularity: 1200, relIds: [] },
  };
  check("avec genres, le badge se mesure", m("g-action", snap({ list: withMeta })), [1, 30]);
  check("avec l'année, « Fonds d'archive » est obtenu", m("archive-1990", snap({ list: withMeta })), [1, 1]);
  check("avec la popularité, « Pépite oubliée » est obtenu", m("hidden-gem", snap({ list: withMeta })), [1, 1]);
}

/* ── Le re-visionnage compte des visionnages, pas des re-visionnages ───────── */
{
  const mk = (repeat) => ({
    1: { mediaId: 1, status: "COMPLETED", score: 8, progress: 12, total: 12, repeat,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1 },
  });
  check("repeat 0 → 1 visionnage sur 3", m("thrice", snap({ list: mk(0) })), [1, 3]);
  check("repeat 1 → 2 visionnages sur 3", m("thrice", snap({ list: mk(1) })), [2, 3]);
  check("repeat 2 → 3 visionnages, obtenu", m("thrice", snap({ list: mk(2) })), [3, 3]);
}

/* ── Le temps cumulé se mesure, il ne s'estime pas ─────────────────────────── */
{
  /* 25 épisodes de 24 min = 600 min = 10 h pile. */
  const progress = Object.fromEntries(
    Array.from({ length: 25 }, (_, i) => ep(1, i + 1, local(2026, 9, 10, 10) + i * 1500_000, 24)),
  );
  check("25 × 24 min = 600 min", m("time-10h", snap({ progress })), [600, 600]);
}

/* ── Les fenêtres glissantes ──────────────────────────────────────────────── */
{
  /* 10 épisodes lundi soir, 10 mardi matin : aucun jour civil n'en compte 20,
     mais la fenêtre de 24 h, si. C'est le sujet du badge. */
  const progress = Object.fromEntries([
    ...Array.from({ length: 10 }, (_, i) => ep(1, i + 1, local(2026, 9, 10, 20) + i * 600_000)),
    ...Array.from({ length: 10 }, (_, i) => ep(2, i + 1, local(2026, 9, 11, 8) + i * 600_000)),
  ]);
  check("20 en 24 h à cheval sur deux dates", m("burst-20", snap({ progress })), [20, 20]);
}

/* ── La série de jours ────────────────────────────────────────────────────── */
{
  const days = Array.from({ length: 8 }, (_, i) => ep(1, i + 1, local(2026, 9, 9 + i, 20)));
  const s = snap({ progress: Object.fromEntries(days), now: local(2026, 9, 16, 22) });
  check("8 jours d'affilée → streak-7 obtenu", m("streak-7", s), [8, 7]);
}
{
  /* Un trou d'un jour casse la série en cours, mais pas la meilleure. */
  const progress = Object.fromEntries([
    ep(1, 1, local(2026, 9, 9, 20)), ep(1, 2, local(2026, 9, 10, 20)),
    ep(1, 3, local(2026, 9, 12, 20)), ep(1, 4, local(2026, 9, 15, 20)),
    ep(1, 5, local(2026, 9, 16, 20)),
  ]);
  const d = derive(snap({ progress, now: local(2026, 9, 16, 22) }));
  check("série en cours = 2", d.streak, 2);
  check("meilleure série = 2", d.bestStreak, 2);
}
{
  /* Hier compte : on ne casse pas une série à 00 h 01 parce que la journée
     d'aujourd'hui n'a pas encore servi. */
  const progress = Object.fromEntries([
    ep(1, 1, local(2026, 9, 14, 20)), ep(1, 2, local(2026, 9, 15, 20)),
  ]);
  check("série vivante si le dernier jour est hier", derive(snap({ progress, now: local(2026, 9, 16, 0, 1) })).streak, 2);
  check("série morte si le dernier jour est avant-hier", derive(snap({ progress, now: local(2026, 9, 17, 12) })).streak, 0);
}

/* ── Le marathon de week-end doit tenir sur le week-end ───────────────────── */
{
  /* 12 septembre 2026 = samedi. 12 h de séance. */
  const sat = local(2026, 9, 12, 9);
  const progress = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => ep(1, i + 1, sat + i * 1500_000, 25)),
  );
  const [cur] = m("session-12h", snap({ progress }));
  ok(`marathon de week-end mesuré (${cur} h)`, cur >= 12);

  /* La même séance un mardi ne le donne pas. */
  const tue = local(2026, 9, 15, 9);
  const week = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => ep(1, i + 1, tue + i * 1500_000, 25)),
  );
  check("...mais pas en semaine", m("session-12h", snap({ progress: week })), [0, 12]);
}

/* ── « Jamais l'opening » ─────────────────────────────────────────────────── */
{
  const list = {
    7: { mediaId: 7, status: "COMPLETED", score: 8, progress: 3, total: 3,
         startedAt: null, completedAt: null, notes: null, updatedAt: 1 },
  };
  const progress = Object.fromEntries([
    ep(7, 1, local(2026, 9, 10, 20)), ep(7, 2, local(2026, 9, 10, 21)), ep(7, 3, local(2026, 9, 10, 22)),
  ]);
  check("aucun opening sauté → obtenu", m("never-op", snap({ list, progress })), [1, 1]);
  const facts = { ...EMPTY_FACTS, opSkipped: ["7:2"] };
  check("un seul opening sauté → perdu", m("never-op", snap({ list, progress, facts })), [0, 1]);
  check("anime importé sans épisode vu ici → pas obtenu", m("never-op", snap({ list })), [0, 1]);
}

/* ── « Tous les lecteurs » suit le registre, pas une constante ─────────────── */
{
  const facts = { ...EMPTY_FACTS, hosts: ["a", "b"] };
  check("2 lecteurs sur 3", m("all-players", snap({ facts })), [2, 3]);
  const facts2 = { ...EMPTY_FACTS, hosts: ["a", "b", "z"] };
  check("un lecteur retiré du site ne compte pas", m("all-players", snap({ facts: facts2 })), [2, 3]);
}

/* ── Un badge obtenu ne se reperd jamais ──────────────────────────────────── */
{
  const progress = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => ep(1, i + 1, local(2026, 9, 10, 20) + i * 1800_000)),
  );
  const full = derive(snap({ progress }));
  ok("30 épisodes franchissent ep-25", measure(BY_ID["ep-25"], full, state())[0] >= 25);
  /* L'historique effacé : le compteur retombe à zéro… */
  const wiped = derive(snap({ progress: {} }));
  check("compteur à zéro après effacement", measure(BY_ID["ep-25"], wiped, state())[0], 0);
  /* …mais l'état persisté, lui, garde le badge : c'est `got` qui fait foi, et
     store.ts n'expose aucun retrait. */
  ok("le badge reste dans l'état", state({ "ep-25": 1 }).got["ep-25"] === 1);
}

/* ── La fusion est commutative et garde la date la plus ancienne ───────────── */
{
  const { mergeBadgeState } = await load("lib/badges/store.ts");
  const a = { v: 1, got: { "ep-1": 100, "ep-25": 500 } };
  const b = { v: 1, got: { "ep-1": 50, "fin-1": 700 }, backfilled: true };
  const ab = mergeBadgeState(a, b);
  const ba = mergeBadgeState(b, a);
  /* Comparé CLÉS TRIÉES : l'ordre d'insertion d'un objet dépend de l'ordre des
     opérandes et ne veut rien dire ici. Ce qui doit être commutatif, c'est le
     contenu — quels badges, et à quelle date. */
  const norm = (s) => ({ ...s, got: Object.entries(s.got).sort(([x], [y]) => x.localeCompare(y)) });
  check("fusion commutative", norm(ab), norm(ba));
  check("date la plus ancienne", ab.got["ep-1"], 50);
  check("union des ids", Object.keys(ab.got).sort(), ["ep-1", "ep-25", "fin-1"]);
  check("backfilled est un OU", ab.backfilled, true);
  check("fusion idempotente", mergeBadgeState(ab, ab), ab);
  /* « Sans date » ne doit jamais effacer une vraie date, dans aucun sens. */
  const sans = { v: 1, got: { "ep-1": 1 } };
  const date = { v: 1, got: { "ep-1": 500 } };
  check("une vraie date bat « sans date »", mergeBadgeState(sans, date).got["ep-1"], 500);
  check("…dans les deux sens", mergeBadgeState(date, sans).got["ep-1"], 500);
  check("deux « sans date » le restent", mergeBadgeState(sans, sans).got["ep-1"], 1);
  /* Un badge retiré ne revient d'aucune copie, ni d'un côté ni de l'autre
     (24/11/2026 : « Spoilé » ramené à chaque synchro par une copie ancienne). */
  const retire = { v: 1, got: { "ep-1": 5 }, revoked: { "by-the-end": 900 } };
  const ancien = { v: 1, got: { "ep-1": 5, "by-the-end": 100 } };
  check("retiré : une copie ancienne ne le ramène pas", "by-the-end" in mergeBadgeState(retire, ancien).got, false);
  check("…dans les deux sens", "by-the-end" in mergeBadgeState(ancien, retire).got, false);
  check("…et le retrait voyage", mergeBadgeState(ancien, retire).revoked, { "by-the-end": 900 });
}

/* ── Les badges qui comptent des badges ───────────────────────────────────── */
{
  const got = {};
  for (const b of all.filter((x) => x.family !== "secret").slice(0, 50)) got[b.id] = 1;
  check("50 badges principaux → badges-50 obtenu", m("badges-50", snap(), state(got)), [50, 50]);
  const withSecrets = { ...got };
  for (const b of all.filter((x) => x.family === "secret").slice(0, 10)) withSecrets[b.id] = 1;
  check("les secrets ne gonflent pas le compteur", m("badges-50", snap(), state(withSecrets)), [50, 50]);
  check("...ils ont le leur", m("secret-50", snap(), state(withSecrets)), [10, 50]);
  check("« Collection complète » s'exclut elle-même", m("complete", snap(), state(got))[1], 106);
}

/* ── Le détail dit ce que le compte dit ─────────────────────────────────────
   lib/badges/detail.ts rejoue la mesure case par case (années, lettres,
   genres…). Une case remplie là-bas doit être une case comptée ici : sinon le
   panneau montrerait 23 années pour une barre à 22. On compare donc, pour
   CHAQUE badge qui a un détail, les cases remplies au courant de `measure`. */
{
  const { detailOf, detailKind } = await load("lib/badges/detail.ts");
  const mk = (id, title, year, extra = {}) => ({
    mediaId: id, status: "COMPLETED", progress: 12, total: 12, title: { english: title },
    year, genres: ["Action"], tags: ["School"], format: "TV", studio: "MAPPA",
    popularity: 100000, ...extra,
  });
  const list = {};
  [
    mk(1, "Akira", 1988, { format: "MOVIE", studio: "TMS", popularity: 3000 }),
    mk(2, "Berserk", 1997),
    mk(3, "Cowboy Bebop", 1998, { genres: ["Sci-Fi"] }),
    mk(4, "Another Show", 1998),
    mk(5, "Zankyou", 2014),
    mk(6, "12 Days", 2020), // une initiale qui n'est pas une lettre ne compte pas
    mk(7, "Planned", 2001, { status: "PLANNING" }), // non terminé : ne compte nulle part
    // Les faits tirés de la liste : titre long, fini le jour même, revu, noté, pas sorti.
    mk(8, "T".repeat(120), 2010, { score: 80, repeat: 2,
      startedAt: { year: 2026, month: 3, day: 4 }, completedAt: { year: 2026, month: 3, day: 4 } }),
    mk(9, "Upcoming", 2027, { status: "PLANNING", mediaStatus: "NOT_YET_RELEASED" }),
  ].forEach((e) => (list[e.mediaId] = e));
  const d = derive(snap({
    list,
    facts: { ...EMPTY_FACTS, hosts: ["a"] },
    vocab: { genres: ["Action", "Sci-Fi", "Horror"], tags: ["School", "Isekai"] },
  }));

  for (const def of all) {
    const kind = detailKind(def, d);
    if (!kind) continue;
    const det = detailOf(def, d);
    check(`${def.id} : forme du détail`, det?.kind, kind);
    const p = measure(def, d, state());
    /* Les sagas listent des anime, le badge compte des saisons : testé à part. */
    if (!p || !det || det.groups) continue;
    if (det.kind === "list" && def.metric.k === "repeatSame") {
      // Le premier de la liste est le plus revu : c'est lui que le badge compte.
      check(`${def.id} : le plus revu = courant`,
        Math.min((det.items[0]?.repeat ?? 0) + 1, p[1]), p[0]);
    } else if (det.kind === "list" && p[1] === 1) {
      // Un fait (oui / non) : au moins un anime listé dès qu'il est acquis.
      check(`${def.id} : liste non vide = acquis`, det.items.length > 0, p[0] >= 1);
    } else if (det.kind === "list") {
      check(`${def.id} : anime listés = courant`, det.items.length, p[0]);
    } else if (def.metric.of === "bingoPoints") {
      // Une case par saison jouée, avec ses points : leur somme est le courant.
      check(`${def.id} : points des saisons = courant`,
        det.cells.reduce((s, c) => s + (c.value ?? 0), 0), p[0]);
    } else if (def.metric.k === "studio") {
      check(`${def.id} : premier studio = courant`, det.cells[0].items.length, p[0]);
    } else {
      check(`${def.id} : cases remplies = courant`, det.cells.filter((c) => c.done).length, p[0]);
      check(`${def.id} : cases = cible`, det.cells.length, p[1]);
    }
  }
  const years = detailOf(all.find((b) => b.metric.k === "years"), d);
  check("1998 porte ses deux anime", years.cells.find((c) => c.key === "1998").items.length, 2);
  ok("2001 reste vide : un anime en projet ne remplit rien", !years.cells.find((c) => c.key === "2001").done);
  const az = detailOf(all.find((b) => b.metric.k === "alphabet"), d);
  /* Les initiales (09/11/2026) : chaque titre latin compte, signes et accents
     d'en tête ignorés, un chiffre en tête ne donne rien. */
  {
    const { initialsOf } = await load("lib/badges/derive.ts");
    const ini = (title) => initialsOf({ title }).sort();
    check("anglais ET romaji", ini({ english: "Attack on Titan", romaji: "Shingeki no Kyojin" }), ["A", "S"]);
    check("crochets ignorés", ini({ romaji: "[Oshi no Ko]" }), ["O"]);
    check("accent ôté", ini({ romaji: "Éden" }), ["E"]);
    check("chiffre en tête : rien", ini({ english: "86 Eighty-Six" }), []);
    check("natif seul : rien", ini({ native: "進撃の巨人" }), []);
    const bf = { ...EMPTY_FACTS, counters: {
      "bingo:2026-FALL": { n: 180, at: 1 }, "bingo:2026-SUMMER": { n: 300, at: 1 }, other: { n: 9, at: 1 },
    } };
    check("bingo : les saisons s'additionnent", m("bingo-500", snap({ facts: bf })), [480, 500]);
    const np = { ...EMPTY_FACTS, noPause: ["1:1"], bothLangs: [5] };
    check("« D'une traite » lit l'ensemble", m("no-pause", snap({ facts: np })), [1, 1]);
    check("« VO et VF » lit l'ensemble", m("two-voices", snap({ facts: np })), [1, 1]);
  }
  check("A : Akira et Another Show", az.cells.find((c) => c.key === "A").items.map((e) => e.mediaId), [1, 4]);
  for (const [k, ids] of [
    ["titleLength", [8]], ["sameDayFinish", [8]], ["repeatSame", [8]],
  ]) {
    const det = detailOf(all.find((b) => b.metric.k === k), d);
    check(`${k} : l'anime qui l'a fait tomber`, det.items.map((e) => e.mediaId), ids);
  }
  {
    const dv = derive(snap({ list, facts: { ...EMPTY_FACTS, bothLangs: [3] } }));
    const vf = all.find((b) => b.id === "two-voices");
    check("« VO et VF » : un détail", detailKind(vf, dv), "list");
    check("« VO et VF » : l'anime vu dans les deux langues", detailOf(vf, dv).items.map((e) => e.mediaId), [3]);
  }
  {
    const sc = all.find((b) => b.id === "secret-50");
    const secrets = all.filter((b) => b.secret).slice(0, 2).map((b) => b.id);
    const got = { [secrets[1]]: 20, [secrets[0]]: 10, "fin-1": 5 };
    check("« Chasseur de secrets » : pas de détail sans la collection", detailKind(sc, d), null);
    check("« Chasseur de secrets » : les secrets obtenus, dans l'ordre",
      detailOf(sc, d, got).cells.map((c) => c.key), secrets);
    check("« Chasseur de secrets » : mythique", sc.rarity, "m");
    const l5 = all.find((b) => b.id === "legendary-5");
    const legs = all.filter((b) => b.rarity === "l").slice(0, 2).map((b) => b.id);
    check("« Cinq légendaires » : les légendaires obtenus, dans l'ordre",
      detailOf(l5, d, { [legs[1]]: 20, [legs[0]]: 10, "fin-1": 5 }).cells.map((c) => c.key), legs);
  }
  ok("« Impatient » : pas de détail",
    !detailKind(all.find((b) => b.metric.k === "planningUnaired"), d));
  {
    /* Les sagas : 4+ puis 2+, aucun anime dans les deux parties. */
    const saga = (ids, title) => ids.map((id, i) =>
      mk(id, `${title} ${i + 1}`, 2000 + i, { relIds: ids.filter((x) => x !== id) }));
    const sl = {};
    [...saga([20, 21, 22, 23], "Long"), ...saga([30, 31, 32], "Trois"), ...saga([40, 41], "Deux"),
      ...saga([50, 51], "Pas finie").map((e, i) => (i ? { ...e, status: "CURRENT" } : e))]
      .forEach((e) => (sl[e.mediaId] = e));
    const det = detailOf(all.find((b) => b.id === "saga-2"), derive(snap({ list: sl })));
    check("sagas : 4 saisons et plus", det.groups[0].items.map((e) => e.mediaId), [20, 21, 22, 23]);
    check("sagas : 2 et plus, sans la longue ni la pas finie", det.groups[1].items.map((e) => e.mediaId), [40, 41, 30, 31, 32]);
    check("sagas : items = les deux parties", det.items.length, 9);
  }
  ok("pas de vocabulaire, pas de détail des genres",
    !detailKind(all.find((b) => b.metric.k === "allGenres"), derive(snap())));
}

/* ── Les cas piégés (24/11/2026) : ce que de vraies données ont fait tomber ── */
{
  const { mergeBadgeState } = await load("lib/badges/store.ts");
  const en = (id, over = {}) => ({
    mediaId: id, status: "COMPLETED", score: 8, progress: 12, total: 12,
    startedAt: null, completedAt: null, notes: null, updatedAt: 1, ...over,
  });
  const t = Math.floor(local(2026, 3, 10, 12) / 1000);
  const jour = { year: 2026, month: 3, day: 10 };
  const serie = (n, pas, id = 7, debut = t) => Array.from({ length: n }, (_, i) => [debut + i * pas, id, i + 1]);
  const lu = (id, ...eps) => Object.fromEntries(eps.map((n, i) => ep(id, n, local(2026, 3, 10, 12) + i * 1800_000)));

  /* Spoilé */
  check("spoilé : 12 épisodes vus avant dans le fil → non",
    m("by-the-end", snap({ list: { 7: en(7, { startedAt: jour }) }, progress: lu(7, 12), feedEvents: serie(11, 1500, 7, t - 86400) })), [0, 1]);
  check("spoilé : commencé des mois avant → non",
    m("by-the-end", snap({ list: { 7: en(7, { startedAt: { year: 2025, month: 8, day: 28 } }) }, progress: lu(7, 12) })), [0, 1]);
  check("spoilé : liste importée sans date → non",
    m("by-the-end", snap({ list: { 7: en(7) }, progress: lu(7, 12) })), [0, 1]);
  check("spoilé : total inconnu → non",
    m("by-the-end", snap({ list: { 7: en(7, { total: null, startedAt: jour }) }, progress: lu(7, 12) })), [0, 1]);

  /* Jamais sans l'opening */
  check("opening : 1 épisode lu sur 12 → non", m("never-op", snap({ list: { 7: en(7) }, progress: lu(7, 12) })), [0, 1]);
  check("opening : un épisode du milieu manque → non",
    m("never-op", snap({ list: { 7: en(7, { total: 3, progress: 3 }) }, progress: lu(7, 1, 3) })), [0, 1]);
  check("opening : total inconnu → non",
    m("never-op", snap({ list: { 7: en(7, { total: null }) }, progress: lu(7, 1, 2) })), [0, 1]);
  check("opening : un film lu en entier → oui",
    m("never-op", snap({ list: { 7: en(7, { total: 1, progress: 1 }) }, progress: lu(7, 1) })), [1, 1]);

  /* Repris en main */
  check("reprise : relecture 40 jours après → non", m("comeback", snap({ feedEvents: [[t - 40 * 86400, 7, 12], [t, 7, 1]] })), [0, 1]);
  check("reprise : 29 jours d'écart → non", m("comeback", snap({ feedEvents: [[t - 29 * 86400, 7, 1], [t, 7, 2]] })), [0, 1]);
  check("reprise : anime déjà au bout → non",
    m("comeback", snap({ list: { 7: en(7, { total: 2 }) }, feedEvents: [[t - 40 * 86400, 7, 2], [t, 7, 3]] })), [0, 1]);
  check("reprise : ancien drapeau démenti par le fil → non",
    m("comeback", snap({ feedEvents: serie(3, 1500), facts: { ...EMPTY_FACTS, flags: { comeback: local(2026, 2, 1) } } })), [0, 1]);
  check("reprise : ancien drapeau sans fil → gardé",
    m("comeback", snap({ facts: { ...EMPTY_FACTS, flags: { comeback: local(2026, 2, 1) } } })), [1, 1]);

  /* D'un coup */
  check("d'un coup : seuls le 1 et le 12 ce jour-là → non",
    m("one-sitting", snap({ list: { 7: en(7) }, feedEvents: [[t, 7, 1], [t + 3600, 7, 12]] })), [0, 1]);
  check("d'un coup : 12 épisodes cochés en une minute → non",
    m("one-sitting", snap({ list: { 7: en(7) }, feedEvents: serie(12, 5) })), [0, 1]);
  check("d'un coup : dates de liste, mais épisodes vus avant dans le fil → non",
    m("one-sitting", snap({ list: { 7: en(7, { startedAt: jour, completedAt: jour }) }, feedEvents: serie(3, 1500, 7, t - 5 * 86400) })), [0, 1]);
  check("d'un coup : dates de liste, cochés d'un coup ce jour-là → non",
    m("one-sitting", snap({ list: { 7: en(7, { startedAt: jour, completedAt: jour }) }, feedEvents: serie(12, 5) })), [0, 1]);
  check("d'un coup : relecture un autre jour ne l'efface pas",
    m("one-sitting", snap({ list: { 7: en(7) }, feedEvents: [...serie(12, 1500), [t + 40 * 86400, 7, 1]] })), [1, 1]);

  /* Notes */
  check("une note sur un titre planifié ne compte pas",
    m("first-rating", snap({ list: { 7: en(7, { status: "PLANNING", progress: 0 }) } })), [0, 1]);
  check("une note sur un titre abandonné en cours compte",
    m("first-rating", snap({ list: { 7: en(7, { status: "DROPPED", progress: 2 }) } })), [1, 1]);

  /* Le fil abîmé */
  for (const [nom, feedEvents] of [
    ["lignes illisibles", [null, [], ["x", 1, 2], [t], [t, -1, 2], [t, 7, 0], [NaN, 7, 1], [t, 7, 1.5], "texte", 42]],
    ["fil vide", []],
  ]) check(`fil abîmé (${nom}) : aucun plantage`, m("burst-20", snap({ feedEvents })), [0, 20]);
  check("les bonnes lignes survivent aux mauvaises", m("burst-20", snap({ feedEvents: [null, [t, 7, 1], "x"] })), [1, 20]);
  check("le même épisode répété le même jour compte une fois",
    m("burst-20", snap({ feedEvents: Array.from({ length: 30 }, (_, i) => [t + i * 1800, 7, 1]) })), [1, 20]);
  check("le même épisode revu deux jours après compte encore",
    m("burst-50", snap({ feedEvents: [[t, 7, 1], [t + 2 * 86400, 7, 1]] })), [2, 50]);
  check("un fil daté du futur ne compte pas",
    m("burst-20", snap({ feedEvents: serie(30, 1800, 7, Math.floor(local(2026, 12, 1) / 1000)) })), [0, 20]);
  check("un épisode lu ici et sur AniList compte une fois",
    m("burst-20", snap({ progress: lu(7, 1), feedEvents: [[t + 600, 7, 1]] })), [1, 20]);

  /* Heures et calendrier */
  check("changement d'heure : 20 épisodes sur la nuit du 29/03",
    m("burst-20", snap({ feedEvents: serie(20, 4000, 7, Math.floor(local(2026, 3, 28, 14) / 1000)) })), [20, 20]);
  const vendredi = Math.floor(local(2026, 3, 13, 18) / 1000);
  check("séance du vendredi au samedi : pas un marathon de week-end",
    m("session-12h", snap({ feedEvents: serie(26, 1700, 7, vendredi) })), [0, 12]);
  check("une séance coupée par 3 h de trou n'est pas continue",
    m("night-12", snap({ feedEvents: [...serie(6, 1500), ...serie(6, 1500, 8, t + 6 * 1500 + 3 * 3600)] })), [6, 12]);

  /* Valeurs absurdes de la liste */
  check("progression négative ou NaN : zéro épisode",
    m("ep-25", snap({ list: { 1: en(1, { progress: -5 }), 2: en(2, { progress: NaN }) } })), [0, 25]);
  check("liste vide : aucun plantage", m("fin-1", snap()), [0, 1]);

  /* Fusion entre appareils */
  const neuf = { v: 1, got: { a: 1, b: 500 }, redated: true, regraded: true };
  const vieux = { v: 1, got: { a: 900, b: 300, retire: 700 } };
  const tri = (s) => JSON.stringify(Object.entries(s.got).sort());
  check("fusion ancienne/nouvelle commutative", tri(mergeBadgeState(neuf, vieux)), tri(mergeBadgeState(vieux, neuf)));
  check("une vieille copie ne remet pas une fausse date", mergeBadgeState(neuf, vieux).got.a, 1);
  ok("une vieille copie relance la correction", !mergeBadgeState(neuf, vieux).regraded);
  ok("deux copies corrigées le restent", !!mergeBadgeState(neuf, neuf).regraded);
  const corrige = { v: 1, got: { a: 5 }, regraded: true };
  const avantCorrection = { v: 1, got: { a: 5, "by-the-end": 9, "never-op": 9, gagne: 7 } };
  check("une copie d'avant la correction ne ramène pas un badge retiré",
    Object.keys(mergeBadgeState(avantCorrection, corrige).got).sort(), ["a", "gagne"]);
  check("…dans les deux sens",
    Object.keys(mergeBadgeState(corrige, avantCorrection).got).sort(), ["a", "gagne"]);

  /* Les faits ne s'écrasent plus d'un appareil à l'autre */
  {
    const { mergeFacts } = await load("lib/badges/facts.ts");
    const base = { v: 1, flags: {}, counters: {}, hosts: [], noPause: [], opSkipped: [], bothLangs: [], seen: [] };
    const pc = { ...base, flags: { a: 500 }, counters: { c: { n: 3, at: 10 } }, hosts: ["ansembed"], bothLangs: [7] };
    const tel = { ...base, flags: { a: 200, b: 900 }, counters: { c: { n: 8, at: 20 } }, hosts: ["frembed"], opSkipped: ["1:2"] };
    const f = mergeFacts(pc, tel);
    check("faits : les lecteurs des deux appareils restent", f.hosts, ["ansembed", "frembed"]);
    check("faits : la date la plus ancienne reste", f.flags.a, 200);
    check("faits : le plus grand compteur reste", f.counters.c.n, 8);
    check("faits : fusion commutative", JSON.stringify(mergeFacts(tel, pc)), JSON.stringify(f));
    check("faits : fusion idempotente", JSON.stringify(mergeFacts(f, f)), JSON.stringify(f));
  }

  check("une liste personnalisée déjà créée sur AniList compte",
    m("custom-list", snap({ facts: { ...EMPTY_FACTS, flags: { customListAniList: local(2026, 3, 1) } } })), [1, 1]);
  {
    const { detailOf } = await load("lib/badges/detail.ts");
    const det = detailOf(BY_ID.thrice, derive(snap({ list: { 1: en(1, { repeat: 1 }), 2: en(2, { repeat: 2 }) } })));
    check("« trois fois » ne liste pas un titre vu deux fois", det.items.map((e) => e.mediaId), [2]);
  }

  /* Le jour de la diffusion */
  {
    const { detailOf } = await load("lib/badges/detail.ts");
    const a0 = t - 3600;
    const airing = { 7: { t: 12, a: Array.from({ length: 12 }, (_, i) => [i + 1, a0 + i * 7 * 86400]) } };
    const vu = (ep, apres) => [a0 + (ep - 1) * 7 * 86400 + apres, 7, ep];
    const list = { 7: en(7) };
    check("diffusion : vu 3 h après → compte",
      m("airday-50", snap({ list, airing, airingComplete: true, feedEvents: [vu(1, 3 * 3600)] })), [1, 50]);
    check("diffusion : vu 25 h après → ne compte pas",
      m("airday-50", snap({ list, airing, airingComplete: true, feedEvents: [vu(1, 25 * 3600)] })), [0, 50]);
    check("diffusion : coché AVANT la sortie → ne compte pas",
      m("airday-50", snap({ list, airing, airingComplete: true, feedEvents: [vu(1, -3600)] })), [0, 50]);
    check("diffusion : le même épisode revu compte une fois",
      m("airday-50", snap({ list, airing, airingComplete: true, feedEvents: [vu(1, 3600), vu(1, 7200)] })), [1, 50]);
    check("diffusion : le compteur en direct n'est jamais réduit",
      m("airday-50", snap({ list, airing, airingComplete: true, facts: { ...EMPTY_FACTS, counters: { onAirDay: { n: 6, at: 1 } } }, feedEvents: [vu(1, 3600)] })), [6, 50]);
    check("final : le dernier épisode le jour même → obtenu",
      m("day-one", snap({ list, airing, airingComplete: true, feedEvents: [[a0 + 11 * 7 * 86400 + 3600, 7, 12]].filter((r) => r[0] < local(2026, 9, 16) / 1000) })), [1, 1]);
    check("final : un épisode du milieu → non",
      m("day-one", snap({ list, airing, airingComplete: true, feedEvents: [vu(3, 3600)] })), [0, 1]);
    const enCours = { 7: { t: null, a: airing[7].a } };
    check("final : série en cours sans total connu → non",
      m("day-one", snap({ list, airing: enCours, airingComplete: true, feedEvents: [vu(3, 3600)] })), [0, 1]);
    check("final : ancien drapeau démenti par les diffusions → non",
      m("day-one", snap({ list, airing, airingComplete: true, facts: { ...EMPTY_FACTS, flags: { dayOne: local(2026, 2, 1) } } })), [0, 1]);
    check("final : ancien drapeau sans les diffusions → gardé",
      m("day-one", snap({ list, facts: { ...EMPTY_FACTS, flags: { dayOne: local(2026, 2, 1) } } })), [1, 1]);
    const finalAt = a0 + 11 * 7 * 86400;
    const nowApres = finalAt * 1000 + 40 * 86400_000;
    check("final : la ligne « completed » vaut le dernier épisode",
      measure(BY_ID["day-one"], derive(snap({ now: nowApres, list, airing, airingComplete: true, feedCompletions: { 7: finalAt + 2 * 3600 } })), state()), [1, 1]);
    check("final : une ligne « completed » 3 jours après → non",
      measure(BY_ID["day-one"], derive(snap({ now: nowApres, list, airing, airingComplete: true, feedCompletions: { 7: finalAt + 72 * 3600 } })), state()), [0, 1]);
    check("final : la ligne numérotée n'est pas comptée deux fois",
      measure(BY_ID["airday-50"], derive(snap({ now: nowApres, list, airing, airingComplete: true, feedEvents: [[finalAt + 3600, 7, 12]], feedCompletions: { 7: finalAt + 3700 } })), state()), [1, 50]);
    check("final : une ligne « completed » illisible est ignorée",
      measure(BY_ID["day-one"], derive(snap({ now: nowApres, list, airing, airingComplete: true, feedCompletions: { x: "y", 7: null } })), state()), [0, 1]);
    const det = detailOf(BY_ID["airday-50"], derive(snap({ list, airing, airingComplete: true, feedEvents: [vu(1, 3600), vu(2, 3600)] })));
    check("diffusion : le détail liste l'anime", det.items.map((e) => e.mediaId), [7]);
    check("diffusion : le détail donne ses épisodes", det.episodes.get(7), 2);
  }

  /* Le compte le plus lourd autorisé */
  const lourd = {};
  for (let i = 1; i <= 20000; i++) {
    lourd[i] = en(i, {
      genres: ["Action", "Drama"], tags: ["a", "b", "c"], year: 1970 + (i % 57), format: "TV",
      studio: `S${i % 300}`, relIds: [i + 1], title: { romaji: `Titre ${i}` },
    });
  }
  const filLourd = Array.from({ length: 40000 }, (_, i) => [t - i * 700, 1 + (i % 20000), 1 + (i % 24)]);
  const debut = performance.now();
  derive(snap({ list: lourd, feedEvents: filLourd }));
  const ms = performance.now() - debut;
  console.log(`  compte lourd (20 000 titres, 40 000 lignes) : ${Math.round(ms)} ms`);
  ok(`compte lourd calculé en moins de 1,5 s (${Math.round(ms)} ms)`, ms < 1500);
}

/* ── Ce que le propriétaire publie, le visiteur le relit à l'identique ──────
   (28/11/2026) « D'un coup » à 0 anime chez le visiteur : ces ensembles ne
   vivent que sur l'appareil du propriétaire. Aller-retour par JSON. Compilé ici
   aussi pour tools/badges/audit-compte.mjs, qui les publie pour les inactifs. */
{
  const { setsOf, applySets, parsePublishedProgress } = await load("lib/badges/publishedProgress.ts");
  const list = { 5: { mediaId: 5, status: "COMPLETED", progress: 12, total: 12, title: { english: "X" },
    startedAt: { year: 2026, month: 3, day: 4 }, completedAt: { year: 2026, month: 3, day: 4 } } };
  const proprio = derive(snap({ list }));
  const brut = JSON.stringify({ at: 1, p: {}, x: setsOf(proprio) });
  const lu = parsePublishedProgress(brut);
  const visiteur = applySets(derive(snap({ list: { 5: { ...list[5], startedAt: null } } })), lu?.x);
  ok("publication : « D'un coup » relu chez le visiteur", visiteur.sameDayAt.has(5) && proprio.sameDayAt.has(5));
}

/* « Collection complète » / « Collectionneur » : les cases remplies du détail
   sont les badges que la barre compte — secrets hors total, la cible exclue. */
{
  const { detailOf } = await load("lib/badges/detail.ts");
  const secret = Object.values(BY_ID).find((b) => b.secret).id;
  const got = { "ep-1": 1, "fin-1": 2, complete: 3, [secret]: 4 };
  const d = derive(snap({}));
  for (const id of ["complete", "badges-50"]) {
    const det = detailOf(BY_ID[id], d, got);
    const p = measure(BY_ID[id], d, { v: 1, got });
    const pleines = det?.cells.filter((c) => c.done).length;
    ok(`détail de ${id} : ${pleines} cases = barre ${p?.[0]}, total ${det?.cells.length}/${p?.[1]}`,
      /* `got` contient « complete » : sa propre case n'est pas dans son détail. */
      pleines === p?.[0] - (id === "complete" ? 1 : 0) &&
      (id !== "complete" || det.cells.length === p[1]) && !det.cells.some((c) => c.key === secret));
  }
}

/* ── Verdict ──────────────────────────────────────────────────────────────── */

if (failures.length) {
  console.log(`\n${failures.length} ÉCHEC(S) sur ${pass + failures.length} :\n`);
  for (const f of failures) console.log("  ✗ " + f);
  process.exit(1);
}
console.log(`${pass} assertions passées — catalogue et évaluateur conformes.`);
