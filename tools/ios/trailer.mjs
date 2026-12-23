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
/* La premiere adresse d'une session retombe parfois sur l'accueil : on verifie ou
   l'on est, et on recommence. Chaque evenement de l'appui est note dans la page. */
const ouvre = async (attente) => {
  for (let i = 1; ; i++) {
    await wd("POST", S + "/url", { url: base + chemin });
    let vu = false;
    for (let n = 0; n < 20 && !vu; n++) { await dors(1500); vu = await js(`location.pathname.includes(${JSON.stringify(chemin.split("/").pop())})&&!!document.querySelector('.as-trailer-cover')`).catch(() => false); }
    if (vu) break;
    console.log("fiche pas la, essai", i, await js("location.pathname").catch(String));
    if (i === 4) { await photo("absente"); throw new Error("la fiche ne s'ouvre pas"); }
  }
  await js(`(document.querySelector('.as-sheet-root[data-open] .as-sheet-footer button')?.click(),window.__ev=[],['pointerdown','touchstart','touchend','click','blur'].forEach(n=>addEventListener(n,e=>window.__ev.push(n+':'+(e.target?.className||e.target?.tagName||'fenetre').toString().slice(0,40)),true)),1)`);
  await js(`(document.querySelector('.as-trailer-cover').scrollIntoView({block:'center',behavior:'instant'}),1)`);
  await dors(attente);
  console.log("avant l'appui", await js(ETAT));
};
/** Un vrai appui du doigt, a l'endroit de la vignette. */
const doigt = async () => {
  const p = JSON.parse(await js(`(()=>{const r=document.querySelector('.as-trailer-cover').getBoundingClientRect();return JSON.stringify({x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)})})()`));
  await wd("POST", S + "/actions", { actions: [{ type: "pointer", id: "doigt", parameters: { pointerType: "touch" }, actions: [{ type: "pointerMove", duration: 0, x: p.x, y: p.y, origin: "viewport" }, { type: "pointerDown", button: 0 }, { type: "pause", duration: 60 }, { type: "pointerUp", button: 0 }] }] });
  await dors(300);
  console.log("appui en", p.x, p.y, await js("JSON.stringify(window.__ev)"));
};
/** Les lumieres en direct : la petite copie muette existe-t-elle, et joue-t-elle ? */
const LUMIERES = `JSON.stringify({cadres:document.querySelectorAll('iframe').length,tailles:[...document.querySelectorAll('iframe')].map(e=>e.offsetWidth+'x'+e.offsetHeight)})`;
let code = 0;
try {
  // 1. Le lecteur est pret : l'appui tombe dans l'iframe.
  await ouvre(12000);
  await photo("avant");
  await essai("direct", doigt);
  await dors(6000);
  console.log("lumieres", await js(LUMIERES));
  await photo("lumieres");
  // 2. Appui trop tot : depart muet, puis « Activer le son ».
  await ouvre(300);
  await essai("tot", doigt);
} catch (e) { code = 1; console.log("!!! ECHEC", String(e).slice(0, 400)); await photo("echec").catch(() => {}); }
await wd("DELETE", S).catch(() => {});
pilote.kill();
process.exit(code);
