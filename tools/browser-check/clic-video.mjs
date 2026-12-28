// Usage : node tools/browser-check/clic-video.mjs https://dev.aniscroll.com/fr/anime/<id> [attenteFicheMs]
//   EP=5 : cliquer le lien de l'episode 5 (liste de la fiche) au lieu de « Regarder ».
//   MOBILE=1 : telephone emule (4G). Le resultat dit aussi si la barre du haut (#nprogress) a paru.
//   POPUP=1 : ouvrir la fiche en pop-up depuis l'accueil (lien injecte, clic reel) ; les temps partent de l'ouverture.
//   BLOQUE='*voembed.net*' : panne simulee (adresses refusees) ; la bascule doit trouver un autre lecteur.
//   SEED_LS='{"cle":"valeur"}' : localStorage pose avant la fiche (lecteur retenu, ordre des langues...).
//   FRAMES=<dossier vide> : enregistre l'ecran image par image du clic a +3,5 s (ms.jpg), a lire avec frames-lumiere.py.
//   TOUT=<fichier> : toutes les requetes (debut, fin, ms depuis l ouverture).
//   MAX=30000 : attendre la 1re image jusque-la (bascule apres une panne), arret des qu elle parait.
//   REPRISE=300 : une position gardee de deux jours sur l episode vise.
//   SURVOL=300 : duree du survol avant le clic (600 par defaut).
//   DEPART=accueil EP=3 : lien de lecture pose sur l'accueil (« Continuer »), aucune fiche visitee.
//   DEPART=lecture EP=3 : depuis la page de lecture de l'episode EP-1, clic dans sa liste d'episodes.
//   DEPART=suivant EP=3 : meme depart, la video est menee a sa fin : bouton « suivant » (ou enchainement).
//   La ligne BILAN compte /source, cartes, Worker et octets, du debut du geste a l'image.
//   GPU=1 : avec la carte graphique (sinon rendu logiciel : la lumiere d'ambiance y bloque parfois 1 s).
// Fiche -> attente (prechauffage) -> survol « Regarder » -> clic : temps jusqu'a la 1re image, segments demandes apres le clic.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, attenteFiche = "8000"] = process.argv.slice(2);
const PORT = 9362;
const ANI = (url.match(/anime\/(\d+)/) || [])[1];
const chrome = spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`,
  "--no-first-run", ...(process.env.GPU ? [] : ["--disable-gpu"]), "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1600,900",
], { stdio: "ignore" });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); const reqs = []; const fin = new Map(); const errs = []; const cadres = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && wait.has(msg.id)) { wait.get(msg.id)(msg); wait.delete(msg.id); }
  else if (msg.method === "Page.screencastFrame") {
    cadres.push({ t: msg.params.metadata.timestamp * 1000, data: msg.params.data });
    ws.send(JSON.stringify({ id: ++n, method: "Page.screencastFrameAck", params: { sessionId: msg.params.sessionId } }));
  }
  else if (msg.method === "Runtime.exceptionThrown") errs.push(msg.params.exceptionDetails?.exception?.description?.slice(0, 300));
  else if (msg.method === "Network.requestWillBeSent") reqs.push({ t: Date.now(), url: msg.params.request.url, plage: msg.params.request.headers?.Range || msg.params.request.headers?.range || "", id: msg.params.requestId, pile: (function f(st){ return st ? st.callFrames.slice(0,6).map(c => `${c.functionName||'?'}@${c.url.split('/').pop()}:${c.lineNumber}:${c.columnNumber}`).join(' < ') + (st.parent ? ' || ' + (st.parent.description||'') + ' ' + f(st.parent) : '') : ''; })(msg.params.initiator?.stack) });
  else if (msg.method === "Network.loadingFinished") fin.set(msg.params.requestId, "fini " + msg.params.encodedDataLength + " o @" + Date.now());
  else if (msg.method === "Network.loadingFailed") fin.set(msg.params.requestId, "ECHEC " + msg.params.errorText + (msg.params.canceled ? " (annule)" : "") + " @" + Date.now());
};
const cdp = (method, params = {}) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await cdp("Runtime.evaluate", { expression: expr, returnByValue: true })).result?.result?.value;

await cdp("Network.enable");
// Les « Nouveautes » s'ouvrent sur un profil neuf et prennent le clic : toujours bloquees.
await cdp("Network.setBlockedURLs", { urls: ["*changelog-popup*", ...(process.env.BLOQUE ? process.env.BLOQUE.split(",") : [])] });
await cdp("Runtime.enable");
await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });
await cdp("Page.enable");
// MOBILE=1 : telephone (390x844, tactile, 4G ~9 Mbit/s 60 ms)
const MOBILE = !!process.env.MOBILE;
if (MOBILE) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cdp("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
  await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Mobile Safari/537.36" });
  await cdp("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
}
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { window.__del = []; window.__tl = []; const T = (x) => window.__tl.push(Math.round(performance.now()) + ' ' + x); const ab = SourceBuffer.prototype.appendBuffer; SourceBuffer.prototype.appendBuffer = function (b) { T('append ' + (b.byteLength||0)); return ab.call(this, b); }; const ams = MediaSource.prototype.addSourceBuffer; MediaSource.prototype.addSourceBuffer = function (m) { T('addSourceBuffer ' + m); return ams.call(this, m); }; for (const e of ['loadstart','loadedmetadata','loadeddata','canplay','playing','waiting','seeking','seeked']) document.addEventListener(e, (ev) => { if (ev.target.tagName === 'VIDEO' && !/apercu/.test(ev.target.currentSrc)) T('video ' + e + ' rs' + ev.target.readyState); }, true); window.__clic = () => T('CLIC'); { const dct = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'); Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get() { return dct.get.call(this); }, set(x) { if (this.isConnected) T('SAUT ' + dct.get.call(this).toFixed(2) + ' -> ' + Number(x).toFixed(2) + ' :: ' + (new Error().stack || '').split('\\n').slice(2, 7).map(l => l.trim().replace(/https?:[^ ]*\\//, '')).join(' < ')); dct.set.call(this, x); } }); } try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__tl.push(Math.round(e.startTime) + ' LONGTASK ' + Math.round(e.duration) + 'ms ' + (e.attribution?.[0]?.containerSrc || '')); }).observe({ type: 'longtask', buffered: true }); } catch {} const d = Map.prototype.delete; Map.prototype.delete = function (k) { if (typeof k === 'string' && k.startsWith('${ANI}:') && this.has(k)) window.__del.push(Math.round(performance.now()) + ' ' + k + ' ' + location.pathname + ' :: ' + (new Error().stack || '').split('\\n').slice(2, 7).map(x => x.trim().replace(/https?:[^ ]*\\//, '')).join(' < ')); return d.call(this, k); }; })()` });
if (process.env.REPRISE) {
  // Une position gardee il y a deux jours : hors de la seance en cours.
  const cle = `${ANI}:${process.env.EP || 1}`;
  process.env.SEED_LS = JSON.stringify({
    ...JSON.parse(process.env.SEED_LS || "{}"),
    "aniscroll:progress": { [cle]: { time: Number(process.env.REPRISE), duration: 1470, updatedAt: Date.now() - 2 * 864e5, watched: 290 } },
  });
}
if (process.env.SEED_LS) {
  await cdp("Page.navigate", { url: new URL(url).origin + "/robots.txt" });
  await dors(1500);
  for (const [k, v] of Object.entries(JSON.parse(process.env.SEED_LS)))
    await ev(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === "string" ? v : JSON.stringify(v))})`);
}
const POPUP = !!process.env.POPUP;
const DEPART = process.env.DEPART || "";
const lecture = (ep) => `/fr/anime/watch/${ANI}/watch?id=megaplay-${ANI}-${ep}&num=${ep}`;
let tOuvre = 0;
if (POPUP) {
  await cdp("Page.navigate", { url: new URL(url).origin + "/fr" });
  await dors(7000);
  await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /Compris/.test(b.innerText))?.click()`);
  await ev(`(() => { const a = document.createElement('a'); a.href = ${JSON.stringify(new URL(url).pathname)}; a.textContent = 'fiche'; a.id = 'banc-lien'; a.style.cssText = 'position:fixed;left:300px;top:300px;width:80px;height:80px;z-index:99999'; document.body.appendChild(a); })()`);
  reqs.length = 0;
  tOuvre = Date.now();
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 340, y: 340 });
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: 340, y: 340, button: "left", clickCount: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: 340, y: 340, button: "left", clickCount: 1 });
  await ev(`document.getElementById('banc-lien')?.remove()`);
} else if (DEPART === "accueil") {
  await cdp("Page.navigate", { url: new URL(url).origin + "/fr" });
  await dors(7000);
  await ev(`(() => { const a = document.createElement('a'); a.href = ${JSON.stringify(lecture(process.env.EP))}; a.textContent = 'lecture'; a.id = 'banc-lien'; a.style.cssText = 'position:fixed;left:300px;top:300px;width:80px;height:80px;z-index:99999'; a.onclick = (e) => { e.preventDefault(); window.next.router.push(a.getAttribute('href').replace(/^\\/fr/, '/en')); }; document.body.appendChild(a); })()`);
  tOuvre = Date.now();
} else if (DEPART) {
  tOuvre = Date.now();
  await cdp("Page.navigate", { url: new URL(url).origin + lecture(Number(process.env.EP) - 1) });
  for (let i = 0; i < 100; i++) { await dors(200); if (await ev(`[...document.querySelectorAll('[data-media-player] video')].some(v => v.readyState >= 2)`)) break; }
} else {
  tOuvre = Date.now();
  await cdp("Page.navigate", { url });
  await dors(3000);
}
await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /Compris/.test(b.innerText))?.click()`);
await dors(Number(attenteFiche));
const seg = (u) => /\.(ts|m4s|mp4)(\?|$)|seg-|\/hls\/|\.jpg\?|frag/i.test(u) && !/\.m3u8/.test(u) && !/_next|\/api\//.test(u);
const t00 = tOuvre;
console.log("segments pendant la fiche :", reqs.filter((r) => seg(r.url)).map((r) => `+${r.t - t00}ms ${r.url.slice(0, 90)} -> ${(fin.get(r.id) || "en cours").replace(/@(\d+)/, (_, x) => "@+" + (x - t00) + "ms")}`));
{
  // Ce qui est PRET avant tout geste : segments finis, octets, et a quel moment.
  const prets = reqs.filter((r) => seg(r.url) && /^fini/.test(fin.get(r.id) || ""));
  const oct = prets.reduce((s, r) => s + Number(fin.get(r.id).match(/fini (\d+)/)[1]), 0);
  const quand = Math.max(0, ...prets.map((r) => Number(fin.get(r.id).match(/@(\d+)/)[1]) - t00));
  console.log(`PRET AVANT LE CLIC : ${prets.length} segment(s), ${(oct / 1e6).toFixed(1)} Mo, a +${quand} ms de l'ouverture`);
}
const EP = process.env.EP;
if (EP && DEPART !== "accueil" && DEPART !== "suivant") {
  // La liste est dans l'onglet « Episodes » de la fiche, montee au defilement.
  await ev(`[...document.querySelectorAll('button, [role=tab]')].find(b => /^(Épisodes|Episodes)/.test(b.innerText.trim()))?.click()`);
  await dors(1200);
  for (let i = 0; i < 15; i++) {
    const ok = await ev(`(() => { const a = document.querySelector('a[href*="/anime/watch/"][href*="num=${EP}"]'); if (a) { a.scrollIntoView({ block: 'center' }); return true; } window.scrollBy(0, innerHeight * 0.8); return false; })()`);
    await dors(700);
    if (ok) break;
  }
}
if (DEPART === "lecture" || DEPART === "suivant")
  await ev(`(() => { const v = document.querySelector('[data-media-player] video'); window.__src0 = v?.currentSrc; if (v) { v.muted = true; v.play().catch(() => {}); } })()`);
if (DEPART === "suivant") {
  await ev(`(() => { const v = document.querySelector('[data-media-player] video'); if (v) v.currentTime = v.duration - 45; })()`);
  await dors(Number(process.env.FIN || 12000));
}
const LIEN = DEPART === "suivant" ? `(() => { const b = [...document.querySelectorAll('[data-media-player] button, [data-media-player] a')].find(x => /suivant|next/i.test((x.getAttribute('aria-label') || '') + ' ' + (x.title || '') + ' ' + x.innerText) && x.getBoundingClientRect().width > 0); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2, href: b.innerText || b.getAttribute('aria-label') }; })()` : `(() => { const a = [...document.querySelectorAll(${EP ? `'a[href*="/anime/watch/"][href*="num=${EP}"]'` : `'a[href*="/anime/watch/${ANI}/"]'`})].filter(x => x.getBoundingClientRect().width > 0).sort((x, y) => !!y.closest('[role=dialog]') - !!x.closest('[role=dialog]'))[0]; if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2, href: a.getAttribute('href') }; })()`;
let box = await ev(LIEN);
// Le bouton n'est pas encore la : personne ne peut cliquer, on l'attend.
for (let i = 0; i < 50 && !box; i++) { await dors(100); box = await ev(LIEN); }
console.log("api pendant la fiche :", reqs.filter((r) => /\/api\/v2\/(source|availability|fiche\/X)|m3u8/.test(r.url)).map((r) => `+${r.t - t00}ms ${r.url.replace(/^https?:\/\/[^/]+/, "").slice(0, 80)} -> ${(fin.get(r.id) || "en cours").replace(/@(\d+)/, (_, x) => "@+" + (x - t00) + "ms")}`));
console.log("bouton :", box?.href);
if (!box) { chrome.kill(); process.exit(1); }
const tGeste = DEPART ? Date.now() : tOuvre;
if (DEPART) console.log("sous la souris :", await ev(`(() => { const e = document.elementFromPoint(${box.x}, ${box.y}); return e && e.tagName + " " + (e.closest("a")?.getAttribute("href") || e.closest("button")?.getAttribute("aria-label") || String(e.className).slice(0, 80)) + " | dialogue : " + (document.querySelector("[role=dialog]")?.innerText || "").slice(0, 60); })()`));
if (process.env.PHOTO) writeFileSync(process.env.PHOTO, Buffer.from((await cdp("Page.captureScreenshot", { format: "jpeg", quality: 60 })).result.data, "base64"));
await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
await dors(Number(process.env.SURVOL || 600));
console.log("api au survol :", reqs.filter((r) => r.t > Date.now() - 700 && /\/api\/v2|m3u8|\.ts\?/.test(r.url)).map((r) => r.url.replace(/^https?:\/\/[^/]+/, "").slice(0, 80)));
if (process.env.FRAMES) await cdp("Page.startScreencast", { format: "jpeg", quality: 70, maxWidth: 1280, maxHeight: 720 });
console.log("blocages avant le clic :", await ev("window.__tl.filter(x => / LONGTASK | addSourceBuffer video/.test(x)).join(' | ')"));
await ev("window.__clic()");
const t0 = Date.now();
if (MOBILE) {
  await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x, y: box.y }] });
  await dors(90);
  await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
} else {
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
}
let couvAvant = null;
let tUrl = null, tVideo = null, tImage = null, tJoue = null, vuChargement = false, vuRoue = false, tBarre = null, tSquelette = null;
const MAX = Number(process.env.MAX || 0);
for (let i = 0; MAX ? Date.now() - t0 < MAX && !tImage : i < 300 && !tJoue; i++) {
  const s = await ev(`(() => { const v = [...document.querySelectorAll('video')].find(x => !/apercu/.test(x.currentSrc || x.src || '') && !(window.__src0 && x.currentSrc === window.__src0)); const zone = document.querySelector('[data-media-player], .aspect-video'); const tx = zone?.innerText || ''; return { quoi: (tx.match(/.{0,40}(Chargement|Loading).{0,40}/s) || [''])[0], p: location.pathname, v: !!v, rs: v ? v.readyState : -1, ct: v ? v.currentTime : 0, txt: /Chargement|Loading/.test(document.querySelector('[data-media-player], .aspect-video')?.innerText || ''), roue: !!document.querySelector('.aspect-video svg.animate-spin, .aspect-video [class*=spin]'), barre: !!document.querySelector('#nprogress .bar'), squelette: !!document.querySelector('[data-route-skeleton], .as-route-skeleton') }; })()`);
  const dt = Date.now() - t0;
  // Ce qui couvre la video, et la lumiere : une ligne a chaque changement.
  const couv = await ev(`(() => { const q = (x) => document.querySelector(x); const o = (e) => e ? (+getComputedStyle(e).opacity).toFixed(1) : '-'; const im = q('.as-poster'); const am = q('.ambientlight__projectors')?.parentElement; return 'premiere ' + o(q('.as-premiere')) + ' | voile ' + o(q('.as-cover')) + ' | vignette ' + o(im) + (im ? (im.complete && im.naturalWidth ? ' chargee' : ' en route') : '') + ' | halo ' + o(am) + ' x' + document.querySelectorAll('.ambientlight__projectors').length + ' | roue ' + (q('.vds-buffering-indicator') ? getComputedStyle(q('.vds-buffering-indicator')).display + o(q('.vds-buffering-indicator svg')) : '-') + ' | lance ' + !!q('[data-started]'); })()`);
  if (couv !== couvAvant) { console.log(`ECRAN +${dt} ms : ${couv}`); couvAvant = couv; }
  if (!tUrl && s?.p?.includes("/watch/")) tUrl = dt;
  if (s?.txt) { if (!vuChargement) console.log('CHARGEMENT a', Date.now() - t0, 'ms :', JSON.stringify(s.quoi)); vuChargement = true; }
  if (s?.roue) vuRoue = true;
  if (s?.barre && tBarre == null) tBarre = dt;
  if (s?.squelette && tSquelette == null) tSquelette = dt;
  if (!tVideo && s?.v) tVideo = dt;
  if (!tImage && s?.rs >= 2) tImage = dt;
  if (!tJoue && s?.rs >= 2 && s?.ct > 0.05) tJoue = dt;
  await dors(20);
}
/* APRES=<ms> : la lecture continue-t-elle sans coupure ? Position, etat et
   pause de CHAQUE <video> de la page, toutes les 500 ms (15/12/2026 : segment
   pris « debut seul » par la fiche, la suite doit arriver a temps). */
if (Number(process.env.APRES) > 0) {
  // Profil neuf : le lecteur attend souvent un appui sur lecture ; on le fait, muet.
  await ev(`(() => { const v = [...document.querySelectorAll('video')].find((x) => /^blob:/.test(x.currentSrc)); if (v) { v.muted = true; v.play().catch(() => {}); } })()`);
  for (let i = 0; i < Number(process.env.APRES) / 500; i++) {
    console.log(`  +${Date.now() - t0} ms`, await ev(`JSON.stringify([...document.querySelectorAll('video')].map((v) => [(v.currentSrc || '').slice(0, 20), +v.currentTime.toFixed(2), v.readyState, v.paused, v.isConnected]))`));
    await dors(500);
  }
}
console.log(`URL ${tUrl} ms | <video> ${tVideo} ms | 1re image ${tImage} ms | lecture ${tJoue} ms | « Chargement » vu: ${vuChargement} | roue vue: ${vuRoue} | barre du haut: ${tBarre == null ? 'jamais' : tBarre + ' ms'} | squelette: ${tSquelette == null ? 'jamais' : tSquelette + ' ms'}`);
if (process.env.FRAMES) {
  await dors(Math.max(0, 3500 - (Date.now() - t0)));
  await cdp("Page.stopScreencast");
  for (const c of cadres) writeFileSync(join(process.env.FRAMES, String(Math.max(0, Math.round(c.t - t0))).padStart(5, "0") + ".jpg"), Buffer.from(c.data, "base64"));
  const b = await ev(`(() => { const r = document.querySelector('[data-media-player]')?.getBoundingClientRect(); return r && [r.x / innerWidth, r.y / innerHeight, r.right / innerWidth, r.bottom / innerHeight]; })()`);
  writeFileSync(join(process.env.FRAMES, "lecteur.json"), JSON.stringify(b));
  console.log(`IMAGES D'ECRAN : ${cadres.length}`);
}
{
  const g = reqs.filter((r) => r.t >= tGeste && r.t <= t0 + (tJoue ?? (MAX ? tImage ?? MAX : 10000)));
  const nb = (re) => g.filter((r) => re.test(r.url)).length;
  const mo = (x) => (x.reduce((s, r) => s + Number((fin.get(r.id) || "").match(/fini (\d+)/)?.[1] || 0), 0) / 1e6).toFixed(1);
  const v = await ev(`(() => { const x = document.querySelector('[data-media-player] video'); return x ? { ct: +x.currentTime.toFixed(2), h: x.videoHeight, q: location.search } : null; })()`);
  console.log(`BILAN image ${tImage} | joue ${tJoue} | position ${v?.ct} | ${v?.h}p | source ${nb(/\/api\/v2\/source/)} | carte ${nb(/\/api\/v2\/availability/)} | worker ${nb(/proxy\.aniscroll/)} | Mo video avant clic ${mo(g.filter((r) => r.t < t0 && seg(r.url)))} | flux ${[...new Set(g.filter((r) => /m3u8/.test(r.url)).map((r) => new URL(r.url).host))].join(",")}`);
}
const apres = reqs.filter((r) => r.t >= t0);
console.log("segments apres le clic :", apres.filter((r) => seg(r.url)).map((r) => `${r.t - t0}ms ${r.url.slice(0, 90)}`).slice(0, 6));
if (process.env.TOUT) writeFileSync(process.env.TOUT, reqs.map((r) => `+${r.t - tOuvre} ${(fin.get(r.id) || "en cours").replace(/@(\d+)/, (_, x) => "@+" + (x - tOuvre))} ${r.plage ? "[" + r.plage + "] " : ""}${r.url.slice(0, 160)}`).join("\n"));
console.log("api apres le clic :", apres.filter((r) => /\/api\/v2|_next\/data|\.m3u8|seasons|chunks|hls/.test(r.url) && !/cover|\.ts\?/.test(r.url)).map((r) => `${r.t - t0}ms ${r.url.replace(/^https?:\/\/[^/]+/, "").slice(0, 90)}`).slice(0, 30));
for (const r of apres.filter((r) => /api\/v2\/source/.test(r.url))) console.log("PILE", r.t - t0, r.url.slice(-50), "\n   ", r.pile.slice(0, 900));
console.log("CHRONO :", JSON.stringify((await ev("(() => { const tl = window.__tl.slice().sort((a, b) => +a.split(' ')[0] - +b.split(' ')[0]).filter(x => !/ append /.test(x)); const i = tl.findIndex(x => / CLIC$/.test(x)); const b = +tl[i].split(' ')[0]; return tl.slice(i).slice(0, 40).map(x => (+x.split(' ')[0] - b) + 'ms ' + x.split(' ').slice(1).join(' ')); })()")), null, 1));
console.log("SUPPRESSIONS :", JSON.stringify(await ev("window.__del"), null, 1));
if (process.env.GPU) console.log("carte :", await ev(`(() => { const g = document.createElement('canvas').getContext('webgl'); const x = g?.getExtension('WEBGL_debug_renderer_info'); return x && g.getParameter(x.UNMASKED_RENDERER_WEBGL); })()`));
console.log("niveau :", await ev(`(() => { const v = document.querySelector('video'); return v ? v.videoWidth + 'x' + v.videoHeight : null; })()`));
console.log("erreurs :", errs.slice(0, 5));
chrome.kill();
process.exit(0);
