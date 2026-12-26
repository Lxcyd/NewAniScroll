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

const BASE = process.argv[2] || "http://localhost:8799";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);
const MIRE = join(tmpdir(), "aniscroll-mire.mp4");
if (!existsSync(MIRE)) execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=12:d=600", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "34", "-g", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", MIRE]);
const TAILLE = statSync(MIRE).size;
const VTT = "WEBVTT\n\n1\n00:00:10.000 --> 00:00:20.000 line:85%\n<i>Bonjour</i> &amp; bienvenue\nsur la télé\n\n2\n00:30.000 --> 00:40.000 line:10%\nUn panneau\n\n2\n00:30.000 --> 00:40.000 line:10%\nUn panneau\n";
let vtts = 0;
const serveur = http.createServer((q, r) => {
  if (q.url.startsWith("/s.vtt")) { vtts++; r.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/vtt" }); return r.end(VTT); }
  if (q.url.startsWith("/mort")) { r.writeHead(403, { "access-control-allow-origin": "*" }); return r.end(); }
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
  m.dis({ type: "sous-titres", piste: 0, exemple: true, reglages: { decalage: 15 } });
  v("personne ne parle : une phrase d'exemple", await t.attends(`/Exemple|Sample/.test(${ST}?.textContent)`, 600));
  v("qui s'en va", await t.attends(`!${ST}`, 3000));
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

const chromecast = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const vraie=Node.prototype.appendChild;
    Node.prototype.appendChild=function(n){if(n.src&&n.src.includes("cast_receiver_framework")){setTimeout(n.onload);return n}return vraie.call(this,n)};
    const L={},P={};window.__cc={L,P};const pm={getPlayerState:()=>window.__cc.etat||"IDLE",setPlaybackConfig(c){window.__cc.config=c},setMediaElement(v){this.v=v},setMessageInterceptor(t,f){L[t]=f},addEventListener(t,f){P[t]=f},getAudioTracksManager:()=>({getActiveId:()=>1,getTracks:()=>[{trackId:1,language:"ja"},{trackId:2,language:"fra"}],setActiveById:i=>{window.__cc.audio=i}})};
    window.cast={framework:{CastReceiverContext:{getInstance:()=>({getPlayerManager:()=>pm,sendCustomMessage:(n,q,m)=>{(window.__cc.envoyes=window.__cc.envoyes||[]).push(m)},addCustomMessageListener:(n,f)=>{window.__cc.msg=f},start:o=>{window.__cc.demarre=o}})},PlaybackConfig:class{},CastReceiverOptions:class{},system:{MessageType:{JSON:"JSON"}},messages:{Command:{ALL_BASIC_MEDIA:12303,PLAYBACK_RATE:8192},MessageType:{LOAD:"LOAD"}},events:{EventType:{PLAYER_LOAD_COMPLETE:"PLC",MEDIA_FINISHED:"MF",ERROR:"ERR"}}}}})()` });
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

const TOUT = { parcours, tailles, chromecast, ...(process.env.RESEAU && { anizone }) };
const seul = process.env.SEUL?.split(",");
const ko = await scenarios(Object.fromEntries(Object.entries(TOUT).filter(([n]) => !seul || seul.includes(n))), { photos: PHOTOS });
serveur.close();
process.exit(ko ? 1 : 0);
