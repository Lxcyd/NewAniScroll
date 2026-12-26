/**
 * L'apercu a l'appui long dans le vrai Safari d'iOS : memoire, page vivante, et si Safari accorde
 * le son. Lance par ios-essai.yml.   node tools/ios/apercu.mjs <base> <nom>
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
const doigt = (x, y, ms) => wd("POST", S + "/actions", { actions: [{ type: "pointer", id: "doigt", parameters: { pointerType: "touch" }, actions: [{ type: "pointerMove", duration: 0, x: Math.round(x), y: Math.round(y), origin: "viewport" }, { type: "pointerDown", button: 0 }, { type: "pause", duration: ms }, { type: "pointerUp", button: 0 }] }] });
/* Le simulateur n'a pas la limite d'un iPhone : seule la comparaison compte. Memoire de toute la
   machine aussi : le dessin de Safari ne se voit pas dans les processus. */
const libre = () => { const v = execSync("vm_stat").toString(); const n = (k) => +(new RegExp(k + ":\\s+(\\d+)").exec(v)?.[1] ?? 0); return Math.round(((n("Pages active") + n("Pages wired down") + n("Pages occupied by compressor")) * 4096) / 1e6); };
const ETAT = "JSON.stringify((e=>({video:e&&{...e.dataset},iframes:[...document.querySelectorAll('iframe')].map(f=>f.offsetWidth+'x'+f.offsetHeight),temoin:document.querySelector('.as-apercu-temoin')?.textContent,sons:window.__msg}))(document.querySelector('.as-apercu-video')))";
let code = 0;
try {
  for (let i = 1; i <= 4; i++) {
    await wd("POST", S + "/url", { url: base + "/en/anime/154587" });
    let vu = false;
    for (let n = 0; n < 20 && !vu; n++) { await dors(1500); vu = await js("!!document.querySelector('.as-fade-x a[data-anime-preview]')").catch(() => false); }
    if (vu) break;
    if (i === 4) throw new Error("pas de recommandations");
  }
  await dors(8000);
  await js("(document.querySelector('.as-sheet-root[data-open] .as-sheet-footer button')?.click(),window.__vivante=1,window.__msg=[],addEventListener('message',e=>{try{const d=JSON.parse(e.data);const p=d.event==='onStateChange'?d.info:d.info?.playerState;const m=d.info?.muted;if(p!==undefined||m!==undefined)window.__msg.push([Math.round(performance.now()),p,m,d.info?.currentTime])}catch{}window.__msg=window.__msg.slice(-14)}),1)");
  // Deux vrais appuis sur un onglet.
  for (let i = 0; i < 2; i++) {
    const o = JSON.parse(await js("(()=>{const e=document.querySelector('.as-fiche-tabs [role=tab]');e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()"));
    await doigt(o[0], o[1], 60); await dors(2500);
    console.log(nom, "appui", i + 1, await js(ETAT));
  }
  for (let i = 0; i < 3; i++) {
    const c = JSON.parse(await js(`(()=>{const l=[...document.querySelectorAll('.as-fade-x a[data-anime-preview]')];l[0].scrollIntoView({block:'center',behavior:'instant'});const v=l.filter(a=>{const r=a.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth});const r=v[${i}%v.length].getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+50])})()`));
    await dors(1000);
    const m0 = libre();
    await doigt(c[0], c[1], 700);
    let pic = 0;
    for (let k = 0; k < 6; k++) { await dors(1700); pic = Math.max(pic, libre()); if (k === 2 || k === 5) console.log(nom, "apercu", i + 1, await js(ETAT)); }
    const vivante = await js("window.__vivante===1").catch(() => false);
    console.log("MEMOIRE", nom, i + 1, JSON.stringify({ avant: m0, pic, plus: pic - m0, vivante }));
    await photo(i + 1);
    await js("(document.querySelector('.as-sheet-root[data-open] .as-sheet-veil')?.click(),1)"); await dors(2500);
  }
} catch (e) { code = 1; console.log("!!! ECHEC", String(e).slice(0, 400)); await photo("echec").catch(() => {}); }
await wd("DELETE", S).catch(() => {});
pilote.kill();
process.exit(code);
