/**
 * Quand Safari accorde-t-il le son a une video d'une iframe d'un autre site, a partir d'un appui
 * tombe AILLEURS dans la page ? Notre video, de vrais appuis. Lance par ios-essai.yml.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync("ios", { recursive: true });
const ICI = new URL("./son/", import.meta.url);

const LECTEUR = `<body style="margin:0;background:#000"><video id=v src=/a.mp4 muted playsinline loop preload=auto style="width:100%"></video><script>
const dis=(x)=>parent.postMessage(JSON.stringify(x),'*');
const etat=(q)=>dis({q,joue:!v.paused,muet:v.muted,t:+v.currentTime.toFixed(2),vis:document.visibilityState});
['play','pause','playing'].forEach(n=>v.addEventListener(n,()=>etat(n)));
addEventListener('message',e=>{const d=e.data;
 if(d==='play')v.play().catch(x=>dis({q:'refus',nom:x.name}));
 if(d==='pause')v.pause(); if(d==='mute')v.muted=true; if(d==='unMute')v.muted=false;
 if(d==='autre'){v.src='/b.mp4';v.muted=true;v.play().catch(x=>dis({q:'refus',nom:x.name}))}
 if(d==='etat')etat('etat')});
</script>`;
const PAGE = `<meta name=viewport content="width=device-width"><body style="margin:0;height:100vh;background:#234;color:#fff;font:20px sans-serif">
<button id=b style="-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:manipulation;position:fixed;inset:0;width:100%;height:100%;background:#345;color:#fff;font-size:30px">appui</button>
<div id=c style="position:fixed;left:0;top:0;width:320px;height:200px;pointer-events:none"><iframe id=f allow="autoplay" style="border:0;width:320px;height:200px"></iframe></div>
<script>
const p=new URLSearchParams(location.search),cache=p.get('cache')==='1',joue=p.get('joue')==='1',sans=p.get('sans')==='1';
window.J=[];window.R=null;window.appuis=0;const t0=performance.now();const note=(x)=>J.push([Math.round(performance.now()-t0),x]);
const dis=(...m)=>m.forEach(x=>f.contentWindow.postMessage(x,'*'));
let dernier=null;addEventListener('message',e=>{dernier=JSON.parse(e.data);note(dernier)});
const pose=(k)=>{c.style.visibility=k?'hidden':'visible';c.style.zIndex=k?-1:5;c.style.opacity=k?1:.01};
pose(cache);
const suite=()=>{ // comme l'apercu : ouvert, muet d'abord, une autre video, puis le son SANS appui
 setTimeout(()=>{dis('pause')},600);
 setTimeout(()=>{pose(false);c.style.opacity=1;dis('mute','autre')},3500);
 setTimeout(()=>{note('son demande sans appui');dis('unMute','play')},6000);
 setTimeout(()=>dis('etat'),8000);
 setTimeout(()=>{R={accorde:!!(dernier&&dernier.joue&&!dernier.muet),dernier}},8500)};
['touchstart','touchend','pointerdown','mousedown'].forEach(n=>document.addEventListener(n,e=>note(n+' '+e.isTrusted),true));
document.addEventListener('click',e=>{appuis++;if(appuis>1||sans)return;note('appui '+e.isTrusted);dis('unMute','mute','play');suite()},true);
f.onload=()=>{note('charge');window.pret=1;if(joue)setTimeout(()=>dis('play'),800);if(sans)setTimeout(suite,3500)};
f.src='http://127.0.0.1:4602/';
</script>`;
const envoie = (req, res) => {
  const u = req.url.split("?")[0];
  if (u.endsWith(".mp4")) {
    const b = readFileSync(new URL("." + u, ICI));
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    if (!m) return res.writeHead(200, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": b.length }).end(b);
    const a = +m[1], z = m[2] ? Math.min(+m[2], b.length - 1) : b.length - 1;
    return res.writeHead(206, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-range": `bytes ${a}-${z}/${b.length}`, "content-length": z - a + 1 }).end(b.subarray(a, z + 1));
  }
  res.writeHead(200, { "content-type": "text/html;charset=utf-8" }).end(req.socket.localPort === 4602 ? LECTEUR : PAGE);
};
createServer(envoie).listen(4601); createServer(envoie).listen(4602);
if (process.argv[2] === "serveur") await new Promise(() => {});

const pilote = spawn("safaridriver", ["-p", "4723"], { stdio: "inherit" });
for (let i = 0; i < 60; i++) { await dors(1000); if (await fetch("http://127.0.0.1:4723/status").then((r) => r.ok, () => false)) break; }
const wd = async (m, u, b, delai = 90000) => {
  const r = await fetch("http://127.0.0.1:4723" + u, { method: m, headers: { connection: "close" }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(delai) });
  const j = await r.json();
  if (j.value?.error) throw new Error(j.value.error + " " + j.value.message);
  return j.value;
};
let s;
for (let i = 1; !s; i++) {
  try { s = await wd("POST", "/session", { capabilities: { alwaysMatch: { browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceType": "iPhone" } } }, 240000); }
  catch (e) { console.log("session, essai", i, String(e).slice(0, 160)); if (i === 4) throw e; await dors(30000); }
}
const S = "/session/" + s.sessionId;
console.log("SAFARI", JSON.stringify(s.capabilities));
const js = (script) => wd("POST", S + "/execute/sync", { script: "return " + script, args: [] });
const appuie = () => wd("POST", S + "/actions", { actions: [{ type: "pointer", id: "doigt", parameters: { pointerType: "touch" }, actions: [{ type: "pointerMove", duration: 0, x: 180, y: 400, origin: "viewport" }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }] }] });
/** Quatre facons d'appuyer, de la plus sure a la moins sure : on garde la premiere qui arrive. */
const centre = async () => { const e = await wd("POST", S + "/element", { using: "css selector", value: "#b" }); return Object.values(e)[0]; };
const source = (pointerType, origin, x, y) => wd("POST", S + "/actions", { actions: [{ type: "pointer", id: "d" + pointerType, parameters: { pointerType }, actions: [{ type: "pointerMove", duration: 0, x, y, origin }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }] }] });
const FACONS = {
  element: async () => wd("POST", `${S}/element/${await centre()}/click`, {}),
  doigtElement: async () => source("touch", { "element-6066-11e4-a52e-4f735466cecf": await centre() }, 0, 0),
  souris: () => source("mouse", "viewport", 180, 400),
  doigt: appuie,
};
let bonne = null;
const touche = async () => {
  for (const nom of bonne ? [bonne] : Object.keys(FACONS)) {
    await FACONS[nom]().catch((e) => console.log("facon", nom, String(e).slice(0, 160)));
    await dors(900);
    if (await js("window.appuis")) { if (!bonne) console.log("FACON", nom); bonne = nom; return; }
  }
};
let code = 0;
const cas = async (nom, q, appui = true) => {
  try {
    await wd("POST", S + "/url", { url: "http://localhost:4601/?" + q });
    for (let n = 0; n < 20 && !(await js("window.pret===1").catch(() => false)); n++) await dors(500);
    await dors(4000);
    if (appui) for (let n = 0; n < 2 && !(await js("window.appuis")); n++) await touche();
    let r = null;
    for (let n = 0; n < 16 && !r; n++) { await dors(1000); r = await js("window.R&&JSON.stringify({R:window.R,appuis:window.appuis})"); }
    console.log("CAS", nom, r, "\n  JOURNAL", nom, await js("JSON.stringify(window.J)"));
    writeFileSync(`ios/son-${nom}.png`, Buffer.from(await wd("GET", S + "/screenshot"), "base64"));
  } catch (e) { code = 1; console.log("!!! ECHEC", nom, String(e).slice(0, 300)); }
};
await cas("cache-arret", "cache=1&joue=0");
await cas("cache-lecture", "cache=1&joue=1");
await cas("visible-arret", "cache=0&joue=0");
await cas("visible-lecture", "cache=0&joue=1");
await cas("temoin-sans-appui", "cache=0&joue=1&sans=1", false);
await wd("DELETE", S).catch(() => {});
pilote.kill();
process.exit(code);
