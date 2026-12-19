// Usage : node tools/browser-check/affiches-grises.mjs <site> <couverture.json> [photo.jpg]
// Les affiches grises de l'admin (19/12/2026) : un visiteur ne demande rien et ne voit
// rien ; un admin SIMULE (session et liste repondues ici, dans ce navigateur seul, rien
// n'est envoye au site) voit gris exactement les animes hors de `complets`.
//   couverture.json : npx tsx tools/sondes/couverture.mts --dry --json=couverture.json
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, fichier, photo] = process.argv.slice(2);
const PORT = 9367;
const data = readFileSync(fichier, "utf8"), complets = new Set(JSON.parse(data).complets);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--window-size=1600,900"], { stdio: "ignore" });
let v; for (let i = 0; i < 100 && !v; i++) v = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()).catch(() => dors(200));
const ws = new WebSocket(v.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); const recu = [];
const cdp = (method, params = {}, sessionId) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const b64 = (s) => Buffer.from(s).toString("base64");
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); }
  else if (d.method === "Network.requestWillBeSent") recu.push({ s: d.sessionId, url: d.params.request.url });
  else if (d.method === "Fetch.requestPaused") {
    const corps = /admin\/couverture/.test(d.params.request.url) ? data : JSON.stringify({ user: { name: "essai", role: "admin" }, expires: "2099-01-01T00:00:00.000Z" });
    cdp("Fetch.fulfillRequest", { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: b64(corps) }, d.sessionId);
  }
};
let rate = 0;
for (const admin of [false, true]) {
  const { browserContextId } = (await cdp("Target.createBrowserContext")).result;
  const { targetId } = (await cdp("Target.createTarget", { url: "about:blank", browserContextId })).result;
  const s = (await cdp("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  const ev = async (e) => (await cdp("Runtime.evaluate", { expression: e, returnByValue: true }, s)).result?.result?.value;
  await cdp("Network.enable", {}, s); await cdp("Page.enable", {}, s);
  await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" }, s);
  await cdp("Network.setBlockedURLs", { urls: ["*changelog-popup*"] }, s);
  if (admin) await cdp("Fetch.enable", { patterns: [{ urlPattern: "*/api/auth/session*" }, { urlPattern: "*/api/v2/admin/couverture*" }] }, s);
  await cdp("Page.navigate", { url: site + "/fr" }, s);
  const CARTES = `[...document.querySelectorAll('[data-anime-preview], a[href*="/anime/"]')].filter(e => e.querySelector('img')).map(e => { const id = e.getAttribute('data-anime-preview') || (e.getAttribute('href') || '').match(/^\\/(?:en|fr)\\/anime\\/(\\d+)/)?.[1]; return id && { id: +id, gris: /grayscale\\(1\\)/.test(getComputedStyle(e.querySelector('img')).filter), dit: e.getAttribute('data-lecteurs-manquent') }; }).filter(Boolean)`;
  // Admin : des qu'un attribut parait, puis le temps d'un passage de l'observateur. Visiteur : 8 s pour laisser une requete fautive partir.
  for (let t = Date.now(); Date.now() - t < (admin ? 30000 : 8000); await dors(200)) if (admin && (await ev(`!!document.querySelector('[data-lecteurs-manquent]')`))) break;
  if (admin) await dors(1500);
  const c = (await ev(CARTES)) || [];
  const demandes = recu.filter((r) => r.s === s && /admin\/couverture/.test(r.url)).length;
  // Une affiche dont un parent est gris l'est aussi : on juge sur l'image, par id.
  const faux = admin ? c.filter((x) => !!x.dit !== !complets.has(x.id) || (x.dit && !x.gris)) : c.filter((x) => x.dit || x.gris);
  const ok = c.length > 10 && !faux.length && demandes === (admin ? 1 : 0);
  if (!ok) rate++;
  console.log(ok ? "OK  " : "RATE", admin ? "admin   " : "visiteur", `${c.length} cartes, ${c.filter((x) => x.gris).length} grises, ${demandes} requete(s)`, faux.slice(0, 4));
  if (admin) { console.log("  ex :", [...new Set(c.filter((x) => x.dit).map((x) => `${x.id} ${x.dit}`))].slice(0, 4)); if (photo) { await ev("window.scrollTo(0, 900)"); await dors(1200); writeFileSync(photo, Buffer.from((await cdp("Page.captureScreenshot", { format: "jpeg", quality: 60 }, s)).result.data, "base64")); } }
  await cdp("Target.disposeBrowserContext", { browserContextId });
}
ws.close(); chrome.kill(); process.exitCode = rate ? 1 : 0;
