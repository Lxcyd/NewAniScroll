// Usage : node tools/browser-check/parcours-appels.mjs https://dev.aniscroll.com [connecte]
// COMBIEN DE FONCTIONS UN VISITEUR DECLENCHE (19/12/2026). Parcours fixe, en un seul
// onglet et sans rechargement : accueil, fiche, lecture, accueil… x3. Liste chaque
// route /api demandee : total, et combien ont traverse Cloudflare (≈ une fonction).
// `connecte` : session et synchro simulees DANS ce navigateur (rien n'est ecrit) ;
// dit combien d'envois account/sync sont identiques au precedent.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, mode] = process.argv.slice(2);
const TITRES = [154587, 16498, 101922];
const PORT = 9371, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1600,900"], { stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, docs = 0; const wait = new Map(), reqs = new Map(), envois = [], errs = [];
const cdp = (method, params = {}) => new Promise((res) => { const k = ++n; wait.set(k, res); ws.send(JSON.stringify({ id: k, method, params })); });
const SESSION = { user: { uid: "test", name: "parcours", username: "parcours", role: "user" }, expires: "2099-01-01T00:00:00Z" };
ws.onmessage = (m) => {
  const d = JSON.parse(m.data), p = d.params;
  if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); }
  else if (d.method === "Network.requestWillBeSent") { if (p.type === "Document" && !p.redirectResponse) docs++; reqs.set(p.requestId, { url: p.request.url, m: p.request.method }); }
  else if (d.method === "Network.responseReceived") { const r = reqs.get(p.requestId); if (r) { const h = Object.fromEntries(Object.entries(p.response.headers).map(([k, v]) => [k.toLowerCase(), v])); r.cf = h["cf-cache-status"] || ""; r.local = p.response.fromDiskCache || p.response.fromServiceWorker; } }
  else if (d.method === "Runtime.exceptionThrown") errs.push(p.exceptionDetails?.exception?.description?.slice(0, 200));
  else if (d.method === "Fetch.requestPaused") {
    let corps = SESSION;
    if (/account\/sync/.test(p.request.url)) {
      corps = { data: [] };
      if (p.request.method === "POST") {
        const e = JSON.parse(p.request.postData || "{}").entries || {};
        envois.push(e); corps = { revs: Object.fromEntries(Object.keys(e).map((k) => [k, envois.length])) };
      }
    } else if (!/auth\/session/.test(p.request.url)) corps = {};
    cdp("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(corps)).toString("base64") });
  }
};
const ev = async (e) => (await cdp("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
const va = (u) => ev(`window.next.router.push(${JSON.stringify(u)}).then(()=>1)`);
for (const c of ["Network.enable", "Runtime.enable", "Page.enable"]) await cdp(c);
if (mode) await cdp("Fetch.enable", { patterns: ["*/api/auth/session*", "*/api/v2/account/*", "*/api/user/*"].map((urlPattern) => ({ urlPattern })) });
await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });
await cdp("Page.navigate", { url: site + "/robots.txt" }); await dors(1500);
await ev(`localStorage.setItem("artplayer_settings", ${JSON.stringify(JSON.stringify({ x: { aniId: 21, episode: 3, watchId: "megaplay-21-3", provider: "watch", aniTitle: "TEMOIN PARCOURS", title: "E3", createdAt: new Date().toISOString() } }))})`);
await cdp("Page.navigate", { url: site + "/fr" }); await dors(9000);
const temoin = await ev(`document.body.innerText.includes("TEMOIN PARCOURS")`);
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /Compris/.test(b.innerText))?.click()`);
for (const id of TITRES) {
  await va(`/en/anime/${id}`); await dors(6000);
  await va(`/en/anime/watch/${id}/watch?id=megaplay-${id}-1&num=1`); await dors(12000);
  await va("/en"); await dors(5000);
}
const t = {};
for (const r of reqs.values()) {
  if (!r.url.startsWith(site)) continue;
  const c = new URL(r.url).pathname; if (!/^\/(api|_next\/data)\//.test(c)) continue;
  const k = r.m + " " + c.replace(/^\/_next\/data\/.*/, "/_next/data").replace(/\/\d+(?=\/|$)/g, "/#");
  (t[k] ??= { n: 0, f: 0, l: 0 }).n++; if (r.local) t[k].l++; else if (!/HIT|STALE|UPDATING|REVALIDATED/.test(r.cf || "")) t[k].f++;
}
let N = 0, F = 0;
for (const [k, v] of Object.entries(t).sort((a, b) => b[1].n - a[1].n)) { N += v.n; F += v.f; console.log(String(v.n).padStart(4), "dont fonctions", String(v.f).padStart(3), "navigateur", String(v.l).padStart(3), k); }
console.log(`TOTAL ${N} appels, ${F} fonctions | documents charges ${docs} | temoin de l'historique ${temoin}`);
if (mode) {
  const der = {}; let pareil = 0, tout = 0, entiers = 0;
  for (const e of envois) { let tous = true; for (const [k, v] of Object.entries(e)) { tout++; const j = JSON.stringify(v); if (der[k] === j) pareil++; else tous = false; der[k] = j; } if (tous) entiers++; }
  console.log(`account/sync : ${envois.length} envois, ${entiers} entierement identiques ; categories ${pareil}/${tout} identiques | ${envois.map((e) => Object.keys(e).join("+")).join(" , ")}`);
}
console.log("erreurs :", [...new Set(errs)].filter((e) => !/ServiceWorker/.test(e || "")).slice(0, 5));
chrome.kill(); process.exit(0);
