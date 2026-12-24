import { spawn } from "node:child_process"; import { mkdirSync, writeFileSync } from "node:fs"; import "./serveur.mjs";
const dors = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync("ios", { recursive: true });
setTimeout(() => { console.log("BARRE temps ecoule"); process.exit(0); }, 540000);
const pilote = spawn("safaridriver", ["-p", "4723"], { stdio: "inherit" });
for (let i = 0; i < 60; i++) { await dors(1000); if (await fetch("http://127.0.0.1:4723/status").then((r) => r.ok, () => false)) break; }
const wd = async (m, u, b) => { const r = await fetch("http://127.0.0.1:4723" + u, { method: m, headers: { connection: "close" }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(u === "/session" ? 150000 : 60000) }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + " " + j.value.message); return j.value; };
let s; for (let i = 1; !s; i++) try { s = await wd("POST", "/session", { capabilities: { alwaysMatch: { browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceType": "iPhone" } } }); } catch (e) { console.log("BARRE session", i, String(e).slice(0, 120)); if (i === 5) process.exit(1); await dors(15000); }
const S = "/session/" + s.sessionId;
for (const i of [1, 2]) for (const m of ["client", "ecran"]) try {
  await wd("POST", S + "/url", { url: `http://localhost:8099/?m=${m}&i=${i}` }); await dors(2500);
  const pas = Array.from({ length: 20 }, (_, k) => ({ type: "pointerMove", duration: 100, x: 340, y: 130 + (k + 1) * 14, origin: "viewport" }));
  await wd("POST", S + "/actions", { actions: [{ type: "pointer", id: "d", parameters: { pointerType: "touch" }, actions: [{ type: "pointerMove", duration: 0, x: 340, y: 130, origin: "viewport" }, { type: "pointerDown", button: 0 }, { type: "pause", duration: 200 }, ...pas, { type: "pause", duration: 200 }, { type: "pointerUp", button: 0 }] }] });
  await dors(1500); console.log("BARRE", m, "page a", await wd("POST", S + "/execute/sync", { script: "return [scrollY,log.length,document.querySelector('#t').style.transform]", args: [] }).then(JSON.stringify));
  writeFileSync(`ios/${i}-${m}.png`, Buffer.from(await wd("GET", S + "/screenshot"), "base64"));
} catch (e) { console.log("BARRE", m, "ERREUR", String(e).slice(0, 200)); }
await wd("DELETE", S).catch(() => {}); pilote.kill(); process.exit(0);
