// La bande-annonce YouTube agrandie, dans le vrai Safari d'iOS, sans WebDriver (il se fige avec la page).
import { execSync, exec } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
const T0 = Date.now(), dors = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c, t = 20000) => { try { return execSync(c, { timeout: t, stdio: ["ignore", "pipe", "ignore"] }).toString(); } catch { return ""; } };
mkdirSync("ios", { recursive: true });
let vu = [];
createServer((q, r) => { const u = new URL(q.url, "http://x"); if (u.pathname === "/r") { vu.push({ ms: Date.now(), ...Object.fromEntries(u.searchParams) }); r.statusCode = 204; return r.end(); }
  if (u.pathname !== "/page.html") { r.statusCode = 404; return r.end(); } r.setHeader("content-type", "text/html"); r.setHeader("cache-control", "no-store"); r.end(readFileSync("tools/ios/yt/page.html")); }).listen(8099);
const memoire = () => { const o = []; for (const l of sh("ps -axo pid,rss,command | grep -E 'WebKit.(WebContent|GPU)|backboardd' | grep -i sim | grep -v grep").trim().split("\n").filter(Boolean)) {
  const [pid, rss, ...cmd] = l.trim().split(/\s+/); const f = /Footprint: ([\d.]+) (\w+)/i.exec(sh(`footprint ${pid}`, 5000)); const mo = f ? Math.round(+f[1] * (f[2] === "GB" ? 1024 : f[2] === "KB" ? 1 / 1024 : 1)) : Math.round(rss / 1024);
  if (mo > 40) o.push((/GPU/.test(cmd.join(" ")) ? "gpu" : /backboard/.test(cmd.join(" ")) ? "ecran" : "page") + ":" + mo); } return o.join(" "); };
const cas = async (nom, params, { duree = 16000, photos = false } = {}) => {
  vu = []; sh("xcrun simctl terminate booted com.apple.mobilesafari"); await dors(1200);
  sh(`xcrun simctl openurl booted "http://localhost:8099/page.html?cas=${nom}&v=6vMuWuWlW4I&${params}"`, 40000);
  for (let i = 0; i < 40 && !vu.length; i++) await dors(500);
  if (!vu.length) return console.log("CAS", nom, "PAGE JAMAIS CHARGEE");
  const d0 = vu[0].ms, m = []; let i = 0;
  while (Date.now() - d0 < duree) {
    if (photos) { const a = Date.now() - d0; await new Promise((r) => exec(`xcrun simctl io booted screenshot --type=jpeg ios/${nom}-${String(a).padStart(5, "0")}.jpg`, { timeout: 8000 }, r)); if (++i % 12 === 0) m.push(memoire()); }
    else { await dors(3000); m.push(memoire()); }
  }
  if (!photos) sh(`xcrun simctl io booted screenshot --type=jpeg ios/${nom}.jpg`, 8000);
  const der = vu.at(-1), trous = vu.map((x, j) => (j ? x.ms - vu[j - 1].ms : 0));
  console.log(Math.round((Date.now() - T0) / 1000) + "s CAS", nom, "charges:" + vu.filter((x) => x.s === "charge").length, "battements:" + vu.length, "plus long trou:" + Math.max(...trous), "silence final:" + (Date.now() - der.ms), "video:" + der.t, "etat:" + der.e, "qualite:" + der.q, "| " + m.join(" | "));
  if (photos) console.log("  GESTES", nom, vu.filter((x) => x.s !== "bat").map((x) => x.s + "@" + (x.ms - d0)).join(" "), "horloge", vu.filter((_, j) => j % 2 === 0).map((x) => (x.ms - d0) + ":" + x.t).join(" ").slice(0, 700));
};
console.log(sh("xcrun simctl list devices booted"));
await cas("chauffe", "k=1", { duree: 8000 });
const L = { a: [["x8", "k=8"], ["x32", "k=32"], ["x32-deux", "k=32&deux=1"], ["x32-masque", "k=32&masque=1"], ["x64", "k=64"], ["x200", "k=200"], ["x100", "k=100"], ["x200-masque", "k=200&masque=1"], ["x8-deux", "k=8&deux=1"]],
  b: [["ph8", "k=8&gestes=1", 1], ["ph32", "k=32&gestes=1", 1], ["ph200", "k=200&gestes=1", 1], ["ph1", "k=1&gestes=1", 1]] }[process.argv[2]];
for (const [n, p, ph] of L) await cas(n, p, ph ? { duree: 21000, photos: true } : {});
process.exit(0);
