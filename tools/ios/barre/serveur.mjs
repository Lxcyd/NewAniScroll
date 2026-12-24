import { createServer } from "node:http"; import { readFileSync } from "node:fs";
createServer((q, r) => { if (q.method === "POST") { let b = ""; q.on("data", (x) => (b += x)); q.on("end", () => { r.end(); const m = q.url.split("m=")[1]; const j = JSON.parse(b);
  if (!j.log) return console.log("BARRE", m, b); const L = j.log; let rec = 0, saut = 0, ecart = 0;
  for (let i = 1; i < L.length; i++) { const d = L[i][2] - L[i - 1][2]; if (d < -1) rec++; saut = Math.max(saut, Math.abs(d)); } for (const x of L) ecart = Math.max(ecart, Math.abs(x[0] - x[1]));
  console.log("BARRE", m, j.type, JSON.stringify({ pas: L.length, reculs: rec, pireSaut: saut, ecartClientEcran: ecart, debut: L.slice(0, 40) })); }); return; }
  r.setHeader("content-type", "text/html"); r.end(readFileSync("tools/ios/barre/page.html")); }).listen(8099);
