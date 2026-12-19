/**
 * LA VEILLE DES LECTEURS EN LOCAL, TOUTE UNE NUIT (19/12/2026).
 *
 * Remplit ep_hosts depuis ce PC (IP residentielle) en enchainant des passages
 * de tools/sondes/veille.mts --local, sans Claude ni Vercel :
 *   - trois files independantes, chacune son processus et son curseur
 *     (`local-…`, le cron GitHub garde ses tranches) : megaplay par sa page seule
 *     (~6,5 sondes/s mesurees, cadenceur adaptatif) ; ansembed + voir-anime en
 *     direct ; frembed (1 sonde / 1,5 s, VF et VO confondues) ;
 *   - un passage qui plante est relance (1, 5, puis 15 min) ;
 *   - une file finit quand un tour entier n'ecrit presque plus rien, puis une
 *     reprise LENTE de ses cas indecis ; rapport.md liste ce qui resiste ;
 *   - Windows est empeche de se mettre en veille tant que le script vit ;
 *   - plafonds : 250 000 ecritures en tout (accord de Luc, remplissage unique),
 *     et l'usage Turso du jour relu par l'API (TURSO_API_TOKEN) : arret au-dela
 *     de 35 M de lignes lues dans la journee sur la base cache (elle en lit deja
 *     ~19 M sans nous : il en reste ~16 M pour ce script).
 *
 *   node tools/sondes/veille-locale.mjs [--ecritures=250000] [--minutes=60]
 * Lancer detache (survit a VS Code) :
 *   Start-Process node -ArgumentList 'tools/sondes/veille-locale.mjs' -WindowStyle Hidden
 * Suivi : %LOCALAPPDATA%\aniscroll-veille\ (journal.log, etat.json, rapport.md).
 */
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { databaseUsage, loadEnv, organization } from "../turso/lib.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const PLAFOND_ECRITURES = Number(args.ecritures || 250_000);
const PLAFOND_LUES_JOUR = Number(args.lues || 35_000_000);
const MINUTES = Number(args.minutes || 60);
const DOSSIER = join(process.env.LOCALAPPDATA || ".", "aniscroll-veille");
mkdirSync(DOSSIER, { recursive: true });
const JOURNAL = join(DOSSIER, "journal.log");
/* `--files=copies` : une partie des files seulement, avec son etat et son verrou. */
const SUFFIXE = args.files ? `-${args.files.replace(/,/g, "-")}` : "";
const ETAT = join(DOSSIER, `etat${SUFFIXE}.json`);
const VERROU = join(DOSSIER, `pid${SUFFIXE}`);

loadEnv();
/* Comme le workflow : sans Redis, aucune reponse en cache ne masque l'etat reel
   d'un lecteur (source-locale.mts). */
const envVeille = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(REDIS_|UPSTASH_)/.test(k)));

const log = (m) => {
  const l = `${new Date().toISOString().slice(0, 19).replace("T", " ")} ${m}`;
  console.log(l);
  appendFileSync(JOURNAL, l + "\n");
};
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const lisJson = (f) => {
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};
const lignesDe = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

// Une seule instance.
if (existsSync(VERROU)) {
  const pid = Number(readFileSync(VERROU, "utf8"));
  let vivant = false;
  try {
    process.kill(pid, 0);
    vivant = true;
  } catch {}
  if (vivant) {
    console.error(`deja lancee (pid ${pid})`);
    process.exit(1);
  }
}
writeFileSync(VERROU, String(process.pid));

// Pas de mise en veille de Windows tant que ce processus vit (aucun reglage modifie).
if (process.platform === "win32")
  spawn(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `Add-Type -Name P -Namespace W -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint e);'; ` +
        `[W.P]::SetThreadExecutionState([uint32]2147483649) | Out-Null; Wait-Process -Id ${process.pid}`,
    ],
    { stdio: "ignore", windowsHide: true },
  ).on("error", () => log("anti-veille impossible"));

const etat = lisJson(ETAT) || { debut: new Date().toISOString(), ecrits: 0, files: {} };
const sauve = () => writeFileSync(ETAT, JSON.stringify(etat, null, 1));

/** Les files : `max` sondes par passage (= ecritures au plus, reservees sur le plafond). */
const FILES = [
  { nom: "megaplay", seuls: "megaplay", max: 35_000, extra: ["--titres=24"], lent: ["--megaplay-par-s=2", "--megaplay-fixe"] },
  { nom: "copies", seuls: "animesama-ansembed,animesama-ansembed-vo,voiranime-vidmoly,voiranime-vidmoly-vo", max: 12_000, extra: [], lent: [] },
  { nom: "frembed", seuls: "frembed,frembed-vo", max: 3_000, extra: ["--titres=4"], lent: ["--frembed-ecart=4000"] },
].filter((x) => !args.files || args.files.split(",").includes(x.nom));

function passage(file, extra, bilanFichier) {
  rmSync(bilanFichier, { force: true });
  return new Promise((fini) => {
    const p = spawn(
      "npx",
      ["--yes", "tsx", "tools/sondes/veille.mts", "--local", "--direct-as", `--cle=local-${file.nom}`, `--seuls=${file.seuls}`, "--worker=100", `--bilan=${bilanFichier}`, ...extra],
      { env: envVeille, shell: true, windowsHide: true },
    );
    let fin = "";
    for (const flux of [p.stdout, p.stderr])
      flux.on("data", (d) => {
        fin = (fin + d).slice(-1500);
        for (const l of String(d).split("\n")) if (/^\s*[↓⏸?✗↻]/u.test(l)) log(`   [${file.nom}] ${l.trim()}`);
      });
    p.on("error", (e) => fini({ code: -1, fin: String(e) }));
    p.on("close", (code) => fini({ code, fin }));
  });
}

async function luesAujourdhui() {
  try {
    const j = (d) => new Date((Math.floor(Date.now() / 86400_000) + d) * 86400_000).toISOString();
    return (await databaseUsage(await organization(), "aniscroll-cache", j(0), j(1))).rowsRead;
  } catch (e) {
    log(`usage Turso illisible : ${e?.message}`);
    return null;
  }
}

let reserve = 0;
function cumule(f, b) {
  etat.ecrits += b.ecrits || 0;
  f.sondes += b.sondes || 0;
  f.ecrits += b.ecrits || 0;
  for (const [s, v] of Object.entries(b.lecteurs || {})) {
    const c = (f.lecteurs[s] ||= { ok: 0, absent: 0, ambigu: 0, jetes: 0, pannes: 0 });
    for (const k of Object.keys(c)) c[k] += v[k] || 0;
  }
}

async function tourne(file) {
  const f = (etat.files[file.nom] ||= { passages: 0, plantages: 0, sondes: 0, ecrits: 0, fini: false, lecteurs: {} });
  const indecis = join(DOSSIER, `indecis-${file.nom}.jsonl`);
  const bf = join(DOSSIER, `bilan-${file.nom}.json`);
  let plantages = 0;
  while (!f.fini) {
    const max = Math.min(file.max, PLAFOND_ECRITURES - etat.ecrits - reserve);
    if (max < 100) return void log(`[${file.nom}] plafond d'ecritures atteint : arret`);
    const lues = await luesAujourdhui();
    if (lues != null && lues > PLAFOND_LUES_JOUR) return void log(`[${file.nom}] Turso : ${lues} lignes lues aujourd'hui : arret`);
    reserve += max;
    // Seuls les indecis du DERNIER passage comptent : ceux d'avant restent « dus », le tour suivant les resonde.
    rmSync(indecis, { force: true });
    const { code, fin } = await passage(file, [`--minutes=${MINUTES}`, `--max=${max}`, `--reprendre-out=${indecis}`, ...file.extra], bf);
    reserve -= max;
    const b = lisJson(bf);
    if (!b) {
      f.plantages++;
      const w = [60_000, 300_000, 900_000][Math.min(plantages++, 2)];
      log(`[${file.nom}] PLANTE (code ${code}), relance dans ${w / 60_000} min — ${fin.trim().split("\n").slice(-4).join(" | ").slice(0, 400)}`);
      sauve();
      if (plantages >= 20) return void log(`[${file.nom}] 20 plantages de suite : arret`);
      await dors(w);
      continue;
    }
    plantages = 0;
    f.passages++;
    cumule(f, b);
    f.curseur = b.curseur;
    f.fini = !!b.finTour && (b.ecrits || 0) < 50 && !b.reportes;
    log(
      `[${file.nom}] passage ${f.passages} : ${b.titres} titres (pop ${b.curseur?.pop}, tour ${b.curseur?.tour}), ${b.sondes} sondes, ${b.ecrits} ecrits, ` +
        `${b.aReprendre} indecis, ${b.minutes} min — total ${etat.ecrits} ecrits, Turso ${lues ?? "?"} lues ce jour`,
    );
    sauve();
  }
  const reste = lignesDe(indecis);
  if (!reste.length) return;
  const liste = join(DOSSIER, `liste-${file.nom}.jsonl`);
  writeFileSync(liste, reste.map((x) => JSON.stringify(x)).join("\n") + "\n");
  rmSync(indecis, { force: true });
  log(`[${file.nom}] reprise lente de ${reste.length} cas`);
  await passage(file, [`--liste=${liste}`, "--minutes=120", "--max=5000", `--reprendre-out=${indecis}`, ...file.lent], bf);
  const b = lisJson(bf);
  if (b) cumule(f, b);
}

log(`== veille locale (pid ${process.pid}) : plafond ${PLAFOND_ECRITURES} ecritures, deja ${etat.ecrits}`);
await Promise.all(FILES.map((x) => tourne(x).catch((e) => log(`[${x.nom}] ERREUR ${e?.stack || e}`))));

/* Rapport : ce qui resiste encore, par lecteur et par motif. */
const restes = FILES.flatMap((x) => lignesDe(join(DOSSIER, `indecis-${x.nom}.jsonl`)));
const parMotif = {};
for (const r of restes) parMotif[`${r.server} — ${r.motif}`] = (parMotif[`${r.server} — ${r.motif}`] || 0) + 1;
etat.fin = new Date().toISOString();
sauve();
writeFileSync(
  join(DOSSIER, `rapport${SUFFIXE}.md`),
  [
    `# Veille locale — ${etat.debut} → ${etat.fin}`,
    ``,
    `${etat.ecrits} ecritures. ${Object.entries(etat.files).map(([n, f]) => `${n} : ${f.fini ? "fini" : "NON fini"}, ${f.passages} passages, ${f.plantages} plantages`).join(" ; ")}.`,
    ``,
    `| Lecteur | ok | absent | ambigu | jetes | pannes |`,
    `|---|--:|--:|--:|--:|--:|`,
    ...Object.values(etat.files).flatMap((f) =>
      Object.entries(f.lecteurs).map(([s, v]) => `| ${s} | ${v.ok} | ${v.absent} | ${v.ambigu} | ${v.jetes} | ${v.pannes} |`),
    ),
    ``,
    `## Cas encore indecis (${restes.length})`,
    ...Object.entries(parMotif)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([k, n]) => `- ${k} : ${n}`),
  ].join("\n"),
);
log("== fin, rapport.md ecrit");
rmSync(VERROU, { force: true });
process.exit(0);
