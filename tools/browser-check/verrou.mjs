// Usage : node tools/browser-check/verrou.mjs <site> <port cdp>
// RIEN NE DEFILE DERRIERE UNE FENETRE (lib/ui/scrollLock) : le « i » des reglages ouvert depuis le panneau de
// droite, molette et clavier, sur plusieurs pages ; puis tout redefile une fois la fenetre fermee.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, port = "9432"] = process.argv.slice(2), dors = (ms) => new Promise((r) => setTimeout(r, ms));
const D = mkdtempSync(join(tmpdir(), "fixe-"));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${D}/p`, "--no-first-run", "--mute-audio", "--lang=fr", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"], { stdio: "ignore" });
const filet = setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 80_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
let n = 0, rate = 0; const wait = new Map();
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d.result ?? d); };
await cdp("Page.enable"); await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:lang", "fr"); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}` });
const attend = async (q) => { for (let i = 0; i < 50; i++) { if (await ev(q)) return true; await dors(200); } return false; };
const lieu = () => ev(`(() => { const p = document.querySelector(".as-panneau [data-reglages]"), h = document.querySelector(".as-hero-fixe"); return JSON.stringify({ page: Math.round(scrollY), panneau: Math.round(p?.scrollTop ?? -1), image: h ? Math.round(h.getBoundingClientRect().top) : null, large: document.body.clientWidth }) })()`).then(JSON.parse);
const roue = async (x, y, dy = 400) => { await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); await cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: dy }); await dors(450); };
const touche = async (key, code) => { for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code }); await dors(350); };
const dit = (ok, quoi, d) => { if (!ok) rate++; console.log(ok ? "ok  " : "RATE", quoi, d ? JSON.stringify(d) : ""); };
const pareil = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const c of ["/fr", "/fr/anime/154587", "/fr/playlist/a-1-pictures"]) {
  await cdp("Page.navigate", { url: site + c }); await dors(500);
  await attend(`!!window.next?.router?.isReady && document.documentElement.scrollHeight > 1500`); await dors(1500);
  await ev(`[...document.querySelectorAll('[role=dialog] button')].find((b) => /Compris/.test(b.innerText))?.click()`);
  await ev(`document.querySelector("a[data-reglages-pc]").click()`); await dors(900);
  if (!(await attend(`!!document.querySelector(".as-panneau [data-aide]")`))) { dit(false, c + " panneau des reglages introuvable"); continue; }
  await dors(600); await ev(`scrollTo(0, 300)`); await roue(1500, 600, 200); await dors(300);
  await ev(`(() => { const b = document.querySelector(".as-panneau [data-aide]"); b.focus(); b.click(); })()`);
  if (!(await attend(`!!document.querySelector("[data-fenetres] > .fixed")`))) { dit(false, c + " fenetre absente"); continue; }
  await dors(500); const a = await lieu();
  await roue(200, 700); await roue(800, 450); await roue(1500, 600);
  dit(pareil(a, await lieu()), c + " molette (page, fenetre, panneau)", [a, await lieu()]);
  for (const [k, v] of [["ArrowDown", 40], ["PageDown", 34], ["End", 35]]) await touche(k, v);
  dit(pareil(a, await lieu()), c + " clavier", await lieu());
  await touche("Escape", 27); await dors(700);
  const f = await lieu(); dit(f.page === a.page && f.large === a.large && f.panneau === a.panneau, c + " fermee, rien n'a bouge", f);
  await roue(700, 300); await roue(1500, 600); const g = await lieu();
  dit(g.page > a.page && g.panneau > a.panneau, c + " tout redefile", g);
}
// Une fenetre longue (nouveautes) : elle defile, la page non.
await cdp("Page.navigate", { url: site + "/fr" }); await dors(500);
await attend(`!!window.next?.router?.isReady && !!document.querySelector("[data-nouveautes]") && document.documentElement.scrollHeight > 1500`); await dors(1200);
await ev(`scrollTo(0, 300)`); await ev(`document.querySelector("[data-nouveautes]").click()`); await attend(`!!document.querySelector(".as-overlay")`); await dors(900);
const p0 = await ev("scrollY"), dedans = () => ev(`Math.max(0, ...[...document.querySelectorAll(".as-overlay *")].map((e) => e.scrollTop))`);
await roue(800, 450); const d1 = await dedans(); for (let i = 0; i < 3; i++) await roue(100, 700);
dit(d1 > 0 && p0 === 300 && (await ev("scrollY")) === p0, "nouveautes : la fenetre defile, pas la page", { dedans: d1, page: await ev("scrollY") });
clearTimeout(filet); chrome.kill(); process.exit(rate ? 1 : 0);
