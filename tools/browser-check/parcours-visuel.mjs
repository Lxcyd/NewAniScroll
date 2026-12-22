/**
 * CE QUE L'UTILISATEUR VOIT, ET QUAND (07/12/2026).
 *
 * perf-measure.mjs mesure des chargements à froid, page par page. Celui-ci
 * se BALADE sur le site comme quelqu'un : accueil, clic sur une carte,
 * carrousel déroulé vers la droite, recommandations en chaîne, retour,
 * recherche, planning… sans laisser la page se reposer (un repos de 10 s
 * laisse le préchargement tout ranger et fausse la mesure).
 *
 * Après chaque geste, une sonde posée dans la page relève à chaque image
 * (rAF) ce qui est DANS L'ÉCRAN, dans la couche regardée (la pop-up si elle
 * est ouverte, sinon la page) :
 *   - images visibles / chargées (complete + naturalWidth) ;
 *   - cartes /anime/<id> visibles sans affiche chargée (« cartes vides ») ;
 *   - squelettes visibles (.animate-pulse) ;
 *   - grande image (la plus grande visible), bannière (sizes=100vw), logo
 *     (fetchpriority=high), premier titre h1 ;
 *   - état de la pop-up (data-state : skeleton → head → page).
 * Et, par CDP, chaque requête réseau partie pendant le geste : durée, TTFB,
 * cache Cloudflare / Vercel, taille.
 *
 *   node tools/browser-check/parcours-visuel.mjs [origine] [--mobile] [--out C:/x.json]
 *
 * Fenêtre VISIBLE sur l'écran de gauche (GPU réel, reduced-motion du poste).
 * Profil neuf à chaque exécution (cache HTTP vide), GPU chauffé d'abord.
 *
 * Pièges rencontrés en l'écrivant (07/12/2026) :
 *  - le journal des nouveautés s'ouvre seul ~2 s après l'arrivée et avale
 *    les clics : fermé avant chaque pas (fermeModale) ;
 *  - un clic sans effet est re-tenté toutes les 500 ms et compté « perdu »
 *    avec l'élément sous la souris (l'aperçu au survol, en général) ;
 *  - les requêtes « en cours » en fin de pas sont souvent un défaut de
 *    capture CDP : lire les vraies durées dans Resource Timing.
 *  - sous Git Bash : MSYS_NO_PATHCONV=1, sinon « /fr » devient un chemin.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const take = (flag, def) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args.splice(i, 2)[1] : def;
};
const OUT = take("--out", null);
const ONLY = take("--only", null);
const MOBILE = args.includes("--mobile") ? (args.splice(args.indexOf("--mobile"), 1), true) : false;
const ORIGINE = args[0] || "https://dev.aniscroll.com";
const L = "/fr";
const CHROME = process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable");
const PORT = Number(process.env.CDP_PORT || 9363);
const UA = MOBILE
  ? "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
  : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const W = MOBILE ? 412 : 1600;
const H = MOBILE ? 860 : 900;

const profil = mkdtempSync(join(tmpdir(), "aniscroll-parcours-"));
const chrome = spawn(
  CHROME,
  [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profil}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--mute-audio",
    "--window-position=-1840,60",
    `--window-size=${MOBILE ? 600 : 1600},${MOBILE ? 1000 : 1000}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const attends = async (fn, max = 30000, pas = 100) => {
  const t0 = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    if (Date.now() - t0 > max) return null;
    await dors(pas);
  }
};

await attends(() => fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()));
const onglet = (await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json())).find((c) => c.type === "page");
const ws = new WebSocket(onglet.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const attente = new Map();

/* ── Réseau ─────────────────────────────────────────────────────────── */
const req = new Map();
let pasCourant = null;
const hdr = (h, k) => {
  for (const [kk, v] of Object.entries(h || {})) if (kk.toLowerCase() === k) return v;
  return undefined;
};
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && attente.has(msg.id)) {
    attente.get(msg.id)(msg);
    attente.delete(msg.id);
    return;
  }
  const p = msg.params;
  switch (msg.method) {
    case "Network.requestWillBeSent":
      if (p.request.url.startsWith("data:")) return;
      req.set(p.requestId, { url: p.request.url, type: p.type, t0: p.timestamp, pas: pasCourant, prio: p.request.initialPriority });
      break;
    case "Network.responseReceived": {
      const r = req.get(p.requestId);
      if (!r) return;
      const h = p.response.headers;
      const tm = p.response.timing;
      r.status = p.response.status;
      r.type = p.type;
      r.disk = p.response.fromDiskCache || p.response.fromServiceWorker || p.response.fromPrefetchCache || false;
      r.cf = hdr(h, "cf-cache-status");
      r.vc = hdr(h, "x-vercel-cache");
      r.ttfb = tm ? Math.round(tm.receiveHeadersStart ?? tm.receiveHeadersEnd) - Math.round(tm.sendEnd) : null;
      r.attenteFile = tm ? Math.round(tm.sendStart) : null; // file d'attente + connexion avant l'envoi
      break;
    }
    case "Network.loadingFinished": {
      const r = req.get(p.requestId);
      if (!r) return;
      r.dur = Math.round((p.timestamp - r.t0) * 1000);
      r.ko = Math.round(p.encodedDataLength / 102.4) / 10;
      break;
    }
    case "Network.loadingFailed": {
      const r = req.get(p.requestId);
      if (r) (r.echec = p.errorText || "fail"), (r.dur = Math.round((p.timestamp - r.t0) * 1000));
      break;
    }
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
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};

await envoie("Page.enable");
await envoie("Runtime.enable");
await envoie("Network.enable");
await envoie("Network.setUserAgentOverride", {
  userAgent: UA,
  acceptLanguage: "fr-FR,fr",
  ...(MOBILE ? { userAgentMetadata: { mobile: true, platform: "Android", platformVersion: "13", architecture: "", model: "Pixel 7", brands: [{ brand: "Chromium", version: "131" }] } } : {}),
});
if (MOBILE) {
  await envoie("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2.6, mobile: true });
  await envoie("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await envoie("Emulation.setCPUThrottlingRate", { rate: 4 });
  // 4G « correcte » (pas Slow 4G) : un téléphone ordinaire en ville.
  await envoie("Network.emulateNetworkConditions", { offline: false, latency: 70, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (3 * 1024 * 1024) / 8 });
}

/* Chauffe du GPU : un profil neuf compile ses shaders au premier rendu, ce
   qui retarde le premier affichage de ~600 ms (mesuré le 07/12/2026 : accueil
   1 048 ms en profil neuf, 200 ms cache HTTP vide mais GPU chaud). Un vrai
   visiteur a ces shaders depuis longtemps : on peint d'abord une page neutre. */
await envoie("Page.navigate", { url: "data:text/html,<body style=background:%23123><h1 style=color:white>chauffe</h1>" });
await dors(1500);

/* ── La sonde, dans la page ─────────────────────────────────────────── */
const SONDE = String.raw`
(() => {
  if (window.__pv) return;
  // Allumée dès le début du document : pour une navigation dure, t = ms depuis le début de la navigation.
  const P = (window.__pv = { on: true, t0: 0, tl: [], loaf: [], loafFrom: 0 });
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) P.loaf.push({ t: e.startTime, d: Math.round(e.duration), b: Math.round(e.blockingDuration || 0) });
    }).observe({ type: "long-animation-frame", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) P.lcp = { t: Math.round(e.startTime), url: e.url, tag: e.element?.tagName }; })
      .observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) return null;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return null;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    return r;
  };
  const ok = (im) => im.complete && im.naturalWidth > 0;
  P.sample = () => {
    const sheet = document.querySelector(".as-fiche-sheet");
    const root = sheet || document.getElementById("__next") || document.body;
    let nImg = 0, nOk = 0, big = null, bigA = 0, banner = null, logo = null;
    const pend = [];
    for (const im of root.querySelectorAll("img")) {
      const r = vis(im);
      if (!r) continue;
      nImg++;
      const o = ok(im);
      if (o) nOk++; else pend.push((im.currentSrc || im.src || "").slice(0, 140));
      const a = Math.min(r.width, innerWidth) * Math.min(r.height, innerHeight);
      if (a > bigA) (bigA = a), (big = o);
      if (im.getAttribute("sizes") === "100vw") banner = o;
      if (im.getAttribute("fetchpriority") === "high") logo = o;
    }
    let nCard = 0, nVide = 0;
    for (const a of root.querySelectorAll('a[href*="/anime/"]')) {
      if (!/\/anime\/\d+/.test(a.getAttribute("href") || "")) continue;
      const box = a.querySelector("div") || a;
      const r = vis(box);
      if (!r || r.height < 80) continue;
      nCard++;
      const im = a.querySelector("img");
      if (!im || !ok(im)) nVide++;
    }
    let nSq = 0;
    for (const s of root.querySelectorAll(".animate-pulse")) if (vis(s)) nSq++;
    let h1 = false;
    for (const h of root.querySelectorAll("h1")) if ((h.textContent || "").trim().length > 1 && vis(h)) { h1 = true; break; }
    return { nImg, nOk, big, banner, logo, nCard, nVide, nSq, h1, st: sheet?.getAttribute("data-state") || null, pend, url: location.pathname };
  };
  const tick = () => {
    if (P.on) {
      const s = P.sample();
      const t = Math.round(performance.now() - P.t0);
      const prev = P.tl.length ? P.tl[P.tl.length - 1] : null;
      const key = [s.nImg, s.nOk, s.big, s.banner, s.logo, s.nCard, s.nVide, s.nSq, s.h1, s.st, s.url].join("|");
      if (!prev || prev.key !== key) P.tl.push({ t, key, ...s, pend: s.pend.slice(0, 6) });
      P.last = { t, ...s };
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  P.start = () => { P.t0 = performance.now(); P.tl = []; P.on = true; P.loafFrom = P.t0; return true; };
})();
`;
await envoie("Page.addScriptToEvaluateOnNewDocument", { source: SONDE });

/* ── Gestes ─────────────────────────────────────────────────────────── */
const souris = async (x, y) => {
  if (MOBILE) return;
  await envoie("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
};
const clic = async (x, y, survolMs = 180, marque = false) => {
  // `marque` : les chronos du pas partent de cet appui (pas du survol qui précède).
  const top = async () => marque && (await evalue(`window.__pv && window.__pv.start()`).catch(() => {}));
  if (MOBILE) {
    await top();
    await envoie("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await dors(90);
    await envoie("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return;
  }
  await souris(x, y);
  if (survolMs) await dors(survolMs);
  await top();
  await envoie("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await dors(60);
  await envoie("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
};
const molette = async (dy, x = W / 2, y = H / 2) =>
  envoie("Input.synthesizeScrollGesture", { x, y, yDistance: -dy, speed: MOBILE ? 1400 : 2400, gestureSourceType: MOBILE ? "touch" : "mouse" });

/** Le centre d'un élément trouvé par une expression (dans la page). */
const centre = (expr) =>
  evalue(`(() => { const el = (${expr}); if (!el) return null; el.scrollIntoView?.({block: "nearest", inline: "nearest"}); const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width/2), y: Math.round(b.top + Math.min(b.height/2, 120)), href: el.getAttribute?.("href") || el.closest?.("a")?.getAttribute("href") || null, txt: (el.getAttribute?.("aria-label") || el.textContent || "").trim().slice(0, 40) }; })()`);

/* Une carte /anime/<id> dans la couche regardée. `portee` : expression JS
   donnant l'élément où chercher (null = toute la couche). Les cartes déjà
   entièrement à l'écran passent d'abord ; `choix` = rang (99 = la dernière
   visible, la plus à droite). Le centre() qui suit la ramène à l'écran si besoin. */
const carteJS = (filtre = "() => true", choix = "0", portee = "null", minH = 80) => `(() => {
  const boite = (a) => { const r1 = a.getBoundingClientRect(), d = a.querySelector("div"), r2 = d ? d.getBoundingClientRect() : r1; return r2.height > r1.height ? r2 : r1; };
  const sheet = document.querySelector(".as-fiche-sheet");
  const root = (${portee}) || sheet || document.getElementById("__next");
  const toutes = [...root.querySelectorAll('a[href*="/anime/"]')].filter((a) => {
    const h = a.getAttribute("href") || "";
    if (!/[/]anime[/][0-9]+/.test(h) || /watch/.test(h)) return false;
    const r = boite(a);
    if (r.height < ${minH} || r.width < 60) return false;
    return (${filtre})(a, r);
  });
  const vue = toutes.filter((a) => { const r = boite(a); return r.top >= 64 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; });
  const l = vue.length ? vue : toutes;
  return l.length ? l[Math.min(l.length - 1, ${choix})] : null;
})()`;
/* Le carrousel des recommandations de la fiche ouverte. */
const RECOS = `[...(document.querySelector(".as-fiche-sheet") || document).querySelectorAll(".as-fade-x")].find((p) => p.previousElementSibling?.querySelector("button[aria-label]"))`;
const recoSuivant = `(${RECOS})?.previousElementSibling?.querySelectorAll("button[aria-label]")[1]`;
/** Défile la fenêtre (comme une molette) jusqu'à mettre l'élément vers le milieu. */
const amene = async (expr) => {
  const y = await evalue(`(() => { const el = (${expr}); if (!el) return null; return Math.round(el.getBoundingClientRect().top - innerHeight * 0.35); })()`).catch(() => null);
  if (y == null) return { rate: "amene" };
  if (Math.abs(y) > 20) await molette(y);
  return { dy: y };
};

/* ── Un pas = un geste + une fenêtre d'observation courte ─────────────── */
const resultats = [];
async function pas(nom, geste, { fenetre = 2500, fin = "stable" } = {}) {
  pasCourant = `avant ${nom}`;
  await fermeModale();
  pasCourant = nom;
  await evalue(`window.__pv ? window.__pv.start() : false`).catch(() => {});
  const oldTO = await evalue(`performance.timeOrigin`).catch(() => 0);
  const info = (await geste()) || {};
  // Une navigation dure remplace le document : relancer la sonde dans le nouveau.
  if (info.dur) {
    await dors(150);
    await attends(() => evalue(`!!window.__pv && performance.timeOrigin !== ${oldTO}`), 20000, 50);
  }
  // Observation : jusqu'à « stable » (rien d'attendu dans l'écran pendant 400 ms) ou la fenêtre.
  const tObs = Date.now();
  let stableDepuis = null;
  while (Date.now() - tObs < fenetre) {
    await dors(100);
    const l = await evalue(`window.__pv && window.__pv.last`).catch(() => null);
    if (fin === "stable" && l && l.nImg > 0 && l.nOk === l.nImg && l.nVide === 0 && l.nSq === 0 && (!l.st || l.st === "page")) {
      stableDepuis ??= Date.now();
      if (Date.now() - stableDepuis > 400) break;
    } else stableDepuis = null;
  }
  pasCourant = null;
  const d = await evalue(`(() => { const P = window.__pv; P.on = false; const loaf = P.loaf.filter((e) => e.t >= (P.loafFrom||0)); return { tl: P.tl, last: P.sample(), loaf, lcp: P.lcp || null, trace: (window.__ficheTrace||[]).slice(-1)[0] || null, t0: P.t0, nav: (() => { const n = performance.getEntriesByType("navigation")[0]; const fcp = performance.getEntriesByName("first-contentful-paint")[0]; if (!n) return null; const r = (x) => Math.round(x); return { ttfb: r(n.responseStart), html: r(n.responseEnd), fcp: fcp ? r(fcp.startTime) : null, dcl: r(n.domContentLoadedEventEnd), load: r(n.loadEventEnd) || null, hydrate: window.__pvHyd ?? null }; })() }; })()`).catch((e) => ({ err: String(e) }));
  const tl = d.tl || [];
  /* Jalons : premier instant où la condition est vraie (et le reste jusqu'à la fin pour « complet »). */
  const premier = (f) => tl.find(f)?.t ?? null;
  const complet = (() => {
    for (let i = tl.length - 1; i >= 0; i--) {
      const s = tl[i];
      if (!(s.nImg > 0 && s.nOk === s.nImg && s.nVide === 0 && s.nSq === 0)) return i + 1 < tl.length ? tl[i + 1].t : null;
      if (i === 0) return s.t;
    }
    return null;
  })();
  const reseau = [...req.values()].filter((r) => r.pas === nom);
  const lent = reseau
    .filter((r) => (r.dur ?? 9999) > 400 || r.echec)
    .map((r) => ({
      url: r.url.replace(ORIGINE, "").slice(0, 110),
      type: r.type,
      dur: r.dur ?? "en cours",
      ttfb: r.ttfb,
      cf: r.cf,
      vc: r.vc,
      ko: r.ko,
      disk: r.disk,
      echec: r.echec,
    }))
    .sort((a, b) => (b.dur === "en cours" ? 1e9 : b.dur) - (a.dur === "en cours" ? 1e9 : a.dur))
    .slice(0, 10);
  const parType = {};
  for (const r of reseau) {
    const k = r.type || "?";
    parType[k] = parType[k] || { n: 0, ko: 0 };
    parType[k].n++;
    parType[k].ko += r.ko || 0;
  }
  for (const k in parType) parType[k].ko = Math.round(parType[k].ko);
  const res = {
    nom,
    url: d.last?.url,
    geste: info,
    fenetre,
    dureeObs: Date.now() - tObs,
    jalons: {
      premierChangement: tl[1]?.t ?? null,
      titre: premier((s) => s.h1 || s.logo === true),
      banniere: premier((s) => s.banner === true),
      logo: premier((s) => s.logo === true),
      grandeImage: premier((s) => s.big === true),
      squeletteVu: premier((s) => s.nSq > 0),
      squeletteParti: (() => { const i = tl.findIndex((s) => s.nSq > 0); if (i < 0) return null; return tl.slice(i).find((s) => s.nSq === 0)?.t ?? null; })(),
      head: premier((s) => s.st === "head"),
      page: premier((s) => s.st === "page"),
      images50: premier((s) => s.nImg > 0 && s.nOk / s.nImg >= 0.5),
      images100: premier((s) => s.nImg > 0 && s.nOk === s.nImg),
      cartesPleines: premier((s) => s.nCard > 0 && s.nVide === 0),
      complet,
    },
    pireCartesVides: Math.max(0, ...tl.map((s) => s.nVide)),
    fin: d.last && { img: `${d.last.nOk}/${d.last.nImg}`, cartes: d.last.nCard, vides: d.last.nVide, squelettes: d.last.nSq, etat: d.last.st, attendues: d.last.pend.slice(0, 5) },
    loaf: { n: (d.loaf || []).length, bloquant: (d.loaf || []).reduce((a, e) => a + e.b, 0), pire: Math.max(0, ...(d.loaf || []).map((e) => e.d)) },
    trace: d.trace && d.trace.t0 >= (d.t0 || 0) - 50 ? d.trace : d.trace ? { ...d.trace, ancienne: true } : null,
    lcp: info.dur ? d.lcp : undefined,
    nav: info.dur ? d.nav : undefined,
    reseau: { n: reseau.length, parType, lent },
    tl: tl.map(({ key, pend, ...s }) => s),
  };
  resultats.push(res);
  const j = res.jalons;
  const f = (v) => (v == null ? "  —  " : String(v).padStart(5));
  console.log(
    `${nom.padEnd(44).slice(0, 44)} titre ${f(j.titre)} bann ${f(j.banniere)} gde ${f(j.grandeImage)} cartes ${f(j.cartesPleines)} complet ${f(j.complet)} | vides max ${String(res.pireCartesVides).padStart(2)} | fin ${res.fin?.img} sq ${res.fin?.squelettes} | req ${res.reseau.n} lentes ${lent.length} | LoAF ${res.loaf.n}/${res.loaf.bloquant}ms`,
  );
  if (res.nav) console.log(`${"".padEnd(46)}↳ document TTFB ${res.nav.ttfb} · HTML reçu ${res.nav.html} · FCP ${res.nav.fcp} · DCL ${res.nav.dcl} · load ${res.nav.load ?? "—"} · LCP ${res.lcp?.t ?? "—"} (${(res.lcp?.url || res.lcp?.tag || "").slice(-50)})`);
  return res;
}

const navigue = (chemin) => async () => {
  await envoie("Page.navigate", { url: ORIGINE + chemin });
  return { dur: true, chemin };
};
/* Le journal des nouveautés (components/shared/changelogs.tsx) s'ouvre seul
   chez un nouveau visiteur, après `load` + repos, et avale tout clic tant
   qu'il est là. On le ferme comme un utilisateur : bouton « Compris ». */
const modales = [];
const fermeModale = async () => {
  const b = await evalue(`(() => { const d = [...document.querySelectorAll('[role="dialog"]')].find((x) => !x.classList.contains("as-fiche-sheet")); if (!d) return null; const bs = [...d.querySelectorAll("button")].filter((x) => x.getBoundingClientRect().width > 0); const b = bs[bs.length - 1]; if (!b) return null; const r = b.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), txt: (d.innerText || "").slice(0, 40) }; })()`).catch(() => null);
  if (!b) return false;
  modales.push({ avant: pasCourant, txt: b.txt });
  console.log(`  (modale « ${b.txt.replace(/\s+/g, " ")} » ouverte avant « ${pasCourant} » : fermée)`);
  await clic(b.x, b.y, 80);
  await dors(350);
  return true;
};
/* Un clic d'utilisateur. Avec `ouvre` (défaut) on attend un effet : l'URL
   change ou la pop-up change d'état. Sans effet après 500 ms, on re-clique
   au même endroit, comme quelqu'un qui s'impatiente, jusqu'à 3 s : chaque
   clic sans effet est compté « perdu », avec ce qu'il y avait sous la souris. */
const etat = () => evalue(`location.pathname + "|" + (document.querySelector(".as-fiche-sheet")?.getAttribute("aria-label") || "")`).catch(() => "");
const sousSouris = (x, y) =>
  evalue(`(() => { const e = document.elementFromPoint(${x}, ${y}); if (!e) return null; const st = e.closest("[data-preview-popup]"); return (st ? "APERCU:" : "") + e.tagName + "." + String(e.className || "").slice(0, 32) + " op=" + getComputedStyle(st || e).opacity; })()`).catch(() => null);
const clique = (expr, survol = 450, { ouvre = true } = {}) => async () => {
  const modale = await fermeModale();
  const c = await centre(expr);
  if (!c) return { rate: expr.slice(0, 60) };
  const e0 = await etat();
  if (!MOBILE) {
    await souris(c.x - 30, c.y - 25); // on arrive de côté, pas téléporté
    await dors(40);
  }
  const t0 = Date.now();
  await clic(c.x, c.y, survol, true);
  const out = { ...c, survol, ...(modale ? { modale } : {}) };
  if (!ouvre) return out;
  const perdus = [];
  for (;;) {
    const fait = await attends(async () => (await etat()) !== e0, 500, 50);
    if (fait) break;
    if (Date.now() - t0 - survol > 3000) { out.jamaisOuvert = true; break; }
    perdus.push({ t: Date.now() - t0 - survol, sous: await sousSouris(c.x, c.y) });
    await clic(c.x, c.y, 0);
  }
  if (perdus.length) {
    out.clicsPerdus = perdus;
    out.retardClicPerdu = Date.now() - t0 - survol;
    console.log(`  ⚠ ${perdus.length} clic(s) sans effet (${perdus[0].sous}) — ouvert après ${out.jamaisOuvert ? "JAMAIS" : out.retardClicPerdu + " ms"}`);
  }
  return out;
};
const echap = async () => {
  await envoie("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await envoie("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  return { echap: true };
};
const retour = async () => {
  await evalue(`history.back(); true`);
  return { retour: true };
};
/** Glisser une piste vers la gauche (téléphone : pas de flèches). */
const glisse = (expr) => async () => {
  const c = await evalue(`(() => { const el = (${expr}); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width * 0.7), y: Math.round(b.top + b.height / 2) }; })()`).catch(() => null);
  if (!c) return { rate: "glisse" };
  await envoie("Input.synthesizeScrollGesture", { x: c.x, y: c.y, xDistance: -Math.round(W * 0.7), yDistance: 0, speed: 1400, gestureSourceType: "touch" });
  return c;
};
const droite = (rang) => (MOBILE ? glisse(piste(rang)) : clique(flecheDroite(rang), 60, { ouvre: false }));
/** La flèche droite d'une rangée de l'accueil (div suivant la piste). */
const piste = (rang) => `[...document.querySelectorAll("#__next .as-fade-x")].filter((p) => p.getBoundingClientRect().height > 100)[${rang}]`;
const flecheDroite = (rang = 0) => `(() => {
  const pistes = [...document.querySelectorAll("#__next .as-fade-x")].filter((p) => p.getBoundingClientRect().height > 100);
  const p = pistes[${rang}]; if (!p) return null;
  return p.nextElementSibling || null;
})()`;
const fermeDialogues = async () => {
  for (let i = 0; i < 3; i++) {
    const s = await evalue(`(() => { const d = [...document.querySelectorAll('[role="dialog"]')].filter((x) => !x.classList.contains("as-fiche-sheet")); return d.length; })()`).catch(() => 0);
    if (!s) return;
    await echap();
    await dors(400);
  }
};

/* ── Les parcours ───────────────────────────────────────────────────── */
const PARCOURS = {
  async accueil() {
    await pas("A1 accueil à froid", navigue(`${L}`), { fenetre: 4000 });
    await fermeDialogues();
    await pas("A2 accueil : descendre à la 1re rangée", () => amene(piste(0)), { fenetre: 1500 });
    await pas("A3 clic 1re carte (survol 450 ms)", clique(carteJS("() => true", "0", piste(0))), { fenetre: 2500 });
    await pas("A4 fermer la pop-up", echap, { fenetre: 1200 });
    await pas("A5 clic 3e carte, SANS survol", clique(carteJS("() => true", "2", piste(0)), 0), { fenetre: 2500 });
    await pas("A6 fermer", echap, { fenetre: 800 });
  },
  async carrousel() {
    await pas("C0 remettre la rangée 1 à l'écran", () => amene(piste(0)), { fenetre: 600 });
    for (let i = 1; i <= 4; i++) await pas(`C${i} flèche droite rangée 1 (x${i})`, droite(0), { fenetre: 700 });
    await pas("C5 clic carte la plus à droite", clique(carteJS("() => true", "99", piste(0))), { fenetre: 2500 });
    await pas("C6 fermer", echap, { fenetre: 800 });
    await pas("C7 descendre à la rangée 3", () => amene(piste(2)), { fenetre: 1200 });
    for (let i = 1; i <= 3; i++) await pas(`C${7 + i} flèche droite rangée 3 (x${i})`, droite(2), { fenetre: 600 });
    await pas("C11 clic carte révélée à droite", clique(carteJS("(a, r) => r.left > innerWidth * 0.55", "0", piste(2))), { fenetre: 2500 });
  },
  async recos() {
    // On est dans une fiche (pop-up). Descendre aux recommandations comme un humain.
    await pas("R1 fiche : descendre 900 px", () => molette(900), { fenetre: 1200 });
    await pas("R2 fiche : jusqu'aux recommandations", () => amene(RECOS), { fenetre: 1500 });
    for (let i = 1; i <= 4; i++) {
      await pas(`R${2 + i} clic reco n°${i} (survol ${i % 2 ? 450 : 120}) → fiche`, clique(carteJS("() => true", String(i - 1), RECOS), i % 2 ? 450 : 120), { fenetre: 2500 });
      if (i < 4) {
        await pas(`R${2 + i}b descendre aux recos`, () => amene(RECOS), { fenetre: 1300 });
        if (i === 2) {
          for (let k = 1; k <= 2; k++) await pas(`R${2 + i}c recos : flèche droite (x${k})`, (MOBILE ? glisse(RECOS) : clique(recoSuivant, 60, { ouvre: false })), { fenetre: 700 });
        }
      }
    }
    await pas("R7 retour arrière (fiche précédente)", retour, { fenetre: 1500 });
    await pas("R8 retour arrière", retour, { fenetre: 1500 });
    await pas("R9 fermer → page dessous", echap, { fenetre: 1200 });
  },
  async pages() {
    await pas("P1 recherche (lien dur)", navigue(`${L}/search/anime`), { fenetre: 3000 });
    await pas("P2 recherche : descendre 1500 px", () => molette(1500), { fenetre: 1500 });
    await pas("P3 recherche : clic carte", clique(carteJS("() => true", "1")), { fenetre: 2500 });
    await pas("P4 fermer", echap, { fenetre: 800 });
    await pas("P5 planning (lien dur)", navigue(`${L}/schedule`), { fenetre: 3000 });
    await pas("P6 planning : clic carte", clique(carteJS("() => true", "0", "null", 36)), { fenetre: 2500 });
    await pas("P7 fermer", echap, { fenetre: 600 });
    await pas("P8 populaires (lien dur)", navigue(`${L}/anime/popular`), { fenetre: 3000 });
    await pas("P9 populaires : descendre 2000 px", () => molette(2000), { fenetre: 1200 });
    await pas("P10 populaires : clic carte", clique(carteJS("() => true", "2")), { fenetre: 2500 });
  },
  async direct() {
    // Fiches tapées dans la barre d'adresse / lien partagé : rendu serveur.
    await pas("D1 fiche directe Frieren", navigue(`${L}/anime/154587`), { fenetre: 3500 });
    await pas("D2 fiche directe Violet Evergarden", navigue(`${L}/anime/21827`), { fenetre: 3500 });
    await pas("D3 fermer → accueil dessous", echap, { fenetre: 2500 });
    await pas("D4 descendre à la rangée 2", () => amene(piste(1)), { fenetre: 1000 });
    await pas("D5 rapide : clic carte puis fermer à 400 ms", async () => {
      const r = await clique(carteJS("() => true", "1", piste(1)), 0)();
      await dors(400);
      await echap();
      return r;
    }, { fenetre: 600 });
    await pas("D6 aussitôt : clic autre carte", clique(carteJS("() => true", "3", piste(1)), 0), { fenetre: 2500 });
    await pas("D7 bouton Regarder", clique(`[...document.querySelectorAll('.as-fiche-sheet a[href*="/watch/"]')].find((a) => a.getBoundingClientRect().height > 20)`, 200), { fenetre: 4000, fin: "aucune" });
  },
};

const ordre = ONLY ? ONLY.split(",") : ["accueil", "carrousel", "recos", "pages", "direct"];
console.log(`origine ${ORIGINE}  ${MOBILE ? "MOBILE (412x860, CPU x4, 4G 9 Mb/s)" : "bureau 1600x900"}  ms depuis le geste\n`);
try {
  for (const p of ordre) {
    console.log(`\n── ${p} ──`);
    if (p !== "accueil" && p !== "pages" && p !== "direct" && !(await evalue(`location.pathname`).catch(() => null))) await pas("(accueil)", navigue(L), { fenetre: 2500 });
    try {
      await PARCOURS[p]();
    } catch (e) {
      console.log(`  ! parcours ${p} interrompu : ${e.message}`);
    }
  }
  const reduce = await evalue(`matchMedia("(prefers-reduced-motion: reduce)").matches`).catch(() => null);
  const html = await evalue(`document.title`).catch(() => "");
  const sortie = { origine: ORIGINE, mobile: MOBILE, reduce, modales, date: new Date().toISOString(), titreDerniere: html, pas: resultats };
  const fichier = OUT || join(tmpdir(), `parcours-${MOBILE ? "mobile" : "bureau"}-${Date.now()}.json`);
  writeFileSync(fichier, JSON.stringify(sortie, null, 1));
  console.log(`\nreduced-motion: ${reduce}\n→ ${fichier}`);
} finally {
  ws.close();
  chrome.kill();
}
