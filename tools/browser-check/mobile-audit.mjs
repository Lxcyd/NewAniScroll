/**
 * Audit mobile : ouvrir des pages dans un VRAI Chrome emule en telephone et
 * relever ce qui casse a l'ecran.
 *
 *   node tools/browser-check/mobile-audit.mjs <base> <dossier-sortie> <chemin...>
 *   ex. node tools/browser-check/mobile-audit.mjs http://localhost:3124 out /en /en/schedule
 *
 * Pour chaque page, en 390x844 (iPhone 14), User-Agent iPhone, tactile :
 *  - capture pleine page  -> <dossier>/<slug>.png
 *  - debordement horizontal : largeur du document > ecran, et les elements
 *    fautifs (ceux qui depassent a droite sans etre dans un conteneur qui
 *    defile horizontalement)
 *  - cibles tactiles < 40 px (boutons, liens, champs visibles)
 *  - textes < 11 px
 *
 * Meme principe que watch-check.mjs : Chrome deja installe + WebSocket de
 * Node 22, aucune dependance. MOBILE_W / MOBILE_H changent l'ecran.
 * Toutes les tailles d'un coup, en parallele : mobile-matrice.mjs.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [base, sortie, ...chemins] = process.argv.slice(2);
if (!base || !sortie || !chemins.length) {
  console.error("usage : node tools/browser-check/mobile-audit.mjs <base> <dossier-sortie> <chemin...>");
  process.exit(1);
}
mkdirSync(sortie, { recursive: true });

// BUREAU=1 : meme passage en PC (1440x900, souris, UA Chrome) — sert de
// reference pour verifier qu'un changement mobile ne touche pas le PC.
const BUREAU = process.env.BUREAU === "1";
const W = Number(process.env.MOBILE_W || (BUREAU ? 1440 : 390));
const H = Number(process.env.MOBILE_H || (BUREAU ? 900 : 844));
const ATTENTE = Number(process.env.ATTENTE_MS || 9000);
const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const CHROME = process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable");
// Port tire au hasard : le Chrome d'un passage precedent peut le tenir encore.
const PORT = Number(process.env.CDP_PORT || 9400 + Math.floor(Math.random() * 500));

const profil = mkdtempSync(join(tmpdir(), "aniscroll-mobile-"));
const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`,
   "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--mute-audio"],
  { stdio: "ignore" },
);

const dors = (ms) => new Promise((r) => setTimeout(r, ms));
for (let t0 = Date.now(); ; ) {
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch {}
  if (Date.now() - t0 > 20000) throw new Error("Chrome ne repond pas");
  await dors(300);
}
const onglet = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(onglet.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const attente = new Map();
/* Page prete = document charge ET reseau calme depuis CALME_MS. ATTENTE_MS n'est
   plus qu'un plafond : une page legere n'attend plus pour rien, une page qui
   garde une connexion ouverte (flux, sondage) s'arrete au plafond. */
const CALME_MS = Number(process.env.CALME_MS || 1200);
const enCours = new Set();
let dernierReseau = 0;
function suitReseau(msg) {
  if (msg.method === "Network.requestWillBeSent") { enCours.add(msg.params.requestId); dernierReseau = Date.now(); }
  else if (msg.method === "Network.loadingFinished" || msg.method === "Network.loadingFailed") {
    enCours.delete(msg.params.requestId); dernierReseau = Date.now();
  }
}
async function pagePrete() {
  const fin = Date.now() + ATTENTE;
  await dors(500);
  while (Date.now() < fin) {
    const r = await envoie("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
    if (r.result?.result?.value === "complete" && !enCours.size && Date.now() - dernierReseau > CALME_MS) return;
    await dors(150);
  }
}
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && attente.has(msg.id)) { attente.get(msg.id)(msg); attente.delete(msg.id); }
  suitReseau(msg);
};
const envoie = (method, params = {}) =>
  new Promise((res) => { const id = ++n; attente.set(id, res); ws.send(JSON.stringify({ id, method, params })); });

await envoie("Page.enable");
await envoie("Runtime.enable");
await envoie("Network.enable");
/* BLOQUER : motifs d'URL refusés au navigateur (séparés par des virgules), ex.
   BLOQUER='*\/api/v2/admin/*'. Pour regarder une mise en page sans déclencher
   les requêtes qu'elle ferait — les routes admin lisent anime_fanarts, la
   table qui a coûté 80 % du quota Turso d'octobre (CLAUDE.md). */
if (process.env.BLOQUER) {
  await envoie("Network.enable");
  await envoie("Network.setBlockedURLs", { urls: process.env.BLOQUER.split(",") });
}
/* COOKIE : « nom=valeur » posé sur l'hôte testé avant le chargement (une
   session locale, cf. tools/browser-check/session-locale.mjs). */
if (process.env.COOKIE) {
  const [name, ...rest] = process.env.COOKIE.split("=");
  await envoie("Network.enable");
  await envoie("Network.setCookie", { name, value: rest.join("="), url: base });
}
// La pop-up de premiere visite couvre la page : la bloquer pour comparer celle-ci.
if (process.env.SANS_NOUVEAUTES) {
  await envoie("Network.enable");
  await envoie("Network.setBlockedURLs", { urls: ["*/api/v2/changelog-popup*"] });
}
if (BUREAU) {
  await envoie("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
} else {
  await envoie("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await envoie("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await envoie("Emulation.setUserAgentOverride", { userAgent: UA, platform: "iPhone" });
  await envoie("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
}
// Captures comparables d'un passage a l'autre : animations et transitions
// sautent a leur etat final (figer a 0 laisserait les fondus a opacite 0).
await envoie("Page.addScriptToEvaluateOnNewDocument", {
  source: `addEventListener("DOMContentLoaded", () => {
    const s = document.createElement("style");
    s.textContent = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;caret-color:transparent!important}"
      // Bruit connu, masque pour que deux captures se comparent : les toasts
      // (« Probleme de connexion » en local) et ce que MASQUER ajoute.
      + ${JSON.stringify([".ip-toast-anchor", ...(process.env.MASQUER ? [process.env.MASQUER] : [])].join(","))} + "{visibility:hidden!important}";
    document.head.appendChild(s);
  });`,
});

const releve = `(() => {
  const vw = innerWidth;
  const nom = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += "#" + el.id;
    const c = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 3).join(".") : "";
    if (c) s += "." + c;
    const t = (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 30).replace(/\\s+/g, " ");
    return t ? s + ' "' + t + '"' : s;
  };
  const visible = (el, r) => {
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  };
  // un parent qui defile ou coupe horizontalement => le debordement est voulu
  const contenu = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") return true;
    }
    return false;
  };
  const deborde = [];
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    if ((r.right > vw + 1 || r.left < -1) && !contenu(el)) {
      // ne garder que le plus haut fautif : si le parent deborde deja, on saute
      const p = el.parentElement, pr = p && p.getBoundingClientRect();
      if (pr && (pr.right > vw + 1 || pr.left < -1) && !contenu(p)) continue;
      deborde.push(nom(el) + " [" + Math.round(r.left) + "→" + Math.round(r.right) + "]");
    }
  }
  const petits = [];
  for (const el of document.querySelectorAll("a,button,input,select,textarea,[role=button],[role=tab]")) {
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    if (r.width < 40 || r.height < 40) petits.push(nom(el) + " " + Math.round(r.width) + "x" + Math.round(r.height));
  }
  let texteMini = 0; const exemplesTexte = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = tw.nextNode()); ) {
    if (!t.textContent.trim()) continue;
    const el = t.parentElement; const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 11) { texteMini++; if (exemplesTexte.length < 5) exemplesTexte.push(fs + "px " + nom(el)); }
  }
  return {
    url: location.pathname + location.search,
    largeurDoc: document.documentElement.scrollWidth, ecran: vw,
    hauteur: document.documentElement.scrollHeight,
    deborde: deborde.slice(0, 15), nbDeborde: deborde.length,
    ciblesPetites: petits.length, exemplesCibles: petits.slice(0, 8),
    texteMini, exemplesTexte,
  };
})()`;

const rapport = [];
for (const chemin of chemins) {
  const url = base.replace(/\/$/, "") + chemin;
  const slug = chemin.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "racine";
  enCours.clear();
  dernierReseau = Date.now();
  await envoie("Page.navigate", { url });
  await pagePrete();
  // La fenetre « Nouveautes » s'ouvre au premier passage d'un profil neuf :
  // la fermer comme un visiteur, sinon elle masque le haut de chaque page.
  await envoie("Runtime.evaluate", {
    expression: `[...document.querySelectorAll("button")].find((b) => /^Compris/.test(b.innerText.trim()))?.click()`,
  });
  await dors(600);
  // ACTION : une expression JS jouee apres le chargement (ouvrir un menu,
  // changer d'onglet…), ex. ACTION='document.querySelector("nav button[title]").click()'
  if (process.env.ACTION) {
    await envoie("Runtime.evaluate", { expression: process.env.ACTION });
    await dors(Number(process.env.ACTION_MS || 1500));
    // « Nouveautes » peut s'ouvrir apres le premier passage : la refermer encore.
    await envoie("Runtime.evaluate", {
      expression: `[...document.querySelectorAll("button")].find((b) => /^Compris/.test(b.innerText.trim()))?.click()`,
    });
    await dors(400);
  }
  // SONDE : une expression JS dont le resultat (JSON) est imprime — pour lire
  // une position, un style calcule, plutot que de deviner sur une capture.
  if (process.env.SONDE) {
    const s = await envoie("Runtime.evaluate", { expression: process.env.SONDE, returnByValue: true });
    console.log("   sonde →", JSON.stringify(s.result?.result?.value ?? s.result?.exceptionDetails?.text));
  }
  const r = (await envoie("Runtime.evaluate", { expression: releve, returnByValue: true })).result?.result?.value;
  // Captures ecran par ecran (une pleine page de 6000 px est illisible une
  // fois reduite). TRANCHES limite le nombre d'ecrans par page.
  const hauteur = r?.hauteur || H;
  // VUE=1 : l'ecran tel qu'on le voit (apres un defilement, avec les elements
  // fixes a leur place), au lieu du document decoupe depuis le haut.
  if (process.env.VUE === "1") {
    const cap = await envoie("Page.captureScreenshot", { format: "png" });
    if (cap.result?.data) writeFileSync(join(sortie, `${slug}-vue.png`), Buffer.from(cap.result.data, "base64"));
  }
  const tranches = process.env.VUE === "1" ? 0 : Math.min(Math.ceil(hauteur / H), Number(process.env.TRANCHES || 6));
  for (let i = 0; i < tranches; i++) {
    const cap = await envoie("Page.captureScreenshot", {
      format: "png", captureBeyondViewport: true,
      clip: { x: 0, y: i * H, width: W, height: Math.min(H, hauteur - i * H), scale: 1 },
    });
    if (cap.result?.data) writeFileSync(join(sortie, `${slug}-${i + 1}.png`), Buffer.from(cap.result.data, "base64"));
  }
  rapport.push({ chemin, ...r });
  console.log(`\n■ ${chemin}  doc ${r?.largeurDoc}px / ecran ${r?.ecran}px  · ${r?.nbDeborde} debordements · ${r?.ciblesPetites} cibles < 40px · ${r?.texteMini} textes < 11px`);
  for (const d of r?.deborde || []) console.log("   ↔ " + d);
  for (const c of (r?.exemplesCibles || []).slice(0, 4)) console.log("   ☐ " + c);
}
writeFileSync(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
ws.close();
chrome.kill();
process.exit(0);
