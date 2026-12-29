/**
 * Les images du menu Chapitres (lib/watch/imagesChapitres.ts) : quand sont-elles pretes,
 * que coutent-elles, et la lecture en souffre-t-elle ? Une visite par lecteur, l'une apres
 * l'autre, jamais de boucle contre le site.
 *
 *   node tools/browser-check/chapitres-images.mjs <url de lecture> <lecteur>
 *
 * « page sur » lit l'adresse : si le lecteur refuse la video, la page passe seule a un autre.
 * SANS=1 : sans la fonction (economie de donnees simulee), pour comparer les coupures.
 * PROFIL=<dossier> : garde le navigateur d'une visite a l'autre, pour mesurer une reouverture.
 * TRACE=1 : chaque etape, avec son heure.
 * CAPTURE=<fichier.png> : le menu ouvert. SECONDES=40 : duree d'attente maximale.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, lecteur] = process.argv.slice(2);
if (!url || !lecteur) { console.error("usage : chapitres-images.mjs <url de lecture> <lecteur>"); process.exit(1); }
const PORT = Number(process.env.CDP_PORT || 9371);
const profil = process.env.PROFIL || mkdtempSync(join(tmpdir(), "aniscroll-chap-"));
const chrome = spawn(process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", ["--headless=new",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check",
  "--mute-audio", "--window-size=1600,900",
  // GPU=1 : la vraie carte graphique. Sans elle, Chrome saute la moitie des images de lui-meme.
  ...(process.env.GPU ? ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=vulkan", "--enable-features=Vulkan"] : []), "--autoplay-policy=no-user-gesture-required",
  "--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"],
  { stdio: "ignore" });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const fin = async (code) => { chrome.kill(); await dors(800); if (!process.env.PROFIL) try { rmSync(profil, { recursive: true, force: true }); } catch {} process.exit(code); };
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => fin(1));
process.on("uncaughtException", (e) => { console.error(e); fin(1); });
for (let i = 0; ; i++) {
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; }
  catch { if (i > 60) { console.error("Chrome ne repond pas"); await fin(1); } await dors(300); }
}
const onglet = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(onglet.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const att = new Map();
ws.onmessage = (m) => { const x = JSON.parse(m.data); if (att.has(x.id)) { att.get(x.id)(x); att.delete(x.id); } };
const send = (method, params = {}) => new Promise((res) => { const id = ++n; att.set(id, res); setTimeout(() => res({}), 8000); ws.send(JSON.stringify({ id, method, params })); });
const evalue = async (expression) =>
  (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;
await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
  if (${!!process.env.SANS}) Object.defineProperty(navigator, "connection", { get: () => ({ saveData: true, effectiveType: "4g" }) });
  const t = (window.__chap = { cree: null, pret: null, lecture: null, attentes: 0, avance: null, octets: 0 });
  try { new PerformanceObserver((l) => l.getEntries().forEach((x) => { if (t.lecture) (t.longues ||= []).push([Math.round(x.startTime), Math.round(x.duration)]); })).observe({ type: "longtask" }); } catch {}
  // Le decodeur cache : un <video> muet, hors du document.
  if (${!!process.env.TRACE}) {
    t.trace = []; const la = () => Math.round(performance.now()), f0 = window.fetch.bind(window);
    window.fetch = async (u, o) => { const suivi = o && o.priority === "low" && o.credentials === "omit"; const nom = String(u.url || u).split("?")[0].slice(-14);
      if (!suivi) return f0(u, o); const d = la(); t.trace.push([d, "demande " + nom]);
      const rep = await f0(u, o); const h = la(); o.signal.addEventListener("abort", () => t.trace.push([la(), "recu " + nom + " (reponse +" + (h - d) + ", statut " + rep.status + ")"])); return rep; };
    const W = window.Worker; window.Worker = class extends W { constructor(...a) { super(...a); t.trace.push([la(), "fil a part"]); } };
    const S = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { if (b instanceof Blob && /mpegurl/.test(b.type)) t.trace.push([la(), "video cachee prete a lire"]); if (b instanceof Blob && b.type === "image/jpeg") t.trace.push([la(), "IMAGE"]); return S(b); };
  }
  const create = document.createElement.bind(document);
  const caches = new Set();
  document.createElement = (nom, o) => { const e = create(nom, o); if (String(nom).toLowerCase() === "video") caches.add(e); return e; };
  setInterval(() => {
    const v = document.querySelector("[data-media-player] video");
    if (v && !v.__suivi) { v.__suivi = 1; v.addEventListener("waiting", () => { if (t.lecture) { t.attentes++; (t.quand ||= []).push([performance.now() / 1000, v.buffered.length ? v.buffered.end(v.buffered.length - 1) - v.currentTime : 0].map((x) => x.toFixed(1)).join(" s, avance ")); } }); }
    if (v && t.lecture) { const q = v.getVideoPlaybackQuality(), i = Math.floor((performance.now() - t.lecture) / 1000); (t.pertes ||= [])[i] = q.droppedVideoFrames; }
    if (v && !t.lecture && v.currentTime > 0.1 && !v.paused) t.lecture = performance.now();
    if (!t.cree && t.lecture) for (const c of caches) if (!c.isConnected && (c.src || c.srcObject) && c.preload === "auto" && c.muted) {
      t.cree = performance.now(); const b = v && v.buffered; t.avance = b && b.length ? Math.round(b.end(b.length - 1) - v.currentTime) : 0; }
    const imgs = [...document.querySelectorAll(".vds-chapters-radio-group img")].filter((i) => i.naturalWidth);
    if (!t.pret && imgs.length) { t.pret = performance.now(); t.nPret = imgs.length; t.nCh = document.querySelectorAll(".vds-chapter-radio").length; }
  }, 50);
})();` });
const adresse = new URL(url);
adresse.searchParams.set("server", lecteur);
await send("Page.navigate", { url: adresse.href });
const limite = Date.now() + Number(process.env.SECONDES || 40) * 1000;
let joue = false, e = {};
while (Date.now() < limite) {
  await dors(500);
  e = (await evalue(`(() => { const v = document.querySelector("[data-media-player] video"); return { ...window.__chap, src: !!v, pause: v?.paused, t: v?.currentTime, actif: new URL(location.href).searchParams.get("server"), barre: document.querySelectorAll(".vds-slider-chapter").length }; })()`)) || {};
  if (!joue && e.src && e.pause) { await evalue(`document.querySelector("[data-media-player] video").play().catch(()=>{})`); }
  if (e.lecture) joue = true;
  if (e.pret) break;
}
await dors(2500);
e = { ...e, ...(await evalue(`window.__chap`)) };
// Premiere visite : la fenetre des langues est devant, puis celle des nouveautes.
await evalue(`[...document.querySelectorAll("button")].find((b) => /Save my preferences|Enregistrer mes pr/i.test(b.textContent))?.click()`);
await dors(1200);
for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
await dors(700);
const souris = async (x, y, clic) => {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  if (clic) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
};
await souris(500, 400);
await dors(300);
const bouton = await evalue(`(() => { const r = document.querySelector(".vds-chapters-menu .vds-menu-button, .w2g-chapters-btn")?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; })()`);
if (bouton) await souris(bouton[0], bouton[1], true);
await dors(900);
const menu = await evalue(`[...document.querySelectorAll(".vds-chapter-radio")].map((r) => { const i = r.querySelector("img"); const b = i?.getBoundingClientRect(); return { texte: r.textContent, image: i ? i.naturalWidth + "x" + i.naturalHeight : null, affichee: b ? Math.round(b.width) + "x" + Math.round(b.height) : null }; })`);
if (process.env.CAPTURE) { const c = await send("Page.captureScreenshot", { format: "png" }); if (c.result?.data) writeFileSync(process.env.CAPTURE, Buffer.from(c.result.data, "base64")); }
const etat = await evalue(`(() => { const v = document.querySelector("[data-media-player] video"), q = v?.getVideoPlaybackQuality(); const b = v?.buffered; return { perdues: q?.droppedVideoFrames, vues: q?.totalVideoFrames, natif: !!b?.length && b.end(b.length - 1) - v.currentTime > 600 }; })()`);
const s = (x) => (x ? (x / 1000).toFixed(1) + " s" : "—");
console.log(`${lecteur} (page sur ${e.actif}) : lecture ${s(e.lecture)}, decodeur cache ${s(e.cree)} (${e.avance ?? "?"} s d'avance), images ${s(e.pret)}` +
  (e.pret && e.lecture ? ` soit ${((e.pret - e.lecture) / 1000).toFixed(1)} s apres le lancement` : "") + `, ${e.nPret ?? 0}/${e.nCh ?? "?"} chapitres, coupures ${e.attentes}${e.quand ? ` (a ${e.quand.join(" ; a ")})` : ""}, images perdues ${etat?.perdues}/${etat?.vues}, blocages apres le lancement ${(e.longues || []).length} (${(e.longues || []).reduce((a, x) => a + x[1], 0)} ms, dont ${(e.longues || []).filter((x) => e.cree && x[0] >= e.cree && x[0] <= (e.pret || Infinity)).reduce((a, x) => a + x[1], 0)} pendant les images), ${etat?.natif ? "AniZone (natif)" : "hls.js"}`);
console.log(JSON.stringify(menu));
if (process.env.TRACE) for (const [q, quoi] of (await evalue("window.__chap.trace")) || []) console.log("  ", (q / 1000).toFixed(2), quoi);
if (process.env.TRACE) console.log("   blocages", JSON.stringify(e.longues), "\n   images perdues, cumul par seconde de lecture", JSON.stringify(await evalue("window.__chap.pertes")),
  "\n   planche", JSON.stringify(await evalue(`performance.getEntriesByType("resource").filter((r) => /storyboard/.test(r.name)).map((r) => [Math.round(r.startTime), Math.round(r.responseEnd)])`)), "lecture", Math.round(e.lecture), "pret", Math.round(e.pret));
await fin(e.pret ? 0 : 2);
