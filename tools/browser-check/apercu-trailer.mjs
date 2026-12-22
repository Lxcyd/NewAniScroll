// Usage : node tools/browser-check/apercu-trailer.mjs https://dev.aniscroll.com/fr [sortie.json]
// VITESSE DE LA BANDE-ANNONCE AU SURVOL (20/12/2026). Un vrai survol (souris CDP)
// sur N affiches, puis retour sur la precedente. Pour chacune, en ms depuis le
// DERNIER mouvement de souris :
//   carte = la carte existe | image = la video est montree | bouge = elle avance
// « bouge » est remonte depuis l'horloge du lecteur (recu a t, position p →
// demarrage a t - p), ses messages n'arrivant que toutes les ~250 ms.
// Puis balayage rapide et sortie : aucun lecteur ne doit jouer ni s'entendre.
//   N=8            nombre d'affiches          IDS=1,2,3  affiches imposees
//   SON_REFUSE=1   Chrome sans lecture auto   SEED_LS    localStorage (JSON)
//   DUMP=1         tous les messages des lecteurs
//   CAPTURES=dir   image par image a l'apparition de chaque carte
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, sortie] = process.argv.slice(2);
const N = Number(process.env.N || 8);
const PORT = Number(process.env.CDP_PORT || 9371);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`,
  "--no-first-run", "--mute-audio", "--window-size=1600,900", "--hide-scrollbars",
  ...(process.env.SON_REFUSE ? [] : ["--autoplay-policy=no-user-gesture-required"]),
], { stdio: "ignore" });
process.on("uncaughtException", (e) => { console.error(e); chrome.kill(); process.exit(1); });
for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await dors(300); } }
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); const errs = [];
let trames = null, passage = 0;
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); }
  else if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails?.exception?.description?.slice(0, 300));
  else if (d.method === "Page.screencastFrame") {
    trames?.push({ t: d.params.metadata.timestamp * 1000, png: d.params.data });
    cdp("Page.screencastFrameAck", { sessionId: d.params.sessionId });
  }
};
const cdp = (method, params = {}) => new Promise((res) => { const k = ++n; wait.set(k, res); ws.send(JSON.stringify({ id: k, method, params })); });
const ev = async (e) => (await cdp("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
const souris = (x, y) => cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons: 0 });
for (const c of ["Runtime.enable", "Page.enable", "Network.enable"]) await cdp(c);
const version = (await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()))["User-Agent"];
await cdp("Network.setUserAgentOverride", { userAgent: version.replace("HeadlessChrome", "Chrome") });

await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
  if (window !== top) return;
  for (const [k, v] of Object.entries(${process.env.SEED_LS || "{}"})) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  const J = (window.__j = { msgs: [], vues: [], move: 0, dernier: {} });
  const scene = (f) => !!f.closest("[data-preview-popup]");
  addEventListener("pointermove", () => (J.move = performance.now()), true);
  addEventListener("message", (e) => {
    if (!/youtube/.test(e.origin)) return;
    let d; try { d = JSON.parse(e.data); } catch { return; }
    const i = [...document.querySelectorAll("iframe")].find((f) => f.contentWindow === e.source);
    if (!i) return;
    i.__n ??= (window.__nf = (window.__nf || 0) + 1);
    const info = d.info && typeof d.info === "object" ? d.info : {};
    const etat = d.event === "onStateChange" ? d.info : info.playerState;
    const m = { t: performance.now(), f: i.__n, s: scene(i), ev: d.event, p: info.currentTime, e: etat, muet: info.muted, id: info.videoData?.video_id };
    const l = (J.dernier[i.__n] ??= { s: m.s });
    if (etat !== undefined) l.e = etat; if (m.muet !== undefined) l.muet = m.muet; if (m.id) l.id = m.id; if (m.p !== undefined) l.p = m.p;
    J.msgs.push(m);
  });
  let avant = "";
  const tour = () => {
    const carte = !!document.querySelector(".as-preview-root");
    const f = [...document.querySelectorAll("[data-preview-popup] iframe")].find((i) => i.closest("[data-preview-popup]").style.opacity !== "0");
    const g = [...document.querySelectorAll("iframe")].some((i) => /blur/.test(i.parentElement.style.filter) && i.parentElement.style.opacity === "1");
    const v = carte + "|" + (f ? (f.__n ?? "?") : "") + g;
    if (v !== avant) { avant = v; J.vues.push({ t: performance.now(), carte, f: f ? f.__n ?? 0 : 0, g }); }
    requestAnimationFrame(tour);
  };
  requestAnimationFrame(tour);
})()` });

await cdp("Page.navigate", { url });
for (let i = 0; i < 60 && (await ev("document.readyState")) !== "complete"; i++) await dors(500);
await dors(5000);
await ev(`(() => { for (const b of document.querySelectorAll("button")) if (/^(Compris.*|Continuer|Terminer|Fermer|Plus tard|Valider.*)$/i.test((b.textContent || "").trim())) b.click(); })()`);
await dors(1500);
const impose = (process.env.IDS || "").split(",").filter(Boolean);
// Des affiches de toutes les rangees ; chacune est ramenee au milieu avant son survol.
const cibles = await ev(`(async () => {
  const vus = new Set(), out = [];
  for (const e of document.querySelectorAll("[data-anime-preview]")) {
    const r = e.getBoundingClientRect(), id = e.getAttribute("data-anime-preview");
    if (vus.has(id) || r.width < 90 || r.height < 120 || r.x < 10 || r.right > innerWidth - 10) continue;
    vus.add(id);
    const p = await fetch("/api/v2/preview/" + id + "?v=3").then((r) => r.json()).catch(() => null);
    const tr = p?.trailer?.id ?? p?.data?.trailer?.id;
    if (tr) out.push({ id, tr });
    if (out.length >= ${N}) break;
  }
  return out;
})()`);
let liste = impose.length ? impose.map((id) => ({ id })) : (cibles || []).slice(0, N);
console.log(`${url} : ${liste.length} affiches avec bande-annonce : ${liste.map((c) => c.id).join(",")}`);

const pos = (id) => ev(`(() => {
  const l = [...document.querySelectorAll('[data-anime-preview="${id}"]')].filter((x) => x.getBoundingClientRect().width > 90);
  const dedans = (x) => { const r = x.getBoundingClientRect(); return r.x > 10 && r.right < innerWidth - 10; };
  const e = l.find(dedans) || l[0];
  if (!e) return null;
  const y = e.getBoundingClientRect().y;
  // Un carrousel a pu defiler tout seul entre-temps.
  if (!dedans(e) || y < 150 || y > innerHeight - 350) e.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  const r = e.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
})()`);
const survol = async (id, reste = 4500) => {
  if (!(await pos(id))) return null;
  await dors(700);
  const c = await pos(id);
  if (!c) return null; // retiree entre-temps par un carrousel
  const { jm, jv } = JSON.parse(await ev(`JSON.stringify({ jm: __j.msgs.length, jv: __j.vues.length })`));
  if (process.env.CAPTURES) { trames = []; await cdp("Page.startScreencast", { format: "jpeg", quality: 80, everyNthFrame: 1 }); }
  for (const k of [40, 25, 12, 4, 0]) { await souris(c.x - k, c.y + k); await dors(16); }
  const t0 = await ev("__j.move");
  await dors(reste);
  const { msgs, vues, origine } = JSON.parse(await ev(`JSON.stringify({ msgs: __j.msgs.slice(${jm}), vues: __j.vues.slice(${jv}), origine: performance.timeOrigin })`));
  if (process.env.CAPTURES) {
    await cdp("Page.stopScreencast");
    mkdirSync(process.env.CAPTURES, { recursive: true });
    const t = trames; trames = null; let i = 0; passage++;
    for (const x of t) { const d = Math.round(x.t - origine - t0); if (d > -50 && d < 2600) writeFileSync(join(process.env.CAPTURES, `${passage}-${id}-${String(i++).padStart(3, "0")}-${d}ms.jpg`), Buffer.from(x.png, "base64")); }
  }
  if (process.env.DUMP) for (const m of msgs) console.log(Math.round(m.t - t0), `f${m.f}${m.s ? "" : " lueur"}`, m.ev, `p=${m.p?.toFixed?.(3)}`, `etat=${m.e}`, `muet=${m.muet}`, `id=${m.id}`);
  const carte = vues.find((v) => v.carte)?.t;
  const image = vues.find((v) => v.f)?.t;
  // Premiere avancee de l'horloge du lecteur montre, une fois montre.
  let bouge = null;
  if (image) {
    const f = vues.find((v) => v.f).f;
    const l = msgs.filter((m) => m.f === f && m.p !== undefined && m.t >= image);
    for (let i = 1; i < l.length; i++) if (l[i].p > l[i - 1].p + 0.01 && l[i].p - l[i - 1].p < 1.5) { bouge = Math.max(image, l[i].t - Math.min(l[i].p, l[i].p - l[i - 1].p + 0.25) * 1000); break; }
  }
  const r = (t) => (t ? Math.round(t - t0) : null);
  return { id, carte: r(carte), image: r(image), bouge: r(bouge), lueur: r(vues.find((v) => v.g)?.t), derniere: msgs.filter((m) => m.s && m.p !== undefined).at(-1)?.p };
};
const sors = async (ms = 900) => { await souris(5, 450); await souris(4, 450); await dors(ms); };
const dit = (nom, r) => console.log(`${nom.padEnd(10)} ${String(r?.id ?? "absente").padStart(7)}  carte ${String(r?.carte).padStart(5)}  image ${String(r?.image).padStart(5)}  bouge ${String(r?.bouge).padStart(5)}  lueur ${String(r?.lueur).padStart(5)}  (position finale ${r?.derniere?.toFixed?.(1)})`);
const res = { url, date: new Date().toISOString(), premiere: null, suivantes: [], retours: [] };
await sors();
for (const [i, c] of liste.entries()) {
  const r = await survol(c.id);
  dit(i ? "suivante" : "premiere", r);
  if (i) res.suivantes.push(r); else res.premiere = r;
  await sors();
}
for (let i = 1; i < Math.min(liste.length, 5); i++) {
  await survol(liste[i - 1].id, 2500); await sors(500);
  await survol(liste[i].id, 2500); await sors(500);
  const r = await survol(liste[i - 1].id); dit("retour", r); res.retours.push(r); await sors();
}
// Balayage : 20 passages de 150 ms, puis sortie.
for (let i = 0; i < 20; i++) { const c = await pos(liste[i % liste.length].id); if (c) await souris(c.x, c.y); await dors(150); }
await sors(4500);
res.apresBalayage = JSON.parse(await ev("JSON.stringify(__j.dernier)"));
const bruyants = Object.entries(res.apresBalayage).filter(([, l]) => l.e === 1 || l.e === 3);
console.log(`apres balayage : ${Object.keys(res.apresBalayage).length} lecteurs, ${bruyants.length} encore en lecture ${bruyants.length ? JSON.stringify(bruyants) : ""}`);
const med = (l, k) => { const v = l.map((x) => x?.[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
for (const [nom, l] of [["suivantes", res.suivantes], ["retours", res.retours]])
  console.log(`MEDIANE ${nom} (${l.length}, dont ${l.filter((x) => x && x.image == null).length} jamais montrees, ${l.filter((x) => !x).length} absentes) : carte ${med(l, "carte")}  image ${med(l, "image")}  bouge ${med(l, "bouge")}  lueur ${med(l, "lueur")}`);
if (errs.length) console.log("erreurs page :", [...new Set(errs)].join("\n"));
if (sortie) writeFileSync(sortie, JSON.stringify(res, null, 1));
ws.close(); chrome.kill(); process.exit(0);
