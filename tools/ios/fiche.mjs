/**
 * La fiche dans le vrai Safari d'iOS (simulateur, WebDriver) : defilement au
 * doigt, memoire du processus de la page, plantage. Lance par ios-essai.yml.
 *   node tools/ios/fiche.mjs <base> <nom> [chemin]
 * Jamais de compte connecte : les captures d'un depot public sont publiques.
 */
import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const [base, nom, chemin = "/en/anime/154587"] = process.argv.slice(2);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync("ios", { recursive: true });
const pilote = spawn("safaridriver", ["-p", "4723"], { stdio: "inherit" });
// Machine lente : le pilote met parfois plus de dix secondes a ecouter.
for (let i = 0; i < 60; i++) {
  await dors(1000);
  if (await fetch("http://127.0.0.1:4723/status").then((r) => r.ok, () => false)) break;
}
const wd = async (m, u, b, delai = 150000) => {
  // Le pilote ferme les connexions au repos : en reprendre une donnait « fetch
  // failed » avant meme la fiche (deux essais perdus). Une neuve a chaque fois.
  const r = await fetch("http://127.0.0.1:4723" + u, { method: m, headers: { connection: "close" }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(delai) });
  const j = await r.json();
  if (j.value?.error) throw new Error(j.value.error + " " + j.value.message);
  return j.value;
};
// Le simulateur met parfois plusieurs minutes a etre pret (« host application never became ready »).
let s;
for (let i = 1; !s; i++) {
  try { s = await wd("POST", "/session", { capabilities: { alwaysMatch: { browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceType": "iPhone" } } }); }
  catch (e) { console.log("session, essai", i, String(e).slice(0, 160)); if (i === 4) throw e; await dors(30000); }
}
const S = "/session/" + s.sessionId;
console.log(JSON.stringify(s.capabilities));
const js = (script) => wd("POST", S + "/execute/sync", { script: "return " + script, args: [] });
const photo = async (n) => writeFileSync(`ios/${nom}-${n}.png`, Buffer.from(await wd("GET", S + "/screenshot"), "base64"));
const memoire = () => {
  const l = execSync("ps -axo pid,rss,comm | grep WebContent | grep -v grep || true").toString().trim().split("\n").filter(Boolean).map((x) => x.trim().split(/\s+/));
  return l.map(([pid, rss]) => {
    let f = "";
    try { f = /Footprint: ([\d.]+ \w+)/i.exec(execSync(`footprint ${pid} 2>/dev/null`).toString())?.[1] ?? ""; } catch { /* outil absent */ }
    return `${pid}:${Math.round(rss / 1024)}Mo/${f}`;
  }).join(" ");
};
// Les gestes WebDriver bloquent sur les machines Intel de GitHub (aucune reponse
// en 150 s) : on defile par petits pas dans la page, a la vitesse d'un pouce.
const glisse = (y1, y2, ms = 220) => wd("POST", S + "/execute/async", { script: `const fin=arguments[arguments.length-1],d=${(y1 - y2) * 2},n=Math.round(${ms * 2}/16);let i=0;const pas=()=>{scrollBy(0,d/n);++i<n?requestAnimationFrame(pas):fin(1)};pas()`, args: [] });
const etat = async (q) => console.log(nom, q, await js(`JSON.stringify({y:scrollY|0,H:document.documentElement.scrollHeight,n:document.querySelectorAll('*').length,img:[...document.images].filter(i=>i.naturalWidth).length+'/'+document.images.length,sous:document.getElementById('__next')?.style.position,p:location.pathname,fiche:!!document.querySelector('.as-fiche-sheet'),e:(window.__e||[]).splice(0,4),lt:window.__t?Math.round(performance.now()-__t):0})`), memoire());
let code = 0;
try {
  await wd("POST", S + "/url", { url: base + "/en" });
  await dors(6000);
  await js(`(window.__e=[],addEventListener('error',e=>__e.push(String(e.message)+' '+String(e.filename||'').slice(-50))),addEventListener('unhandledrejection',e=>__e.push('rej '+String(e.reason).slice(0,140))),1)`);
  // La fenetre des nouveautes arrive quand elle veut : on la ferme des qu'elle est la.
  await js(`(setInterval(()=>document.querySelector('.as-sheet-root[data-open] .as-sheet-footer button')?.click(),500),1)`);
  await dors(3000);
  await etat("accueil");
  await photo("0-accueil");
  // Par l'accueil si une carte est la, sinon l'adresse directe.
  const clic = await js(`(()=>{const a=[...document.querySelectorAll('a[href*="/anime/"]')].find(a=>/\\/anime\\/\\d+/.test(a.href)&&a.querySelector('img'));a?.click();return a?.href||null})()`);
  console.log("carte", clic);
  if (!clic) await wd("POST", S + "/url", { url: base + chemin });
  await dors(7000);
  await etat("fiche");
  await photo("1-fiche");
  for (let i = 1; i <= 10; i++) {
    const t0 = Date.now();
    await glisse(600, 220);
    await dors(900);
    await etat(`g${i} ${Date.now() - t0}ms`);
    if (i % 2 === 0) await photo(`2-g${String(i).padStart(2, "0")}`);
  }
  for (let i = 1; i <= 6; i++) { await glisse(250, 640, 160); await dors(700); await etat("haut" + i); }
  await photo("3-remonte");
} catch (e) {
  code = 1;
  console.log(nom, "!!! ECHEC", String(e).slice(0, 400), memoire());
  await photo("9-echec").catch(() => {});
}
await wd("DELETE", S).catch(() => {});
pilote.kill();
process.exit(code);
