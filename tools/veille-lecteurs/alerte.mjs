/**
 * LES CHUTES SUSPECTES, EN TICKETS (25/12/2026) — un ticket par lecteur dont trop d'episodes
 * tombent a la fois (tools/sondes/credible.mjs). Rien n'a ete retire de la base. Un rappel, un
 * seul, au bout de 3 jours ; ferme tout seul quand le lecteur va mieux.
 *
 *   node tools/veille-lecteurs/alerte.mjs [--copies=failure] [--dry]
 *
 * `--copies=failure` : une copie s'est arretee sans rien ecrire (adresse ou format change). La
 * nouvelle adresse d'anime-sama est cherchee sur leur page officielle.
 */
import { appendFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { etatLecteur, mesure, SEUIL, TABLES } from "../sondes/credible.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const DRY = "dry" in args;
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const depot = process.env.GITHUB_REPOSITORY;
const LABEL = "veille-lecteurs";
const passage = process.env.GITHUB_RUN_ID ? `\n\nPassage : ${process.env.GITHUB_SERVER_URL}/${depot}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";

async function gh(chemin, method = "GET", body) {
  if (DRY && method !== "GET") return void console.log(method, chemin, JSON.stringify(body));
  const r = await fetch(`https://api.github.com/repos/${depot}${chemin}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
    body: body && JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`GitHub ${method} ${chemin} : ${r.status}`);
  return r.json();
}
const ouverts = depot && process.env.GITHUB_TOKEN ? await gh(`/issues?state=open&labels=${LABEL}&per_page=100`) : [];
const ouvre = (title, body) => gh("/issues", "POST", { title, labels: [LABEL], body: `@${depot?.split("/")[0]}\n\n${body}${passage}` });
const ferme = async (i, body) => {
  await gh(`/issues/${i.number}/comments`, "POST", { body: body + passage });
  await gh(`/issues/${i.number}`, "PATCH", { state: "closed" });
};

for (const sql of TABLES) await db.execute(sql);
const lecteurs = (await db.execute("SELECT DISTINCT server FROM controles_lecteurs UNION SELECT DISTINCT server FROM doutes_lecteurs")).rows.map((x) => String(x.server));
const recap = ["| lecteur | en doute | animes | encore bons (3 j) | suspect |", "| --- | --: | --: | --: | --- |"];
const t = Math.floor(Date.now() / 1000);
for (const server of lecteurs) {
  const m = mesure(await etatLecteur(db, server, t));
  recap.push(`| ${server} | ${m.chutes} | ${m.groupes} | ${m.ok} | ${m.suspect ? "OUI" : "non"} |`);
  const title = `Lecteurs : chute suspecte sur ${server}`;
  const i = ouverts.find((x) => x.title === title);
  if (!m.suspect) {
    if (i) await ferme(i, `**${server}** va mieux : ${m.chutes} episode(s) encore en doute.`);
    continue;
  }
  const faits = `${m.chutes} episodes de ${m.groupes} animes ne repondent plus chez **${server}**, pour ${m.ok} qui marchent encore. C'est trop d'un coup pour etre des videos supprimees : adresse changee, blocage ou panne.\n\n**Rien n'a ete retire de la base.** La veille reessaie toute seule.`;
  if (!i) await ouvre(title, faits);
  else if (t - m.depuis > SEUIL.persisteS && !/3 jours/.test(i.body || "")) {
    const suite = `Cela dure depuis plus de 3 jours. Toujours rien de retire ; si ce lecteur est mort, c'est a toi de le decider (\`lib/lecteurs.json\`).`;
    await gh(`/issues/${i.number}/comments`, "POST", { body: `@${depot.split("/")[0]} ${suite}\n\n${faits}${passage}` });
    await gh(`/issues/${i.number}`, "PATCH", { body: `${i.body}\n\n(Rappel des 3 jours fait.)` });
  }
}

/* ── Une copie arretee net ─────────────────────────────────────────────── */
const COPIE = "Lecteurs : une copie s'est arretee sans rien ecrire";
const ticket = ouverts.find((x) => x.title === COPIE);
export const adresses = (html) => [...new Set([...String(html).matchAll(/\banime-sama\.([a-z]{2,6})\b/gi)].map((x) => `anime-sama.${x[1].toLowerCase()}`))].filter((x) => x !== "anime-sama.pw");
if (args.copies === "failure" && !ticket) {
  const vues = await fetch("https://anime-sama.pw/", { signal: AbortSignal.timeout(15_000) })
    .then((r) => (r.ok ? r.text() : ""))
    .then(adresses)
    .catch(() => []);
  await ouvre(
    COPIE,
    `Au moins une machine a echoue pendant la copie d'anime-sama ou de voir-anime. La base garde son etat d'avant.\n\nAdresses citees par la page officielle d'anime-sama : ${vues.join(", ") || "illisible d'ici"}. Le site lit aujourd'hui **anime-sama.tv** (tools/anime-sama/copie.mjs, \`AS\`).`,
  );
} else if (args.copies === "success" && ticket) await ferme(ticket, "Les copies passent de nouveau.");

console.log(recap.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### Credibilite des absences\n\n${recap.join("\n")}\n`);
process.exit(0);
