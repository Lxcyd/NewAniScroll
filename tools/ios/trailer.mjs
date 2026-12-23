/**
 * La bande-annonce de la fiche dans le vrai Safari d'iOS : l'appui la joue-t-il,
 * et avec le son ? Lance par ios-essai.yml, apres fiche.mjs.
 *   node tools/ios/trailer.mjs <base> [chemin]
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const [base, chemin = "/en/anime/154587"] = process.argv.slice(2);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync("ios", { recursive: true });
const pilote = spawn("safaridriver", ["-p", "4723"], { stdio: "inherit" });
for (let i = 0; i < 60; i++) {
  await dors(1000);
  if (await fetch("http://127.0.0.1:4723/status").then((r) => r.ok, () => false)) break;
}
const wd = async (m, u, b, delai = 90000) => {
  const r = await fetch("http://127.0.0.1:4723" + u, { method: m, headers: { connection: "close" }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(delai) });
  const j = await r.json();
  if (j.value?.error) throw new Error(j.value.error + " " + j.value.message);
  return j.value;
};
// Le simulateur met parfois plusieurs minutes a etre pret (« host application never became ready »).
let s;
for (let i = 1; !s; i++) {
  try { s = await wd("POST", "/session", { capabilities: { alwaysMatch: { browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceType": "iPhone" } } }, 240000); }
  catch (e) { console.log("session, essai", i, String(e).slice(0, 160)); if (i === 4) throw e; await dors(30000); }
}
const S = "/session/" + s.sessionId;
const js = (script) => wd("POST", S + "/execute/sync", { script: "return " + script, args: [] });
const photo = async (n) => writeFileSync(`ios/trailer-${n}.png`, Buffer.from(await wd("GET", S + "/screenshot"), "base64"));
const ETAT = `JSON.stringify({cadre:!!document.querySelector('iframe.vds-youtube'),passe:getComputedStyle(document.querySelector('.as-trailer-cover')||document.body).pointerEvents,vignette:!!document.querySelector('.as-trailer-cover:not(.as-trailer-cover-off)'),lecteur:(p=>p&&{pret:p.hasAttribute('data-can-play'),joue:p.hasAttribute('data-playing'),muet:p.hasAttribute('data-muted')})(document.querySelector('.as-trailer-player')),son:!!document.querySelector('.as-trailer-son')})`;
const essai = async (nom, f) => {
  try { await f(); } catch (e) { console.log(nom, "erreur", String(e).slice(0, 200)); }
  for (const ms of [1000, 3000, 4000]) { await dors(ms); console.log(nom, await js(ETAT)); }
  await photo(nom);
};
const ouvre = async (attente) => {
  await wd("POST", S + "/url", { url: base + chemin });
  await dors(8000);
  await js(`(document.querySelector('.as-sheet-root[data-open] .as-sheet-footer button')?.click(),1)`);
  await js(`(document.querySelector('.as-trailer-cover').scrollIntoView({block:'center'}),1)`);
  await dors(attente);
  console.log("avant l'appui", await js(ETAT));
};
let code = 0;
try {
  // 1. Le lecteur est pret : l'appui tombe dans l'iframe.
  await ouvre(12000);
  await photo("avant");
  await essai("direct", async () => {
    const f = await wd("POST", S + "/element", { using: "css selector", value: "iframe.vds-youtube" });
    await wd("POST", S + "/frame", { id: f });
    try {
      const b = await wd("POST", S + "/element", { using: "css selector", value: ".ytp-large-play-button, .ytmCuedOverlayPlayButton, button" });
      await wd("POST", S + `/element/${Object.values(b)[0]}/click`, {});
    } finally { await wd("POST", S + "/frame", { id: null }); }
  });
  // 2. Appui trop tot : depart muet, puis « Activer le son ».
  await ouvre(300);
  await essai("tot", async () => {
    const c = await wd("POST", S + "/element", { using: "css selector", value: ".as-trailer-cover" });
    await wd("POST", S + `/element/${Object.values(c)[0]}/click`, {});
  });
} catch (e) { code = 1; console.log("!!! ECHEC", String(e).slice(0, 400)); await photo("echec").catch(() => {}); }
await wd("DELETE", S).catch(() => {});
pilote.kill();
process.exit(code);
