// Usage : node tools/browser-check/meilleurs.mjs <site> <largeur> <port cdp> [dossier de captures]
// LES MEILLEURS DE LA SAISON (components/home/MeilleursSaison.tsx) : arrivee, clic sur un rang (affiche qui
// s'agrandit, fluidite), clics rapproches, retour sur l'accueil. IMAGES=<dossier> : sans TMDB en local, images
// et logos pris dans <dossier>/s/<id>.webp et <dossier>/l/<id>.webp. Une visite par execution : ne pas boucler.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9421", caps = ""] = process.argv.slice(2), D = process.env.IMAGES;
const W = +larg, tel = W < 1024, H = tel ? 844 : 900, dors = (ms) => new Promise((r) => setTimeout(r, ms));
// Comme le PC de Luc : animations reduites annoncees, une vraie souris.
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--lang=fr", "--force-prefers-reduced-motion", ...(tel ? [] : ["--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"])], { stdio: "ignore" });
const filet = setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 75_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(), errs = [];
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
ws.onmessage = async (m) => {
  const d = JSON.parse(m.data), p = d.params;
  if (d.id) return wait.get(d.id)?.(d.result ?? d);
  if (d.method === "Runtime.exceptionThrown") errs.push(p.exceptionDetails?.exception?.description?.slice(0, 200));
  if (d.method !== "Fetch.requestPaused") return;
  const u = p.request.url, rend = (type, corps) => cdp("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: type }], body: Buffer.from(corps).toString("base64") });
  const im = u.match(/\/banc-([sl])-(\d+)/);
  if (im) return rend("image/webp", readFileSync(join(D, im[1], im[2] + ".webp")));
  const html = await (await fetch(u)).text();
  rend("text/html; charset=utf-8", html.replace(/(<script id="__NEXT_DATA__"[^>]*>)(.*?)(<\/script>)/s, (_, a, j, z) => { const o = JSON.parse(j); for (const x of o.props.pageProps.saison.l) if (existsSync(join(D, "s", x.id + ".webp"))) Object.assign(x, { large: `https://image.tmdb.org/t/p/w780/banc-s-${x.id}.jpg`, logo: `https://image.tmdb.org/t/p/w500/banc-l-${x.id}.png` }); return a + JSON.stringify(o).replace(/</g, "\\u003c") + z; }));
};
await cdp("Runtime.enable"); await cdp("Page.enable");
if (D) await cdp("Fetch.enable", { patterns: [{ urlPattern: `${site}/fr` }, { urlPattern: "https://image.tmdb.org/*banc-*" }] });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:lang", "fr"); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}` });
await cdp("Page.navigate", { url: `${site}/fr` });
for (let i = 0; i < 80 && !(await ev(`!!window.next?.router?.isReady && !!document.querySelector(".as-ms")`)); i++) await dors(250);
await dors(2000);
for (let i = 0; i < 8 && (await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText)); b?.click(); return !b })()`)); i++) await dors(300);
const dit = (ok, ...x) => console.log(ok ? "ok  " : "RATE", W, ...x), M = `document.querySelector(".as-ms")`;
const photo = async (k) => { if (!caps) return; const c = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 85 }); if (c.data) writeFileSync(join(caps, `ms-${W}-${k}.jpg`), Buffer.from(c.data, "base64")); };
const etat = () => ev(`(() => { const m = ${M}; return { choisi: [...m.querySelectorAll(".as-ms-liste button")].findIndex((b) => b.getAttribute("aria-pressed") === "true") + 1, rang: +m.querySelector(".as-ms-rang").textContent, couches: m.querySelector(".as-ms-fonds").children.length, haut: Math.round(m.getBoundingClientRect().top) } })()`);

dit(await ev(`${M}.hasAttribute("data-attend")`), "attend qu'on arrive");
await ev(`${M}.scrollIntoView({ block: "${tel ? "start" : "center"}" })`); await dors(450); await photo("arrivee"); await dors(2200);
dit(await ev(`!${M}.hasAttribute("data-attend") && [...${M}.querySelectorAll("li, .as-ms-une > *")].every((e) => getComputedStyle(e).opacity === "1")`), "arrivee jouee, tout est la");
await photo("repos");
const mise = await ev(`(() => { const m = ${M}, r = m.getBoundingClientRect(), f = m.querySelector(".as-ms-fonds img"), i = f.getBoundingClientRect(); const coupe = [...m.querySelectorAll(".as-ms-une > *, .as-ms-liste button > :not(.as-ms-bande)")].filter((e) => { const q = e.getBoundingClientRect(); return q.right > r.right - 4 || q.left < r.left + 3 || q.bottom > r.bottom + 1; }).map((e) => e.textContent.slice(0, 20)); return { carte: [Math.round(r.width), Math.round(r.height)], image: [Math.round(i.width), Math.round(i.height)], coupe, n: m.querySelectorAll("li").length, deborde: document.documentElement.scrollWidth - innerWidth, cassees: [...m.querySelectorAll("img")].filter((x) => x.complete && !x.naturalWidth).map((x) => x.src) } })()`);
dit(mise.carte[0] === (await ev("document.documentElement.clientWidth")) && !mise.coupe.length && mise.deborde <= 0 && !mise.cassees.length, "toute la largeur, rien de coupe", JSON.stringify(mise));

const clic = async (r) => { await ev(`${M}.querySelectorAll(".as-ms-liste button")[${r - 1}].scrollIntoView({ block: "${tel ? "center" : "nearest"}" })`); /* au doigt : pas sous la barre du bas */ const [x, y] = await ev(`(() => { const q = ${M}.querySelectorAll(".as-ms-liste button")[${r - 1}].getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] })()`);
  if (tel) { await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
  else for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) { await cdp("Input.dispatchMouseEvent", { type, x, y, button: buttons || type !== "mouseMoved" ? "left" : "none", buttons, clickCount: 1 }); if (type === "mouseMoved") await dors(500); } };
const images = `window.__f = new Promise((r) => { let k = 0, p = 0, a = performance.now(); const t0 = a, g = (t) => { k++; p = Math.max(p, t - a); a = t; t - t0 < 900 ? requestAnimationFrame(g) : r([k, Math.round(p)]) }; requestAnimationFrame(g) }); 1`;
await ev(images); await clic(5); const f = await ev("window.__f"); await dors(700);
let e = await etat(); dit(e.choisi === 5 && e.rang === 5 && e.couches === 1 && f[1] < 70, "clic sur le 5", JSON.stringify(e), `${f[0]} images en 0,9 s, la pire ${f[1]} ms`); await photo("5");
if (caps) { await clic(4); await dors(tel ? 200 : 180); await photo("vol"); await dors(900); }
await clic(tel ? 8 : 9); if (tel) await dors(1200);
if (tel) { e = await etat(); dit(e.rang === 8 && e.haut >= 0 && e.haut < 160, "toucher le 8 remonte jusqu'a l'image", JSON.stringify(e)); }
await ev(`(async () => { for (const i of [1, 6, 2, 6]) { ${M}.querySelectorAll(".as-ms-liste button")[i].click(); await new Promise((r) => setTimeout(r, 120)); } })()`); await dors(1300);
e = await etat(); dit(e.choisi === 7 && e.rang === 7 && e.couches === 1, "clics rapproches", JSON.stringify(e));
await dors(1500); const texte = await ev(`${M}.querySelector(".as-ms-une").innerText.replace(/\\n+/g, " | ").slice(0, 260)`); console.log("     ", texte);
await ev(`next.router.push("/en/about")`); await dors(2500); await ev("history.back()"); await dors(3000);
e = await etat(); dit(e.rang === 7 && !(await ev(`${M}.hasAttribute("data-attend")`)), "retour : le meme rang, sans rejouer l'arrivee", JSON.stringify(e));
console.log([...new Set(errs)].filter(Boolean).join("\n") || "sans erreur");
clearTimeout(filet); chrome.kill(); process.exit(0);
