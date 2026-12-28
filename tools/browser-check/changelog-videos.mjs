// Vidéos du popup de changelog : profil filmé sur le serveur LOCAL (:3123),
// sortie 720p H.264 directement dans public/changelog/<version>/.
//   node tools/browser-check/changelog-videos.mjs <tag> <Pseudo-tag> <version> [nom...]
//   node tools/browser-check/changelog-videos.mjs 123456 Pseudo-123456 v0.0.9 badges
// Lecture seule : toute requête d'API autre que GET est coupée.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../turso/lib.mjs";

const [tag, slug, version, ...only] = process.argv.slice(2);
if (!version) throw new Error("usage : <tag> <Pseudo-tag> <version> [nom...]");
const repo = fileURLToPath(new URL("../../", import.meta.url));
const outDir = join(repo, "public/changelog", version);
mkdirSync(outDir, { recursive: true });

// Session locale du compte filmé. Next donne la priorité à .env.local.
const m = /^NEXTAUTH_SECRET=(.*)$/m.exec(readFileSync(join(repo, ".env.local"), "utf8"));
if (m) process.env.NEXTAUTH_SECRET = m[1].trim().replace(/^["']|["']$/g, "");
loadEnv();
const { encode } = createRequire(join(repo, "package.json"))("next-auth/jwt");
const base = process.env.TURSO_USERS_URL.replace(/^libsql:/, "https:").replace(/\/$/, "");
const r = await fetch(`${base}/v2/pipeline`, {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.TURSO_USERS_TOKEN}`, "content-type": "application/json" },
  body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql: "SELECT id, tag, username, anilist_id, anilist_name, role FROM users WHERE tag = ?", args: [{ type: "text", value: tag }] } }, { type: "close" }] }),
}).then((x) => x.json());
const res = r.results[0].response.result;
const row = Object.fromEntries(res.cols.map((c, i) => [c.name, res.rows[0][i]?.value ?? null]));
const session = await encode({
  secret: process.env.NEXTAUTH_SECRET,
  token: {
    uid: row.id, tag: row.tag, username: row.username, role: row.role || "user",
    anilistId: row.anilist_id ? Number(row.anilist_id) : null, anilistName: row.anilist_name,
    name: row.anilist_name || row.username, frame: null, emailVerified: true,
  },
});

// Scénarios. `scroll` = [destination, durée ms] ; `click` = texte ou sélecteur.
const URL_ = `http://localhost:3123/fr/profile/${slug}`;
const SCENES = {
  apercu: { url: URL_, start: 0, steps: [{ wait: 500 }, { scroll: [330, 600], wait: 600 }, { scroll: [950, 1100], wait: 900 }] },
  liste: { url: `${URL_}#list`, start: 560, steps: [{ wait: 400 }, { scroll: [1700, 1500], wait: 500 }, { scroll: [560, 600], wait: 200 }, { click: '[aria-label="Grille"],[title="Grille"]', wait: 900 }, { scroll: [1200, 900], wait: 800 }] },
  badges: { url: `${URL_}#badges`, start: 560, steps: [{ wait: 400 }, { scroll: [1250, 1200], wait: 600 }, { scroll: [560, 500], wait: 200 }, { clickText: "Obtenus", wait: 1500 }] },
  studio: { url: URL_, start: 0, open: "Personnaliser le profil", steps: [{ wait: 700 }, { clickText: "Bannière", wait: 1400 }, { clickText: "Mur d'animés", wait: 1500 }, { clickText: "Widgets", wait: 1600 }] },
};

const W = 1920, H = 1080, PORT = 9363; // mise en page 1080p, sortie 720p
const profile = mkdtempSync(join(tmpdir(), "as-rec-"));
const chrome = spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"), [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--mute-audio", "--hide-scrollbars",
  `--window-size=${W},${H}`,
], { stdio: "ignore" });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
for (let i = 0; ; i++) {
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { if (i > 60) throw new Error("no chrome"); await sleep(300); }
}

const clickJs = (find, label) => `(()=>{const b=${find};if(!b)return "ABSENT ${label}";b.click();return "clic ${label}"})()`;
const byText = (t) => {
  const n = t.replace(/[^A-Za-zÀ-ÿ']/g, "");
  return clickJs(`[...document.querySelectorAll("button")].find(x=>x.textContent.replace(/[^A-Za-zÀ-ÿ']/g,"")===${JSON.stringify(n)})`, n);
};
const scrollJs = (to, ms) => `new Promise(r=>{const a=scrollY,t0=performance.now();const f=t=>{const k=Math.max(0,Math.min(1,(t-t0)/${ms}));const e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;scrollTo(0,a+(${to}-a)*e);k<1?requestAnimationFrame(f):r("scroll ${to}")};requestAnimationFrame(f)})`;

async function record(name, { url, start, open, steps }) {
  const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((x) => x.json());
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  let n = 0;
  let recording = false;
  const pend = new Map();
  const frames = [];
  const post = (method, params) => ws.send(JSON.stringify({ id: ++n, method, params }));
  const send = (method, params = {}) => new Promise((ok) => { pend.set(n + 1, ok); post(method, params); });
  ws.onmessage = (msg) => {
    const x = JSON.parse(msg.data);
    if (x.id && pend.has(x.id)) { pend.get(x.id)(x); pend.delete(x.id); return; }
    if (x.method === "Page.screencastFrame") {
      if (recording) frames.push({ t: x.params.metadata.timestamp, data: x.params.data });
      post("Page.screencastFrameAck", { sessionId: x.params.sessionId });
    } else if (x.method === "Fetch.requestPaused") {
      const { requestId, request } = x.params;
      if (request.method === "GET" || request.method === "HEAD") post("Fetch.continueRequest", { requestId });
      else post("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    }
  };
  const ev = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;

  await send("Page.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Network.setCookie", { name: "next-auth.session-token", value: session, domain: "localhost", path: "/", httpOnly: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("aniscroll:studioTour:7:local-1511","1");localStorage.setItem("aniscroll:studioTour:7","1");sessionStorage.setItem("aniscroll:cloudReplaceDeclined","1")}catch{}` });
  await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
  await send("Page.navigate", { url });
  await sleep(25000); // compilation à froid comprise
  // Popup de mise à jour et indicateur Next hors du champ.
  await ev(`document.querySelectorAll('[id^="headlessui-dialog"]').forEach(d=>d.closest('.relative.z-\\\\[10000\\\\]')?.remove());document.querySelectorAll('nextjs-portal').forEach(e=>e.style.display='none')`);
  // Parcours à blanc : les images paresseuses sont chargées avant de filmer,
  // sinon un défilement rapide montre des cases vides.
  const ends = [start, ...steps.flatMap((s) => (s.scroll ? [s.scroll[0]] : []))];
  for (let y = start; y <= Math.max(...ends) + H; y += 500) { await ev(`scrollTo(0,${y})`); await sleep(250); }
  await ev(`scrollTo(0,${start})`);
  if (open) { console.log(name, await ev(byText(open))); await sleep(4000); }
  await sleep(1500);

  await send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await sleep(300);
  recording = true;
  const t0 = Date.now();
  for (const s of steps) {
    if (s.scroll) await ev(scrollJs(...s.scroll));
    if (s.click) console.log(name, await ev(clickJs(`document.querySelector(${JSON.stringify(s.click)})`, "selecteur")));
    if (s.clickText) console.log(name, await ev(byText(s.clickText)));
    await sleep(s.wait);
  }
  const total = (Date.now() - t0) / 1000;
  recording = false;
  await send("Page.stopScreencast");
  ws.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${tab.id}`);

  // Images -> mp4 à cadence fixe, chaque image tenue jusqu'à la suivante (la
  // dernière jusqu'à la fin du scénario : le screencast n'émet rien d'immobile).
  const dir = mkdtempSync(join(tmpdir(), "as-frames-"));
  let list = "";
  let last = "";
  frames.forEach((f, k) => {
    last = join(dir, `${k}.jpg`).replace(/\\/g, "/");
    writeFileSync(last, Buffer.from(f.data, "base64"));
    const d = k + 1 < frames.length ? frames[k + 1].t - f.t : Math.max(0.1, total - (f.t - frames[0].t));
    list += `file '${last}'\nduration ${d.toFixed(4)}\n`;
  });
  writeFileSync(join(dir, "list.txt"), `${list}file '${last}'\n`);
  const out = join(outDir, `${name}.mp4`);
  const ff = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"),
    "-vf", "fps=30,scale=1280:720:flags=lanczos:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryslow",
    "-crf", "26", "-tune", "animation", "-color_range", "tv", "-movflags", "+faststart", "-an", out], { stdio: "inherit" });
  rmSync(dir, { recursive: true, force: true });
  if (ff.status !== 0) throw new Error(`ffmpeg ${name}`);
  console.log(name, `${frames.length} images, ${total.toFixed(1)} s, ${(statSync(out).size / 1e6).toFixed(2)} Mo`);
}

try {
  for (const [name, scene] of Object.entries(SCENES)) if (!only.length || only.includes(name)) await record(name, scene);
} finally {
  chrome.kill();
}
