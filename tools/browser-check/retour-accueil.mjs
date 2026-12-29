// Usage : node tools/browser-check/retour-accueil.mjs <site> [connecte] [modifie] [panne]
// LE RETOUR A L'ACCUEIL (19/12/2026). Accueil defile (diapo 3, rangee decalee)
// -> planning -> Retour, puis planning -> lien Accueil. Pour chaque arrivee : delai
// jusqu'a la page, jusqu'aux affiches visibles, requetes refaites, squelettes vus,
// defilement, diapo, rangee. `connecte` : session et AniList SIMULES dans ce
// navigateur (rien ne part vers AniList) ; `modifie` : la liste
// change avant chaque retour (affichee tout de suite, puis relue) ; `panne` : et
// AniList repond 500 (la copie doit rester).
// Une visite par execution : ne pas boucler.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, ...modes] = process.argv.slice(2);
if (!site) { console.error("usage : retour-accueil.mjs <site> [connecte] [panne]"); process.exit(2); }
const connecte = modes.includes("connecte"), panne = modes.includes("panne"), modifie = panne || modes.includes("modifie");
const PORT = 9377, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--window-size=1600,900"], { stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, enPanne = false; const wait = new Map(), reqs = [], errs = [];
const cdp = (method, params = {}) => new Promise((res) => { const k = ++n; wait.set(k, res); ws.send(JSON.stringify({ id: k, method, params })); });
const SESSION = { user: { name: "parcours", username: "parcours", role: "user", token: "simule", id: 1, version: "1.0.1", image: { large: "", medium: "" }, list: [] }, expires: "2099-01-01T00:00:00Z" };
const media = (id) => ({ id, status: "RELEASING", nextAiringEpisode: { timeUntilAiring: 90000, episode: 5 }, title: { english: "Simule " + id, romaji: "Simule " + id, userPreferred: "Simule " + id }, episodes: 12, coverImage: { large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587-qQTzQnEJJ3oB.jpg", extraLarge: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg" } });
const liste = (status, ids) => ({ status, name: status, entries: ids.map((id) => ({ id, mediaId: id, status, progress: 2, score: 0, media: media(id) })) });
const LISTES = { data: { Page: { recommendations: [20, 22, 24].map((id) => ({ mediaRecommendation: media(id) })) }, anime: { lists: [liste("CURRENT", [1, 5, 6, 7, 8]), liste("PLANNING", [30, 31, 32])] } } };
ws.onmessage = (m) => {
  const d = JSON.parse(m.data), p = d.params;
  if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); }
  else if (d.method === "Network.requestWillBeSent") reqs.push({ url: p.request.url, m: p.request.method, corps: p.request.postData || "" });
  else if (d.method === "Runtime.exceptionThrown") errs.push(p.exceptionDetails?.exception?.description?.slice(0, 300));
  else if (d.method === "Fetch.requestPaused") {
    const u = p.request.url; let code = 200, corps = {};
    if (/graphql\.anilist/.test(u)) { if (enPanne) code = 500; corps = enPanne ? { errors: [{}] } : /withRecs/.test(p.request.postData || "") ? LISTES : { data: null }; }
    else if (/auth\/session/.test(u)) corps = SESSION;
    else if (/account\/sync/.test(u)) corps = { data: [], revs: {} };
    cdp("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: code, responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*, authorization, content-type" }, { name: "Access-Control-Allow-Methods", value: "*" }], body: Buffer.from(JSON.stringify(corps)).toString("base64") });
  }
};
const ev = async (e) => { const r = await cdp("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); return r.result?.result?.value; };
for (const c of ["Network.enable", "Runtime.enable", "Page.enable"]) await cdp(c);
if (connecte) await cdp("Fetch.enable", { patterns: ["*/api/auth/session*", "*/api/v2/account/*", "*/api/user/*", "https://graphql.anilist.co/*"].map((urlPattern) => ({ urlPattern })) });
await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__etat = () => {
  const acc = !!document.querySelector('[data-rangee=moment] .as-rg-defile');
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const cartes = [...document.querySelectorAll('[data-anime-preview]')].filter(vis);
  const pleines = cartes.filter((c) => { const i = c.querySelector('img'); return i && i.complete && i.naturalWidth && +getComputedStyle(i).opacity > 0.9; });
  const pilules = [...document.querySelectorAll('button[aria-label^="Go to trending"]')];
  return { acc, cartes: cartes.length, pleines: pleines.length, sk: [...document.querySelectorAll('.animate-pulse')].filter(vis).length + (document.querySelector('.as-route-skeleton') ? 100 : 0), y: Math.round(scrollY), h: document.body.scrollHeight, liste: document.querySelectorAll('[data-rangee=series] [data-anime-preview]').length, onglets: [...document.querySelectorAll('.as-onglets')].map((e) => e.dataset.onglet).join(), diapo: pilules.findIndex((b) => b.querySelector('span')), rangee: Math.round(document.querySelector('[data-rangee=moment] .as-rg-defile')?.scrollLeft || 0), sections: [...document.querySelectorAll('[data-rangee]')].map((e) => e.dataset.rangee).join(',') };
};
window.__suis = (action) => new Promise((fin) => { const t0 = performance.now(); const o = { page: null, images: null, sk: 0 };
  const f = () => { const e = window.__etat(), t = Math.round(performance.now() - t0);
    if (e.acc) { o.page ??= t; if (o.images == null && e.cartes && e.cartes === e.pleines) o.images = t; }
    o.sk = Math.max(o.sk, e.sk); if (t > 5000) fin({ ...o, fin: e }); else requestAnimationFrame(f); };
  action(); requestAnimationFrame(f); });` });
await cdp("Page.navigate", { url: site + "/robots.txt" }); await dors(1500);
await ev(`localStorage.setItem("artplayer_settings", ${JSON.stringify(JSON.stringify({ x: { aniId: 21, episode: 3, watchId: "megaplay-21-3", provider: "watch", aniTitle: "TEMOIN", title: "E3", createdAt: new Date().toISOString() } }))}); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true }))`);
await cdp("Page.navigate", { url: site + "/fr" }); await dors(8000);
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /Compris/.test(b.innerText))?.click()`);
await ev(`document.querySelector('button[aria-label="Go to trending 3"]')?.click()`);
await ev(`document.querySelector('[data-rangee=moment] [data-onglet=finies]').click(); document.querySelector('[data-rangee=series] [data-onglet=encours]')?.click()`); await dors(600);
await ev(`(() => { const r = document.querySelector('[data-rangee=moment] .as-rg-defile'); r.scrollIntoView({ block: 'center' }); r.scrollLeft = 500; })()`);
await dors(2500);
console.log("depart      ", JSON.stringify(await ev("window.__etat()")));
let de0 = 0;
async function mesure(nom, action) {
  await ev(`window.next.router.push("/en/schedule").then(() => 1)`); await dors(3000);
  if (modifie) {
    LISTES.data.anime.lists[0].entries.unshift({ id: 900 + de0, mediaId: 900 + de0, status: "CURRENT", progress: 1, score: 0, media: media(900 + de0++) });
    await ev(`window.dispatchEvent(new CustomEvent("aniscroll:userlist", { detail: { modif: true } }))`);
  }
  if (panne) enPanne = true;
  const de = reqs.length;
  const r = await ev(`window.__suis(() => { ${action} })`);
  const faites = reqs.slice(de).filter((q) => q.m !== "OPTIONS").map((q) => /graphql/.test(q.url) ? "anilist" + (/withRecs/.test(q.corps) ? ":listes" : "") : new URL(q.url).host === new URL(site).host ? new URL(q.url).pathname.replace(/\/_next\/data\/[^/]+/, "/_next/data") : null).filter((x) => x && (/^anilist/.test(x) || /^\/_next\/data|etc\/recent/.test(x)));
  console.log(nom.padEnd(12), `page ${r?.page} ms, affiches ${r?.images} ms, squelettes ${r?.sk}, requetes [${faites}]`, JSON.stringify(r?.fin));
}
await mesure("retour", "history.back()");
await mesure("lien", `window.next.router.push("/en")`);
console.log("erreurs :", [...new Set(errs)].slice(0, 5));
chrome.kill(); process.exit(0);
