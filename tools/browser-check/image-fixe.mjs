// Usage : node tools/browser-check/image-fixe.mjs <site> <port cdp> [chemin...] ; ANCIEN=1 : l'ancienne methode, pour comparer
// L'IMAGE FIXE NE TREMBLE PAS (as-hero-fixe, globals.css) : un repere blanc sur l'image, la page defile a la
// molette pendant que le navigateur est occupe, et chaque image affichee doit montrer le repere au meme endroit.
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, port = "9431", ...chemins] = process.argv.slice(2), dors = (ms) => new Promise((r) => setTimeout(r, ms));
const D = mkdtempSync(join(tmpdir(), "fixe-"));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${D}/p`, "--no-first-run", "--mute-audio", "--lang=fr", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"], { stdio: "ignore" });
const filet = setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 80_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, vues = []; const wait = new Map();
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) return wait.get(d.id)?.(d.result ?? d); if (d.method === "Page.screencastFrame") { vues.push([d.params.metadata.scrollOffsetY, d.params.data]); cdp("Page.screencastFrameAck", { sessionId: d.params.sessionId }); } };
await cdp("Page.enable"); await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:lang", "fr"); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}` });
const ANCIEN = `body { overflow-x: hidden !important; overflow-y: auto !important } div.as-hero-fixe { position: relative !important; animation: vieux linear both; animation-timeline: scroll(root block); animation-range: 0 2000px } @keyframes vieux { to { transform: translateY(2000px) } }`;
for (const c of chemins.length ? chemins : ["/fr", "/fr/anime/154587", "/fr/playlist/a-1-pictures"]) {
  await cdp("Page.navigate", { url: site + c });
  for (let i = 0; i < 60 && !(await ev(`!!window.next?.router?.isReady && !!document.querySelector(".as-hero-fixe") && document.body.scrollHeight > 1700`)); i++) await dors(250);
  await dors(2500);
  // Rien par-dessus le repere, ni ombre ni barre ; le contenu reste, et avec lui le travail du navigateur.
  await ev(`(() => { [...document.querySelectorAll('[role=dialog] button')].find((b) => /Compris/.test(b.innerText))?.click(); const s = document.createElement("style"); s.textContent = ${JSON.stringify((process.env.ANCIEN ? ANCIEN : "") + ` .as-calque-barre, .as-navbar, .as-hero-voile { visibility: hidden !important } .as-hero-fixe::before { content: ''; position: absolute; left: 0; top: 200px; width: 16px; height: 14px; background: #0f0; z-index: 99 }`)}; document.head.append(s); })()`);
  await dors(400); await ev(`window.__o = setInterval(() => { const t = performance.now(); while (performance.now() - t < 90); document.body.style.setProperty('--x', t); }, 110); 1`);
  vues = []; await cdp("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  for (const s of [-1, 1, -1, 1]) await cdp("Input.synthesizeScrollGesture", { x: 800, y: 500, yDistance: s * 420, speed: 900, gestureSourceType: "mouse", preventFling: true });
  await dors(500); await cdp("Page.stopScreencast"); await ev("clearInterval(window.__o)");
  const y = vues.map(([o, b], i) => { const f = join(D, `v${i}.png`); writeFileSync(f, Buffer.from(b, "base64")); const t = execFileSync("magick", [f, "-crop", "12x0+2+0", "+repage", "-fuzz", "12%", "-fill", "black", "+opaque", "#0f0", "-bordercolor", "black", "-border", "1", "-trim", "-format", "%Y %h", "info:"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); const [h, l] = t.split(" ").map(Number); return [Math.round(o), l > 4 && l < 40 ? h : null]; });
  if (process.env.DETAIL) console.log(D, JSON.stringify(y));
  const p = y.map((x) => x[1]).filter((x) => x != null), ecart = Math.max(...p) - Math.min(...p);
  // Tout en bas du defilement utile : l'image est encore la.
  await ev(`scrollTo(0, 500)`); await dors(400); const colle = await ev(`Math.round([...document.querySelectorAll(".as-hero-fixe")].find((e) => !e.closest("[data-fige]")).getBoundingClientRect().top)`);
  console.log(p.length > 5 && ecart <= 1 && colle === 0 ? "ok  " : "RATE", c, `${p.length}/${y.length} images affichees, defilement jusqu'a ${Math.max(...y.map((x) => x[0]))} px, le repere bouge de ${ecart} px ; a 500 px, haut de l'image a ${colle}`);
}
clearTimeout(filet); chrome.kill(); process.exit(0);
