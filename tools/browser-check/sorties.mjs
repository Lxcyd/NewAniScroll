// Usage : node tools/browser-check/sorties.mjs <site> <largeur> <port cdp> [dossier de captures] [langue]
// LES SORTIES DE L'ANNEE : le bandeau de l'accueil avance (animations reduites annoncees, comme chez Luc),
// ne saccade pas, mene a la page ; la page filtre par mois et trie. `PAGE=1` : la page seule. Une visite par execution : ne pas boucler.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9461", caps = "", lang = "fr"] = process.argv.slice(2);
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", `--lang=${lang}`, ...(tel ? [] : ["--force-prefers-reduced-motion", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"])], { stdio: "ignore" });
setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 115_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, rates = 0; const wait = new Map(), errs = [];
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) return wait.get(d.id)?.(d.result ?? d); if (d.method === "Runtime.exceptionThrown" && !/ServiceWorker/.test(d.params.exceptionDetails?.exception?.description)) errs.push(d.params.exceptionDetails?.exception?.description?.slice(0, 300)); };
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
const photo = async (nom) => { if (!caps) return; const c = await Promise.race([cdp("Page.captureScreenshot", { format: "jpeg", quality: 82 }), dors(6000)]); if (c?.data) writeFileSync(join(caps, `${nom}-${W}.jpg`), Buffer.from(c.data, "base64")); };
const dit = (nom, ok, plus = "") => { if (ok !== true) rates++; console.log(ok === true ? "ok  " : "RATE", nom, plus); };
const attend = async (x) => { for (let i = 0; i < 100; i++) { if ((await ev(x)) === true) return true; await dors(300); } return false; };
await cdp("Runtime.enable"); await cdp("Page.enable");
// Le WAF Cloudflare defie « HeadlessChrome » (cf. hydration-check.mjs).
await cdp("Network.setUserAgentOverride", { userAgent: (await cdp("Browser.getVersion")).userAgent.replace("HeadlessChrome", "Chrome"), acceptLanguage: lang });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: tel ? 2 : 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
await cdp("Page.navigate", { url: site + (process.env.PAGE ? "/en/schedule?vue=annee" : "/en") });
if (!process.env.PAGE) await attend(`!!window.next?.router?.isReady && !!document.querySelector(".as-so-bandeau")`);
await dors(3500);
// La fenetre des nouveautes couvre tout.
for (let i = 0; i < 12 && (await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText)); b?.click(); return !b })()`)); i++) await dors(300);
if (!process.env.PAGE) {
await ev(`document.querySelector(".as-so-bandeau").scrollIntoView({ block: "center" })`);
dit("les bannieres arrivent", await attend(`(() => { const l = [...document.querySelectorAll(".as-so-mur img")]; return l.length > 50 && l.every((i) => i.complete && i.naturalWidth) })()`), await ev(`document.querySelectorAll(".as-so-mur img").length`));
await ev(`document.querySelector(".as-so-bandeau").scrollIntoView({ block: "center" })`); await dors(600);
const x = `[...document.querySelectorAll(".as-so-ligne")].map((e) => Math.round(new DOMMatrix(getComputedStyle(e).transform).e * 10) / 10)`;
const a = await ev(x); await photo("bandeau-1");
const pire = await ev(`new Promise((ok) => { const l = []; let p = performance.now(); const t0 = p; const f = (t) => { l.push(t - p); p = t; t - t0 > 2000 ? ok(Math.round(Math.max(...l.slice(2)))) : requestAnimationFrame(f) }; requestAnimationFrame(f) })`);
const b = await ev(x); await photo("bandeau-2");
dit("toutes les lignes avancent, une sur deux dans l'autre sens", a.every((v, i) => Math.sign(b[i] - v) === (i % 2 ? 1 : -1)), JSON.stringify([a, b]));
console.log("     pire image du bandeau", pire, "ms");
dit("la boucle revient sans saut", await ev(`[...document.querySelectorAll(".as-so-ligne")].every((e) => { const c = e.children, n = c.length / 2; const pas = c[n].offsetLeft - c[0].offsetLeft; const k = e.getAnimations()[0].effect.getKeyframes().at(-1).transform; const s = getComputedStyle(e); const u = document.createElement("i"); u.style.cssText = "position:absolute;width:calc(var(--n) * (var(--l) + var(--e)))"; e.append(u); const w = parseFloat(getComputedStyle(u).width); u.remove(); return Math.abs(w - pas) < 1 })`));
dit("rien ne deborde", await ev(`document.documentElement.scrollWidth <= innerWidth`));
await ev(`document.querySelector(".as-so-bandeau .as-bouton").click()`);
}
const N = `document.querySelectorAll(".as-so-grille > li").length`, nom = `document.querySelector(".as-so-nom").innerText.trim()`, clique = (q) => ev(`document.querySelector(${JSON.stringify(q)}).click()`);
dit("le bouton mene a la page", await attend(`/schedule\?vue=annee$/.test(location.href) && ${N} > 0`), await ev("location.href"));
await dors(1500); await photo("page");
const ceMois = new Date().toLocaleDateString(lang, { month: "long" });
dit("la page s'ouvre sur le mois ou l'on est", (await ev(nom)).toLowerCase() === ceMois, await ev(nom));
const ids = `[...document.querySelectorAll(".as-so-corps > .as-so-grille > li")].map((e) => e.dataset.id)`;
const mois1 = await ev(ids);
await clique('[data-pas="1"]'); await dors(170); await photo("mois-pendant"); await dors(1100);
const nom2 = await ev(nom); dit("la fleche passe au mois suivant", nom2.toLowerCase() !== ceMois && JSON.stringify(await ev(ids)) !== JSON.stringify(mois1), nom2);
// Au doigt : glisser vers la droite revient au mois d'avant. Trois pas, comme un vrai geste.
if (tel) {
  const glisse = async (x0, x1) => { const p = (x) => [{ x, y: 560 }]; await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: p(x0) }); for (let i = 1; i <= 8; i++) { await cdp("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: p(x0 + ((x1 - x0) * i) / 8) }); await dors(16); if (i === 6) await photo("mois-glisse"); } await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await dors(900); };
  await ev("scrollTo(0, 0)"); await glisse(80, 330); dit("glisser a droite : le mois d'avant", (await ev(nom)).toLowerCase() === ceMois, await ev(nom));
  await glisse(330, 80); dit("glisser a gauche : le mois d'apres", (await ev(nom)) === nom2, await ev(nom));
}
const NOM = `document.querySelector(".as-so-nom").click()`;
const haut = `Math.round(document.querySelector(".as-so-grille").getBoundingClientRect().top + scrollY)`, avant = await ev(haut);
console.log("     pire image a l'ouverture", await ev(`new Promise((ok) => { const l = []; let p = performance.now(); const t0 = p; const f = (t) => { l.push(t - p); p = t; t - t0 > 900 ? ok(Math.round(Math.max(...l.slice(1)))) : requestAnimationFrame(f) }; requestAnimationFrame(f); ${NOM} })`), "ms");
await ev(NOM); await dors(500); await ev(NOM); await dors(120); await photo("roue-ouvre"); await dors(900);
const milieu = `(() => { const e = document.querySelector(".as-so-rouleau > [role=listbox]"); return e.querySelectorAll("button")[Math.round(e.scrollTop / 44)].textContent })()`;
const PIRE = (x, ms = 1500) => ev(`new Promise((ok) => { const l = []; let p = performance.now(); const t0 = p; const f = (t) => { l.push(t - p); p = t; t - t0 > ${ms} ? ok(Math.round(Math.max(...l.slice(1)))) : requestAnimationFrame(f) }; requestAnimationFrame(f); ${x} })`);
const roue = async () => { const [a, b] = [await ev(milieu), await ev(nom)]; return [a === b, `${a} / ${b}`]; };
dit("elle passe par-dessus, rien ne descend", (await ev(haut)) === avant && (await ev(`(() => { const r = document.querySelector(".as-so-rouleau").getBoundingClientRect(); return [20, 100, 180].every((y) => !!document.elementFromPoint(r.left + 40, r.top + y)?.closest(".as-so-rouleau")) })()`)));
dit("la roulette s'ouvre sur le mois choisi", (await ev(`document.querySelector(".as-so-roue").offsetHeight > 190`)) && (await roue())[0], (await roue())[1]);
await clique('.as-so-roue [data-mois="4"]'); await dors(140); await photo("roue-pendant"); await dors(1300);
dit("un clic dans la roulette", /avril|april/i.test(await ev(nom)) && (await roue())[0], (await roue())[1]);
const rb = await ev(`(() => { const r = document.querySelector(".as-so-rouleau").getBoundingClientRect(); return [r.left + r.width / 2, r.top + 100] })()`);
if (tel) {
  const p = (y) => [{ x: rb[0], y }]; await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: p(rb[1] + 70) });
  for (let i = 1; i <= 10; i++) { await cdp("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: p(rb[1] + 70 - i * 14) }); await dors(16); }
  await dors(250); await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await dors(1500);
  const [ok, d] = await roue(); dit("le doigt la fait tourner", ok && !/avril|april/i.test(d), d);
} else {
  const cran = async (d) => { await cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x: rb[0], y: rb[1], deltaX: 0, deltaY: d }); await dors(1300); return ev(nom); };
  const souris = (type, x, y, b = 1) => cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: b, clickCount: 1 });
  const tire = async (x, y0, y1) => { await souris("mousePressed", x, y0); for (let i = 1; i <= 8; i++) { await souris("mouseMoved", x, y0 + ((y1 - y0) * i) / 8); await dors(16); if (i === 6) await photo("roue-tire"); } await dors(120); await souris("mouseReleased", x, y1, 0); await dors(1500); return ev(nom); };
  const tenu = await tire(rb[0] - 8, rb[1] + 40, rb[1] - 52); dit("attrapee a la souris, deux mois plus loin", /juin|june/i.test(tenu) && (await roue())[0], (await roue())[1]);
  const pouce = await ev(`(() => { const r = document.querySelector(".as-so-rouleau .as-page-thumb").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height] })()`);
  const barre = await tire(pouce[0], pouce[1], pouce[1] - 150); dit("tiree par sa barre jusqu'en haut", pouce[2] > 20 && /janvier|january/i.test(barre) && (await roue())[0], barre);
  await clique('.as-so-roue [data-mois="4"]'); await dors(1400);
  const l = []; for (let i = 0; i < 5; i++) l.push(await cran(100));
  dit("un cran de molette = un mois, les vides aussi", l.length === 5 && /septembre|september/i.test(l[4]) && (await ev(`!!document.querySelector(".as-so-vide") && !document.querySelector(".as-so-corps .as-so-ban")`)) && (await roue())[0] && (await ev("scrollY")) === 0, l.join(" "));
}
await photo("roue");
await ev(`document.querySelector('.as-so-roue [aria-selected="true"]').click()`); await dors(600);
dit("toucher le mois choisi la referme", await ev(`document.querySelector(".as-so-roue").offsetHeight === 0`), await ev(`document.querySelector(".as-so-roue").offsetHeight`));
await ev(NOM); await dors(600); await ev(`document.querySelector(".as-so-page h1").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`); await dors(600);
dit("toucher a cote la referme", await ev(`document.querySelector(".as-so-roue").offsetHeight === 0`));
await clique('[data-vue="inconnu"]'); await dors(1300); await photo("inconnu");
dit("mois inconnu : aucune date", await ev(`(() => { const l = [...document.querySelectorAll(".as-so-quoi")]; return l.length > 50 && l.every((e) => !e.textContent.includes("•")) })()`), await ev(`document.querySelectorAll(".as-so-ban").length`));
// La case rose glisse, d'une ligne a l'autre aussi : son animation part d'ou elle etait.
const ROSE = `document.querySelector("[data-vue] > .as-seg-rose")`;
const places = []; for (const q of [".as-so-nom", '[data-vue="inconnu"]']) { const de = await ev(`(() => { const r = ${ROSE}.getBoundingClientRect(); return [r.left, r.top] })()`); await clique(q); places.push(await ev(`(() => { const e = ${ROSE}, a = e.getAnimations()[0]; if (!a) return false; a.pause(); a.currentTime = 0; const r = e.getBoundingClientRect(); a.play(); return Math.hypot(r.left - ${de[0]}, r.top - ${de[1]}) < 2 })()`)); await dors(900); }
dit("la case rose glisse de l'une a l'autre", places.every((x) => x === true), places.join(" "));
await clique('[data-vue="tous"]'); await dors(1300); await photo("tous");
const tous = await ev(ids);
dit("tous", tous.length > 40, tous.length);
dit("pastilles dans la banniere, logos la", await ev(`[...document.querySelectorAll(".as-so-grille .as-so-ban")].every((e) => { const r = e.getBoundingClientRect(), q = e.querySelector(".as-so-quoi").getBoundingClientRect(); return q.right <= r.right && q.left >= r.left + r.width * 0.45 })`));
// Ranger autrement : la pire image pendant le mouvement, rien ne reste apres, chaque carte finit a sa place.
const clic = `document.querySelector('[data-tri="pop"]').click()`;
console.log("     pire image du tri", await PIRE(clic), "ms, puis", await PIRE(clic.replace("pop", "date")), "ms");
await ev(clic); for (const ms of [140, 340, 620]) { await dors(ms === 140 ? 140 : ms === 340 ? 200 : 280); await photo(`page-tri-${ms}`); }
await dors(1200); await photo("page-popularite");
dit("le mouvement ne laisse rien", await ev(`!document.querySelector(".as-so-depart") && ![...document.querySelectorAll("[data-sortie]")].some((e) => e.getAnimations({ subtree: true }).some((a) => a.id === "rangement"))`));
dit("pas de section a part, pas d'inconnu", await ev(`!document.querySelector(".as-so-corps h2") && !document.querySelector('[data-id="195881"]')`));
const tape = async (v) => { await ev(`(() => { const i = document.querySelector(".as-so-cherche input"); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event("input", { bubbles: true })); })()`); await dors(1300); };
await clique(".as-so-nom"); await dors(900); await tape("gundam"); await photo("cherche");
dit("la recherche regarde toute l'annee", await ev(`(() => { const l = [...document.querySelectorAll(".as-so-grille a")]; return l.length > 0 && l.every((e) => /gundam/i.test(e.title)) && document.querySelector('[data-vue="tous"]').getAttribute("aria-pressed") === "true" })()`), await ev(`document.querySelectorAll(".as-so-grille a").length`));
await tape("zzzz"); dit("rien trouve : la page le dit", await ev(`!!document.querySelector(".as-so-vide h2")`));
await clique('[data-vue="tous"]'); await dors(1200); dit("choisir efface la recherche", await ev(`!document.querySelector(".as-so-cherche input").value`));
const LUS = JSON.parse(readFileSync("lib/sorties/sorties.json", "utf8"));
const pops = (await ev(ids)).map((i) => LUS.find((s) => s.id === +i)?.pop).filter(Boolean);
// La popularite est relue chaque jour : a peu de chose pres celle du depot.
dit("par popularite, du plus attendu au moins attendu", pops.length > 40 && pops[0] > 4 * pops.at(-1) && pops.every((v, i) => !i || v <= pops[i - 1] * 1.25), pops.slice(0, 6).join(" "));
await clique('[data-tri="date"]'); await dors(1100);
dit("de nouveau dans l'ordre des dates", JSON.stringify(await ev(ids)) === JSON.stringify(tous));
// On ouvre une fiche, on revient : la page comme on l'a laissee.
await clique(".as-so-nom"); await dors(900); await clique('[data-pas="1"]'); await dors(900); const avantFiche = await ev(nom);
await clique(".as-so-grille > li a"); await dors(3500); await ev("history.back()"); await attend(`/schedule\?vue=annee$/.test(location.href) && !!document.querySelector(".as-so-nom")`); await dors(900);
dit("revenir d'une fiche garde le mois", (await ev(nom)) === avantFiche, await ev(nom));
dit("la page ne deborde pas", await ev(`document.documentElement.scrollWidth <= innerWidth`));
dit("aucune erreur", !errs.length, errs.join("\n"));
chrome.kill(); process.exit(rates ? 1 : 0);
