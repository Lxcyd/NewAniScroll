// Usage : node tools/browser-check/playlists.mjs <site> <largeur> <port cdp> [page de depart] [dossier de captures] [ralenti]
// Variables : TUILE (rang), RETOUR (croix|echap|retour), DEFILE=1 (page defilee avant), OUVRE (categorie depliee), CHERCHE (texte cherche), ARRIVEE (premiere page visitee), CPU (ralentissement).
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
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d.result ?? d); /* Le service worker garde « HeadlessChrome » : Cloudflare le refuse, ce n'est pas une erreur du site. */ else if (d.method === "Runtime.exceptionThrown" && !/ServiceWorker/.test(d.params.exceptionDetails?.exception?.description)) errs.push(d.params.exceptionDetails?.exception?.description?.slice(0, 300)); };
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
const photo = async (nom) => { if (!caps) return; const c = await Promise.race([cdp("Page.captureScreenshot", { format: "jpeg", quality: 80 }), dors(4000)]); if (!c?.data) return; writeFileSync(join(caps, `${nom}-${W}.jpg`), Buffer.from(c.data, "base64")); };
await cdp("Runtime.enable"); await cdp("Page.enable");
// Le WAF Cloudflare defie « HeadlessChrome » (cf. hydration-check.mjs).
await cdp("Network.setUserAgentOverride", { userAgent: (await cdp("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome") });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}
window.__b = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
window.__suis = (action, ms) => new Promise((fin) => { const o = { images: 0, pire: 0 }; let p = performance.now(); const t0 = p; action();
  const f = (t) => { const c = document.querySelector(".as-envol"); if (c) { o.images++; if (o.images > 1) o.pire = Math.max(o.pire, Math.round(t - p)); const b = __b(c.querySelector(".as-pl-titre")); const k = c.querySelector(".as-envol-cadre").getBoundingClientRect(), F = c.querySelector(".as-envol-fond").getBoundingClientRect(); if (F.x > k.x + 1.5 || F.y > k.y + 1.5 || F.right < k.right - 1.5 || F.bottom < k.bottom - 1.5) o.trous = (o.trous || 0) + 1; o.droit = Math.max(o.droit || 0, Math.round(Math.abs(F.width / F.height - 16 / 9) * 1000) / 1000); o.debut ??= b; o.fin = b; o.vol = Math.round(performance.now() - t0); }
    p = t; if (performance.now() - t0 > ms) fin(o); else requestAnimationFrame(f); }; requestAnimationFrame(f); });` });
const { ARRIVEE, CPU, DEFILE, RETOUR = "retour" } = process.env;
await cdp("Page.navigate", { url: site + (ARRIVEE || depart) });
if (ARRIVEE) { for (let i = 0; i < 60 && !(await ev("!!window.next?.router?.isReady")); i++) await dors(300); await dors(2500); await ev(`next.router.push(${JSON.stringify(depart.replace(/^\/fr/, "/en"))}).then(() => 1)`); }
for (let i = 0; i < 100 && !(await ev(`document.querySelectorAll("[data-playlist]").length > 3 && !!window.next?.router?.isReady`)); i++) await dors(300);
await dors(3000);
// La fenetre des nouveautes couvre tout, et prend le geste Retour au doigt.
for (let i = 0; i < 12 && (await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText)); b?.click(); return !b })()`)); i++) await dors(300);
await dors(900);
await cdp("Animation.enable"); if (ralenti !== "1") await cdp("Animation.setPlaybackRate", { playbackRate: 1 / +ralenti });
const { OUVRE, CHERCHE } = process.env;
if (OUVRE) await ev(`document.querySelector("#${OUVRE} h2 button").click()`);
if (CHERCHE) await ev(`(() => { const c = document.querySelector(".as-pl-cherche input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, ${JSON.stringify(CHERCHE)}); c.dispatchEvent(new Event("input", { bubbles: true })); })()`);
await dors(400);
if ((OUVRE && !(await ev(`!!document.querySelector("#${OUVRE} .as-pl-cat-bas")`))) || (CHERCHE && (await ev(`document.querySelectorAll("[data-rangee=recherche] .as-tuile").length > 0`)) !== true)) { console.log("RATE OUVRE ou CHERCHE sans effet"); chrome.kill(); process.exit(1); }
// Une categorie reduite cache ses dernieres tuiles : seulement celles qu'on voit.
await ev(`window.__vues = () => [...document.querySelectorAll("[data-playlist]")].filter((e) => e.getBoundingClientRect().width > 0)`);
const choisie = await ev(`(() => { const t = (__vues()[+(${JSON.stringify(process.env.TUILE || "20")})]); t.scrollIntoView({ block: "center" }); return t.dataset.playlist })()`); await dors(700);
// Une playlist peut etre plusieurs fois sur l'accueil : son rang parmi les siennes.
const rang = await ev(`(() => { const l = [...document.querySelectorAll("[data-playlist]")]; return l.filter((e) => e.dataset.playlist === "${choisie}").indexOf(__vues()[+(${JSON.stringify(process.env.TUILE || "20")})]) })()`);
const tuile = `document.querySelectorAll('[data-playlist="${choisie}"]')[${rang}]`;
// Compiler / precharger la page d'arrivee : on mesure l'animation, pas le reseau.
await ev(`next.router.prefetch(${tuile}.getAttribute("href"), undefined, { priority: true }).then(() => 1)`); await dors(1500);
const avant = await ev(`({ titre: __b(${tuile}.querySelector("[data-titre]")), y: scrollY })`); await photo("0-tuile");
if (CPU) await cdp("Emulation.setCPUThrottlingRate", { rate: +CPU });
/* FIGE=1 : la page est bloquee 300 ms en plein vol. Les images recues du navigateur doivent continuer. */
const recues = []; if (process.env.FIGE) { const suite = ws.onmessage; ws.onmessage = (m) => { suite(m); const d = JSON.parse(m.data); if (d.method === "Page.screencastFrame") { recues.push([d.params.metadata.timestamp * 1000, d.params.data.length]); cdp("Page.screencastFrameAck", { sessionId: d.params.sessionId }); } }; await cdp("Page.startScreencast", { format: "jpeg", quality: 30, maxWidth: 480, everyNthFrame: 1 }); await ev(`document.addEventListener("click", () => setTimeout(() => { window.__fige = [Date.now()]; while (Date.now() - __fige[0] < 300); __fige.push(Date.now()); }, 90), { once: true })`); }
const aller = ev(`__suis(() => ${tuile}.click(), ${2500 * +ralenti})`);
if (caps) for (let i = 1; i < 7; i++) { await dors(90 * +ralenti); await photo("1-aller-" + i); }
const a = await aller;
if (process.env.FIGE) { await cdp("Page.stopScreencast"); const [x, y] = await ev("window.__fige"); const l = recues.filter((i) => i[0] > x + 20 && i[0] < y - 10); console.log(l.length > 5 && new Set(l.map((i) => i[1])).size > 4 ? "ok  " : "RATE", "le vol continue quand la page est figee", l.length, "images en 300 ms"); }
const page = await ev(`({ titre: __b(document.querySelector(".as-pl .as-pl-titre")), url: location.pathname, etat: document.querySelector(".as-pl")?.dataset.etat, reste: !!document.querySelector(".as-envol"), affiches: document.querySelectorAll(".as-pl-carte").length, deborde: document.documentElement.scrollWidth - innerWidth })`); await photo("2-page");
const pareil = (x, y) => !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) < 1.1);
const dit = (nom, ok, plus = "") => console.log(ok ? "ok  " : "RATE", nom, plus);
dit("depart sur la tuile", pareil(a?.debut, avant.titre) || (a?.debut && Math.abs(a.debut[0] - avant.titre[0]) < 40), JSON.stringify([a?.debut, avant.titre]));
dit("arrivee sur la page", pareil(a?.fin, page?.titre), JSON.stringify([a?.fin, page]));
// Le vol est a la carte graphique : la page peut travailler dessous sans le figer (preuve : FIGE=1).
dit("page peu occupee a l'aller", a?.pire < 120, `${a?.images} images, la pire ${a?.pire} ms, vol ${a?.vol} ms`);
dit("calque enleve", !page?.reste);
dit("image droite et sans trou a l'aller", !a?.trous && a?.droit < 0.03, JSON.stringify([a?.trous, a?.droit]));
/* L'image du haut ne bouge pas, le contenu passe dessus, elle s'eteint. */
const fixe = `(() => { const i = document.querySelector(".as-pl-fond img"), g = document.querySelector(".as-pl-grille"); const r = i.getBoundingClientRect(), x = innerWidth / 2; return { y: Math.round(r.y), voile: +getComputedStyle(document.querySelector(".as-pl-fond .as-hero-voile")).opacity, grille: Math.round(g.getBoundingClientRect().y), dessus: !!document.elementFromPoint(x, Math.max(80, g.getBoundingClientRect().y + 60))?.closest(".as-pl-grille") } })()`;
{ const o = [await ev(fixe)]; for (const y of [200, 420, 900]) { await ev(`scrollTo(0, ${y})`); await dors(350); o.push(await ev(fixe)); await photo("4-defile-" + y); } await ev("scrollTo(0, 0)"); await dors(350);
  dit("image fixe, contenu par-dessus", o.every((x) => Math.abs(x.y - o[0].y) < 2) && o[0].voile < 0.02 && o[1].voile > 0.3 && o[3].voile > 0.95 && o[3].dessus, JSON.stringify(o)); }
if (DEFILE) { await ev("scrollTo(0, 900)"); await dors(500); }
const geste = { retour: "history.back()", croix: `document.querySelector(".as-pl .as-fiche-chrome button").click()`, echap: `dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))` }[RETOUR];
const retour = ev(`__suis(() => ${geste}, ${2500 * +ralenti})`);
if (caps) for (let i = 1; i < 7; i++) { await dors(100 * +ralenti); await photo("3-retour-" + i); }
const r = await retour;
const apres = await ev(`({ titre: __b(${tuile}?.querySelector("[data-titre]")), y: scrollY, reste: !!document.querySelector(".as-envol"), vue: getComputedStyle(${tuile}).visibility })`);
dit("retour sur la tuile", pareil(r?.fin, apres?.titre), JSON.stringify([r?.fin, apres?.titre]));
dit("meme endroit de la page", apres?.y === avant.y, `${avant.y} -> ${apres?.y}`);
dit("page peu occupee au retour", r?.pire < 120, `${r?.images} images, la pire ${r?.pire} ms`);
dit("retour anime (" + RETOUR + (DEFILE ? ", defile" : "") + ")", r?.images > 10 && !r?.trous && r?.droit < 0.03, `vol ${r?.vol} ms, ${JSON.stringify([r?.trous, r?.droit])}`);
dit("tuile rendue", !apres?.reste && apres?.vue === "visible");
// Retour des que la page est la, l'image encore en vol.
await ev(`new Promise((ok) => { ${tuile}.click(); const f = () => (/playlist\\//.test(location.pathname) ? (history.back(), ok(1)) : setTimeout(f, 10)); f(); })`); await dors(2000);
const fin = await ev(`({ url: location.pathname, reste: !!document.querySelector(".as-envol"), vue: getComputedStyle(${tuile}).visibility })`);
dit("Retour en plein vol", !fin?.reste && fin?.vue === "visible" && !/playlist\//.test(fin?.url), JSON.stringify(fin));
dit("sans erreur", !errs.length, errs.join("\n"));
chrome.kill(); process.exit(0);
