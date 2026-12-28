/* La premiere image, chemin par chemin (12/12/2026). Combien de temps reste-t-on
 * sans image quand on arrive sur un episode autrement que par « Regarder » ?
 *
 *   SEED_LS='{"cle":"valeur"}' node tools/browser-check/chemins-image.mjs <url de lecture> <autre episode>
 *
 * Chemins : lien direct, rechargement, liste (survol 400 ms) vers l'autre
 * episode, retour par la liste, retour a la fiche puis « Regarder ».
 * DELAI=<ms> : la fiche seulement, clic sur « Regarder » apres ce delai, puis
 * les requetes video faites APRES le clic et l'etat du lecteur a la fin.
 *
 * Un passage = ~45 s et une poignee de requetes : ne pas boucler. */
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [url, autre] = process.argv.slice(2);
const U = new URL(url);
const anime = U.pathname.match(/watch\/(\d+)/)[1];
const ep = U.searchParams.get("num");
const PORT = 9381;
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`,
  "--no-first-run", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1600,900",
  "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu",
], { stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const w = new Map();
const reqs = [];
ws.onmessage = (m) => {
  const x = JSON.parse(m.data);
  if (x.id) w.get(x.id)?.(x);
  if (x.method === "Network.requestWillBeSent") reqs.push(x.params.request.url);
};
const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; w.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => (await cdp("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
await cdp("Page.enable");
await cdp("Network.enable");
await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });
// Ce que l'oeil voit dans le cadre du lecteur, a chaque image d'ecran.
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{window.__e=[];window.__t0=0;let d="";const l=()=>{
const im=document.querySelector('.as-premiere:not(.as-premiere-off) canvas,[data-image-depart] canvas');const p=document.querySelector('[data-media-player]');const v=p&&p.querySelector('video');
const c=p&&p.querySelector('.as-cover');const op=c?+getComputedStyle(c).opacity:0;const po=p&&p.querySelector('.as-poster:not(.as-poster-off)');
let s=im?'IMAGE':v&&v.readyState>=2&&!v.seeking&&op<.5?'VIDEO':po&&op>.5?'vignette':'noir';
if(/\\/watch\\//.test(location.pathname)&&s!==d){d=s;__e.push([Math.round(performance.now()-__t0),s,v?+v.currentTime.toFixed(1):null])}requestAnimationFrame(l)};requestAnimationFrame(l);window.__zero=()=>{__e=[];d="";__t0=performance.now()}})()` });
await cdp("Page.navigate", { url: U.origin + "/robots.txt" });
await dors(1500);
const seed = JSON.parse(process.env.SEED_LS || "{}");
for (const [k, v] of Object.entries(seed)) await ev(`localStorage.setItem(${JSON.stringify(k)},${JSON.stringify(v)})`);
await cdp("Page.bringToFront");
await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
const souris = (type, x, y) => cdp("Input.dispatchMouseEvent", { type, x, y, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) });
const clic = async (sel, survol) => {
  const b = await ev(`(async()=>{const a=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(x=>x.getBoundingClientRect().width>0)[0];if(!a)return null;a.scrollIntoView({block:'nearest',behavior:'instant'});await new Promise(r=>setTimeout(r,900));const r=a.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  if (!b) return false;
  await souris("mouseMoved", b.x, b.y);
  await dors(survol);
  await ev("__zero()");
  await souris("mousePressed", b.x, b.y);
  await souris("mouseReleased", b.x, b.y);
  return true;
};
const bilan = async (nom, attente = 5000) => {
  await dors(attente);
  const e = (await ev("__e")) || [];
  const i = e.find((x) => /IMAGE|VIDEO|vignette/.test(x[1]));
  nom += ` [${await ev("new URLSearchParams(location.search).get('id')")}]`;
  console.log(nom.padEnd(34), i ? `${String(i[0]).padStart(5)} ms  ${i[1]}` : "   JAMAIS", "  ", e.map((x) => x.join(" ")).join(" | "));
};
const compris = () => ev(`[...document.querySelectorAll('[role=dialog] button')].find(b=>/Compris/.test(b.innerText))?.click()`);
if (process.env.DELAI) {
  await cdp("Page.navigate", { url: `${U.origin}/fr` });
  await dors(4000);
  await compris();
  await dors(400);
  await cdp("Page.navigate", { url: `${U.origin}/fr/anime/${anime}` });
  await dors(+process.env.DELAI);
  const t = await ev("Math.round(performance.now())");
  const b = await ev(`(()=>{const a=[...document.querySelectorAll('a[href*="/anime/watch/${anime}"]')].find(x=>x.getBoundingClientRect().width>0);if(!a)return null;const r=a.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  if (b) {
    await souris("mouseMoved", b.x, b.y);
    await dors(200);
    await ev(`__zero();__j=[];addEventListener("playing",e=>e.target.tagName==="VIDEO"&&__j.push(Math.round(performance.now()-__t0)),true)`);
    reqs.length = 0;
    await souris("mousePressed", b.x, b.y);
    await souris("mouseReleased", b.x, b.y);
    await bilan(`fiche, clic a ${t + 200} ms`, 6000);
    const v = reqs.filter((u) => /\.m3u8|\.ts(\?|$)|\.key/.test(u)).map((u) => u.split("?")[0].split("/").slice(-3).join("/"));
    console.log("  playing a", JSON.stringify(await ev("__j")), "| requetes video apres le clic :", v.length, v.slice(0, 12).join(" "));
    console.log("  fin :", await ev(`(()=>{const p=document.querySelector('[data-media-player]'),v=p?.querySelector('video');return JSON.stringify({rs:v?.readyState,ct:v?.currentTime,pause:v?.paused,muet:v?.muted,vol:v?.volume,dur:v?.duration,nb:p?.querySelectorAll('video').length,attrs:p?.getAttributeNames().filter(a=>/can-|started|playing|paused|buffering|stream/.test(a)),temps:p?.querySelector('.vds-time')?.innerText})})()`));
    if (process.env.PNG) (await import("node:fs")).writeFileSync(process.env.PNG, Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
  } else console.log("pas de bouton a", t);
  chrome.kill();
  process.exit(0);
}
await cdp("Page.navigate", { url });
await dors(1500);
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b=>/Compris/.test(b.innerText))?.click()`);
await bilan("lien direct", 7000);
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b=>/Compris/.test(b.innerText))?.click()`);
await cdp("Page.reload");
await bilan("rechargement", 8000);
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b=>/Compris/.test(b.innerText))?.click()`);
await dors(800);
const lien = (e) => `a[href*="/watch/${anime}"][href*="num=${e}"]`;
for (const [nom, e, s] of [["liste, autre episode", autre, 400], ["liste, retour", ep, 400], ["liste, autre, survol 1,5 s", autre, 1500], ["liste, retour, survol 1,5 s", ep, 1500]]) {
  if (await clic(lien(e), s)) await bilan(nom, 9000);
  else console.log(nom, "pas de lien");
}
if (await clic(`a[href*="/anime/${anime}"]:not([href*="/watch/"])`, 300)) {
  await dors(3000);
  if (await clic(`a[href*="/anime/watch/${anime}"]`, 300)) await bilan("fiche 3 s, « Regarder »", 5000);
  else console.log("fiche : pas de bouton", await ev("location.href"));
} else console.log("pas de lien vers la fiche");
chrome.kill();
process.exit(0);
