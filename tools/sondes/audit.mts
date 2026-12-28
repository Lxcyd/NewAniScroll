/**
 * AUDIT DE LA VEILLE DES LECTEURS — en lecture seule (16/12/2026).
 *
 * A lancer quand le premier tour du catalogue est fini (sondes_curseur.tour >= 1
 * sur toutes les tranches), puis de temps en temps. N'ECRIT RIEN : il rend un
 * rapport et la liste des (titre, lecteur) a repasser.
 *
 *   npx tsx tools/sondes/audit.mts [--echantillon=2000] [--md=rapport.md] [--json=a-repasser.json] [--si-fini]
 *
 * Quatre controles :
 *  1. AVANCEMENT : curseurs par tranche, titres et episodes sondes par lecteur.
 *  2. TOUT ABSENT : un titre dont tous les episodes sondes (>= 3) sont absents
 *     sur un lecteur que player_map dit VERIFIE pour lui (anime-sama, voir-anime)
 *     -> correspondance douteuse ou lecteur perdu pour ce titre.
 *  3. JOURS ANORMAUX : par lecteur et par jour, le taux d'absents ; un jour a
 *     +30 points au-dessus de la mediane du lecteur (>= 50 verdicts) sent la
 *     panne passee inapercue (le temoin aurait du la voir) -> a repasser.
 *  4. CONTRADICTIONS copie <-> sonde, sur un ECHANTILLON d'episodes (une lecture
 *     de la carte par episode) : la copie dit vivant et la sonde absent, ou
 *     l'inverse. Le taux dit si l'un des deux se trompe en masse. NB : la veille
 *     v2 ne sonde pas un (episode, lecteur) que la copie a deja tranche ; les
 *     recouvrements viennent donc des copies relues APRES la sonde (ou de la
 *     veille v1) : un 100 % d'accord sur peu de cas ne prouve rien.
 *
 * Cout Turso : 1. et 2. et 3. lisent ep_hosts une fois (une ligne par verdict) ;
 * 4. ~10-30 lignes par episode de l'echantillon. Avec 900 000 verdicts et 2 000
 * episodes : ~1 M de lignes. A mesurer avec queryCost avant un --echantillon plus gros.
 *
 * Volet OP/ED (a faire a part, sur la branche oped-lot) : `python -m eval.status`
 * (titres sans detection) et `python check_coherence.py` (juge de coherence).
 */

import { writeFileSync } from "node:fs";
import { loadEnv } from "../turso/lib.mjs";

loadEnv();
const arg = (n: string, d?: string) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}=`));
  return a ? a.slice(n.length + 3) : d;
};
const ECHANTILLON = Number(arg("echantillon", "2000"));
const MD = arg("md");
const JSON_OUT = arg("json");
/* --si-fini : ne rend le rapport (--md, --json) que si les TRANCHES tranches ont
   fini leur premier tour. Lance chaque jour par veille-lecteurs.yml (job audit),
   qui ouvre alors l'issue de rappel une seule fois. */
const SI_FINI = process.argv.includes("--si-fini");
const TRANCHES = Number(arg("tranches", "4"));

const { createClient } = await import("@libsql/client");
const { copiesSeules } = await import("../../lib/db/carteLecteurs");
const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN! });

const lignes: string[] = [];
const dis = (s = "") => {
  lignes.push(s);
  console.log(s);
};
const pc = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : "—");
const aRepasser: { ani_id: number; server: string; sub: string; pourquoi: string; eps?: number[] }[] = [];

// ── 1. Avancement ─────────────────────────────────────────────────────────
dis(`# Audit de la veille des lecteurs — ${new Date().toISOString().slice(0, 16)} UTC\n`);
const cur = await db.execute("SELECT tranche, popularite, ani_id, tour, maj FROM sondes_curseur ORDER BY tranche");
dis("## 1. Avancement\n");
dis("| tranche | tour | popularité atteinte | mis à jour |\n| --- | --: | --: | --- |");
for (const c of cur.rows)
  dis(`| ${c.tranche} | ${c.tour} | ${c.popularite} | ${new Date(Number(c.maj) * 1000).toISOString().slice(0, 16)} |`);
/* `tour` vaut 1 pendant le premier tour du catalogue, 2 une fois la tranche revenue au debut. */
const fini = cur.rows.length >= TRANCHES && cur.rows.every((c: any) => Number(c.tour) >= 2);
if (!fini) {
  dis("\n⚠ Au moins une tranche n'a pas fini son premier tour : l'audit est partiel.");
  if (SI_FINI) {
    console.log("--si-fini : premier tour pas fini, pas de rapport.");
    process.exit(0);
  }
}

const eh = await db.execute("SELECT ani_id, sub, ep, server, ok, checked_at FROM ep_hosts WHERE source = 'veille'");
type V = { ani: number; sub: string; ep: number; server: string; ok: number; at: number };
const vs: V[] = eh.rows.map((r: any) => ({
  ani: Number(r.ani_id), sub: String(r.sub), ep: Number(r.ep), server: String(r.server), ok: Number(r.ok), at: Number(r.checked_at),
}));
const parLecteur = new Map<string, { ok: number; absent: number; titres: Set<number> }>();
for (const v of vs) {
  const x = parLecteur.get(v.server) || { ok: 0, absent: 0, titres: new Set<number>() };
  v.ok ? x.ok++ : x.absent++;
  x.titres.add(v.ani);
  parLecteur.set(v.server, x);
}
dis(`\n${vs.length} verdicts de la veille, ${new Set(vs.map((v) => v.ani)).size} titres.\n`);
dis("| lecteur | titres | ok | absents | taux d'absents |\n| --- | --: | --: | --: | --: |");
for (const [s, x] of [...parLecteur].sort())
  dis(`| ${s} | ${x.titres.size} | ${x.ok} | ${x.absent} | ${pc(x.absent, x.ok + x.absent)} |`);

// ── 2. Tout absent sur un lecteur verifie ─────────────────────────────────
dis("\n## 2. Titres tout absents sur un lecteur que player_map dit vérifié\n");
const groupes = new Map<string, V[]>();
for (const v of vs) {
  const k = `${v.ani}|${v.sub}|${v.server}`;
  (groupes.get(k) || groupes.set(k, []).get(k)!).push(v);
}
const toutAbsent = [...groupes.values()].filter((g) => g.length >= 3 && g.every((v) => !v.ok));
const famille = (s: string) => (/^animesama/.test(s) ? "animesama" : /^voiranime/.test(s) ? "voiranime" : null);
const verifies = new Set<string>();
const ids = [...new Set(toutAbsent.map((g) => g[0].ani))];
for (let i = 0; i < ids.length; i += 200) {
  const part = ids.slice(i, i + 200);
  const r = await db.execute({
    sql: `SELECT ani_id, source, lang FROM player_map WHERE +status = 'verified' AND ani_id IN (${part.map(() => "?").join(",")})`,
    args: part,
  });
  for (const x of r.rows) verifies.add(`${x.ani_id}|${x.source}|${x.lang === "vf" ? "vf" : "vo"}`);
}
let n2 = 0;
for (const g of toutAbsent) {
  const { ani, sub, server } = g[0];
  const f = famille(server);
  const verifie = f && verifies.has(`${ani}|${f}|${/-vo$/.test(server) ? "vo" : "vf"}`);
  // frembed / megaplay : pas de player_map ; « tout absent » y est banal (catalogue partiel).
  if (!verifie) continue;
  n2++;
  aRepasser.push({ ani_id: ani, server, sub, pourquoi: "tout absent sur un lecteur verifie", eps: g.map((v) => v.ep).sort((a, b) => a - b) });
}
dis(`${n2} couple(s) (titre, lecteur) : correspondance player_map à revoir, ou lecteur perdu pour ce titre.`);
for (const x of aRepasser.slice(0, 30)) dis(`- ${x.ani_id} ${x.server} : ${x.eps!.length} épisodes absents`);

// ── 3. Jours anormaux ──────────────────────────────────────────────────────
dis("\n## 3. Jours au taux d'absents anormal\n");
const jours = new Map<string, Map<string, { ok: number; ab: number; vs: V[] }>>();
for (const v of vs) {
  const j = new Date(v.at * 1000).toISOString().slice(0, 10);
  const m = jours.get(v.server) || jours.set(v.server, new Map()).get(v.server)!;
  const x = m.get(j) || m.set(j, { ok: 0, ab: 0, vs: [] }).get(j)!;
  v.ok ? x.ok++ : x.ab++;
  if (!v.ok) x.vs.push(v);
}
let n3 = 0;
for (const [server, m] of jours) {
  const taux = [...m.values()].filter((x) => x.ok + x.ab >= 50).map((x) => x.ab / (x.ok + x.ab)).sort((a, b) => a - b);
  if (taux.length < 3) continue;
  const med = taux[Math.floor(taux.length / 2)];
  for (const [j, x] of m) {
    const t = x.ab / (x.ok + x.ab);
    if (x.ok + x.ab < 50 || t < med + 0.3) continue;
    n3++;
    dis(`- ${server} le ${j} : ${pc(x.ab, x.ok + x.ab)} d'absents (médiane ${(100 * med).toFixed(1)} %), ${x.ab} absents à repasser`);
    const parTitre = new Map<number, V[]>();
    for (const v of x.vs) (parTitre.get(v.ani) || parTitre.set(v.ani, []).get(v.ani)!).push(v);
    for (const [ani, l] of parTitre)
      aRepasser.push({ ani_id: ani, server, sub: l[0].sub, pourquoi: `jour anormal ${j}`, eps: l.map((v) => v.ep) });
  }
}
if (!n3) dis("Aucun.");

// ── 4. Contradictions copie <-> sonde (echantillon) ────────────────────────
dis(`\n## 4. Copie contre sonde (échantillon de ${ECHANTILLON} épisodes)\n`);
const eps = [...new Set(vs.filter((v) => v.sub === "sub").map((v) => `${v.ani}|${v.ep}`))];
for (let i = eps.length - 1; i > 0; i--) {
  const k = Math.floor(Math.random() * (i + 1));
  [eps[i], eps[k]] = [eps[k], eps[i]];
}
const sonde = new Map(vs.filter((v) => v.sub === "sub").map((v) => [`${v.ani}|${v.ep}|${v.server}`, v]));
const c4 = new Map<string, { accord: number; copieOkSondeAbsent: number; copieAbsentSondeOk: number }>();
let lus = 0;
for (const k of eps.slice(0, ECHANTILLON)) {
  const [ani, ep] = k.split("|").map(Number);
  let copie;
  try {
    copie = await copiesSeules(ani, ep);
  } catch (e: any) {
    console.warn(`  ${ani}/${ep} : ${e?.message}`);
    continue;
  }
  lus++;
  for (const [server, c] of copie || []) {
    const s = sonde.get(`${ani}|${ep}|${server}`);
    if (!s || c.v === "probable") continue;
    const x = c4.get(server) || c4.set(server, { accord: 0, copieOkSondeAbsent: 0, copieAbsentSondeOk: 0 }).get(server)!;
    const copieOk = c.v === "ok";
    if (copieOk === !!s.ok) x.accord++;
    else if (copieOk) {
      x.copieOkSondeAbsent++;
      aRepasser.push({ ani_id: ani, server, sub: "sub", pourquoi: "copie vivante, sonde absente", eps: [ep] });
    } else x.copieAbsentSondeOk++;
  }
}
dis(`${lus} épisodes lus.\n`);
dis("| lecteur | accord | copie ok / sonde absente | copie absente / sonde ok |\n| --- | --: | --: | --: |");
for (const [s, x] of [...c4].sort()) {
  const t = x.accord + x.copieOkSondeAbsent + x.copieAbsentSondeOk;
  dis(`| ${s} | ${pc(x.accord, t)} (${x.accord}) | ${x.copieOkSondeAbsent} | ${x.copieAbsentSondeOk} |`);
}
dis("\n« copie absente / sonde ok » est normal en partie : la copie a pu voir un lien mort depuis remplacé.");

dis(`\n## À repasser : ${aRepasser.length} entrée(s)`);
if (MD) writeFileSync(MD, lignes.join("\n") + "\n");
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(aRepasser, null, 1));
process.exit(0);
