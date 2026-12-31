/**
 * Le bouton « Telecharger en MP4 » (lib/telechargement/), en vrai : une visite, un clic.
 *
 *   node tools/browser-check/telecharger.mjs <url de lecture> <lecteur> <dossier de sortie>
 *
 * SONDE=20 : s'arrete apres 20 s par « Annuler » et verifie qu'il ne reste rien.
 * SUITE=<url> : change de page du site pendant le telechargement, qui doit continuer.
 * CHOIX=1 : le chemin de Chrome sur PC (« Enregistrer sous »), avec un faux choix de fichier :
 *   la vraie fenetre ne s'ouvre pas sans ecran. MOBILE=1 : telephone. MINUTES=9 : duree maximale.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const [url, lecteur, sortie] = process.argv.slice(2);
if (!url || !lecteur || !sortie) { console.error("usage : telecharger.mjs <url> <lecteur> <dossier>"); process.exit(1); }
const dossier = resolve(sortie, lecteur + (process.env.MOBILE ? "-mobile" : ""));
mkdirSync(dossier, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9391);
// A cote de la sortie, pas dans /tmp : un episode y passe en entier, et /tmp est en memoire.
const profil = mkdtempSync(join(resolve(sortie), "profil-"));
const chrome = spawn(process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check", "--mute-audio", "--window-size=1600,900",
  "--autoplay-policy=no-user-gesture-required",
  "--user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"], { stdio: "ignore" });
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const fin = async (code) => { chrome.kill(); await dors(800); rmSync(profil, { recursive: true, force: true }); process.exit(code); };
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => fin(1));
process.on("uncaughtException", (e) => { console.error(e); fin(1); });
for (let i = 0; ; i++) {
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { if (i > 60) await fin(1); await dors(300); }
}
const onglet = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(onglet.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0, recu = null;
const att = new Map();
ws.onmessage = (m) => {
  const x = JSON.parse(m.data);
  if (att.has(x.id)) { att.get(x.id)(x); att.delete(x.id); }
  if (x.method === "Browser.downloadProgress") recu = x.params;
  if (x.method === "Runtime.consoleAPICalled" && /telechargement/.test(JSON.stringify(x.params.args))) console.log("  console :", x.params.args.map((a) => a.value || a.description).join(" ").slice(0, 400));
};
const send = (method, params = {}) => new Promise((r) => { const id = ++n; att.set(id, r); setTimeout(() => r({}), 15000); ws.send(JSON.stringify({ id, method, params })); });
const lit = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;
await send("Page.enable");
await send("Runtime.enable");
await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dossier, eventsEnabled: true });
if (process.env.MOBILE) {
  await send("Emulation.setDeviceMetricsOverride", { width: 393, height: 852, deviceScaleFactor: 3, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36" });
}
await send("Page.addScriptToEvaluateOnNewDocument", { source: process.env.CHOIX
  ? `window.showSaveFilePicker = async (o) => { window.__choix = o.suggestedName; return (await navigator.storage.getDirectory()).getFileHandle("choisi.mp4", { create: true }); };`
  : `delete window.showSaveFilePicker;` });
const adresse = new URL(url);
adresse.searchParams.set("server", lecteur);
await send("Page.navigate", { url: adresse.href });

const LIBELLE = "/^(Télécharger en MP4|Download as MP4|Téléchargement|Downloading)/";
const bouton = `[...document.querySelectorAll("button,[role=menuitem]")].find((b) => ${LIBELLE}.test(b.getAttribute("aria-label") || b.textContent.trim()))`;
const joue = `(() => { const v = [...document.querySelectorAll("video")].find((v) => v.currentTime > 0 && !v.paused); return v ? v.currentTime : 0; })()`;
/** Au doigt, la ligne est dans Parametres > Plus. */
async function ouvrePlus() {
  const touche = async (el) => {
    const c = await lit(`(() => { const r = (${el})?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!c) return;
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c[0], y: c[1] }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await dors(900);
  };
  const reglages = `document.querySelector(".vds-settings-menu .vds-menu-button")`;
  const menu = `document.querySelector(".vds-menu-items:not([data-submenu])[aria-hidden=false]")`;
  for (let i = 0; i < 4 && !(await lit(`!!${menu}`)); i++) {
    // Un premier doigt sur la video, au-dessus du centre, montre les commandes ; s'il y en a deja, il les cacherait.
    if (!(await lit(`document.querySelector("[data-media-player]").hasAttribute("data-controls")`))) await touche(`({ getBoundingClientRect: () => { const r = document.querySelector("[data-media-player]").getBoundingClientRect(); return { x: r.x + r.width / 4, y: r.y + r.height / 5, width: 0, height: 0 }; } })`);
    await touche(reglages);
  }
  await touche(`[...document.querySelectorAll("[role=menuitem],.vds-menu-button")].find((b) => /^(Plus|More)/.test(b.textContent.trim()))`);
  if (process.env.CAPTURE) (await import("node:fs")).writeFileSync(process.env.CAPTURE, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
  return lit(`!!(${bouton})`);
}
let pret = false;
for (let i = 0; i < 60 && !pret; i++) {
  await dors(700);
  // Premiere visite : la fenetre des langues est devant ; et la lecture ne part pas toujours seule.
  await lit(`(() => { [...document.querySelectorAll("button")].find((b) => /Save my preferences|Enregistrer mes pr/i.test(b.textContent))?.click(); const v = document.querySelector("[data-media-player] video"); if (v?.paused) v.play().catch(() => {}); })()`);
  pret = await lit(`${process.env.MOBILE ? "" : `!!(${bouton}) && `}${joue} > 2`);
}
if (pret && process.env.MOBILE) pret = await ouvrePlus();
if (!pret) { console.log("ECHEC : pas de lecture ou pas de bouton", await lit(`JSON.stringify({b:!!(${bouton}),j:${joue},u:location.href})`)); await fin(1); }
console.log("page sur", await lit("location.href"));
/* Images perdues et arrets, avant puis pendant. */
await lit(`(() => { const v = [...document.querySelectorAll("video")].find((v) => !v.paused); window.__v = v; window.__arrets = 0; v.addEventListener("waiting", () => window.__arrets++); window.__q = v.getVideoPlaybackQuality(); window.__t = [performance.now(), v.currentTime]; })()`);
const t0 = Date.now();
await lit(`(${bouton}).click()`);
const notice = `[...document.querySelectorAll(".ip-toast-card")].map((x) => x.innerText.replace(/\\n+/g, " | ")).join(" // ")`;
let dit = "", suivie = false, code = 1;
const MAX = Number(process.env.MINUTES || 9) * 60_000;
for (;;) {
  await dors(1000);
  const s = Date.now() - t0;
  const x = await lit(notice) || "";
  const court = x.replace(/\d+ ?%/, (p) => `${Math.floor(parseInt(p) / 10) * 10} %+`);
  if (court !== dit) { dit = court; console.log(`${(s / 1000).toFixed(0)} s : ${x}`); }
  if (process.env.SUITE && !suivie && s > 6000) {
    suivie = true;
    await lit(`window.next.router.push(${JSON.stringify(process.env.SUITE)})`);
    console.log("  page changee");
  }
  if (process.env.SONDE && s > process.env.SONDE * 1000) {
    console.log("lecture :", await lit(`(() => { const q = __v.getVideoPlaybackQuality(), d = (performance.now() - __t[0]) / 1000; return JSON.stringify({ duree: +d.toFixed(1), avance: +(__v.currentTime - __t[1]).toFixed(1), arrets: __arrets, perdues: q.droppedVideoFrames - __q.droppedVideoFrames, images: q.totalVideoFrames - __q.totalVideoFrames }); })()`));
    await lit(`[...document.querySelectorAll(".ip-toast-card button")].find((b) => /Annuler|Cancel/.test(b.textContent)).click()`);
    await dors(2500);
    const reste = await lit(`(async () => { const l = []; const voit = async (d) => { for await (const [n, h] of d.entries()) h.kind === "directory" ? await voit(h) : l.push(n); }; await voit(await navigator.storage.getDirectory()); return JSON.stringify(l); })()`);
    console.log("annule : reste", reste, "| bouton :", await lit(`((b) => b && (b.getAttribute("aria-label") || b.textContent.trim()))(${bouton})`));
    code = reste === "[]" ? 0 : 1;
    break;
  }
  if (process.env.CHOIX && /Épisode téléchargé|Episode downloaded/.test(x)) {
    console.log("choisi :", await lit(`(async () => { const h = await (await navigator.storage.getDirectory()).getFileHandle("choisi.mp4"); const f = await h.getFile(); const v = document.createElement("video"); v.src = URL.createObjectURL(f); await new Promise((r) => (v.onloadedmetadata = v.onerror = r)); return JSON.stringify({ nom: __choix, octets: f.size, duree: v.duration, hauteur: v.videoHeight }); })()`));
    code = 0; break;
  }
  if (recu?.state === "completed") {
    for (const f of readdirSync(dossier)) console.log("FICHIER", join(dossier, f), (statSync(join(dossier, f)).size / 1e6).toFixed(0), "Mo en", (s / 1000).toFixed(0), "s");
    code = 0; break;
  }
  if (/a échoué|failed|Pas assez|Aucun lecteur/.test(x) || s > MAX) { console.log("ECHEC", x); break; }
}
await fin(code);
