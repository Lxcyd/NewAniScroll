/**
 * L'apercu a l'appui long dans le vrai Safari d'iOS : memoire du lecteur agrandi, page vivante.
 * Lance par ios-essai.yml, a comparer avec une ancienne version. La video n'y joue pas : rien sur
 * le son, ni sur un crash pendant la lecture.   node tools/ios/apercu.mjs <base> <nom>
 */
import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const [base, nom = "apres"] = process.argv.slice(2);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync("ios", { recursive: true });
const pilote = spawn("safaridriver", ["-p", "4723"], { stdio: "inherit" });
for (let i = 0; i < 60; i++) { await dors(1000); if (await fetch("http://127.0.0.1:4723/status").then((r) => r.ok, () => false)) break; }
const wd = async (m, u, b, delai = 90000) => {
  const r = await fetch("http://127.0.0.1:4723" + u, { method: m, headers: { connection: "close" }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(delai) });
  const j = await r.json();
  if (j.value?.error) throw new Error(j.value.error + " " + j.value.message);
  return j.value;
};
let s;
for (let i = 1; !s; i++) {
  try { s = await wd("POST", "/session", { capabilities: { alwaysMatch: { browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceType": "iPhone" } } }, 240000); }
  catch (e) { console.log("session, essai", i, String(e).slice(0, 160)); if (i === 4) throw e; await dors(30000); }
}
const S = "/session/" + s.sessionId;
const js = (script) => wd("POST", S + "/execute/sync", { script: "return " + script, args: [] });
const photo = async (n) => writeFileSync(`ios/apercu-${nom}-${n}.png`, Buffer.from(await wd("GET", S + "/screenshot"), "base64"));
/* La page (WebContent), son dessin (GPU), et toute la machine. Pas la limite d'un vrai iPhone :
   seule la comparaison compte. */
const memoire = () => {
  const o = { page: 0, gpu: 0 };
  for (const l of execSync("ps -axo pid,comm | grep -E 'WebKit.(WebContent|GPU)' | grep -v grep || true").toString().trim().split("\n").filter(Boolean)) {
    const [pid, comm] = l.trim().split(/\s+/);
    let f = null;
    try { f = /Footprint: ([\d.]+) (\w+)/i.exec(execSync(`footprint ${pid} 2>/dev/null`).toString()); } catch { /* processus parti */ }
    if (f) { const k = /GPU/.test(comm) ? "gpu" : "page"; o[k] = Math.max(o[k], Math.round(+f[1] * (f[2] === "GB" ? 1024 : f[2] === "KB" ? 1 / 1024 : 1))); }
  }
  const v = execSync("vm_stat").toString();
  const n = (k) => +(new RegExp(k + ":\\s+(\\d+)").exec(v)?.[1] ?? 0);
  o.machine = Math.round(((n("Pages active") + n("Pages wired down") + n("Pages occupied by compressor")) * 4096) / 1e6);
  return o;
};
/* Les nouveautes couvrent la page a la premiere visite. */
const NOUVEAUTES = `(()=>{const b=document.querySelector('.as-sheet-root[data-open] .as-sheet-footer button');b?.click();return !!b})()`;
const LIBRE = `(location.pathname.includes('154587')&&!document.querySelector('.as-sheet-root[data-open]')&&!!document.querySelector('.as-fade-x a[data-anime-preview]'))`;
/* L'appui long, sans WebDriver : ses coordonnees tombaient a cote (27/12/2026). */
const APPUI = (i) => `(()=>{const l=[...document.querySelectorAll('.as-fade-x a[data-anime-preview]')];const a=l[${i}%l.length];a.scrollIntoView({block:'center',inline:'center',behavior:'instant'});const r=a.getBoundingClientRect();const e=new Event('touchstart',{bubbles:true});Object.defineProperty(e,'touches',{value:[{clientX:r.x+r.width/2,clientY:r.y+50}]});a.dispatchEvent(e);return l.length})()`;
const OUVERT = `!!document.querySelector('.as-sheet-root[data-open] .as-apercu .as-apercu-corps a')`;
const ETAT = `JSON.stringify({etat:{...document.querySelector('.as-apercu-video')?.dataset},iframes:[...document.querySelectorAll('iframe')].map(f=>f.offsetWidth+'x'+f.offsetHeight),temoin:document.querySelector('.as-apercu-temoin')?.textContent})`;
const FERME = `(history.back(),1)`;
let code = 0;
const attends = async (q, ms) => { for (const fin = Date.now() + ms; Date.now() < fin; await dors(700)) if (await js(q).catch(() => false)) return true; return false; };
try {
  for (let i = 1; ; i++) {
    await wd("POST", S + "/url", { url: base + "/en/anime/154587" });
    for (let k = 0; k < 12; k++) { await dors(1500); if (await js(NOUVEAUTES).catch(() => false)) console.log("nouveautes fermees"); }
    if (await attends(LIBRE, 15000)) break;
    console.log("fiche pas prete, essai", i, await js("location.pathname").catch(String));
    if (i === 4) throw new Error("la fiche ne s'ouvre pas");
  }
  await js("(window.__vivante=1)");
  for (let i = 0; i < 4; i++) {
    const m0 = memoire();
    await js(APPUI(i));
    if (!(await attends(OUVERT, 12000))) throw new Error("l'apercu ne s'ouvre pas, " + (i + 1));
    const pic = { page: 0, gpu: 0, machine: 0 };
    for (let k = 0; k < 6; k++) { await dors(1500); const m = memoire(); for (const c in pic) pic[c] = Math.max(pic[c], m[c]); }
    const vivante = await js("window.__vivante===1").catch(() => false);
    console.log("MEMOIRE", nom, i + 1, JSON.stringify({ avant: m0, pic, vivante }), await js(ETAT).catch(String));
    await photo(i + 1);
    if (!vivante) throw new Error("la page s'est fermee");
    await js(FERME);
    if (!(await attends(LIBRE, 8000))) throw new Error("l'apercu ne se ferme pas");
    await dors(2000);
  }
} catch (e) { code = 1; console.log("!!! ECHEC", String(e).slice(0, 400)); await photo("echec").catch(() => {}); }
await wd("DELETE", S).catch(() => {});
pilote.kill();
process.exit(code);
