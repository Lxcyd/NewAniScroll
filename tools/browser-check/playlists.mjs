// Usage : node tools/browser-check/playlists.mjs <site> <largeur> <port cdp> [page de depart] [dossier de captures] [ralenti]
// L'OUVERTURE D'UNE PLAYLIST (lib/playlists/envol.ts) : depart sur la tuile, arrivee sur la page, retour sur la
// tuile, au pixel pres ; images par seconde ; clic puis Retour en plein vol. Une visite par execution : ne pas boucler.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9391", depart = "/en/playlists", caps = "", ralenti = "1"] = process.argv.slice(2);
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--force-prefers-reduced-motion"], { stdio: "ignore" });
setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 85_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(), errs = [];
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d.result ?? d); else if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails?.exception?.description?.slice(0, 300)); };
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
const photo = async (nom) => { if (!caps) return; const c = await Promise.race([cdp("Page.captureScreenshot", { format: "jpeg", quality: 80 }), dors(4000)]); if (!c?.data) return; writeFileSync(join(caps, `${nom}-${W}.jpg`), Buffer.from(c.data, "base64")); };
await cdp("Runtime.enable"); await cdp("Page.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}
window.__b = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
window.__suis = (action, ms) => new Promise((fin) => { const o = { images: 0, pire: 0 }; let p = performance.now(); const t0 = p; action();
  const f = (t) => { const c = document.querySelector(".as-envol"); if (c) { o.images++; if (o.images > 1) o.pire = Math.max(o.pire, Math.round(t - p)); const b = __b(c.querySelector(".as-pl-titre")); o.debut ??= b; o.fin = b; o.vol = Math.round(performance.now() - t0); }
    p = t; if (performance.now() - t0 > ms) fin(o); else requestAnimationFrame(f); }; requestAnimationFrame(f); });` });
await cdp("Page.navigate", { url: site + depart });
for (let i = 0; i < 100 && !(await ev(`document.querySelectorAll("[data-playlist]").length > 3 && !!window.next?.router?.isReady`)); i++) await dors(300);
await dors(3000);
// La fenetre des nouveautes couvre tout, et prend le geste Retour au doigt.
for (let i = 0; i < 12 && (await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText)); b?.click(); return !b })()`)); i++) await dors(300);
await dors(900);
await cdp("Animation.enable"); if (ralenti !== "1") await cdp("Animation.setPlaybackRate", { playbackRate: 1 / +ralenti });
const choisie = await ev(`(() => { const t = (document.querySelectorAll("[data-playlist]")[+(${JSON.stringify(process.env.TUILE || "20")})]); t.scrollIntoView({ block: "center" }); return t.dataset.playlist })()`); await dors(700);
// Une playlist peut etre plusieurs fois sur l'accueil : son rang parmi les siennes.
const rang = await ev(`(() => { const l = [...document.querySelectorAll("[data-playlist]")]; return l.filter((e) => e.dataset.playlist === "${choisie}").indexOf(l[+(${JSON.stringify(process.env.TUILE || "20")})]) })()`);
const tuile = `document.querySelectorAll('[data-playlist="${choisie}"]')[${rang}]`;
// Compiler / precharger la page d'arrivee : on mesure l'animation, pas le reseau.
await ev(`next.router.prefetch(${tuile}.getAttribute("href"), undefined, { priority: true }).then(() => 1)`); await dors(1500);
const avant = await ev(`({ titre: __b(${tuile}.querySelector("[data-titre]")), y: scrollY })`); await photo("0-tuile");
const aller = ev(`__suis(() => ${tuile}.click(), ${2500 * +ralenti})`);
if (caps) for (let i = 1; i < 7; i++) { await dors(90 * +ralenti); await photo("1-aller-" + i); }
const a = await aller;
const page = await ev(`({ titre: __b(document.querySelector(".as-pl .as-pl-titre")), url: location.pathname, etat: document.querySelector(".as-pl")?.dataset.etat, reste: !!document.querySelector(".as-envol"), affiches: document.querySelectorAll(".as-pl-carte").length, deborde: document.documentElement.scrollWidth - innerWidth })`); await photo("2-page");
const pareil = (x, y) => !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) < 1.1);
const dit = (nom, ok, plus = "") => console.log(ok ? "ok  " : "RATE", nom, plus);
dit("depart sur la tuile", pareil(a?.debut, avant.titre) || (a?.debut && Math.abs(a.debut[0] - avant.titre[0]) < 40), JSON.stringify([a?.debut, avant.titre]));
dit("arrivee sur la page", pareil(a?.fin, page?.titre), JSON.stringify([a?.fin, page]));
dit("fluide a l'aller", a?.pire < 60, `${a?.images} images, la pire ${a?.pire} ms, vol ${a?.vol} ms`);
dit("calque enleve", !page?.reste);
const retour = ev(`__suis(() => history.back(), ${2500 * +ralenti})`);
if (caps) for (let i = 1; i < 7; i++) { await dors(100 * +ralenti); await photo("3-retour-" + i); }
const r = await retour;
const apres = await ev(`({ titre: __b(${tuile}?.querySelector("[data-titre]")), y: scrollY, reste: !!document.querySelector(".as-envol"), vue: getComputedStyle(${tuile}).visibility })`);
dit("retour sur la tuile", pareil(r?.fin, apres?.titre), JSON.stringify([r?.fin, apres?.titre]));
dit("meme endroit de la page", apres?.y === avant.y, `${avant.y} -> ${apres?.y}`);
dit("fluide au retour", r?.pire < 80, `${r?.images} images, la pire ${r?.pire} ms`);
dit("tuile rendue", !apres?.reste && apres?.vue === "visible");
// Retour des que la page est la, l'image encore en vol.
await ev(`new Promise((ok) => { ${tuile}.click(); const f = () => (/playlist\\//.test(location.pathname) ? (history.back(), ok(1)) : setTimeout(f, 10)); f(); })`); await dors(2000);
const fin = await ev(`({ url: location.pathname, reste: !!document.querySelector(".as-envol"), vue: getComputedStyle(${tuile}).visibility })`);
dit("Retour en plein vol", !fin?.reste && fin?.vue === "visible" && !/playlist\//.test(fin?.url), JSON.stringify(fin));
dit("sans erreur", !errs.length, errs.join("\n"));
chrome.kill(); process.exit(0);
