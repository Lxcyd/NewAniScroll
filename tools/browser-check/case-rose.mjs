// Usage : node tools/browser-check/case-rose.mjs <site> <largeur> <port cdp> [chemin] [dossier de captures]
// LA CASE ROSE GLISSE (components/shared/CaseRose.tsx) : pour chaque groupe de la page, on touche un autre choix et on
// suit la case image par image : elle part d'ou elle etait, avance sans saut, finit sur le bouton. Une visite : ne pas boucler.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9461", chemin = "/fr/playlist/action", caps = ""] = process.argv.slice(2);
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--lang=fr", ...(tel ? [] : ["--force-prefers-reduced-motion", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"])], { stdio: "ignore" });
const fin = (c) => { chrome.kill(); process.exit(c); };
setTimeout(() => (console.log("RATE trop long"), fin(1)), 60_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, rates = 0; const wait = new Map();
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d.result ?? d); };
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
await cdp("Runtime.enable"); await cdp("Page.enable");
await cdp("Network.setUserAgentOverride", { userAgent: (await cdp("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome"), acceptLanguage: "fr" });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:lang", "fr"); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}` });
await cdp("Page.navigate", { url: site + chemin });
for (let i = 0; i < 80 && !(await ev(`!!window.next?.router?.isReady && !!document.querySelector(".as-seg-rose")`)); i++) await dors(250);
await dors(2500);
// La fenetre des nouveautes rend la page inerte : on la ferme.
for (let i = 0; i < 6 && (await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText)); b?.click(); return !b })()`)); i++) await dors(300);
await dors(600);
const nb = await ev(`(window.__g = [...document.querySelectorAll(".as-seg-rose")].map((e) => e.parentElement.parentElement).filter((g) => g.getBoundingClientRect().width)).length`);
if (!nb) { rates++; console.log("RATE", W, chemin, "aucune case rose", await ev("document.title")); }
for (let g = 0; g < nb; g++) for (const quel of ["dernier", "premier"]) {
  const r = await ev(`(async () => { const g = __g[${g}]; g.scrollIntoView({ block: "center", behavior: "instant" }); await new Promise((r) => setTimeout(r, 300));
    const b = [...g.querySelectorAll(":scope > button")], c = b.${quel === "dernier" ? "at(-1)" : "at(0)"}; const ou = () => { const e = g.querySelector(".as-seg-rose")?.getBoundingClientRect(); return e ? [e.left, e.right].map(Math.round) : null; };
    if (c.disabled || c.closest("[inert]") || c.querySelector(".as-seg-rose")) return { deja: true };
    const avant = ou(), suite = []; c.click(); const t0 = performance.now();
    await new Promise((f) => { const x = () => { suite.push([Math.round(performance.now() - t0), ...(ou() ?? ["absente"])]); performance.now() - t0 < 900 ? requestAnimationFrame(x) : f(); }; requestAnimationFrame(x); });
    const k = c.getBoundingClientRect(); return { nom: c.innerText, avant, but: [k.left, k.right].map(Math.round), suite }; })()`);
  if (r?.deja) continue;
  if (!r?.suite) { rates++; console.log("RATE", W, chemin, r); continue; }
  const entre = r.suite.filter(([, a, b]) => a !== "absente" && (Math.abs(a - r.but[0]) > 3 || Math.abs(b - r.but[1]) > 3)).length;
  const d = r.suite.at(-1), ok = entre >= 5 && !r.suite.some((x) => x[1] === "absente") && Math.abs(d[1] - r.but[0]) <= 1 && Math.abs(d[2] - r.but[1]) <= 1;
  if (!ok) rates++;
  console.log(ok ? "ok  " : "RATE", W, chemin, r.nom, `: ${entre} images en chemin, de ${r.avant} a ${d.slice(1)} (but ${r.but})`, ok ? "" : JSON.stringify(r.suite.slice(0, 12)));
}
if (caps) { await ev(`__g[0]?.querySelector(":scope > button:last-child").click()`); await dors(70); const c = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 80 }); writeFileSync(join(caps, `case-${W}.jpg`), Buffer.from(c.data, "base64")); }
fin(rates ? 1 : 0);
