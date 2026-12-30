// Usage : node tools/browser-check/fiche-amis.mjs <site> <largeur> <port cdp> <dossier>
// LES AMIS SUR LA FICHE (components/anime/v2/AmisFiche.tsx) : 0, 1, 2 puis 4 amis SIMULES, la liste au clic,
// et les boutons du dessus qui ne bougent pas. Rien ne part vers le compte de personne.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1760", port = "9821", dossier = ""] = process.argv.slice(2);
const W = +larg, tel = W < 1024, H = tel ? 844 : W < 1500 ? 720 : 900, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", "--disable-extensions", ...(tel ? [] : ["--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"])], { stdio: "ignore" });
const filet = setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 100_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0, amis = [], demandes = 0, rate = 0; const wait = new Map(), errs = [];
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };
const SESSION = { user: { name: "parcours", username: "parcours", role: "user", token: "simule", uid: "banc", id: 1, version: "1.0.1", image: { large: "", medium: "" }, list: [] }, expires: "2099-01-01T00:00:00Z" };
ws.onmessage = (m) => {
  const d = JSON.parse(m.data), p = d.params;
  if (d.id) return wait.get(d.id)?.(d.result ?? d);
  if (d.method === "Runtime.exceptionThrown") errs.push(p.exceptionDetails?.exception?.description?.slice(0, 300));
  if (d.method === "Fetch.requestPaused") {
    const u = p.request.url; let rep = {};
    if (/auth\/session/.test(u)) rep = SESSION;
    else if (/friends\?seen/.test(u)) { demandes++; rep = { amis }; }
    else if (/account\/friends/.test(u)) rep = { friends: [], incoming: [], outgoing: [] };
    else if (/account\/sync/.test(u)) rep = { data: [], revs: {} };
    else if (/graphql/.test(u)) rep = { data: {} };
    cdp("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }], body: Buffer.from(JSON.stringify(rep)).toString("base64") });
  }
};
const ami = (name, ep, min, fini = 0) => ({ tag: name, name, avatar: site + "/icon-192.png", frame: null, crop: null, href: "/en/profile/" + name, vus: [[1, 2, 1, 0], [154587, ep, Date.now() - min * 60_000, fini]] });
const TOUS = [ami("Nael", 1, 60 * 26, 1), ami("Ines", 12, 4), ami("Tom", 3, 60 * 24 * 60), ami("Un pseudo vraiment tres long", 28, 60 * 5, 1)];
const v = (quoi, ok, vu) => { if (!ok) rate++; console.log(ok ? "ok " : "RATE", W, quoi, ok ? "" : JSON.stringify(vu)); };
const photo = async (nom) => dossier && writeFileSync(join(dossier, `${W}-${nom}.jpg`), Buffer.from((await cdp("Page.captureScreenshot", { format: "jpeg", quality: 85 })).data, "base64"));
await cdp("Runtime.enable"); await cdp("Page.enable");
await cdp("Fetch.enable", { patterns: ["*/api/auth/session*", "*/api/v2/account/*", "*/api/user/*", "https://graphql.anilist.co/*"].map((urlPattern) => ({ urlPattern })) });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("aniscroll:lang", "fr"); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true })) } catch {}` });
const VOIR = `[...document.querySelectorAll("[data-amis-fiche]")].find((e) => e.getClientRects().length)`;
const PARTAGER = `[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Partager" && b.getClientRects().length)`;
const ouvre = async (nb) => {
  amis = TOUS.slice(0, nb);
  await ev("try { sessionStorage.removeItem('aniscroll:amisVus') } catch {}");
  await cdp("Page.navigate", { url: `${site}/fr/anime/154587` }); await dors(500);
  for (let i = 0; i < 100 && !(await ev(`!!${PARTAGER}`)); i++) await dors(200);
  await dors(2500);
  await ev(`[...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText))?.click()`); await dors(400);
  if (tel) await ev(`${PARTAGER}.scrollIntoView({ block: "center" })`), await dors(300);
  return ev(`(() => { const b = ${PARTAGER}?.getBoundingClientRect(), e = ${VOIR}, r = e?.getBoundingClientRect(), s = e?.closest("section")?.getBoundingClientRect(), y = scrollY + (document.querySelector(".as-coupe-bord")?.scrollTop || 0);
    const l = e?.firstElementChild, pris = l && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { b: b && Math.round(b.top + y), bas: b?.bottom, txt: e?.innerText, haut: r?.top, fin: r?.bottom, section: s?.bottom, dessus: !!pris && l.contains(pris), coupe: !!l && l.scrollWidth > l.clientWidth + 1, large: document.documentElement.scrollWidth - innerWidth, href: l?.getAttribute("href") } })()`);
};
const zero = await ouvre(0);
v("aucun ami : rien", zero.b != null && zero.txt === undefined, zero);
const deja = new Set(errs.splice(0)); if (deja.size) console.log("    erreurs deja la sans aucun ami :", [...deja].map((e) => e.slice(0, 60)));
for (const nb of [1, 2, 4]) {
  const r = await ouvre(nb); await photo(nb + "-amis");
  console.log("   ", JSON.stringify(r.txt));
  v(`${nb} : sous les boutons, qui n'ont pas bouge`, r.txt && r.haut >= r.bas && (tel || r.b === zero.b), [zero.b, r]);
  v(`${nb} : visible, cliquable, rien de coupe`, r.dessus && !r.coupe && r.large <= 0 && (tel || r.fin <= r.section + 1), r);
  if (nb === 1) v("1 : mene a son profil", r.href === "/en/profile/Nael", r.href);
}
await ev(`${VOIR}.querySelector("button").click()`); await dors(900); await photo("liste");
const D = `[...document.querySelectorAll("[role=dialog]")].find((e) => /Tes amis et cet/.test(e.innerText))`;
const l = await ev(`(() => { const d = ${D}, a = [...(d?.querySelectorAll("a.as-amis-fiche") || [])]; return { l: a.map((x) => x.innerText), dessus: a.every((x) => { const r = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }) } })()`);
v("la liste : les quatre, le plus recent d'abord, par-dessus la fiche", l.l?.length === 4 && /^Ines/.test(l.l[0]) && l.dessus, l);
console.log("   ", JSON.stringify(l.l));
if (!tel) { await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await dors(700); v("Echap ferme la liste, pas la fiche", await ev(`!${D} && !!${PARTAGER}`)); }
v("une demande par chargement", demandes === 4, demandes);
const neuves = errs.filter((e) => !deja.has(e)); v("aucune erreur de plus", !neuves.length, neuves);
clearTimeout(filet); chrome.kill(); process.exit(rate ? 1 : 0);
