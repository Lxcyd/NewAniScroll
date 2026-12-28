// Usage : node tools/browser-check/retour-fiche.mjs https://dev.aniscroll.com/fr/anime/<id> <dossier vide>
// Fiche -> « Regarder » -> 5 s de lecture -> bouton retour du lecteur. Filme l'ecran
// du clic retour a +2,5 s (<dossier>/<ms>.jpg) et note, a chaque changement, l'etat
// des images de la fiche (affiche, banniere) : presentes, chargees, visibles.
// Une seule visite : espacer les executions (limiteur par IP).
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, out] = process.argv.slice(2);
if (!url || !out) { console.error("usage : retour-fiche.mjs <url fiche> <dossier>"); process.exit(1); }
mkdirSync(out, { recursive: true });
const PORT = 9363;
const ANI = (url.match(/anime\/(\d+)/) || [])[1];
const chrome = spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`,
  "--no-first-run", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1600,900",
], { stdio: "ignore" });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); const cadres = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && wait.has(msg.id)) { wait.get(msg.id)(msg); wait.delete(msg.id); }
  else if (msg.method === "Page.screencastFrame") {
    cadres.push({ t: Date.now(), data: msg.params.data });
    ws.send(JSON.stringify({ id: ++n, method: "Page.screencastFrameAck", params: { sessionId: msg.params.sessionId } }));
  }
};
const cdp = (method, params = {}) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const clic = async (b) => {
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: b.x, y: b.y });
  await dors(300);
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: b.x, y: b.y, button: "left", clickCount: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: b.x, y: b.y, button: "left", clickCount: 1 });
};
await cdp("Runtime.enable");
await cdp("Page.enable");
await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });
// Journal dans la page, image par image (rAF local, aucune requete).
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
  window.__j = []; let avant = '';
  const etat = () => {
    const ims = [...document.querySelectorAll('img')].filter((i) => { const r = i.getBoundingClientRect(); return r.width >= 200 && r.height >= 150 && r.bottom > 0 && r.top < innerHeight; });
    const s = ims.map((i) => { let o = 1, e = i, qui = ''; while (e && e.nodeType === 1) { const x = +getComputedStyle(e).opacity; if (x < 0.999) qui += ' <' + e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' ' + x.toFixed(2) + (e.getAnimations().length ? ' anim' : '') + '>'; o *= x; e = e.parentElement; } return (i.src.split('/').pop() || '').slice(0, 24) + (i.complete && i.naturalWidth ? ' ok' : ' VIDE') + ' op' + (o < 0.999 ? o.toFixed(1) + qui : '1'); }).join(' | ');
    return location.pathname.slice(0, 40) + ' :: ' + (s || 'aucune grande image') + (document.querySelector('.as-route-skeleton') ? ' [squelette]' : '') + (document.documentElement.classList.contains('as-vt-commit') ? ' [fondu]' : '');
  };
  const f = () => { try { const x = etat(); if (x !== avant) { window.__j.push(Math.round(performance.now()) + ' ' + x); avant = x; } } catch {} requestAnimationFrame(f); };
  requestAnimationFrame(f);
})()` });
await cdp("Page.navigate", { url });
await dors(4000);
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /Compris/.test(b.innerText))?.click()`);
await dors(4000);
const LIEN = `(() => { const a = [...document.querySelectorAll('a[href*="/anime/watch/${ANI}/"]')].filter(x => x.getBoundingClientRect().width > 0)[0]; if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`;
const lien = await ev(LIEN);
if (!lien) { console.log("pas de bouton Regarder"); chrome.kill(); process.exit(1); }
await clic(lien);
await dors(5000);
// La fenetre « Ordre de preference des lecteurs » d'une premiere visite.
await ev(`[...document.querySelectorAll('button')].find(b => /Valider mes pr|Save my pref/.test(b.innerText))?.click()`);
await dors(2000);
const RET = `(() => { const b = document.querySelector('button[title]:has(svg path[d^="M3.55,12"])'); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`;
const ret = await ev(RET);
if (!ret) { console.log("pas de bouton retour"); chrome.kill(); process.exit(1); }
await dors(300);
await cdp("Page.startScreencast", { format: "jpeg", quality: 60, maxWidth: 800, maxHeight: 450 });
await dors(300);
const tMs = await ev("performance.now()");
const t0 = Date.now();
await clic(ret);
await dors(2500);
await cdp("Page.stopScreencast");
for (const c of cadres) writeFileSync(join(out, String(Math.max(0, c.t - t0)).padStart(5, "0") + ".jpg"), Buffer.from(c.data, "base64"));
const j = await ev("window.__j");
const lignes = (j || []).map((l) => "+" + Math.round(+l.split(" ")[0] - tMs) + " " + l.split(" ").slice(1).join(" "));
writeFileSync(join(out, "journal.txt"), lignes.join("\n"));
console.log("JOURNAL (ms depuis le clic retour) dans journal.txt :", lignes.length, "lignes");
for (const l of [] || []) { const t = +l.split(" ")[0]; console.log("  +" + Math.round(t - tMs) + " " + l.split(" ").slice(1).join(" ")); }
console.log("images d'ecran :", cadres.length, "dans", out);
chrome.kill();
process.exit(0);
