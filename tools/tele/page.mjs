/**
 * La page tv.aniscroll.com dans un vrai Chrome : code, lecture, sous-titres a la bonne taille
 * en 720p, 1080p et 4K, et le meme lecteur commande par un faux Chromecast.
 *   (cd worker-tele && npx wrangler dev --port 8799) puis POOL=1 node tools/tele/page.mjs [base] [photos]
 */
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dors, scenarios } from "../browser-check/telephone.mjs";
import { FAUX } from "./faux-recepteur.mjs";

const BASE = process.argv[2] || "http://localhost:8799";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);
const MIRE = join(tmpdir(), "aniscroll-mire.mp4");
if (!existsSync(MIRE)) execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=12:d=600", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "34", "-g", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", MIRE]);
const TAILLE = statSync(MIRE).size;
const HLS = join(tmpdir(), "aniscroll-mire-hls");
if (!existsSync(join(HLS, "v.m3u8"))) {
  mkdirSync(HLS, { recursive: true });
  execFileSync("ffmpeg", ["-v", "error", "-i", MIRE, "-t", "200", "-c", "copy", "-f", "hls", "-hls_time", "6", "-hls_list_size", "0", join(HLS, "v.m3u8")]);
}
const morceaux = []; // demandes de la tele, dans l'ordre
let refus = 0;
const VTT = "WEBVTT\n\n1\n00:00:10.000 --> 00:00:20.000 line:85%\n<i>Bonjour</i> &amp; bienvenue\nsur la télé\n\n2\n00:30.000 --> 00:40.000 line:10%\nUn panneau\n\n2\n00:30.000 --> 00:40.000 line:10%\nUn panneau\n";
let vtts = 0;
const serveur = http.createServer((q, r) => {
  if (q.url.startsWith("/s.vtt")) { vtts++; r.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/vtt" }); return r.end(VTT); }
  if (q.url.startsWith("/mort")) { r.writeHead(403, { "access-control-allow-origin": "*" }); return r.end(); }
  if (q.url.startsWith("/hls/")) {
    const f = q.url.slice(5).split("?")[0], a = { "access-control-allow-origin": "*" };
    if (f === "m.m3u8") return r.writeHead(200, a), r.end('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS="avc1.640032",RESOLUTION=640x360\nv.m3u8\n');
    /* Comme Frembed : une piste « Forced » allumee d'office dans le flux. */
    if (f === "st.m3u8") return r.writeHead(200, a), r.end('#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,URI="sous.m3u8",GROUP-ID="subs",LANGUAGE="fra",NAME="Forced",DEFAULT=YES,AUTOSELECT=YES,FORCED=YES\n#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS="avc1.640032",RESOLUTION=640x360,SUBTITLES="subs"\nv.m3u8\n');
    if (f === "sous.m3u8") return r.writeHead(200, a), r.end("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:200\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:200,\nsous.vtt\n#EXT-X-ENDLIST\n");
    if (f === "sous.vtt") return r.writeHead(200, { ...a, "content-type": "text/vtt" }), r.end("WEBVTT\n\n00:00.000 --> 03:00.000\nPANNEAU DU FLUX\n");
    morceaux.push(f);
    if (refus > 0 && f.endsWith(".ts")) return refus--, r.writeHead(429, a), r.end();
    return r.writeHead(200, a), createReadStream(join(HLS, f)).pipe(r);
  }
  const h = { "access-control-allow-origin": "*", "accept-ranges": "bytes", "content-type": "video/mp4" };
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
  const a = m ? +m[1] : 0, b = m?.[2] ? +m[2] : TAILLE - 1;
  r.writeHead(m ? 206 : 200, { ...h, "content-length": b - a + 1, ...(m && { "content-range": `bytes ${a}-${b}/${TAILLE}` }) });
  createReadStream(MIRE, { start: a, end: b }).pipe(r);
});
await new Promise((r) => serveur.listen(0, r));
const ICI = `http://localhost:${serveur.address().port}`;
const EPISODE = { aniId: 1, episode: 9, titre: "Frieren", sousTitre: "Épisode 9 · Aura", url: `${ICI}/v.mp4`, hls: false, audioLang: null, pistes: [{ src: `${ICI}/s.vtt`, label: "FR", language: "fr" }] };

const manette = (code) => new Promise((ok, non) => {
  const s = new WebSocket(`${BASE.replace("http", "ws")}/ws?role=manette&code=${code}`, { headers: { origin: "https://dev.aniscroll.com" } });
  const o = { recus: [], ferme: 0, dis: (m) => s.send(JSON.stringify(m)), dernier: () => o.recus.filter((m) => m.type === "etat").at(-1), attends: async (f, ms = 5000) => { for (const fin = Date.now() + ms; Date.now() < fin; await dors(40)) if (f(o)) return true; return false; } };
  s.onmessage = (e) => { o.recus.push(JSON.parse(e.data)); ok(o); };
  s.onclose = (e) => { o.ferme = e.code; non(new Error("ferme " + e.code)); };
  s.onerror = () => {};
});
const lie = async (t, v) => {
  await t.cdp("Page.navigate", { url: BASE });
  v("le code s'affiche", await t.attends("/^[A-Z2-9]{3} [A-Z2-9]{3}$/.test(document.getElementById('code').textContent)", 10000));
  const code = (await t.lis("document.getElementById('code').textContent")).replace(" ", "");
  await t.attends("true", 100);
  await dors(400);
  return [await manette(code), code];
};
const ST = "document.querySelector('#st span')";

const parcours = async (t, v) => {
  const [m, code] = await lie(t, v);
  v("connecte : le code disparait", await t.attends("getComputedStyle(document.getElementById('mode-code')).display==='none'", 3000));
  m.dis({ type: "charge", media: EPISODE, temps: 12, piste: 0 });
  v("la tele annonce sa duree", await m.attends((o) => o.dernier()?.duree > 590));
  v("elle part a la bonne seconde", Math.abs(m.dernier().temps - 12) < 3, m.dernier());
  if (await t.lis("document.getElementById('son').style.display==='block'")) {
    await t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    v("OK remet le son", await t.attends("!document.getElementById('v').muted", 1000));
  }
  v("sous-titre sans balise ni &amp;", await t.attends(`${ST}?.textContent==="Bonjour & bienvenue\\nsur la télé"`, 3000), await t.lis(`${ST}?.textContent`));
  await photo(t, "tele-1080");
  v("nos sous-titres : Chrome ne peut pas envoyer la video sans eux", await t.lis("document.getElementById('v').disableRemotePlayback===true"));
  const avantVtt = vtts, taille0 = await t.lis(`parseFloat(getComputedStyle(${ST}).fontSize)`);
  m.dis({ type: "sous-titres", piste: 0, reglages: { taille: 150 } });
  v("la taille change tout de suite, sans recharger la piste", (await t.attends(`Math.abs(parseFloat(getComputedStyle(${ST}).fontSize)/${taille0}-1.5)<0.02`, 400)) && vtts === avantVtt, { avantVtt, vtts });
  m.dis({ type: "sous-titres", piste: 0, reglages: { decalage: 15 } });
  v("personne ne parle : rien ne s'affiche", (await t.attends(`!${ST}`, 1000)) && (await dors(300), await t.lis(`!${ST}`)));
  m.dis({ type: "va", temps: 33 });
  m.dis({ type: "sous-titres", piste: 0, reglages: { decalage: 0, taille: 100 } });
  v("une replique repetee ne sort qu'une fois", await t.attends(`${ST}?.textContent==="Un panneau"`, 3000), await t.lis(`${ST}?.textContent`));
  v("un panneau reste en haut", await t.attends(`${ST}?.getBoundingClientRect().top<innerHeight*0.2`, 3000));
  m.dis({ type: "bascule" });
  v("pause", await m.attends((o) => o.dernier()?.lecture === false));
  m.dis({ type: "vitesse", vitesse: 1.5 });
  v("vitesse", await m.attends((o) => o.dernier()?.vitesse === 1.5));
  m.dis({ type: "volume", volume: 0.3 });
  v("volume", await m.attends((o) => Math.abs(o.dernier()?.volume - 0.3) < 0.01));
  m.dis({ type: "sous-titres", piste: -1 });
  await dors(300);
  v("sous-titres coupes", !(await t.lis(ST)));
  v("sans eux, qualite d'origine permise", await t.lis("document.getElementById('v').disableRemotePlayback===false"));
  m.dis({ type: "va", temps: 598.5 });
  m.dis({ type: "bascule" });
  v("la fin est annoncee une fois", (await m.attends((o) => o.recus.some((x) => x.fini), 8000)) && m.recus.filter((x) => x.fini).length === 1);
  m.dis({ type: "charge", media: { ...EPISODE, url: `${ICI}/mort.mp4` }, temps: 0, piste: -1 });
  v("un flux refuse est dit", await m.attends((o) => o.recus.some((x) => x.type === "erreur")));
  m.dis({ type: "charge", media: { ...EPISODE, url: "http://exemple.com/x.mp4" }, temps: 0, piste: -1 });
  await dors(300);
  v("une adresse sans https est ignoree", !(await t.lis("document.getElementById('v').src")).includes("exemple"));
  m.dis({ type: "quitte" });
  v("quitter redonne un code neuf", await t.attends(`getComputedStyle(document.getElementById('mode-code')).display!=='none'&&document.getElementById('code').textContent.replace(' ','')!=='${code}'`, 5000));
};
parcours.options = { w: 1920, h: 1080, pc: true };

/* La taille suit l'IMAGE : meme part de l'ecran sur toute tele, et 5 % de marge en bas. */
const tailles = async (t, v) => {
  const [m] = await lie(t, v);
  m.dis({ type: "charge", media: EPISODE, temps: 11, piste: 0 });
  await m.attends((o) => o.dernier()?.duree > 0);
  m.dis({ type: "bascule" });
  const vus = [];
  for (const [w, h] of [[1280, 720], [1920, 1080], [3840, 2160]]) {
    await t.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await dors(400);
    const r = await t.lis(`(()=>{const e=${ST};if(!e)return null;const r=e.getBoundingClientRect();return{police:parseFloat(getComputedStyle(e).fontSize)/innerHeight,bas:(innerHeight-r.bottom)/innerHeight,l:r.left>=0&&r.right<=innerWidth}})()`);
    vus.push(r);
    v(`${h}p : dans l'ecran, marge basse ≥ 5 %`, r && r.l && r.bas >= 0.049, r);
    if (h !== 1080) await photo(t, `tele-${h}`);
  }
  v("meme proportion partout", vus.every((x) => Math.abs(x.police - 0.054) < 0.001), vus);
};
tailles.options = { w: 1280, h: 720, pc: true };

/* Le logo ne cache jamais une video qui joue (Luc, 27/12/2026 : le son partait, le logo restait). */
const vite = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded",()=>{const v=document.getElementById("v"),i=document.getElementById("intro");if(!i)return;let av=-1;window.__m={};
    const f=()=>{const n=performance.now(),s=getComputedStyle(i);if(s.display!=="none"&&!__m.logo)__m.logo=n;if(!v.paused&&av>=0&&v.currentTime>av&&v.currentTime>5&&!__m.bouge)__m.bouge=n;av=v.currentTime;
      if(__m.bouge&&!__m.parti&&(s.display==="none"||+s.opacity<.05))__m.parti=n;requestAnimationFrame(f)};f()})` });
  const [m] = await lie(t, v);
  m.dis({ type: "charge", media: { ...EPISODE, url: `${ICI}/hls/st.m3u8`, hls: true }, temps: 12, piste: 0 });
  await t.attends("__m.parti", 9000);
  const r = await t.lis("__m");
  v("le logo s'est montre", !!r.logo, r);
  v("il part moins de 0,6 s apres la premiere image", r.parti - r.bouge < 600, { apres: Math.round(r.parti - r.bouge), video: Math.round(r.bouge - r.logo) });
  await dors(1500);
  const natives = await t.lis("[...document.getElementById('v').textTracks].filter(x=>x.mode==='showing').map(x=>[x.label,x.cues&&x.cues.length])");
  v("aucun sous-titre du flux par-dessus les notres", !natives.length, natives);
  await photo(t, "tele-vite");
};
vite.options = { w: 1280, h: 720, pc: true };

const chromecast = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX });
  await t.cdp("Page.navigate", { url: `${BASE}/?cast=1` });
  v("le recepteur demarre", await t.attends("window.__cc?.demarre", 8000));
  v("il accepte la vitesse", (await t.lis("__cc.demarre.supportedCommands")) === (12303 | 8192));
  await t.lis("(localStorage.removeItem('figee'),__cc.msg({data:{type:'qui'}}),0)");
  v("il se presente", await t.lis("__cc.envoyes?.[0].type==='sait'&&typeof __cc.envoyes[0].natif==='boolean'"), await t.lis("__cc.envoyes"));
  await t.lis("(localStorage.setItem('figee',Date.now()),0)");
  await t.lis(`(__cc.L.LOAD({media:{customData:${JSON.stringify({ media: { ...EPISODE, audioLang: "fr" }, piste: 0, reglages: { taille: 120 } })}}}),__cc.P.PLC(),0)`);
  v("image figee recemment : depart leger", (await t.lis("__cc.config.initialBandwidth")) === 7e5);
  v("la playlist n'a plus que la bonne langue, sans sous-titres", await t.lis(`(()=>{const r=__cc.config.manifestHandler('#EXTM3U\\n#EXT-X-MEDIA:TYPE=SUBTITLES,URI="s",GROUP-ID="subs"\\n#EXT-X-MEDIA:TYPE=AUDIO,URI="f",LANGUAGE="fr"\\n#EXT-X-MEDIA:TYPE=AUDIO,URI="j",LANGUAGE="ja"\\n#EXT-X-STREAM-INF:BANDWIDTH=1,CODECS="avc1.640032",AUDIO="a",SUBTITLES="subs"\\nv.m3u8');return r.includes('URI="f"')&&!r.includes('URI="j"')&&!/SUBTITLES/.test(r)&&r.includes('avc1.640029')&&r.includes('v.m3u8')})()`));
  v("la piste francaise est choisie", (await t.lis("__cc.audio")) === 2);
  await t.lis(`(document.getElementById('v').muted=true,document.getElementById('v').src="${ICI}/v.mp4",document.getElementById('v').currentTime=12,document.getElementById('v').play().catch(()=>{}),0)`);
  v("la video avance : ni accueil ni chargement", await t.attends("document.getElementById('v').currentTime>12.5&&!/attente|charge/.test(document.body.className)", 5000), await t.lis("document.body.className"));
  const recu = (server) => ({ media: { customData: { media: { ...EPISODE, server }, piste: 0, reglages: { taille: 120, accent: "#3B82F6" } } } });
  // Un lecteur en remplace un autre : la fin de l'ancien arrive APRES le nouveau.
  await t.lis(`(__cc.L.LOAD(${JSON.stringify(recu("b"))}),__cc.P.MF({endedReason:"INTERRUPTED"}),0)`);
  await dors(900);
  v("changer de lecteur ne remet pas l'accueil", await t.lis("!document.body.classList.contains('attente')"), await t.lis("document.body.className"));
  await t.lis("(__cc.P.PLC(),__cc.etat='PLAYING',__cc.P.MF({endedReason:'STOPPED'}),0)");
  await dors(900);
  v("ni une fin tardive", await t.lis("!document.body.classList.contains('attente')"));
  v("la couleur du site", await t.lis("getComputedStyle(document.querySelector('.marque')).color!=='rgb(248, 96, 123)'"));
  v("sans segments : une seule capsule", (await t.lis("document.querySelectorAll('#rail span').length")) === 1);
  await t.lis(`(__cc.msg({data:{type:"segments",episode:9,server:"b",segments:[{start:0,end:90,type:"op"},{start:90,end:500,type:"episode"},{start:500,end:600,type:"ed"}]}}),0)`);
  v("trois capsules, aux bonnes largeurs", (await t.lis("[...document.querySelectorAll('#rail span')].map(e=>Math.round(parseFloat(e.style.width))).join()")) === "15,68,17", await t.lis("[...document.querySelectorAll('#rail span')].map(e=>e.style.width).join()"));
  await t.lis("(document.getElementById('v').pause(),0)");
  v("le morceau est nomme", await t.attends("/Intro/.test(document.getElementById('ici').textContent)&&document.body.classList.contains('pause')", 2000), await t.lis("document.getElementById('ici').textContent"));
  v("la pause au milieu", await t.lis("(()=>{const r=document.getElementById('signe').getBoundingClientRect();return r.width>0&&Math.abs(r.x+r.width/2-innerWidth/2)<2&&Math.abs(r.y+r.height/2-innerHeight/2)<2})()"));
  await t.lis(`(__cc.msg({data:{type:"infos",aniId:1,cover:"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg"}}),0)`);
  v("l'affiche est a gauche du titre", await t.attends("(()=>{const c=document.getElementById('cover').getBoundingClientRect(),t=document.getElementById('titre').getBoundingClientRect();return c.width>20&&c.right<t.left+parseFloat(getComputedStyle(document.getElementById('tete')).paddingLeft)&&document.getElementById('cover').naturalWidth>0})()", 4000));
  v("l'heure de l'image part vers le site", await t.lis("(()=>{const h=__cc.envoyes.filter(m=>m.type==='heure');return h.some(m=>m.avance)&&h.at(-1).avance===false})()"), await t.lis("__cc.envoyes.filter(m=>m.type==='heure').slice(-4)"));
  await dors(400); await photo(t, "tele-pause");
  await t.lis("(document.getElementById('v').play().catch(()=>{}),0)");
  v("nos sous-titres, a la taille reglee", await t.attends(`${ST}&&Math.abs(parseFloat(getComputedStyle(${ST}).fontSize)/innerHeight-0.0648)<0.001`, 5000));
  await t.lis(`(__cc.msg({data:{type:"sous-titres",piste:-1}}),0)`);
  await t.lis(`(__cc.L.LOAD({media:{customData:{media:${JSON.stringify({ ...EPISODE, pistes: [] })},piste:-1}}}),0)`);
  v("un lecteur sans piste efface les sous-titres du precedent", await t.attends(`!${ST}`, 1500));
  await t.lis(`(__cc.L.LOAD({media:{customData:{media:${JSON.stringify(EPISODE)},piste:0}}}),__cc.P.PLC(),0)`);
  v("coupes a la demande", await t.attends(`!${ST}`, 2000));
  await t.lis("(__cc.etat='IDLE',__cc.P.MF({endedReason:'END_OF_STREAM'}),0)");
  v("une vraie fin rend l'accueil", await t.attends("document.body.classList.contains('attente')", 2000));
  await photo(t, "tele-accueil");
  await t.lis(`(__cc.L.LOAD({media:{customData:{media:${JSON.stringify({ ...EPISODE, image: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg" })},piste:-1}}}),0)`);
  await dors(1500); await photo(t, "tele-chargement");
};
chromecast.options = { w: 1280, h: 720, pc: true };

/* Notre lecteur HLS, derriere un faux Google qui ne fait que poser une adresse sur la balise. */
const moteur = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX });
  await t.cdp("Page.navigate", { url: `${BASE}/?cast=1` });
  await t.attends("window.__cc?.demarre", 8000);
  v("l'animation de connexion", await t.lis("getComputedStyle(document.getElementById('intro')).display==='block'"));
  for (const [n, ms] of [["1", 0], ["2", 350], ["3", 500], ["4", 700]]) { await dors(ms); await photo(t, "tele-intro-" + n); }
  const charge = (url, temps) => t.lis(`(()=>{const q={currentTime:${temps},media:{contentId:"${url}",hlsSegmentFormat:"ts",customData:{media:${JSON.stringify({ ...EPISODE, hls: true, pistes: [] })},piste:-1}}};q.media.customData.media.url="${url}";__cc.L.LOAD(q);window.__q=q.media;const v=document.getElementById('v');v.muted=true;v.src=q.media.contentUrl;v.load();v.play().catch(()=>{});return 0})()`);
  refus = 3; morceaux.length = 0;
  await charge(`${ICI}/hls/m.m3u8`, 65);
  v("Google croit a un fichier simple, l'adresse du site reste", await t.lis("__q.contentType==='video/mp4'&&!__q.hlsSegmentFormat&&/m\\.m3u8$/.test(__q.contentId)"), await t.lis("__q"));
  v("il part a la bonne seconde, malgre trois refus", await t.attends("(v=>v.currentTime>65.3&&v.currentTime<75&&!v.paused)(document.getElementById('v'))", 9000), { t: await t.lis("document.getElementById('v').currentTime"), morceaux });
  v("l'animation s'est ouverte", await t.attends("getComputedStyle(document.getElementById('intro')).display==='none'", 6000));
  await t.attends("(v=>v.buffered.length&&v.buffered.end(0)>85)(document.getElementById('v'))", 5000);
  const avant = morceaux.length;
  for (const d of [5, -5]) {
    const ms = await t.lis(`new Promise(r=>{const v=document.getElementById('v'),a=performance.now();v.addEventListener('seeked',()=>r(performance.now()-a),{once:true});v.currentTime+=${d}})`);
    v(`petit saut de ${d} s, sur place`, ms < 300, ms);
  }
  v("rien n'est redemande", !morceaux.slice(avant).some((f, i, l) => morceaux.slice(0, avant).includes(f)), morceaux);
  /* Un saut loin, l'image de l'apercu en attendant : posee pendant le saut, retiree avec la vraie. */
  refus = 3;
  await t.lis("(document.getElementById('v').currentTime=170,0)");
  const jpeg = await t.lis("(()=>{const c=document.createElement('canvas');c.width=80;c.height=45;return c.toDataURL('image/jpeg')})()");
  await t.lis(`(__cc.msg({data:{type:"image",temps:20,image:"${jpeg}"}}),__cc.msg({data:{type:"image",temps:170,image:"${jpeg}"}}),0)`);
  v("l'image du saut s'affiche en attendant", await t.attends("document.body.classList.contains('fige')", 800), await t.lis("[document.body.className,document.getElementById('v').seeking]"));
  v("puis la video la remplace", await t.attends("!document.getElementById('v').seeking&&!document.body.classList.contains('fige')", 8000));
  refus = 0;
  await charge(`${ICI}/mort.m3u8`, 0);
  v("un flux mort est dit a Google", await t.attends("!!document.getElementById('v').error", 9000));
};
moteur.options = { w: 1280, h: 720, pc: true };

/* RESEAU=1, avec un Chrome recent (CHROME_PATH) : un VRAI episode d'anizone, lu comme sur une
   tele qui a son lecteur HLS. Sous npx tsx, pour lib/. */
const anizone = async (t, v) => {
  const { masterUnePiste } = await import("../../lib/watch/nativeHls.ts");
  const { b64 } = await import("../../lib/tele/adresse.ts");
  const SITE = "https://dev.aniscroll.com";
  const d = await (await fetch(`${SITE}/api/v2/source?server=anizone-multi&aniId=154587&episode=1&sub=sub`)).json();
  const m = d.streams[0].native;
  for (const [langue, st] of [["ja", 0], ["fr", -1]]) {
    const [l] = await lie(t, v);
    v("la tele dit qu'elle lit le HLS", await l.attends((o) => o.recus.some((x) => x.type === "sait" && x.natif)), l.recus);
    l.dis({ type: "charge", temps: 130, piste: st, media: { ...EPISODE, hls: true, natif: true, url: `${BASE}/airplay.m3u8?m=${b64(masterUnePiste(m, m.audios.find((a) => a.lang === langue).language, true))}`, pistes: [{ src: SITE + d.subtitles[0].file, label: "FR", language: "fr", ass: true }] } });
    v(`${langue} : la video avance`, await t.attends("document.getElementById('v').currentTime>133", 20000), await t.lis("[document.getElementById('v').currentTime,document.getElementById('v').error?.message]"));
    v(`${langue} : avec le son`, (await t.lis("document.getElementById('v').webkitAudioDecodedByteCount")) > 0);
    if (st < 0) continue;
    l.dis({ type: "va", temps: 128.8 });
    v("les sous-titres .ass aussi", await t.attends(`${ST}?.textContent==="Capitale royale en vue."`, 6000), await t.lis(`${ST}?.textContent`));
    await photo(t, "tele-anizone");
    l.dis({ type: "quitte" });
    await dors(500);
  }
};
anizone.options = { w: 1280, h: 720, pc: true };

const TOUT = { vite, parcours, tailles, chromecast, moteur, ...(process.env.RESEAU && { anizone }) };
const seul = process.env.SEUL?.split(",");
const ko = await scenarios(Object.fromEntries(Object.entries(TOUT).filter(([n]) => !seul || seul.includes(n))), { photos: PHOTOS });
serveur.close();
process.exit(ko ? 1 : 0);
