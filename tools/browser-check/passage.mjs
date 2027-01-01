// Usage : node tools/browser-check/passage.mjs <site> <largeur> <port cdp> [dossier de captures]
// PASSER D'UN ONGLET A L'AUTRE SUR L'ACCUEIL (lib/home/passage.ts) : chaque bloc, dans les deux sens, puis des
// clics rapproches : fluidite, rien qui reste, rien qui deborde. Avec un dossier : captures
// seulement, a 90 et 260 ms du clic. Une visite par execution (~30 s) : ne pas boucler.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9431", caps = ""] = process.argv.slice(2);
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
// Comme le PC de Luc : animations reduites annoncees, une vraie souris. Au doigt : sans ce reglage.
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--lang=fr", ...(tel ? [] : ["--force-prefers-reduced-motion", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"])], { stdio: "ignore" });
const filet = setTimeout(() => (console.log("RATE trop long"), chrome.kill(), process.exit(1)), 60_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, rates = 0; const wait = new Map(), errs = [];
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) return wait.get(d.id)?.(d.result ?? d); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails?.exception?.description?.slice(0, 300)); };
const dit = (ok, ...x) => { if (!ok) rates++; console.log(ok ? "ok  " : "RATE", W, ...x); };
await cdp("Runtime.enable"); await cdp("Page.enable");
// Le WAF Cloudflare defie « HeadlessChrome » (cf. hydration-check.mjs).
await cdp("Network.setUserAgentOverride", { userAgent: (await cdp("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome"), acceptLanguage: "fr" });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
// Une liste sur l'appareil : sans elle, « Pour toi » n'a pas d'onglets.
const tous = Object.values(JSON.parse(readFileSync("lib/playlists/contenu.json", "utf8")).animes), finis = tous.filter((x) => x.status === "FINISHED" && x.eps >= 12);
const liste = Object.fromEntries([...finis.slice(0, 4).map((x) => [x, "PAUSED"]), ...finis.slice(20, 30).map((x) => [x, "PLANNING"]), ...finis.slice(40, 44).map((x) => [x, "COMPLETED"])].map(([x, status], i) => [x.id, { mediaId: x.id, status, score: status === "COMPLETED" ? 9.5 : null, progress: 3, total: x.eps, title: x.title, coverImage: x.cover, mediaStatus: x.status, updatedAt: Date.now() - i * 1000 }]));
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:lang", "fr"); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })); localStorage.setItem("aniscroll:localList", ${JSON.stringify(JSON.stringify(liste))}) } catch {}` });
await cdp("Page.navigate", { url: `${site}/fr` });
for (let i = 0; i < 60 && !(await ev(`!!window.next?.router?.isReady && document.querySelectorAll(".as-onglets .as-seg button").length > 5`)); i++) await dors(250);
await dors(2500);
for (let i = 0; i < 6 && (await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText)); b?.click(); return !b })()`)); i++) await dors(300);
const photo = async (k) => { const c = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 80 }); if (c.data) writeFileSync(join(caps, `passage-${W}-${k}.jpg`), Buffer.from(c.data, "base64")); };
const etat = (id) => ev(`(() => { const b = document.querySelector('[data-rangee="${id}"]'), s = b.querySelector(".as-ong-scene"), c = b.querySelector('[aria-pressed="true"]').getBoundingClientRect(), r = b.querySelector(".as-seg-rose").getBoundingClientRect();
  return { onglet: b.dataset.onglet, panneaux: s.children.length, anims: s.getAnimations({ subtree: true }).filter((a) => !(a instanceof CSSAnimation) && a.effect.target.tagName !== "IMG").map((a) => [a.constructor.name, a.transitionProperty, a.effect.target.className, a.playState, a.currentTime].join(" ")), caches: [...s.querySelectorAll(".as-rg-defile, .as-rg-defile > *, .as-reco-affiche, .as-reco-texte > *")].filter((e) => getComputedStyle(e).opacity !== "1").length, rose: Math.abs(c.left - r.left) + Math.abs(c.width - r.width) < 1, deborde: document.documentElement.scrollWidth - innerWidth } })()`);
const propre = (e, k) => e.onglet === k && e.panneaux === 1 && !e.anims.length && !e.caches && e.rose && e.deborde <= 0;
for (const id of ["reco", "playlists", "moment"]) {
  const k = await ev(`[...document.querySelectorAll('[data-rangee="${id}"] .as-seg button')].map((b) => b.dataset.onglet)`);
  if (!k?.length) { dit(false, id, "pas d'onglets"); continue; }
  await ev(`document.querySelector('[data-rangee="${id}"]').scrollIntoView({ block: "center" })`); await dors(1200);
  if (!caps) // Premier clic : images encore a charger. Le retour et le second passage disent la vraie fluidite.
  for (const vers of [k[1], k[0], k[1], k.at(-1)]) {
    const avant = (await etat(id)).onglet; if (avant === vers) continue;
    const f = await ev(`new Promise((fin) => { const b = document.querySelector('[data-rangee="${id}"]'); let p = 0, k = 0, a, deb = 0, deux = 0, texte = 0; b.querySelector('[data-onglet="${vers}"]').click(); const t0 = performance.now(); const g = (t) => { if (a) p = Math.max(p, t - a); a = t; k++; deux = Math.max(deux, b.querySelector(".as-ong-scene").children.length); texte = Math.max(texte, [...b.querySelectorAll('.as-ong-corps:not([data-part]) .as-reco-texte > *')].filter((e) => e.getAnimations().length).length); deb = Math.max(deb, document.documentElement.scrollWidth - innerWidth); t - t0 < 1100 ? requestAnimationFrame(g) : fin({ images: k, pire: Math.round(p), deux, deb, texte }) }; requestAnimationFrame(g) })`);
    await dors(350); const e = await etat(id);
    dit(propre(e, vers) && f.deux === 2 && (id !== "reco" || f.texte === 4) && f.deb <= 0 && f.pire < 70, id, avant, "->", vers, JSON.stringify(f), propre(e, vers) ? "" : JSON.stringify(e));
  }
  if (caps) { await ev(`document.querySelector('[data-rangee="${id}"] [data-onglet="${k[0]}"]').click()`); await dors(1400);
    for (const ms of [90, 260]) { await ev(`new Promise((r) => { const b = document.querySelector('[data-rangee="${id}"]'); b.querySelector('[data-onglet="${k[1]}"]').click(); requestAnimationFrame(() => requestAnimationFrame(() => { for (const a of b.getAnimations({ subtree: true })) { a.pause(); a.currentTime = ${ms}; } r() })) })`); await photo(`${id}-${ms}`); await ev(`document.getAnimations().forEach((a) => a.play())`); await dors(1300); await ev(`document.querySelector('[data-rangee="${id}"] [data-onglet="${k[0]}"]').click()`); await dors(1100); } }
  if (caps) continue;
  await ev(`(async () => { for (const x of ${JSON.stringify([k[1], k[0], k.at(-1), k[1], k[0], k[1]])}) { document.querySelector('[data-rangee="${id}"] [data-onglet="' + x + '"]').click(); await new Promise((r) => setTimeout(r, 110)); } })()`); await dors(1300);
  const e = await etat(id); dit(propre(e, k[1]), id, "clics rapproches", JSON.stringify(e));
}
dit(!errs.length, "erreurs", [...new Set(errs)].join("\n"));
clearTimeout(filet); chrome.kill(); process.exit(rates ? 1 : 0);
