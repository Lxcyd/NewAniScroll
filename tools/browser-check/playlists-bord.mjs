// Usage : node tools/browser-check/playlists-bord.mjs <site> <largeur> <hauteur> <densite> [playlist] [dossier de captures]
// LA LIGNE SOUS L'IMAGE D'UNE PLAYLIST (30/12/2026, Luc) : l'ouverture et le retour figes a plusieurs instants ;
// au bas de l'image, aucune rangee de pixels ne doit etre plus claire que ses deux voisines (de 5 niveaux sur 255 : en dessous, rien ne se voit). Une visite : ne pas boucler.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
const [site, W = "1600", H = "900", D = "1", cle = "bleach", caps = ""] = process.argv.slice(2);
const port = 9500 + Math.floor(Math.random() * 400), dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio"], { stdio: "ignore" });
const fin = (code) => (chrome.kill(), process.exit(code));
process.on("uncaughtException", (e) => (console.log(e), fin(1)));
setTimeout(() => (console.log("trop long"), fin(1)), 60_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result ?? d); };
const cdp = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
// Le WAF Cloudflare defie « HeadlessChrome » (cf. hydration-check.mjs).
await cdp("Network.setUserAgentOverride", { userAgent: (await cdp("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome") });
await cdp("Page.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: +W, height: +H, deviceScaleFactor: +D, mobile: +W < 1024 });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}
window.__fige = (t) => { const l = document.getAnimations().filter((a) => a.effect?.target?.closest?.(".as-envol")); l.forEach((a) => { a.pause(); a.currentTime = t; }); return l.length; };` });
await cdp("Page.navigate", { url: site + "/en/playlists" });
for (let i = 0; i < 80 && !(await ev(`document.querySelectorAll("[data-playlist]").length > 3 && !!window.next?.router?.isReady`)); i++) await dors(300);
await dors(2500);
await ev(`[...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText))?.click()`); await dors(1000);
// Essai d'une correction avant de la pousser : un fichier de script joue dans la page.
if (process.env.ESSAI) await ev(readFileSync(process.env.ESSAI, "utf8"));
const tuile = `document.querySelector('[data-playlist="${cle}"]')`;
await ev(`${tuile}.closest("section").querySelector('h2 button[aria-expanded="false"]')?.click()`); await dors(300);
await ev(`${tuile}.scrollIntoView({ block: "center" }), next.router.prefetch(${tuile}.getAttribute("href")).then(() => 1)`); await dors(1200);
let fautes = 0;
const mesure = async (nom, sel) => {
  await dors(120);
  // Le site enleve un vol fige au bout de 12 s (`filet`, envol.ts) : la suite n'est plus mesurable.
  if (!(await ev(`!!document.querySelector("${sel}")`))) return console.log("saute", nom);
  const [x, l, bas] = await ev(`(() => { const r = document.querySelector("${sel}").getBoundingClientRect(); return [r.x, r.width, r.bottom] })()`);
  const png = Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64");
  if (caps) writeFileSync(join(caps, `bord-${W}-${nom}.png`), png);
  const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
  const [g, d] = [Math.max(0, Math.round((x + l * 0.2) * D)), Math.min(info.width, Math.round((x + l * 0.8) * D))];
  const rang = (y) => { let s = 0; for (let i = g; i < d; i++) s += data[(y * info.width + i) * info.channels]; return s / (d - g); };
  const y0 = Math.floor(bas * D), v = Array.from({ length: 9 }, (_, i) => Math.round(rang(y0 - 5 + i) * 10) / 10);
  const ligne = v.some((k, i) => i > 0 && i < 8 && k > v[i - 1] + 5 && k > v[i + 1] + 5);
  fautes += ligne; console.log(ligne ? "RATE" : "ok  ", nom.padEnd(11), (bas * D).toFixed(2), v.join(" "));
};
if (!(await ev(`(() => { ${tuile}.click(); return __fige(60) })()`))) throw new Error("rien ne vole");
await dors(1500);
for (const t of [60, 150, 250, 350, 400, 450, 500, 560]) { await ev(`__fige(${t})`); await mesure("aller-" + t, ".as-envol-cadre"); }
await ev(`document.getAnimations().forEach((a) => { try { a.finish() } catch {} })`); await dors(2200); await mesure("page", ".as-pl-tete");
await ev(`window.__pris = false; (function f() { if ((document.querySelector(".as-envol-cadre")?.getAnimations().length ?? 0) > 1) { __fige(0); window.__pris = true; } else requestAnimationFrame(f); })(); document.querySelector(".as-pl .as-fiche-chrome button").click()`);
for (let i = 0; i < 100 && !(await ev("window.__pris")); i++) await dors(50);
for (const t of [0, 30, 60, 90, 130, 200, 280, 380]) { await ev(`__fige(${t})`); await mesure("retour-" + t, ".as-envol-cadre"); }
fin(fautes ? 1 : 0);
