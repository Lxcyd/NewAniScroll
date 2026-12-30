// Usage : node tools/browser-check/survol-defilement.mjs https://dev.aniscroll.com
// L'APERCU NE S'OUVRE QUE SI LA MAIN BOUGE LA SOURIS (30/12/2026). Vrais
// evenements souris et molette sur l'accueil, une seule page chargee.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [site] = process.argv.slice(2);
const PORT = 9367;
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--window-size=1600,900", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"], { stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
process.on("exit", () => chrome.kill());
let n = 0; const wait = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } };
const cdp = (method, params = {}) => new Promise((res) => { const k = ++n; wait.set(k, res); ws.send(JSON.stringify({ id: k, method, params })); });
const ev = async (e) => (await cdp("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
let pos = { x: 5, y: 5 };
const souris = async (x, y) => {
  const d = pos;
  for (let i = 1; i <= 6; i++) { await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: d.x + ((x - d.x) * i) / 6, y: d.y + ((y - d.y) * i) / 6 }); await dors(16); }
  pos = { x, y };
};
const molette = async (dx, dy, fois) => { for (let i = 0; i < fois; i++) { await cdp("Input.dispatchMouseEvent", { type: "mouseWheel", ...pos, deltaX: dx, deltaY: dy }); await dors(40); } };
// Pas [data-preview-popup] : le lecteur cache le porte aussi, en permanence.
const ouverte = () => ev(`!!document.querySelector(".as-preview-root")`);
const dessous = () => ev(`document.elementFromPoint(${pos.x}, ${pos.y})?.closest("[data-anime-preview]")?.getAttribute("data-anime-preview") ?? null`);
/** Les affiches entierement a l'ecran, hors de toute superposition. */
const affiches = () => ev(`[...document.querySelectorAll("[data-anime-preview]")].map((a) => { const r = a.getBoundingClientRect(); return { id: a.getAttribute("data-anime-preview"), x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, ok: a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }; }).filter((a) => a.ok && a.w > 90 && a.h > 120 && a.x > 150 && a.x < innerWidth - 150 && a.y > 150 && a.y < innerHeight - 150)`);
let rate = 0;
const dit = (nom, vu, voulu, sous) => {
  const nul = sous === null;
  if (nul || vu !== voulu) rate++;
  console.log(`${nul ? "NUL (pas d'affiche sous le curseur)" : vu === voulu ? "ok " : "RATE"} ${nom} : carte ${vu ? "ouverte" : "absente"}`);
};

for (const c of ["Runtime.enable", "Page.enable"]) await cdp(c);
const { userAgent } = (await cdp("Browser.getVersion")).result;
await cdp("Network.setUserAgentOverride", { userAgent: userAgent.replace("HeadlessChrome", "Chrome") });
await cdp("Page.navigate", { url: site + "/fr" });
for (let i = 0; i < 60 && !(await ev(`document.querySelectorAll("[data-anime-preview]").length > 10`)); i++) await dors(250);
await dors(3000);
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /Compris|Got it/.test(b.innerText))?.click()`);
await dors(1000);

// 1. Molette verticale : on defile curseur immobile jusqu'a tomber sur une affiche.
await souris(700, 450);
let sous = null;
for (let i = 0; i < 25 && !(sous && i > 3); i++) { await molette(0, 120, 1); await dors(450); sous = await dessous(); }
await dors(1500);
dit("arret apres molette verticale", await ouverte(), false, await dessous());

// 2. Tremblement de 2 px, puis vrai mouvement sur la meme affiche.
await souris(pos.x + 2, pos.y); await dors(1500);
dit("tremblement de 2 px", await ouverte(), false, await dessous());
sous = await dessous();
await souris(pos.x + 14, pos.y + 6); await dors(1200);
dit("vrai mouvement puis arret", await ouverte(), true, sous);

// 3. Defilement horizontal dans un carrousel.
await souris(5, 5); await dors(700);
let a = (await affiches())[0];
if (!a) { console.log("aucune affiche a l'ecran : page de controle ?"); process.exit(2); }
await souris(a.x, a.y);
const avant = await dessous();
await molette(120, 0, 5); await dors(500);
// Arret entre deux affiches : petits crans jusqu'a en avoir une dessous.
for (let i = 0; i < 8 && !(await dessous()); i++) { await molette(30, 0, 1); await dors(350); }
await dors(1500);
const apres = await dessous();
console.log(`   carrousel : ${avant} -> ${apres}`);
dit("arret apres defilement horizontal", await ouverte(), false, avant === apres ? null : apres);

// 4. Pose sur une affiche, puis molette avant la fin du delai.
await souris(5, 5); await dors(700);
a = (await affiches())[0];
await souris(a.x, a.y); await dors(100); await molette(0, 20, 1); await dors(1500);
dit("molette pendant l'attente", await ouverte(), false, await dessous());

// 5. A la main, sans defiler : d'une affiche a une autre.
await souris(5, 5); await dors(700);
const l = await affiches(); a = l[0]; const b = l.find((c) => c.id !== a.id);
await souris(a.x, a.y); await dors(1200);
dit("premiere affiche a la main", await ouverte(), true);
await souris(5, 5); await dors(700);
dit("souris partie", await ouverte(), false);
await souris(b.x, b.y); await dors(1200);
dit("autre affiche a la main", await ouverte(), true);

console.log(rate ? `${rate} ecart(s)` : "tout est bon");
chrome.kill(); process.exit(rate ? 1 : 0);
