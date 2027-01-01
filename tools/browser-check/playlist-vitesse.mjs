// Usage : node tools/browser-check/playlist-vitesse.mjs <site> <largeur> <port cdp> [slug] ; COUPE=graphql.anilist.co,playlist-rangs : ces adresses ne repondent plus.
// LA VITESSE DES ONGLETS D'UNE PLAYLIST : du clic aux cartes avec leur titre, puis aux affiches du premier ecran, et ce
// que ca demande a chaque hote ; puis « Voir plus ». Une visite, un essai a la fois : lances ensemble, ils se faussent.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9481", slug = "action"] = process.argv.slice(2);
const chemin = `/fr/playlist/${slug}`;
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--lang=fr", ...(tel ? [] : ["--force-prefers-reduced-motion", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"])], { stdio: "ignore" });
const fin = (c) => { chrome.kill(); process.exit(c); };
setTimeout(() => (console.log("RATE trop long"), fin(1)), 60_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(), net = new Map();
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) return wait.get(d.id)?.(d.result ?? d);
  const p = d.params;
  if (d.method === "Network.requestWillBeSent") net.set(p.requestId, { url: p.request.url, type: p.type, methode: p.request.method, o: 0 });
  else if (d.method === "Network.loadingFinished" && net.has(p.requestId)) net.get(p.requestId).o = p.encodedDataLength; };
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
await cdp("Runtime.enable"); await cdp("Page.enable");
await cdp("Network.setUserAgentOverride", { userAgent: (await cdp("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome"), acceptLanguage: "fr" });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
await cdp("Network.enable");
// Au telephone : un processeur quatre fois plus lent, et une 4G.
if (tel) { await cdp("Emulation.setCPUThrottlingRate", { rate: 4 }); await cdp("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: 1_500_000, uploadThroughput: 700_000 }); }
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:lang", "fr"); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}` });
if (process.env.COUPE) await cdp("Network.setBlockedURLs", { urls: process.env.COUPE.split(",").map((x) => `*${x}*`) });
await cdp("Page.navigate", { url: site + chemin });
for (let i = 0; i < 80 && !(await ev(`!!window.next?.router?.isReady && !!document.querySelector(".as-seg-rose")`)); i++) await dors(250);
await dors(3000);
const ids = `[...document.querySelectorAll(".as-pl-grille .as-pl-carte a")].map((a) => a.getAttribute("href"))`;
const bilan = () => { const o = {}; for (const r of net.values()) { let h; try { h = new URL(r.url).host; } catch { continue; } if (!h || r.methode === "OPTIONS") continue; (o[h] ??= [0, 0])[0]++; o[h][1] += r.o / 1024; } return Object.entries(o).filter(([h]) => /anilist|aniscroll/.test(h)).map(([h, [a, b]]) => `${h} ${a} (${Math.round(b)} Ko)`).join(", ") || "aucune demande"; };
console.log(W, slug, "a l'ouverture :", bilan());
/** Agit, puis regarde a chaque image : cartes nouvelles a l'ecran, puis leurs affiches dessinees. */
const mesure = async (nom, action, neuves) => {
  net.clear();
  const r = await ev(`(async () => { const lis = () => ${ids}; const vieux = lis().join(); const nb = lis().length; const o = {}; const t0 = performance.now(); ${action};
    await new Promise((f) => { const x = () => { const t = Math.round(performance.now() - t0); const l = [...document.querySelectorAll(".as-pl-grille .as-pl-carte")];
      if (!o.cartes && lis().join() !== vieux && !document.querySelector(".as-pl-grille[data-charge]")) o.cartes = t;
      if (o.cartes) { const vues = l.slice(${neuves ? "nb" : "0"}).filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0; }); o.ecran = vues.length;
        if (!o.affiches && vues.every((e) => { const i = e.querySelector("img"); return i?.complete && i.naturalWidth; })) o.affiches = t;
        if (!o.pose && vues.every((e) => +getComputedStyle(e).opacity > 0.98)) o.pose = t; }
      (o.affiches && o.pose) || t > 9000 ? f() : requestAnimationFrame(x); }; requestAnimationFrame(x); });
    const l = lis(); o.nombre = l.length; o.doubles = l.length - new Set(l).size; return o; })()`);
  await dors(600);
  console.log(W, slug, `${nom} : cartes ${r.cartes} ms, affiches ${r.affiches} ms, posees ${r.pose} ms`, `| ${r.nombre} cartes dont ${r.ecran} a l'ecran, ${r.doubles} en double |`, bilan(), typeof r === "string" ? r : "");
};
for (const i of [1, 2, 3]) await mesure(await ev(`document.querySelectorAll(".as-pl-barre .as-seg button")[${i}].innerText`), `document.querySelectorAll(".as-pl-barre .as-seg button")[${i}].click()`);
for (const i of [1, 2, 3]) { await ev(`document.querySelector(".as-pl-plus .as-bouton")?.scrollIntoView({ block: "center", behavior: "instant" })`); await dors(1200); if (!(await ev(`!!document.querySelector(".as-pl-plus .as-bouton")`))) break; await mesure(`voir plus ${i}`, `document.querySelector(".as-pl-plus .as-bouton").click()`, true); }
fin(0);
