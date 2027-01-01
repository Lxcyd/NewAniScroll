/* Relais local vers AniZone, pour GitHub (29/12/2026).
 *
 * AniZone refuse les machines de GitHub (403), meme a un vrai Chrome. Mesure du
 * 29/12 sur 3 machines : un vrai Chrome qui sort par Tor lit tout (40 segments
 * sur 40, 25 a 32 Mo de son par episode, 30 s a 2 min). Ce relais tient ce
 * Chrome ouvert ; hls_cache.py lui demande chaque fichier (OPED_ANIZONE_RELAIS).
 *
 * Tor est un reseau de benevoles et AniZone nous a deja bloques : le rythme est limite
 * par jour (eval/reste_anizone.py), et chaque passage par OPED_RELAIS_GO.
 *
 *   node fetch/anizone_relais.mjs      GET http://127.0.0.1:8765/?u=<adresse>
 */
import { execSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { BASE, estAnizone } from "../../../lib/anizone/core.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE ? pathToFileURL(process.env.PLAYWRIGHT_CORE).href : "playwright-core");
const PROXY = process.env.ANIZONE_PROXY || "socks5://127.0.0.1:9050";
const HOTES = { test: (h) => estAnizone(h) || /(^|\.)[a-z0-9]+-cdn\.xyz$/i.test(h) };
const PLAFOND = Number(process.env.OPED_RELAIS_GO || 15) * 1e9;
const ESSAIS = 4; // sorties Tor essayees de suite avant de renoncer
const RENOUVEAUX = 8; // changements de sortie par passage
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

let nav = null;
let ouverture = null;
let port = 9300;
let renouveaux = 0;
let octets = 0;
let mort = "";

/** Chrome lance a la main ; on ne s'y attache qu'une fois le test passe (cf. tools/anizone/transport.mjs). */
async function chrome() {
  const p = ++port;
  const profil = mkdtempSync("/tmp/az-relais-");
  const proc = spawn(process.env.CHROME_PATH || "/usr/bin/google-chrome", [
    `--remote-debugging-port=${p}`, `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check",
    "--no-sandbox", "--disable-dev-shm-usage", "--window-size=1366,768", `--proxy-server=${PROXY}`, `${BASE}/anime`,
  ], { stdio: "ignore" });
  const fin = async () => {
    proc.kill();
    await dors(800);
    rmSync(profil, { recursive: true, force: true, maxRetries: 3 });
  };
  let titre = "";
  for (let i = 0; i < 15 && !/— AniZone/i.test(titre) && !/attention required|\b5\d\d:/i.test(titre); i++) {
    await dors(3000);
    const l = await fetch(`http://127.0.0.1:${p}/json/list`).then((r) => r.json()).catch(() => []);
    titre = l.find((t) => t.type === "page")?.title || "";
  }
  console.log(`[relais] chrome : « ${titre} »`);
  if (!/— AniZone/i.test(titre)) return void (await fin());
  const b = await chromium.connectOverCDP(`http://127.0.0.1:${p}`);
  const page = b.contexts()[0].pages()[0];
  return { page, fin, code: await codes(page) };
}

/** Le vrai code d'une reponse que la page n'a pas le droit de lire. Leur CDN n'autorise
 *  leur site que sur ses 200 : un 404 y est un « Failed to fetch », comme un refus. Le
 *  29/12/2026, une video effacee (59088 ep 3) a ainsi use les 8 sorties d'une machine. */
async function codes(page) {
  const ids = new Map(), vus = new Map();
  const garde = (m, k, v) => { m.set(k, v); if (m.size > 500) m.delete(m.keys().next().value); };
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Network.requestWillBeSent", (e) => garde(ids, e.request.url, e.requestId));
  cdp.on("Network.responseReceivedExtraInfo", (e) => garde(vus, e.requestId, e.statusCode));
  await cdp.send("Network.enable");
  return async (url) => {
    await dors(300); // les evenements arrivent a part
    return vus.get(ids.get(url)) || 0;
  };
}

async function ouvre() {
  for (let i = 0; i < ESSAIS; i++) {
    const n = await chrome().catch((e) => void console.log(`[relais] ${e.message.split("\n")[0]}`));
    if (n) return n;
    if (i + 1 < ESSAIS) nouvelleSortie();
    await dors(8000);
  }
  mort = "aucune sortie Tor acceptee";
  return null;
}

function nouvelleSortie() {
  if (process.env.ANIZONE_PROXY) return; // proxy choisi a la main : rien a changer
  execSync("sudo systemctl restart tor || sudo service tor restart", { stdio: "ignore" });
}

/** Une seule (re)ouverture a la fois, partagee par toutes les demandes. */
function navigateur() {
  if (nav || mort) return nav;
  return (ouverture ||= ouvre().then((n) => ((nav = n), (ouverture = null), n)));
}

async function change(vieux) {
  if (nav !== vieux) return; // une autre demande l'a deja fait
  nav = null;
  if (++renouveaux > RENOUVEAUX) mort = `${RENOUVEAUX} changements de sortie`;
  await vieux.fin().catch(() => {});
  if (!mort) nouvelleSortie();
}

async function lit(url) {
  for (let essai = 0; essai < 2; essai++) {
    const n = await navigateur();
    if (!n) break;
    try {
      const r = await Promise.race([
        n.page.evaluate(async (u) => {
          const r = await fetch(u, { credentials: "same-origin", signal: AbortSignal.timeout(45_000) });
          const url = await new Promise(async (ok) => {
            const f = new FileReader();
            f.onload = () => ok(f.result);
            f.readAsDataURL(await r.blob());
          });
          return { s: r.status, b: url.slice(url.indexOf(",") + 1) };
        }, url),
        dors(50_000).then(() => { throw new Error("delai depasse"); }),
      ]);
      if (r.s !== 403) return { s: r.s, d: Buffer.from(r.b, "base64") };
      console.log("[relais] 403");
    } catch (e) {
      if (nav !== n) { essai--; continue; } // Chrome ferme par une autre demande : pas notre echec (borne par RENOUVEAUX)
      const s = await n.code(url);
      console.log(`[relais] ${e.message.split("\n")[0]}${s ? ` (${s})` : ""}`);
      if (s >= 400 && s !== 403) return { s, d: Buffer.from("illisible") }; // le fichier, pas la machine
    }
    await change(n);
  }
  return { s: 403, d: Buffer.from(mort || "refuse") };
}

http.createServer(async (q, rep) => {
  const u = new URL(q.url, "http://x").searchParams.get("u");
  if (!u) return void rep.end((await navigateur()) ? "pret" : ((rep.statusCode = 503), mort));
  let ok = false;
  try { ok = HOTES.test(new URL(u).hostname); } catch {}
  if (!ok) return void rep.writeHead(400).end("hote refuse");
  if (octets > PLAFOND) mort ||= "plafond du passage atteint";
  const { s, d } = mort ? { s: 403, d: Buffer.from(mort) } : await lit(u);
  octets += d.length;
  rep.writeHead(s, { "Content-Length": d.length }).end(d);
}).listen(Number(process.env.PORT || 8765), "127.0.0.1", () => console.log("[relais] ecoute"));

process.on("SIGTERM", async () => {
  console.log(`[relais] fini : ${(octets / 1e6).toFixed(0)} Mo, ${renouveaux} changement(s) de sortie${mort ? `, ${mort}` : ""}`);
  await nav?.fin().catch(() => {});
  process.exit(0);
});
