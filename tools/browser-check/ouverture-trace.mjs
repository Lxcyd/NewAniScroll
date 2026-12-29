/**
 * Ce qu'on VOIT a l'ouverture du lecteur, lecture automatique coupee : premiere
 * image de la video, ou vignette de l'episode (seulement si la premiere image
 * est noire) — jamais l'une puis l'autre (Luc, 29/12/2026).
 *
 *   node tools/browser-check/ouverture-trace.mjs <url> [secondes sur la fiche]
 *
 * <url> : une fiche (/en/anime/<id> : on y reste N secondes, puis « Regarder »)
 * ou une page de lecture (ouverte telle quelle). SECONDES=14 : duree observee.
 * SEED_LS='{"cle":"valeur"}' : localStorage pose avant. CAPTURES=<dossier>.
 *
 * LANCE=1 : a la fin, clique le bouton de lecture et dit si la video est decouverte.
 *
 * Une visite par execution, jamais de boucle contre le site.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, attente = "3"] = process.argv.slice(2);
if (!url) {
  console.error("usage : node tools/browser-check/ouverture-trace.mjs <url> [secondes sur la fiche]");
  process.exit(1);
}
const PORT = Number(process.env.CDP_PORT || 9363);
const profil = mkdtempSync(join(tmpdir(), "aniscroll-ouv-"));
const chrome = spawn(process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", ["--headless=new",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check",
  "--mute-audio", "--window-size=1600,900",
  "--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36"],
  { stdio: "ignore" });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const fin = async (code) => {
  chrome.kill();
  await dors(800);
  try { rmSync(profil, { recursive: true, force: true }); } catch {}
  process.exit(code);
};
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
  (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send("Page.enable");
const seed = process.env.SEED_LS || "{}";
await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
  try { const s = ${seed}; for (const k in s) if (localStorage.getItem(k) == null) localStorage.setItem(k, typeof s[k] === "string" ? s[k] : JSON.stringify(s[k])); } catch {}
  const t = (window.__ouv = { suite: [], depart: null, image: null, lectures: [], lu: 0 });
  const op = (e) => (e ? Number(getComputedStyle(e).opacity) : 0);
  const mesure = (s) => { try {
    const c = document.createElement("canvas"); c.width = 64; c.height = 36;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(s, 0, 0, 64, 36);
    const d = x.getImageData(0, 0, 64, 36).data; let somme = 0, max = 0, opaque = 255;
    for (let i = 0; i < d.length; i += 4) { const l = d[i] * .2126 + d[i+1] * .7152 + d[i+2] * .0722; somme += l; if (l > max) max = l; if (d[i+3] < opaque) opaque = d[i+3]; }
    return { moyenne: Math.round(somme / 2304 * 10) / 10, max: Math.round(max), opaque };
  } catch { return "illisible"; } };
  let avant = "";
  const tour = () => {
    requestAnimationFrame(tour);
    if (!/\\/anime\\/watch\\//.test(location.pathname)) return;
    if (t.depart == null) t.depart = performance.now();
    const j = document.querySelector(".vds-player") || document.querySelector("[data-media-player]");
    const v = j && j.querySelector("video");
    const couv = op(j && j.querySelector(".as-cover"));
    const vig = couv * op(j && j.querySelector(".as-poster"));
    const pre = [...document.querySelectorAll(".as-premiere")].reduce((m, e) => Math.max(m, op(e)), 0);
    const img = !!v && v.readyState >= 2 && v.videoWidth > 0;
    if (img && !t.image) t.image = { a: Math.round(performance.now() - t.depart), pos: v.currentTime, ...(() => { const m = mesure(v); return typeof m === "string" ? { lecture: m } : m; })() };
    // Les lectures suivantes : une image pas encore peinte se lit transparente, donc « noire ».
    if (img && t.lectures.length < 8 && performance.now() - t.lu > 150) {
      t.lu = performance.now();
      const m = mesure(v);
      t.lectures.push([Math.round(t.lu - t.depart), typeof m === "string" ? m : m.moyenne + "/" + m.max + (m.opaque < 255 ? " TRANSPARENTE" : "")]);
    }
    const vu = vig > .05 ? "VIGNETTE" : op(document.querySelector(".as-composee")) > .05 && !j?.hasAttribute("data-started") ? "image ou vignette COMPOSEE (voir la capture)" : pre > .05 ? "image preparee" : img && couv < .95 ? "VIDEO" : j ? "noir" : "page sans lecteur";
    const extra = (v && v.getAttribute("poster") ? " +poster natif" : "") + (v && !v.paused ? " (joue)" : "") + (j && j.hasAttribute("data-started") ? " started" : "");
    if (vu + extra !== avant) { avant = vu + extra; t.suite.push([Math.round(performance.now() - t.depart), avant]); }
  };
  requestAnimationFrame(tour);
})()` });
await send("Page.navigate", { url });
console.log(`→ ${url}`);
if (!/\/anime\/watch\//.test(url)) {
  const idFiche = url.match(/anime\/(\d+)/)?.[1];
  await dors(Number(attente) * 1000 + 2500);
  const lien = await evalue(`(() => { const a = [...document.querySelectorAll('a[href*="/anime/watch/"]')].find((x) => x.offsetWidth > 60 && x.getAttribute("href").includes("/watch/${idFiche}/"));
    if (!a) return null; const r = a.getBoundingClientRect(); return { h: a.getAttribute("href"), x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!lien) { console.error("pas de bouton Regarder sur la fiche"); await fin(1); }
  console.log("  clic :", lien.h);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: lien.x, y: lien.y });
  await dors(300);
  // `click()` sur le lien : un vrai clic peut tomber sur une fenetre d'accueil.
  await evalue(`[...document.querySelectorAll('a[href*="/watch/${idFiche}/"]')].find((x) => x.offsetWidth > 60)?.click()`);
}
const captures = process.env.CAPTURES;
const total = Number(process.env.SECONDES || 14) * 1000;
const t0 = Date.now();
for (let i = 0; Date.now() - t0 < total; i++) {
  // La fenetre des nouveautes, sur un profil neuf, cache le lecteur.
  if (i % 6 === 5 && (await evalue(`!!document.querySelector('[role="dialog"]')`)))
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  if (captures) {
    const c = await send("Page.captureScreenshot", { format: "jpeg", quality: 50 });
    if (c.result) writeFileSync(join(captures, `${String(Date.now() - t0).padStart(6, "0")}.jpg`), Buffer.from(c.result.data, "base64"));
  }
  await dors(400);
}
const r = await evalue(`({ ...window.__ouv, url: location.pathname + location.search, neuf: window.__NEXT_DATA__?.buildId })`);
console.log("  page :", r?.url, "· version", r?.neuf);
console.log("  premiere image de la video :", JSON.stringify(r?.image));
console.log("  lectures (moyenne/max) :", (r?.lectures || []).map(([ms, m]) => `${ms} ms ${m}`).join(" · "));
for (const [ms, vu] of r?.suite || []) console.log(`  ${String(ms).padStart(6)} ms  ${vu}`);
const vus = (r?.suite || []).map(([, x]) => x).filter((x) => !/joue/.test(x));
const vignette = vus.some((x) => x.startsWith("VIGNETTE"));
const image = vus.some((x) => x.startsWith("VIDEO") || x.startsWith("image"));
const ko = (vignette && image) || !(vignette || image);
console.log(ko ? "  KO : les deux, ou aucune" : `  OK : ${vignette ? "vignette seule" : "premiere image seule"}`);
if (process.env.LANCE) {
  // `userGesture` : sans lui, Chrome refuse une lecture avec le son.
  const clic = await send("Runtime.evaluate", { userGesture: true, returnByValue: true, expression: `(() => { const b = document.querySelector(".as-start button"); b?.click(); return !!b; })()` });
  if (!clic.result?.result?.value) console.log("  bouton de lecture absent");
  await dors(5000);
  const l = await evalue(`(() => { const v = document.querySelector(".vds-player video"); const o = (s) => { const e = document.querySelector(s); return e ? Number(getComputedStyle(e).opacity) : 0; };
    return { position: v?.currentTime, joue: !!v && !v.paused, vignette: o(".as-cover"), composee: o(".as-composee"), preparee: o(".as-premiere") }; })()`);
  console.log("  apres lancement :", JSON.stringify(l));
}
await fin(ko ? 1 : 0);
