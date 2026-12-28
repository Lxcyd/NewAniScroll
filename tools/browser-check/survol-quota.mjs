// Usage : node tools/browser-check/survol-quota.mjs https://dev.aniscroll.com <idAnime> [epEnCours]
// QUOTAS DU SURVOL SANS CLIC (19/12/2026). Deux passes, compteurs releves :
//   1. accueil : la souris se pose 300 ms sur 30 affiches differentes ;
//   2. page de lecture : elle se pose 300 ms sur 10 episodes de la liste, puis s'en va.
// Dit combien de /source, de cartes et d'appels au Worker, et si quelque chose
// telecharge encore 1,5 s apres la sortie. SEED_LS comme clic-video.mjs.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [site, id, enCours = "3"] = process.argv.slice(2);
const PORT = 9363;
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1600,900"], { stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); const reqs = new Map(); const errs = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); }
  else if (d.method === "Network.requestWillBeSent") reqs.set(d.params.requestId, { t: Date.now(), url: d.params.request.url, o: 0 });
  else if (d.method === "Network.dataReceived") { const r = reqs.get(d.params.requestId); if (r) { r.o += d.params.dataLength; r.vu = Date.now(); } }
  else if (d.method === "Network.loadingFinished" || d.method === "Network.loadingFailed") { const r = reqs.get(d.params.requestId); if (r) r.fin = Date.now(); }
  else if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails?.exception?.description?.slice(0, 200));
};
const cdp = (method, params = {}) => new Promise((res) => { const k = ++n; wait.set(k, res); ws.send(JSON.stringify({ id: k, method, params })); });
const ev = async (e) => (await cdp("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
const souris = (x, y) => cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
for (const c of ["Network.enable", "Runtime.enable", "Page.enable"]) await cdp(c);
await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });
await cdp("Page.navigate", { url: site + "/robots.txt" });
await dors(1500);
for (const [k, v] of Object.entries({ lang_pref_order: ["vo", "vf", "multi"], ...JSON.parse(process.env.SEED_LS || "{}") }))
  await ev(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === "string" ? v : JSON.stringify(v))})`);

const video = (u) => /\.(ts|m4s|mp4)(\?|$)/i.test(u) && !/changelog|_next/.test(u);
const bilan = (nom, depuis, sortie) => {
  const l = [...reqs.values()].filter((r) => r.t >= depuis);
  const nb = (re) => l.filter((r) => re.test(r.url)).length;
  const apres = [...reqs.values()].filter((r) => video(r.url) && (r.vu || 0) > sortie + 1700);
  console.log(`${nom} : source ${nb(/\/api\/v2\/source/)} | cartes ${nb(/\/api\/v2\/availability/)} | fiches ${nb(/\/api\/v2\/fiche/)} | apercus ${nb(/\/api\/v2\/preview/)} | worker ${nb(/proxy\.aniscroll/)} (video ${nb(/proxy\.aniscroll\.com\/?\?url/)}) | video ${(l.filter((r) => video(r.url)).reduce((s, r) => s + r.o, 0) / 1e6).toFixed(1)} Mo | encore en vol 1,7 s apres : ${apres.length}${apres.length ? " " + apres.map((r) => r.url.slice(0, 90)).join(" ") : ""}`);
};
const ferme = () => ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /Compris/.test(b.innerText))?.click()`);

await cdp("Page.navigate", { url: site + "/fr" });
await dors(8000); await ferme(); await dors(1500);
let t = Date.now(); const vus = new Set();
for (let tour = 0; vus.size < 30 && tour < 14; tour++) {
  const l = await ev(`[...document.querySelectorAll('a[href*="/anime/"]')].map(a => { const r = a.getBoundingClientRect(); return { h: a.getAttribute('href'), x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, hh: r.height }; }).filter(a => a.w > 90 && a.hh > 120 && a.x > 20 && a.x < innerWidth - 20 && a.y > 80 && a.y < innerHeight - 20)`);
  for (const a of l || []) {
    if (vus.size >= 30 || vus.has(a.h)) continue;
    vus.add(a.h); await souris(a.x, a.y); await dors(300);
  }
  await souris(5, 5); await ev("window.scrollBy(0, 500)"); await dors(600);
}
let sortie = Date.now(); await souris(5, 5); await dors(5000);
bilan(`ACCUEIL, ${vus.size} affiches survolees 300 ms`, t, sortie);

await cdp("Page.navigate", { url: `${site}/fr/anime/watch/${id}/watch?id=megaplay-${id}-${enCours}&num=${enCours}` });
await dors(9000); await ferme();
// La lecture en cours en pause : seuls les telechargements du survol comptent.
await ev(`document.querySelector('[data-media-player] video')?.pause()`); await dors(15000);
t = Date.now(); let nb = 0;
const lignes = await ev(`(() => { const z = document.querySelector('[data-eplist]')?.getBoundingClientRect(); return [...document.querySelectorAll('[data-eplist] a[href*="num="]')].map(a => { const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, h: a.getAttribute('href') }; }).filter(a => z && a.y > z.top + 5 && a.y < Math.min(z.bottom, innerHeight) - 5); })()`);
const distincts = [...new Map((lignes || []).map((a) => [a.h, a])).values()].filter((a) => !new RegExp(`num=${enCours}(&|$)`).test(a.h)).slice(0, 10);
for (const a of distincts) { await souris(a.x, a.y); await dors(300); nb++; }
sortie = Date.now(); await souris(5, 5); await dors(6000);

bilan(`LISTE DU LECTEUR, ${nb} episodes survoles 300 ms`, t, sortie);
console.log("erreurs :", errs.filter((e) => !/ServiceWorker/.test(e || "")).slice(0, 4));
chrome.kill(); process.exit(0);
