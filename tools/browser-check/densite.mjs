// Usage : node tools/browser-check/densite.mjs <site> <largeur> <port cdp> [dossier de captures]
// LE BOUTON DE DENSITE (playlists, sorties), la recherche qui suit la page, et la roulette qui ne pousse rien. ~25 s.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9471", caps = ""] = process.argv.slice(2);
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--lang=fr", ...(tel ? [] : ["--force-prefers-reduced-motion"])], { stdio: "ignore" });
setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 80_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, rates = 0; const wait = new Map(), errs = [];
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) return wait.get(d.id)?.(d.result ?? d); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails?.exception?.description?.slice(0, 300)); };
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
const photo = async (nom) => { if (!caps) return; const c = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 80 }); if (c?.data) writeFileSync(join(caps, `${nom}-${W}.jpg`), Buffer.from(c.data, "base64")); };
const dit = (nom, ok, plus = "") => { if (ok !== true) rates++; console.log(ok === true ? "ok  " : "RATE", nom, plus); };
const attend = async (x) => { for (let i = 0; i < 60; i++) { if ((await ev(x)) === true) return true; await dors(250); } return false; };
const va = async (p, q) => { await cdp("Page.navigate", { url: site + p }); dit(`${p} s'ouvre`, await attend(`!!window.next?.router?.isReady && !!document.querySelector(${JSON.stringify(q)})`)); await dors(1500); for (let i = 0; i < 8; i++) { await ev(`[...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText))?.click()`); await dors(200); } };
await cdp("Runtime.enable"); await cdp("Page.enable"); await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
await cdp("Network.setUserAgentOverride", { userAgent: (await cdp("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome"), acceptLanguage: "fr" });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: 1, mobile: tel });
const cols = (q) => ev(`getComputedStyle(document.querySelector(${JSON.stringify(q)})).gridTemplateColumns.split(" ").length`);
const B = `[...document.querySelectorAll("[data-densite-bouton]")].find((b) => b.getBoundingClientRect().top >= 0 && b.offsetWidth)`;
const large = W >= 1280;

await va("/fr/playlists", ".as-tuiles");
const att = W >= 1024 ? [4, 6, 2] : W >= 640 ? [3, 5, 2] : [2, 3, 1];
const T = ".as-tuiles"; const vu = [await cols(T)]; await photo("pl-2");
await ev(`${B}.click()`); await dors(120); await photo("pl-pendant"); await dors(700); vu.push(await cols(T)); await photo("pl-3");
await ev(`${B}.click()`); await dors(800); vu.push(await cols(T)); await photo("pl-1");
dit("trois crans", JSON.stringify(vu) === JSON.stringify(att), vu.join(" "));
await ev(`${B}.click()`); await dors(800);
await ev(`scrollTo({ top: 1700, behavior: "instant" })`); await dors(90); await photo("pl-glisse"); await dors(900); await photo("pl-bas");
if (large) {
  const o = await ev(`(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), a = r(".as-pl-outils"), b = document.querySelector(".as-pl-rail button:last-child").getBoundingClientRect(), c = r(".as-pl-bloc"); return [a.left, a.right, a.top, a.bottom, b.bottom, c.left].map(Math.round) })()`);
  dit("recherche et bouton sous Epoques, a gauche des tuiles", o[1] <= o[5] && o[2] >= o[4] && o[2] - o[4] < 40, JSON.stringify(o));
} else dit("deux boutons dans les puces", await ev(`document.querySelectorAll(".as-pl-puces-outils button").length === 2`));
// Ce qu'on regarde reste a sa hauteur.
const H = (c) => `Math.round(document.querySelector('[data-playlist="${c}"]').getBoundingClientRect().top)`;
const cle = await ev(`[...document.querySelectorAll(".as-tuile")].find((e) => e.getBoundingClientRect().bottom > 80).dataset.playlist`);
const h0 = await ev(H(cle)); await ev(`${B}.click()`); await dors(900); const h1 = await ev(H(cle));
dit("la premiere tuile visible ne bouge pas de hauteur", Math.abs(h0 - h1) <= 2, `${h0} ${h1}`);
await cdp("Page.reload"); await dors(3000); dit("le choix est retenu", (await cols(T)) === att[1], await cols(T));
if (large) {
  await ev(`scrollTo({ top: 1700, behavior: "instant" })`); await dors(900);
  await ev(`document.querySelector(".as-pl-cherche input").focus()`);
  for (const c of "magie") { await cdp("Input.insertText", { text: c }); await dors(60); }
  await dors(900); await photo("pl-cherche");
  dit("ecrire depuis la gauche : rien ne se perd", await ev(`document.activeElement.value === "magie" && scrollY < 200 && !!document.querySelector("[data-rangee=recherche] .as-tuile") && !document.querySelector("main").hasAttribute("data-ranges")`), await ev(`document.activeElement.value + " " + scrollY`));
  await ev(`document.querySelector(".as-pl-cherche button").click()`); await dors(400);
}
await ev(`scrollTo({ top: 1e6, behavior: "instant" })`); await dors(900); await photo("pl-pied");

await va("/fr/schedule?vue=annee", ".as-so-page");
await ev(`document.querySelector('[data-vue="tous"]').click()`); await dors(1600);
const G = ".as-so-grille"; const s = [await cols(G)]; await photo("so-base");
for (let i = 0; i < (W < 700 ? 1 : 2); i++) { await ev(`${B}.click()`); await dors(900); s.push(await cols(G)); await photo(`so-${i}`); }
dit("sorties", JSON.stringify(s) === JSON.stringify(W < 700 ? [1, 2] : [2, 3, 1]), s.join(" "));
await ev(`${B}.click()`); await dors(700); await ev(`document.querySelector(".as-so-nom").click()`); await dors(1500);
const haut = `Math.round(document.querySelector(".as-so-corps").getBoundingClientRect().top + scrollY)`, a = await ev(haut);
await ev(`document.querySelector(".as-so-nom").click()`); await dors(1200); await photo("so-roue");
dit("la roulette passe par-dessus, rien ne descend", (await ev(haut)) === a && (await ev(`(() => { const r = document.querySelector(".as-so-rouleau").getBoundingClientRect(); return r.height > 150 && [20, 100, 180].every((y) => !!document.elementFromPoint(r.left + 40, r.top + y)?.closest(".as-so-rouleau")) })()`)) === true, a);
await ev(`document.querySelector(".as-so-page h1").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`); await dors(600);
dit("toucher a cote la referme", await ev(`document.querySelector(".as-so-roue").offsetHeight === 0`));
dit("rien ne deborde", await ev(`document.documentElement.scrollWidth <= innerWidth`));
dit("aucune erreur", errs.length === 0, errs.join("\n"));
chrome.kill(); process.exit(rates ? 1 : 0);
