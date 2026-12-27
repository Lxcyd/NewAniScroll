/**
 * Un telephone emule (Chrome + CDP, sans dependance) pour les bancs de gestes :
 *   const tel = await telephone({ w: 390, h: 844, cpu: 1 });
 *   await tel.va(url); await tel.touche(sel); await tel.glisse(...); tel.ferme();
 * Vrais evenements tactiles (Input.dispatchTouchEvent) : le meme chemin que le
 * doigt, touchmove annulable compris.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable");
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
export const dors = (ms) => new Promise((r) => setTimeout(r, ms));

for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.once(s, () => process.exit(1)); // joue le menage

/** Zones sures de l'iPhone ouvert depuis l'ecran d'accueil (px CSS) : 47 = iPhone
    13/14, 59 = 14 Pro et suivants. En onglet Safari elles valent 0. Couche,
    l'encoche passe sur les cotes. `ENCOCHE=0` rejoue l'onglet. */
export const zones = (haut, w, h) => (!haut ? { top: 0, right: 0, bottom: 0, left: 0 }
  : w >= 768 && h >= 700 ? { top: 24, right: 0, bottom: 20, left: 0 } // iPad
    : w > h ? { top: 0, right: haut, bottom: 21, left: haut } : { top: haut, right: 0, bottom: 34, left: 0 });

export async function telephone({ w = 390, h = 844, cpu = 1, pc = false, encoche = Number(process.env.ENCOCHE || 0), profil = mkdtempSync(join(tmpdir(), "as-tel-")), args = [] } = {}) {
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check", "--mute-audio",
    ...args,
    // Une extension posee par le systeme (KDE) s'installe apres 2 s et tue le service worker du site.
    "--disable-extensions",
    // Sans souris branchee, Chrome headless repond « hover: none » : un PC serait pris pour un ecran tactile.
    ...(pc ? ["--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"] : []), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  // Un banc qui plante ne laisse ni Chrome ni profil derriere lui (/tmp est petit).
  const menage = () => { try { chrome.kill("SIGKILL"); } catch { /* deja parti */ } try { rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* reste dans /tmp */ } };
  process.once("exit", menage);
  const port = await new Promise((res, rej) => {
    let t = "";
    const non = setTimeout(() => rej(new Error("Chrome ne repond pas")), 20000);
    chrome.stderr.on("data", (d) => { t += d; const m = t.match(/ws:\/\/127\.0\.0\.1:(\d+)/); if (m) { clearTimeout(non); res(m[1]); } });
  });
  const onglet = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page");
  const ws = new WebSocket(onglet.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  const att = new Map();
  const erreurs = [];
  const requetes = [];
  const flux = new Map(); // octets reels par requete, videos et tiers compris
  const urls = new Map(), rates = []; // requetes echouees : url et motif
  ws.onmessage = (m) => {
    const x = JSON.parse(m.data);
    if (x.id) { att.get(x.id)?.(x); att.delete(x.id); }
    else if (x.method === "Runtime.exceptionThrown") erreurs.push(x.params.exceptionDetails.exception?.description?.slice(0, 300) || x.params.exceptionDetails.text);
    else if (x.method === "Network.dataReceived") { const f = flux.get(x.params.requestId); if (f) { f.o += x.params.encodedDataLength; f.fin = x.params.timestamp; } }
    else if (x.method === "Network.requestWillBeSent") { requetes.push(x.params.request.url); flux.set(x.params.requestId, { url: x.params.request.url, prio: x.params.request.initialPriority, debut: x.params.timestamp, fin: 0, o: 0 }); urls.set(x.params.requestId, x.params.request.url); }
    else if (x.method === "Network.loadingFailed") rates.push(`${x.params.errorText}${x.params.canceled ? " (annulee)" : ""} ${urls.get(x.params.requestId)}`);
  };
  const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; att.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await Promise.all(["Page.enable", "Runtime.enable", "Network.enable"].map((m) => cdp(m)));
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: pc ? 1 : 2, mobile: !pc });
  if (!pc) {
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await cdp("Emulation.setUserAgentOverride", { userAgent: UA, platform: "iPhone" });
  }
  if (encoche && !pc) {
    const z = await cdp("Emulation.setSafeAreaInsetsOverride", { insets: zones(encoche, w, h) });
    if (z.error) throw new Error("encoche : " + z.error.message);
  }
  if (cpu > 1) await cdp("Emulation.setCPUThrottlingRate", { rate: cpu });
  // La fenetre « Nouveautes » du premier passage recouvrirait chaque scenario
  // (reactiver : Network.setBlockedURLs { urls: [] }). Et la pastille de Next.
  await cdp("Network.setBlockedURLs", { urls: ["*/api/v2/changelog-popup*"] });
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s)})` });

  const lis = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluation");
    return r.result?.result?.value;
  };
  const attends = async (expression, ms = 15000) => {
    for (const fin = Date.now() + ms; Date.now() < fin; await dors(60)) if (await lis(`!!(${expression})`).catch(() => false)) return true;
    return false;
  };
  const doigt = (type, pts) => cdp("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  /** Glisse d'un point a l'autre en `ms`, `pause` avant de lacher (0 = lancer). */
  const glisse = async (x1, y1, x2, y2, ms = 200, pause = 0, pas = 12) => {
    await doigt("touchStart", [[x1, y1]]);
    // A l'heure et non au nombre de pas : sous charge, le geste garde sa vitesse.
    const t0 = Date.now();
    for (let i = 1; i <= pas; i++) {
      const f = Math.min(1, Math.max(i / pas, (Date.now() - t0) / ms));
      await doigt("touchMove", [[x1 + (x2 - x1) * f, y1 + (y2 - y1) * f]]);
      if (f === 1) break;
      const reste = t0 + (ms * i) / pas - Date.now();
      if (reste > 0) await dors(reste);
    }
    if (pause) await dors(pause);
    await doigt("touchEnd", []);
  };
  const ou = (sel) => lis(`(()=>{const e=${sel.startsWith("(") ? sel : `document.querySelector(${JSON.stringify(sel)})`};if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,t:r.top,b:r.bottom,h:r.height,w:r.width}})()`);
  const touche = async (sel) => {
    const p = await ou(sel);
    if (!p) throw new Error("introuvable : " + sel);
    await doigt("touchStart", [[p.x, p.y]]);
    await dors(40);
    await doigt("touchEnd", []);
  };
  return {
    cdp, lis, attends, glisse, touche, ou, doigt, erreurs, requetes, rates, flux, w, h,
    async va(url) { await cdp("Page.navigate", { url }); await attends("document.readyState==='complete'", 40000); await attends("window.next?.router?.isReady", 15000); await dors(900); },
    retour: () => lis("history.back()"),
    async photo(f) { const c = await cdp("Page.captureScreenshot", { format: "png" }); writeFileSync(f, Buffer.from(c.result.data, "base64")); },
    profil,
    /** L'app balayee : Chrome est tue net, son dossier reste pour telephone({ profil }). */
    async tue() { process.off("exit", menage); ws.close(); await new Promise((r) => { chrome.once("exit", r); chrome.kill("SIGKILL"); setTimeout(r, 3000); }); },
    async ferme() { process.off("exit", menage); ws.close(); await new Promise((r) => { chrome.once("exit", r); chrome.kill(); setTimeout(r, 3000); }); try { rmSync(profil, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch { /* un processus de Chrome ecrit encore : /tmp se videra */ } },
  };
}

/** Lance des scenarios en parallele, chacun dans son Chrome. Trois a la fois : a
    six, le serveur de dev sature et des delais normaux passent pour des bugs. */
const BASE_DE = (tel) => tel.requetes.find((u) => /^http/.test(u)) ?? "http://x";

export async function scenarios(liste, { photos, pool = Number(process.env.POOL || 3) } = {}) {
  let ko = 0;
  const file = Object.entries(liste);
  const res = [];
  const joue = async ([nom, fn]) => {
    const lignes = [];
    let tel;
    const verifie = (quoi, ok, detail = "") => { if (!ok) ko++; lignes.push(`  ${ok ? "✓" : "✗"} ${quoi}${ok || detail === "" ? "" : "  → " + JSON.stringify(detail)}`); };
    try {
      tel = await telephone(fn.options);
      await fn(tel, verifie);
      // « hard navigate to the same URL » : le manifeste du serveur de dev a tarde.
      const graves = tel.erreurs.filter((e) => !/Loading chunk|AbortError|attempted to hard navigate to the same URL/.test(e)
        // next-pwa lit « / » en installant le service worker ; changer de page coupe cette requete.
        && !(/Failed to fetch[\s\S]*chunks\/main-/.test(e) && tel.rates.some((r) => /^net::ERR_\w+.* https?:\/\/[^/]+\/$/.test(r))));
      verifie("aucune exception", !graves.length, [...graves.slice(0, 2), ...tel.rates.filter((r) => r.includes(new URL(BASE_DE(tel)).host)).slice(-4)]);
    } catch (e) {
      verifie("scenario mene au bout", false, String(e.message).slice(0, 300));
      if (photos && tel) await tel.photo(join(photos, `${nom.replace(/\W+/g, "_")}-echec.png`)).catch(() => {});
    } finally { await tel?.ferme(); }
    return `${nom}\n${lignes.join("\n")}`;
  };
  await Promise.all(Array.from({ length: pool }, async () => { for (let x; (x = file.shift()); ) res.push(await joue(x)); }));
  console.log(res.join("\n"));
  return ko;
}
