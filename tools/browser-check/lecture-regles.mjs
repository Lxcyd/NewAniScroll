// Usage : node tools/browser-check/lecture-regles.mjs <site> [cas,cas]
// LES REGLES DE LECTURE APRES UN CHANGEMENT DU PRECHARGEMENT (19/12/2026) : un
// profil vierge par cas, un Chrome, chaque attente sur un resultat.
//   impose  ?server= gagne sur le lecteur epingle       minute  ?t= respecte
//   reprise position sauvee, et la lecture avance       main    lecteur choisi a la main, garde
//   auto    fin d'episode -> le suivant, a 0            debut   depart a 0, la lecture avance
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site = "https://dev.aniscroll.com", choix = ""] = process.argv.slice(2);
const PORT = 9365, ID = 154587;
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--disable-gpu", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1600,900"], { stdio: "ignore" });
let v; for (let i = 0; i < 100 && !v; i++) v = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()).catch(() => dors(200));
const ws = new WebSocket(v.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); const recu = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } else if (d.method === "Network.requestWillBeSent") recu.push({ s: d.sessionId, url: d.params.request.url }); };
const cdp = (method, params = {}, sessionId) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const watch = (ep, q = "") => `/fr/anime/watch/${ID}/watch?id=megaplay-${ID}-${ep}&num=${ep}${q}`;
const V = `[...document.querySelectorAll('[data-media-player] video')].find(x => x.currentSrc && !/apercu/.test(x.currentSrc))`;
const CAS = {
  debut: { url: watch(4), depart: [0, 3] },
  impose: { url: watch(4, "&server=frembed-vo"), depart: [0, 3], hote: /finepulfe/ },
  minute: { url: watch(5, "&t=300"), depart: [297, 306] },
  reprise: { url: watch(6), depart: [397, 406], ls: { "aniscroll:progress": JSON.stringify({ [`${ID}:6`]: { time: 400, duration: 1470, updatedAt: Date.now() } }) } },
  main: { url: watch(7), depart: [0, 3], clic: true },
  auto: { url: watch(9), depart: [0, 12], fin: true, ls: { "aniscroll:playerPrefs": '{"autoNextEpisode":true}' } },
};
let rate = 0;
for (const [nom, c] of Object.entries(CAS)) {
  if (choix && !choix.split(",").includes(nom)) continue;
  const { browserContextId } = (await cdp("Target.createBrowserContext")).result;
  const { targetId } = (await cdp("Target.createTarget", { url: "about:blank", browserContextId })).result;
  const s = (await cdp("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  const ev = async (e) => (await cdp("Runtime.evaluate", { expression: e, returnByValue: true, userGesture: true }, s)).result?.result?.value;
  const jusqua = async (e, max = 30000) => { const t = Date.now(); while (Date.now() - t < max) { const x = await ev(e); if (x) return x; await dors(50); } return null; };
  await cdp("Network.enable", {}, s); await cdp("Page.enable", {}, s);
  await cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" }, s);
  await cdp("Network.setBlockedURLs", { urls: ["*changelog-popup*"] }, s);
  const ls = { preferred_server: "voiranime-vidmoly-vo", lang_pref_order: '["vo","vf","multi"]', ...c.ls };
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `if (!sessionStorage.__p) { sessionStorage.__p = 1; for (const [k, x] of Object.entries(${JSON.stringify(ls)})) localStorage.setItem(k, x); }` }, s);
  await cdp("Page.navigate", { url: site + c.url }, s);
  const notes = [];
  const image = () => jusqua(`(() => { const v = ${V}; return v && v.readyState >= 2 && v.videoHeight ? v.videoHeight + 'p' : null; })()`);
  const joue = () => ev(`(() => { const v = ${V}; if (v) { v.muted = true; v.play().catch(() => {}); } })()`);
  let ok = !!notes.push("image " + (await image()));
  if (c.clic) {
    const avant = recu.length;
    const puce = await jusqua(`(() => { const b = [...document.querySelectorAll('button')].find(b => /^(\\S+ )*Frembed$/i.test(b.innerText.trim())); if (!b) return null; b.click(); return b.innerText.trim(); })()`, 20000);
    const vu = await (async () => { const t = Date.now(); while (Date.now() - t < 20000) { if (recu.slice(avant).some((r) => r.s === s && /finepulfe.*m3u8/.test(r.url))) return true; await dors(50); } return false; })();
    ok &&= !!puce && vu; notes.push(`puce ${puce}, flux frembed ${vu}`);
    await jusqua(`(() => { const v = ${V}; return v && v.readyState >= 2 && v.currentTime < 60; })()`);
  }
  if (c.fin) {
    await joue();
    await jusqua(`(() => { const v = ${V}; return v && v.currentTime > 1 && v.duration > 100; })()`);
    await ev(`(() => { const v = ${V}; v.currentTime = v.duration - 8; })()`);
    const suite = await jusqua(`/num=10/.test(location.search)`, 45000);
    ok &&= !!suite; notes.push(`enchaine ${!!suite}`);
    await jusqua(`(() => { const v = ${V}; return v && v.readyState >= 2 && v.currentTime < 60; })()`);
    notes.push("image " + (await image()), "son coupe : " + (await ev(`${V}?.muted`)));
  }
  const p0 = await ev(`${V}?.currentTime`);
  await joue();
  const avance = await jusqua(`(() => { const v = ${V}; return v && v.currentTime > ${p0} + 8 ? v.currentTime : null; })()`, 25000);
  ok &&= p0 >= c.depart[0] && p0 <= c.depart[1] && avance && avance < p0 + 20;
  if (c.hote) ok &&= recu.some((r) => r.s === s && c.hote.test(r.url));
  notes.push(`depart ${p0?.toFixed(1)}`, `puis ${avance?.toFixed?.(1) ?? "n'avance pas"}`, "source " + recu.filter((r) => r.s === s && /api\/v2\/source/.test(r.url)).length, await ev("location.search"));
  if (!ok) rate++;
  console.log(ok ? "OK  " : "RATE", nom.padEnd(8), notes.join(" | "));
  await cdp("Target.disposeBrowserContext", { browserContextId });
}
ws.close(); chrome.kill(); process.exitCode = rate ? 1 : 0;
