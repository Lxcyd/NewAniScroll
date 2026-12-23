import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
const QUOI = process.argv[2], T0 = Date.now(); setTimeout(() => { console.log("TEMPS ECOULE"); process.exit(0); }, 480000);
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
createServer((q, r) => { const f = q.url.split("?")[0].slice(1); let d; try { d = readFileSync("tools/ios/echelle/" + f); } catch { r.statusCode = 404; return r.end(); }
  r.setHeader("content-type", { html: "text/html", js: "text/javascript", mp4: "video/mp4", m3u8: "application/vnd.apple.mpegurl", ts: "video/mp2t" }[f.split(".").pop()] || "text/plain"); r.setHeader("accept-ranges", "bytes");
  const p = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ""); if (!p) return r.end(d);
  const a = +p[1], b = p[2] ? Math.min(+p[2], d.length - 1) : d.length - 1; r.statusCode = 206; r.setHeader("content-range", `bytes ${a}-${b}/${d.length}`); r.end(d.subarray(a, b + 1)); }).listen(8099);
mkdirSync("ios", { recursive: true });
const pilote = spawn("safaridriver", ["-p", "4723"], { stdio: "inherit" });
for (let i = 0; i < 60; i++) { await dors(1000); if (await fetch("http://127.0.0.1:4723/status").then((r) => r.ok, () => false)) break; }
const wd = async (m, u, b) => { const r = await fetch("http://127.0.0.1:4723" + u, { method: m, headers: { connection: "close" }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(u === "/session" ? 150000 : 25000) }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + " " + j.value.message); return j.value; };
let s; for (let i = 1; !s; i++) { try { s = await wd("POST", "/session", { capabilities: { alwaysMatch: { browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceType": "iPhone" } } }); } catch (e) { console.log("session", i, String(e).slice(0, 160)); if (i === 5) throw e; await dors(20000); } }
const S = "/session/" + s.sessionId; console.log(JSON.stringify(s.capabilities));
const mem = () => { let t = 0; const d = []; for (const l of execSync("ps -axo pid,rss,command | grep -iE 'WebKit|SpringBoard|backboardd' | grep -v grep | grep -i sim || true").toString().trim().split("\n").filter(Boolean)) { const [pid, rss, cmd] = l.trim().split(/\s+/); let f; try { f = /Footprint: ([\d.]+) (\w+)/i.exec(execSync(`footprint ${pid} 2>/dev/null`, { timeout: 8000 }).toString()); } catch {} const mo = f ? Math.round(f[1] * (f[2] === "GB" ? 1024 : f[2] === "KB" ? 1 / 1024 : 1)) : -1; d.push(cmd.split("/").pop().replace("com.apple.", "") + ":" + mo + "/" + Math.round(rss / 1024)); t += Math.max(0, mo); } return t + " Mo  " + d.join(" "); };
if (QUOI === "son") for (const m of ["mp4", "hls", "natif"]) try {
  await wd("POST", S + "/url", { url: `http://localhost:8099/son.html?m=${m}` }); await dors(3000);
  const el = await wd("POST", S + "/element", { using: "css selector", value: "#b" }); await wd("POST", `${S}/element/${Object.values(el)[0]}/click`, {});
  await dors(9000); console.log("SON", JSON.stringify(await wd("POST", S + "/execute/sync", { script: "return window.r", args: [] })));
} catch (e) { console.log("SON", m, "ERREUR", String(e).slice(0, 200)); }
if (QUOI !== "son") for (const yt of [QUOI === "yt" ? "6vMuWuWlW4I" : ""]) for (const k of [1, 4, 8, 16, 32, 64, 200, 1]) {
  try {
    await wd("POST", S + "/url", { url: "about:blank" }); await dors(1500);
    await wd("POST", S + "/url", { url: `http://localhost:8099/page.html?k=${k}&yt=${yt}` }); await dors(yt ? 7000 : 3500);
    const l = await wd("POST", S + "/execute/sync", { script: "const f=document.querySelector('iframe');return f?f.offsetWidth+'x'+f.offsetHeight:'RECHARGEE'", args: [] });
    console.log(Math.round((Date.now() - T0) / 1000) + "s", "ECHELLE", yt ? "yt" : "synth", "x" + k, l, mem());
    writeFileSync(`ios/e-${yt ? "yt" : "s"}-${k}.png`, Buffer.from(await wd("GET", S + "/screenshot"), "base64"));
  } catch (e) { console.log("ECHELLE", yt, k, "ERREUR", String(e).slice(0, 200)); }
}
await wd("DELETE", S).catch(() => {}); pilote.kill(); process.exit(0);
