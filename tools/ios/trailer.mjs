/**
 * La bande-annonce de la fiche dans le vrai Safari d'iOS : l'appui la joue-t-il,
 * et avec le son ? Lance par ios-essai.yml, apres fiche.mjs.
 *   node tools/ios/trailer.mjs <base> [chemin]
 */
import { execSync, spawn } from "node:child_process";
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
/* Memoire : la page (WebContent) et le dessin (WebKit.GPU). Le simulateur n'a pas la
   limite d'un vrai iPhone : seule la COMPARAISON entre variantes compte. */
const memoire = () => {
  const o = {};
  for (const l of execSync("ps -axo pid,comm | grep -E 'WebKit.(WebContent|GPU)' | grep -v grep || true").toString().trim().split("\n").filter(Boolean)) {
    const [pid, comm] = l.trim().split(/\s+/);
    let f = "";
    try { f = /Footprint: ([\d.]+) (\w+)/i.exec(execSync(`footprint ${pid} 2>/dev/null`).toString()); } catch { /* outil absent */ }
    if (f) { const mo = Math.round(+f[1] * (f[2] === "GB" ? 1024 : f[2] === "KB" ? 1 / 1024 : 1)); if (mo > 20) o[/GPU/.test(comm) ? "gpu" : "page"] = Math.max(mo, o[/GPU/.test(comm) ? "gpu" : "page"] ?? 0); }
  }
  return o;
};
const css = (k) => `(()=>{const s=document.createElement('style');s.textContent='.as-trailer-player:not(.as-trailer-direct) iframe.vds-youtube{width:${k * 100}%!important;height:calc(${k * 100}% + 180px)!important;top:${-90 / k}px!important;transform:scale(${1 / k})!important}';document.head.append(s);return 1})()`;
/** Un lancement : la page doit etre encore la 12 s plus tard, et la video avancer. */
const lancement = async (nom, { avant = "1", sobre = false } = {}) => {
  await ouvre(9000);
  await js(`(localStorage.${sobre ? "setItem('as-trailer-sobre5',JSON.stringify({bas:5,quand:Date.now()}))" : "removeItem('as-trailer-sobre5')"},1)`);
  if (sobre) await ouvre(9000);
  await js(avant);
  await js("(window.__vivante=1)");
  const m0 = memoire();
  await js("(document.querySelector('.as-trailer-cover').click(),1)");
  let pic = { page: 0, gpu: 0 };
  for (let i = 0; i < 6; i++) { await dors(2000); const m = memoire(); pic = { page: Math.max(pic.page, m.page ?? 0), gpu: Math.max(pic.gpu, m.gpu ?? 0) }; }
  const vivante = await js("window.__vivante===1").catch(() => false);
  console.log("LANCEMENT", nom, JSON.stringify({ avant: m0, pic, vivante }), await js(ETAT).catch(String), await js(LUMIERES).catch(String));
  await photo("lancement-" + nom);
  if (!vivante) throw new Error("la page s'est fermee : " + nom);
};
let code = 0;
try {
  for (let i = 1; i <= 5; i++) await lancement("final" + i);
  await lancement("sobre", { sobre: true });
  // L'ancien reglage, pour comparer : il peut fermer la page, ce n'est pas un echec.
  await lancement("x10", { avant: css(10) }).catch((e) => console.log("x10 :", String(e).slice(0, 200)));
  await lancement("x3", { avant: css(3) }).catch((e) => console.log("x3 :", String(e).slice(0, 200)));
  // Un vrai appui : le doigt tombe dans l'iframe.
  await js("(localStorage.removeItem('as-trailer-sobre5'),1)");
  await ouvre(12000);
  await essai("direct", doigt).catch((e) => console.log("doigt :", String(e).slice(0, 200)));
} catch (e) { code = 1; console.log("!!! ECHEC", String(e).slice(0, 400)); await photo("echec").catch(() => {}); }
await wd("DELETE", S).catch(() => {});
pilote.kill();
process.exit(code);
