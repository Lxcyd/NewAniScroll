/**
 * La FLUIDITE, mesuree dans un vrai Chrome (docs/FLUIDITE-PLAN.md, phase 0).
 *
 * perf-measure.mjs dit quand la page s'affiche ; celui-ci dit si elle est
 * fluide une fois la : pour chaque page,
 *
 *   1. un DEFILEMENT reel (Input.synthesizeScrollGesture : le meme chemin que
 *      la molette, par le compositeur) de 4 000 px vers le bas puis retour,
 *      pendant lequel la page compte ses images (rAF) : intervalles > 25 ms
 *      (= au moins une image perdue a 60 Hz), p95 de l'intervalle ;
 *   2. les long-animation-frames (LoAF) pendant ce defilement : nombre et
 *      temps bloquant total ;
 *   3. une NAVIGATION interne depuis l'accueil (clic sur la 1re fiche) : delai
 *      clic -> routeChangeComplete et LoAF pendant.
 *
 * Fenetre VISIBLE et non headless : en headless, Chrome ignore le reglage
 * systeme `prefers-reduced-motion` (le poste de Luc repond `reduce`) et le GPU
 * est logiciel, donc le defilement n'a rien de reel. Elle s'ouvre sur l'ecran
 * gauche (memoire « fenetres de test = ecran gauche »).
 *
 *   node tools/browser-check/smooth-measure.mjs [origine] [--cpu 4] [--out C:/chemin.json]
 *
 * Origine par defaut : dev.aniscroll.com. Une passe = ~6 pages vues : espacer
 * les executions (limiteur par IP).
 */
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const OUT = outIdx >= 0 ? args.splice(outIdx, 2)[1] : null;
const cpuIdx = args.indexOf("--cpu");
/* --cpu 4 : processeur ralenti x4 (ordre de grandeur d'un telephone moyen). */
const CPU = cpuIdx >= 0 ? Number(args.splice(cpuIdx, 2)[1]) : 1;
const ORIGINE = args[0] || "https://dev.aniscroll.com";
const CHROME =
  process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable");
const PORT = Number(process.env.CDP_PORT || 9361);
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const PAGES = [
  ["accueil", "/en"],
  ["fiche One Piece", "/en/anime/21"],
  ["recherche", "/en/search/anime"],
  ["planning", "/en/schedule"],
  ["populaires", "/en/anime/popular"],
];

const profil = mkdtempSync(join(tmpdir(), "aniscroll-smooth-"));
const chrome = spawn(
  CHROME,
  [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profil}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--mute-audio",
    "--window-position=-1840,60",
    "--window-size=1600,900",
    "about:blank",
  ],
  { stdio: "ignore" },
);

const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const attends = async (fn, max = 30000) => {
  const t0 = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    if (Date.now() - t0 > max) throw new Error("delai depasse");
    await dors(300);
  }
};

await attends(() => fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()));
const cibles = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
const onglet = cibles.find((c) => c.type === "page");
const ws = new WebSocket(onglet.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const attente = new Map();
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && attente.has(msg.id)) {
    attente.get(msg.id)(msg);
    attente.delete(msg.id);
  }
};
const envoie = (method, params = {}) =>
  new Promise((res) => {
    const id = ++n;
    attente.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evalue = async (expr) => {
  const r = await envoie("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
await envoie("Page.enable");
await envoie("Runtime.enable");
await envoie("Network.enable");
await envoie("Network.setUserAgentOverride", { userAgent: UA, acceptLanguage: "fr-FR,fr" });
if (CPU > 1) await envoie("Emulation.setCPUThrottlingRate", { rate: CPU });

/* Pose dans la page, AVANT son propre code : compteur d'images et LoAF. */
await envoie("Page.addScriptToEvaluateOnNewDocument", {
  source: `
    window.__sm = { loaf: [], frames: [], on: false };
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (window.__sm.on) window.__sm.loaf.push(e.blockingDuration || 0);
      }).observe({ type: "long-animation-frame", buffered: false });
    } catch {}
    (function tick(prev) {
      requestAnimationFrame((t) => {
        if (window.__sm.on && prev) window.__sm.frames.push(t - prev);
        tick(t);
      });
    })(0);
  `,
});

async function fermeDialogues() {
  for (let i = 0; i < 3; i++) {
    const ouverte = await evalue(`!!document.querySelector('[role="dialog"]')`);
    if (!ouverte) return;
    await evalue(
      `(document.activeElement || document).dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", code: "Escape", bubbles: true}))`,
    );
    await dors(800);
  }
}

const resume = (frames, loaf) => {
  const s = [...frames].sort((a, b) => a - b);
  const p95 = s.length ? s[Math.floor(s.length * 0.95)] : 0;
  return {
    images: frames.length,
    perdues: frames.filter((f) => f > 25).length,
    p95: Math.round(p95 * 10) / 10,
    loaf: loaf.length,
    bloquantMs: Math.round(loaf.reduce((a, b) => a + b, 0)),
  };
};

async function ouvre(chemin) {
  await envoie("Page.navigate", { url: ORIGINE + chemin });
  await attends(() => evalue(`document.readyState === "complete"`), 45000);
  await dors(4000);
  await fermeDialogues();
}

const resultats = { cpu: CPU, origine: ORIGINE, date: new Date().toISOString(), pages: {}, navigation: null };
const reduce = await (async () => {
  await ouvre("/en");
  return evalue(`matchMedia("(prefers-reduced-motion: reduce)").matches`);
})();
resultats.reduce = reduce;
console.log(`origine : ${ORIGINE}   cpu x${CPU}   prefers-reduced-motion: reduce = ${reduce}\n`);
console.log("page".padEnd(18), "images  perdues  p95(ms)  LoAF  bloquant(ms)");

for (const [nom, chemin] of PAGES) {
  await ouvre(chemin);
  await evalue(`window.scrollTo(0,0); window.__sm.frames = []; window.__sm.loaf = []; window.__sm.on = true; 1`);
  for (const dy of [-4000, 4000]) {
    await envoie("Input.synthesizeScrollGesture", {
      x: 800,
      y: 450,
      yDistance: dy,
      speed: 2000,
      gestureSourceType: "mouse",
    });
  }
  await dors(300);
  const brut = await evalue(`window.__sm.on = false; ({ f: window.__sm.frames, l: window.__sm.loaf })`);
  const r = resume(brut.f, brut.l);
  resultats.pages[nom] = r;
  console.log(
    nom.padEnd(18),
    String(r.images).padStart(6),
    String(r.perdues).padStart(8),
    String(r.p95).padStart(8),
    String(r.loaf).padStart(5),
    String(r.bloquantMs).padStart(13),
  );
}

/* Navigation interne : accueil -> premiere fiche, par un vrai clic. */
await ouvre("/en");
const pos = await evalue(`(() => {
  const a = [...document.querySelectorAll('a[href*="/anime/"]')].find((x) => /\\/anime\\/\\d+/.test(x.getAttribute("href")) && x.getBoundingClientRect().top > 80 && x.getBoundingClientRect().bottom < innerHeight);
  if (!a) return null;
  const b = a.getBoundingClientRect();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, href: a.getAttribute("href") };
})()`);
if (pos) {
  await evalue(`(() => {
    window.__sm.loaf = []; window.__sm.frames = []; window.__sm.on = true;
    window.__navT0 = 0; window.__navT1 = 0;
    const r = window.next && window.next.router;
    if (r) {
      r.events.on("routeChangeStart", () => { window.__navT0 ||= performance.now(); });
      r.events.on("routeChangeComplete", () => { window.__navT1 ||= performance.now(); });
    }
    addEventListener("pointerdown", () => { window.__navClick = performance.now(); }, { once: true, capture: true });
    return 1;
  })()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
    await envoie("Input.dispatchMouseEvent", { type, x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await dors(4000);
  const nav = await evalue(`(() => { window.__sm.on = false; return {
    clic: window.__navClick || 0, fin: window.__navT1 || 0,
    popup: !!document.querySelector(".as-fiche-sheet"),
    f: window.__sm.frames, l: window.__sm.loaf }; })()`);
  const r = resume(nav.f, nav.l);
  resultats.navigation = {
    href: pos.href,
    popup: nav.popup,
    delaiMs: nav.fin && nav.clic ? Math.round(nav.fin - nav.clic) : null,
    ...r,
  };
  console.log(
    `\nnavigation accueil -> ${pos.href} : ${nav.popup ? "pop-up fiche" : `routeChangeComplete a ${resultats.navigation.delaiMs ?? "?"} ms`}, ` +
      `${r.perdues} images perdues, ${r.loaf} LoAF (${r.bloquantMs} ms bloquants)`,
  );
}

if (OUT) writeFileSync(OUT, JSON.stringify(resultats, null, 2));
ws.close();
chrome.kill();
process.exit(0);
