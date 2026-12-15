// Pilote le banc /fr/lab/lecture (15/12/2026) : clic reel sur le bouton d'un
// lecteur dans la liste, attente de `window.__bancFini`, affichage des reperes.
//
//   node tools/browser-check/banc-lecture.mjs <etage> <id:ep:lecteur> [<id:ep:lecteur> ...]
//   ex. node tools/browser-check/banc-lecture.mjs 0 154587:5:anizone-vo 16498:7:megaplay
//
//   SITE=https://dev.aniscroll.com (defaut)   DEPART=page : resolution a l'arrivee, pas au clic
//   DIRECT=1 : lien direct vers la page nue (sans passer par la liste)
//   CHAUD=1 : garder le cache HTTP entre deux essais (sinon tout est vide avant chacun)
// Avant chaque essai, `Network.clearBrowserCache` vide TOUT le cache HTTP, CDN
// compris (la page, elle, ne peut que les contourner : anizone et l'etage 4 lui
// echappent). La liste recharge ensuite le code ; seule la video part a froid.
// Chaque essai reste borne (30 s).
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [etage = "0", ...essais] = process.argv.slice(2);
if (!essais.length) {
  console.log("usage : banc-lecture.mjs <etage> <id:ep:lecteur> ...");
  process.exit(1);
}
const SITE = process.env.SITE || "https://dev.aniscroll.com";
// Temps de survol avant l'appui (ms) : 0 = clic sec, ~300 = une main humaine.
const SURVOL = Number(process.env.SURVOL || 0);
const APPROCHE = Number(process.env.APPROCHE || 0);
const PORT = 9363;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1400,900",
], { stdio: "ignore" });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
let pret = false;
for (let i = 0; i < 60 && !pret; i++) {
  pret = await fetch(`http://127.0.0.1:${PORT}/json/version`).then(() => true, () => false);
  if (!pret) await dors(300);
}
const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const attente = new Map();
// Reponses depuis le clic : servies par le cache du navigateur ou par le reseau.
let reponses = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && attente.has(msg.id)) { attente.get(msg.id)(msg); attente.delete(msg.id); }
  else if (msg.method === "Network.responseReceived") {
    const r = msg.params.response;
    if (/\.m3u8|\.ts(\?|$)|\.m4s|\.mp4|seg-|embed-|\/api\/v2\/(source|availability)|proxy/.test(r.url)) {
      /* Phase 0 du plan : chaque requete decoupee (ms). Chrome les donne meme
         quand l'hote ne les expose pas a la page (Timing-Allow-Origin). */
      const t = r.timing;
      const d = (a, b) => (t && t[a] >= 0 && t[b] >= 0 ? Math.round(t[b] - t[a]) : null);
      reponses.push({
        id: msg.params.requestId,
        url: r.url,
        cache: r.fromDiskCache || r.fromPrefetchCache || r.fromServiceWorker || r.fromMemoryCache,
        proto: r.protocol,
        dns: d("dnsStart", "dnsEnd"),
        connexion: d("connectStart", "connectEnd"),
        tls: d("sslStart", "sslEnd"),
        attente: d("sendEnd", "receiveHeadersEnd"),
        entetes: t ? t.requestTime * 1000 + t.receiveHeadersEnd : null,
      });
    }
  } else if (msg.method === "Network.loadingFinished") {
    const x = reponses.find((r) => r.id === msg.params.requestId);
    if (x) {
      x.ko = Math.round(msg.params.encodedDataLength / 1024);
      if (x.entetes) x.telechargement = Math.round(msg.params.timestamp * 1000 - x.entetes);
    }
  }
};
const cdp = (method, params = {}) => new Promise((res) => { const id = ++n; attente.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

await cdp("Page.enable");
await cdp("Runtime.enable");
await cdp("Network.enable");
// Sans cette ligne, le pare-feu Cloudflare repond 403 a HeadlessChrome.
await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });

const reglages = JSON.stringify({ etage: Number(etage), depart: process.env.DEPART === "page" ? "page" : "clic" });
const attendsFin = async () => {
  for (let i = 0; i < 70; i++) {
    const t = await ev("window.__bancFini ? JSON.stringify(window.__bancFini) : null");
    if (t) return JSON.parse(t);
    await dors(500);
  }
  return null;
};

const lignes = [];
for (const essai of essais) {
  const [id, ep, lecteur] = essai.split(":");
  if (!process.env.CHAUD) await cdp("Network.clearBrowserCache");
  if (process.env.DIRECT) {
    await cdp("Page.navigate", { url: `${SITE}/fr/lab/lecture/voir?id=${id}&ep=${ep}&lecteur=${lecteur}&etage=${etage}` });
  } else {
    await cdp("Page.navigate", { url: `${SITE}/fr/lab/lecture` });
    await dors(2500);
    await ev(`localStorage.setItem("banc:lecture:reglages", ${JSON.stringify(reglages)})`);
    // LS='{"aniscroll:hlsProgressive":"1"}' : d'autres cles posees avant l'essai (interrupteurs du site).
    for (const [k, v] of Object.entries(JSON.parse(process.env.LS || "{}")))
      await ev(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(String(v))})`);
    await cdp("Page.reload");
    // Hydratee : React a pose ses proprietes sur le bouton (sinon le clic tombe dans le vide).
    let hydratee = false;
    for (let i = 0; i < 60 && !hydratee; i++) {
      await dors(250);
      hydratee = await ev(`(() => { const b = document.querySelector('[data-banc]'); return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps')); })()`);
    }
    // Le nettoyage des caches (index.tsx) doit etre fini avant le clic.
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('[data-banc-pret]')`)) break;
      await dors(250);
    }
    // Laisser la liste recharger le code (prefetch des pages, hls.js, Vidstack).
    await dors(1500);
    // La fenetre du changelog (profil neuf) couvre la liste : la fermer.
    for (let i = 0; i < 12; i++) {
      const ferme = await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, button')].find((x) => /Compris/.test(x.innerText)); b?.click(); return !!b; })()`);
      if (ferme) { await dors(600); break; }
      await dors(250);
    }
    await ev("delete window.__bancFini");
    reponses = [];
    // L'episode, puis un vrai clic souris sur le bouton du lecteur.
    await ev(`(() => { const b = document.querySelector('[data-banc="${id}:${lecteur}"]'); const i = b?.closest('tr')?.querySelector('input'); if (i) { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(i, '${ep}'); i.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
    await dors(300);
    const box = await ev(`(() => { const b = document.querySelector('[data-banc="${id}:${lecteur}"]'); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (!box) { console.log(essai, ": bouton introuvable"); continue; }
    if (process.env.DEBUG) console.log("hydratee", hydratee, "sous le clic :", await ev(`(() => { const e = document.elementFromPoint(${box.x}, ${box.y}); return e ? e.tagName + ' ' + (e.getAttribute('data-banc') || e.className).toString().slice(0, 80) : null; })()`));
    /* APPROCHE=<ms> : la souris entre d'abord sur la ligne (titre de l'anime),
       comme une vraie main qui s'approche du bouton (etage 5 : carte + connexions). */
    if (APPROCHE) {
      const titre = await ev(`(() => { const r = document.querySelector('[data-banc="${id}:${lecteur}"]').closest('tr').querySelector('td').getBoundingClientRect(); return { x: r.x + 10, y: r.y + r.height / 2 }; })()`);
      await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: titre.x, y: titre.y });
      await dors(APPROCHE);
    }
    // Le survol d'abord (etage 5 : la chauffe part apres 80 ms), puis l'appui.
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
    if (SURVOL) await dors(SURVOL);
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
  }
  const t = await attendsFin();
  if (!t) {
    const etat = await ev(`JSON.stringify({ url: location.href, banc: window.__banc && window.__banc.reperes, texte: document.body.innerText.slice(0, 300) })`);
    console.log(essai, ": rien apres 35 s", etat);
    continue;
  }
  /* APRES=<ms> : la lecture continue-t-elle SANS COUPURE ? (15/12/2026, segment
     pris « debut seul » par la fiche : la suite doit arriver avant la fin des
     ~3 s prises d'avance.) Releve toutes les 250 ms de la position de la video. */
  if (Number(process.env.APRES) > 0) {
    const releves = [];
    for (let i = 0; i < Number(process.env.APRES) / 250; i++) {
      releves.push(await ev(`(() => { const v = [...document.querySelectorAll('video')].find((x) => x.isConnected && x.currentTime > 0) || document.querySelector('video'); return v ? [Math.round(v.currentTime * 100) / 100, v.readyState, v.paused] : null; })()`));
      await dors(250);
    }
    let bloque = 0, pire = 0, courant = 0;
    for (let i = 1; i < releves.length; i++) {
      const [a] = releves[i - 1] || [], [b, , pause] = releves[i] || [];
      if (!pause && b === a) { courant += 250; bloque += 250; pire = Math.max(pire, courant); } else courant = 0;
    }
    if (process.env.DEBUG) console.log("  releves", JSON.stringify(releves));
    console.log(`\n  apres le banc (${process.env.APRES} ms) : position ${releves[0]?.[0]} -> ${releves.at(-1)?.[0]} s, arrets ${bloque} ms (le plus long ${pire} ms)`);
  }
  const erreur = await ev(`document.querySelector('.text-red-400')?.innerText || ''`);
  console.log(`\n${essai} (etage ${etage}, lecteur pris ${t.server || "?"}, qualite ${t.qualite ? t.qualite + "p" : "?"}${SURVOL ? `, survol ${SURVOL} ms` : ""})${erreur ? "  ERREUR " + erreur : ""}`);
  console.log("  " + t.reperes.map((r) => `${r.nom} ${r.t}`).join(" · "));
  const enCache = reponses.filter((r) => r.cache);
  console.log(`  depuis le cache du navigateur : ${enCache.length}/${reponses.length}${enCache.length ? "  " + enCache.map((r) => r.url.replace(/^https?:\/\//, "").slice(0, 60)).join(" | ") : ""}`);
  for (const r of t.requetes) console.log(`    +${String(r.debut).padStart(5)} ${String(r.duree).padStart(5)} ms  ${r.nom}`);
  // Phase 0 : ou part le temps de chaque requete (ms ; « - » = connexion deja ouverte).
  console.log("  reseau  proto  dns  conn  tls  attente  telech.    Ko  adresse");
  const v = (x) => String(x == null || x < 0 ? "-" : x).padStart(4);
  for (const r of reponses.filter((x) => !x.cache))
    console.log(`    ${String(r.proto || "?").padEnd(6)} ${v(r.dns)} ${v(r.connexion)} ${v(r.tls)}  ${v(r.attente)}     ${v(r.telechargement)}  ${String(r.ko ?? "?").padStart(5)}  ${r.url.replace(/^https?:\/\//, "").slice(0, 70)}`);
  lignes.push([essai, t.reperes.find((r) => r.nom === "1re image affichée" || r.nom === "1re image")?.t ?? "—", t.qualite]);
}
console.log("\n1re image (ms depuis le clic) :", lignes.map(([e, v, q]) => `${e}=${v}${q ? ` (${q}p)` : ""}`).join("  "));
ws.close();
chrome.kill();
