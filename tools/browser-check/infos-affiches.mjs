// Usage : node tools/browser-check/infos-affiches.mjs <site> <largeur> <port cdp> [dossier de captures]
// LES INFOS SUR LES AFFICHES : le reglage, son apercu, l'accueil qui suit, les collisions, la pastille qui brille. ~45 s.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9471", caps = ""] = process.argv.slice(2);
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--lang=fr", ...(tel ? [] : ["--force-prefers-reduced-motion"])], { stdio: "ignore" });
setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 170_000);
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
let demandes = []; await cdp("Network.enable");
const suite = ws.onmessage; ws.onmessage = (m) => { suite(m); const d = JSON.parse(m.data); if (d.method === "Network.requestWillBeSent") demandes.push(d.params.request.url); };
const compte = (x) => demandes.filter((u) => u.includes(x)).length;
const bas = async () => { for (let y = 0; y < 9000; y += 500) { await ev(`scrollTo({ top: ${y}, behavior: "instant" })`); await dors(160); } await dors(1500); };
const N = (q) => ev(`document.querySelectorAll(${JSON.stringify(q)}).length`);

// PARTIE=1 : le reglage ; PARTIE=2 : les pages, tout allume. Sans rien : les deux.
const P = process.env.PARTIE;
if (P !== "2") {
await va("/fr", ".as-infos"); await photo("accueil-haut"); await bas();
console.log("     d'office :", compte("/v2/preview/"), "apercus,", compte("langues?ids"), "langues,", await N(".as-infos"), "affiches");
dit("d'office : pastille, note, Nouveau, rien d'autre", (await N(".as-infos .as-note")) > 10 && (await N(".as-infos .as-diffusion")) > 3 && (await N(".as-infos-bas em")) === 0 && compte("langues?ids") === 0);

await va("/fr/settings", "#posters .as-reg-affiche"); await ev(`document.querySelector("#posters").scrollIntoView()`); await dors(700); await photo("reglages");
const INT = (k) => `document.querySelector('[data-info="${k}"] [role=switch]')`, E = "#posters .as-reg-affiche .as-infos ";
const texte = () => ev(`document.querySelector("${E}").innerText.replace(/\\s+/g, " ")`), etat = async (i) => { await ev(`document.querySelectorAll("#posters [data-etat]")[${i}].click()`); await dors(400); return texte(); };
for (const k of ["dates", "episodes", "vf"]) { await ev(`${INT(k)}.click()`); await dors(120); }
const vus = [await etat(0)]; await photo("reglages-tout"); dit("Nouveau remplace la pastille", (await N(E + ".est-rose")) === 1 && (await N(E + ".as-diffusion")) === 0);
vus.push(await etat(1)); dit("a venir : pastille rouge", (await N(E + ".est-a-venir")) === 1); await photo("reglages-avenir"); vus.push(await etat(2)); await etat(1);
dit("une seule info en bas, selon l'etat", /Ép\. 13/.test(vus[0]) && !/épisodes/.test(vus[0]) && !/Ép\.|épisodes/.test(vus[1]) && /20\d\d|[a-zéû]{3,}/.test(vus[1]) && /28 épisodes/.test(vus[2]) && !/Ép\./.test(vus[2]), vus.join(" / "));
await ev(`${INT("episodes")}.click()`); await dors(200); const sansNb = [await etat(0), await etat(2)]; await ev(`${INT("episodes")}.click()`); await dors(200);
dit("les dates sans le nombre d'episodes", /Ép\. 13/.test(sansNb[0]) && !/épisodes/.test(sansNb[1]), sansNb.join(" / "));
const r0 = await ev(`(() => { const r = document.querySelector('[data-info="note"]').getBoundingClientRect(); return [r.left + 60, r.top + 20] })()`);
await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: r0[0], y: r0[1] }); await dors(300);
dit("survoler une ligne ne change rien", await ev(`[...document.querySelectorAll("${E} *")].every((e) => e.classList.contains("as-diffusion") || getComputedStyle(e).opacity === "1")`));
await etat(1); dit("la pastille brille, animations reduites comprises", await ev(`document.querySelector("${E} .as-diffusion").getAnimations({ subtree: true }).some((a) => a.playState === "running")`));
await ev(`document.querySelector('[data-info="vf"]').scrollIntoView({ block: "end" })`); await dors(500); await photo("reglages-colle");
dit("l'affiche reste sous les yeux", await ev(`(() => { const r = document.querySelector("#posters .as-reg-affiche").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })()`));

}
if (P !== "1") {
await cdp("Page.navigate", { url: site + "/fr" }); await dors(1500); await ev(`localStorage.setItem("aniscroll:affiche:infos", '{"dates":true,"episodes":true,"vf":true}')`);
demandes = []; await va("/fr", ".as-infos"); await bas();
dit("l'accueil suit, apres un rechargement", (await N(".as-infos-bas em")) > 10, await N(".as-infos-bas em"));
console.log("     tout allume :", compte("/v2/preview/"), "apercus,", compte("langues?ids"), "langues");
// Rien ne se chevauche dans une affiche.
const CHOC = `(() => { const mal = []; for (const c of document.querySelectorAll(".as-infos")) { if (!c.offsetWidth) continue; const p = c.parentElement, l = [...c.querySelectorAll("em, .as-diffusion"), ...p.querySelectorAll(":scope > :is(.as-etiquette, .as-point, .as-jouer, .as-ep-tag)")].filter((e) => e.offsetWidth).map((e) => [e.textContent || e.className, e.getBoundingClientRect()]); const b = c.getBoundingClientRect(); for (let i = 0; i < l.length; i++) { const r = l[i][1]; if (c.contains(c) && (r.left < b.left - 1 || r.right > b.right + 20)) mal.push("sort " + l[i][0]); for (let j = i + 1; j < l.length; j++) { const s = l[j][1]; if (r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1) mal.push(l[i][0] + " x " + l[j][0]); } } } return [...new Set(mal)].join(" ; ") })()`;
const chocs = async (nom) => { const c = await ev(CHOC); dit(`${nom} : rien ne se chevauche`, c === "", c); };
await chocs("accueil");
for (const s of ["moment"]) { await ev(`document.querySelector('[data-rangee="${s}"], #${s}')?.scrollIntoView({ block: "center" })`); await dors(700); await photo("accueil-" + s); }
for (const [nom, p] of [["tendances", "/en/anime/trending"], ["recents", "/en/anime/recent"], ["recherche", "/en/search/anime"], ["playlist", "/en/playlist/action"], ["programme", "/en/schedule"], ["fiche", "/en/anime/154587"]]) {
  await va(p, nom === "programme" ? ".as-programme-pastille" : ".as-infos"); if (nom === "fiche") { await ev(`document.querySelector(".as-infos").scrollIntoView({ block: "center" })`); } await dors(2500); await photo(nom); await chocs(nom);
}
// Apercu au survol eteint : les infos restent.
await ev(`localStorage.setItem("aniscroll:preview:enabled", "0")`); demandes = []; await va("/en/anime/trending", ".as-infos"); await dors(3000);
dit("apercu au survol eteint : les infos restent", (await N(".as-infos-bas em")) > 3, await N(".as-infos-bas em"));
}
dit("aucune erreur", !errs.length, errs.slice(0, 3).join("\n"));
chrome.kill(); process.exit(rates ? 1 : 0);
