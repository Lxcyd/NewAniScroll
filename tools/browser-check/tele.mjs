/**
 * La diffusion sur la tele, avec un FAUX Chromecast (aucune vraie tele, aucun lecteur distant).
 *   POOL=1 node tools/browser-check/tele.mjs [base] [dossier-photos]      SEUL=pc,doigt
 * Le faux SDK de Google garde sa seance en sessionStorage, comme le vrai la garde sur la tele :
 * un rechargement de la page la retrouve.
 */
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dors, scenarios, telephone } from "./telephone.mjs";

const BASE = process.argv[2] || "http://localhost:3124";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);

const MIRE = join(tmpdir(), "aniscroll-mire.mp4");
if (!existsSync(MIRE)) execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=12:d=600", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "34", "-g", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", MIRE]);
/* Avec du son : Chrome laisse toujours partir une video muette, jamais une vraie sans clic. */
const MIRE_SON = join(tmpdir(), "aniscroll-mire-son.mp4");
if (!existsSync(MIRE_SON)) execFileSync("ffmpeg", ["-v", "error", "-i", MIRE, "-f", "lavfi", "-i", "sine=f=300:d=600", "-c:v", "copy", "-c:a", "aac", "-b:a", "48k", "-shortest", "-movflags", "+faststart", MIRE_SON]);
let retient = false, retenues = [];
const serveur = http.createServer(function sert(q, r) {
  if (retient) return void retenues.push(() => sert(q, r));
  const F = q.url.startsWith("/son") ? MIRE_SON : MIRE, TAILLE = statSync(F).size;
  const h = { "access-control-allow-origin": "*", "accept-ranges": "bytes", "content-type": "video/mp4" };
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
  if (!m) { r.writeHead(200, { ...h, "content-length": TAILLE }); return createReadStream(F).pipe(r); }
  const a = +m[1], b = m[2] ? +m[2] : TAILLE - 1;
  r.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${TAILLE}`, "content-length": b - a + 1 });
  createReadStream(F, { start: a, end: b }).pipe(r);
});
await new Promise((r) => serveur.listen(0, r));
const VIDEO = `http://localhost:${serveur.address().port}/v.mp4`;

/* `window.__tv` : ce que la « tele » a recu. `__refuse` : elle ne sait pas lire le premier lecteur. */
const FAUX = `(()=>{
const vtt="data:text/vtt,"+encodeURIComponent("WEBVTT\\n\\n00:00.000 --> 09:59.000\\nBonjour\\n");
const f=window.fetch;window.__sources=[];
window.fetch=function(u){const s=String(u?.url||u);
 if(s.includes("/api/v2/source")){const p=new URL(s,location.href).searchParams;window.__sources.push(p.get("server")+":"+p.get("episode"));
  return Promise.resolve(new Response(JSON.stringify({streams:[{url:"${VIDEO}?"+p.get("server")+"-"+p.get("episode"),directUrl:true,isM3U8:false}],subtitles:[{file:vtt,label:"English",language:"en"},{file:vtt,label:"Francais",language:"fr"}]}),{status:200,headers:{"content-type":"application/json"}}))}
 if(s.includes("/api/v2/availability")&&!(arguments[1]?.method==="POST"))return Promise.resolve(new Response(JSON.stringify({servers:window.__dispo||["megaplay","animesama-ansembed","animesama-ansembed-vo","voiranime-vidmoly-vo","frembed-vo","anizone","anizone-vo","anizone-multi"],absent:["frembed","voiranime-vidmoly"],cached:true,carte:Date.now()}),{status:200,headers:{"content-type":"application/json"}}));
 if(s.includes("/api/v2/runtimes/")&&!(arguments[1]?.method==="POST"))return Promise.resolve(new Response(JSON.stringify({runtimes:{},skips:Object.fromEntries(Array.from({length:60},(_,i)=>[i+1,[30,120,500,590,null]]))}),{status:200}));
 return f.apply(this,arguments)};
try{localStorage.setItem("ambient_lights","false");localStorage.setItem("lang_pref_order",'["multi","vo","vf"]');localStorage.setItem("aniscroll:lang","fr")}catch{}
const S=JSON.parse(sessionStorage.getItem("faux-tv")||"null")||{on:false,media:null,t:0,play:false,vol:.7,muet:false,pistes:[]};
const garde=()=>sessionStorage.setItem("faux-tv",JSON.stringify(S));
const tv=window.__tv={S,charges:[],messages:[],styles:[],sauts:[]};
const ctxL=[],rpL=[];let rp=null,ms=null;
const emet=()=>{if(!rp)return;Object.assign(rp,{isMediaLoaded:!!S.media,mediaInfo:S.media,currentTime:window.__place?0:S.t,duration:S.media?600:0,isPaused:!S.play,volumeLevel:S.vol,isMuted:S.muet,isConnected:S.on,playerState:S.media?(window.__muette?"BUFFERING":S.play?"PLAYING":"PAUSED"):"IDLE"});rpL.forEach(f=>f({}));garde()};
const session={getCastDevice:()=>({friendlyName:"Télé du salon"}),getMediaSession:()=>ms,
 loadMedia:(r)=>new Promise((ok,non)=>setTimeout(()=>{const sv=r.media.customData.media.server;tv.charges.push({server:sv,ep:r.media.customData.media.episode,t:r.currentTime,pistes:r.activeTrackIds||[],type:r.media.contentType});if(window.__sourde&&tv.charges.length===1)return;
  if(window.__refuseTout||(window.__refuse&&tv.charges[0].server===sv)||(window.__refuses||[]).includes(sv))return non("load_media_failed");
  ms={mediaSessionId:1,playerState:"PLAYING",idleReason:null,activeTrackIds:r.activeTrackIds||[],l:[],addUpdateListener(f){this.l.push(f)},editTracksInfo(q,o){tv.styles.push({ids:q.activeTrackIds,style:q.textTrackStyle});o()}};
  S.media=JSON.parse(JSON.stringify(r.media));S.t=r.currentTime||0;S.play=true;ok();emet()},150)),
 sendMessage:(ns,m)=>{tv.messages.push(m);return Promise.resolve()}};
if(S.media)ms={mediaSessionId:1,playerState:"PLAYING",activeTrackIds:[],l:[],addUpdateListener(f){this.l.push(f)}};
tv.fini=()=>{const m=ms;S.media=null;S.play=false;m.playerState="IDLE";m.idleReason="FINISHED";m.l.forEach(f=>f(false));emet()};
setInterval(()=>{if(S.play&&S.media){S.t=Math.min(600,S.t+(window.__pas||1));emet()}},1000);
const etat=(s)=>ctxL.forEach(f=>f({sessionState:s}));
const ctx={setOptions(){},addEventListener:(_,f)=>ctxL.push(f),getCurrentSession:()=>S.on?session:null,
 requestSession:()=>{window.__demandes=(window.__demandes||0)+1;if(window.__ferme)return Promise.reject("cancel");S.on=true;garde();etat("SESSION_STARTED");return Promise.resolve()},
 endCurrentSession:()=>{S.on=false;S.media=null;S.play=false;ms=null;garde();etat("SESSION_ENDED");emet()}};
class RP{constructor(){rp=this;emet()}}
class RC{constructor(){}addEventListener(_,f){rpL.push(f)}removeEventListener(_,f){const i=rpL.indexOf(f);if(i>=0)rpL.splice(i,1)}playOrPause(){S.play=!S.play;emet()}seek(){S.t=rp.currentTime;tv.sauts.push(S.t);emet()}setVolumeLevel(){S.vol=rp.volumeLevel;emet()}muteOrUnmute(){S.muet=!S.muet;emet()}}
class Sac{constructor(...a){this.a=a}}
class MI{constructor(u,c){this.contentId=u;this.contentType=c}}class LR{constructor(m){this.media=m}}
class ET{constructor(i,s){this.activeTrackIds=i;this.textTrackStyle=s}}
window.chrome=window.chrome||{};
window.chrome.cast={Image:Sac,AutoJoinPolicy:{},media:{DEFAULT_MEDIA_RECEIVER_APP_ID:"CC1AD845",MediaInfo:MI,LoadRequest:LR,EditTracksInfoRequest:ET,Track:Sac,TextTrackStyle:class{},TvShowMediaMetadata:class{},StreamType:{},TrackType:{},TextTrackType:{},TextTrackEdgeType:{NONE:"NONE",OUTLINE:"OUTLINE"},TextTrackFontGenericFamily:{}}};
window.cast={framework:{CastContext:{getInstance:()=>ctx},RemotePlayer:RP,RemotePlayerController:RC,RemotePlayerEventType:{ANY_CHANGE:"a"},CastContextEventType:{SESSION_STATE_CHANGED:"s"},SessionState:{SESSION_STARTED:"SESSION_STARTED",SESSION_RESUMED:"SESSION_RESUMED",SESSION_ENDED:"SESSION_ENDED"}}};
if(window.__sansCast){delete window.chrome;delete window.cast}
})()`;

const V = "document.querySelector('[data-media-player] video')";
const DIRECT = "document.querySelector('[data-tele-direct]')";
const MINI = "document.querySelector('.as-tele-mini')";
const bouton = (nom, dans = "document") => `([...${dans}.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent).trim()===${JSON.stringify(nom)}))`;
const clic = async (t, e) => { if (!(await t.attends(`${e}&&!${e}.disabled`, 6000))) throw new Error("introuvable : " + e.slice(0, 120)); await t.lis(`(${e}.click(),0)`); };

const ouvre = async (t, v, lecteur = "megaplay") => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX });
  await t.va(`${BASE}/fr/anime/watch/154587/watch?id=${lecteur}-154587-2&num=2&server=${lecteur}`);
  v("la video d'ici se charge", await t.attends(`${V}?.readyState>=2`, 25000));
  await t.lis(`(${V}.muted=true,${V}.play().catch(()=>{}),${V}.currentTime=200,0)`);
  await t.attends(`${V}.currentTime>=200&&!${V}.seeking`, 5000);
};
const lance = async (t, v, direct = true) => {
  /* La touche « d » (raccourci Diffuser) : le meme chemin que le bouton. */
  await t.lis(`(document.body.focus(),window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
  const cc = "[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Chromecast'))";
  if (!(await t.attends(cc, 5000))) { await clic(t, bouton("Diffuser")); await t.attends(cc, 5000); }
  await dors(500); await photo(t, "choix-" + (t.w > 800 ? "pc" : "tel"));
  await clic(t, cc);
  if (direct) v("l'episode part vers la tele", await t.attends("__tv.charges.length&&__tv.S.media", 8000));
};

const pc = async (t, v) => {
  await ouvre(t, v);
  await lance(t, v);
  const c = await t.lis("__tv.charges.at(-1)");
  v("a la position du lecteur", Math.abs(c.t - 200) < 6, c);
  v("avec les sous-titres francais", c.pistes[0] === 2, c);
  v("la video d'ici se met en pause", await t.attends(`${V}.paused`, 3000));
  v("telecommande reduite", await t.attends(MINI, 8000));
  v("reduite : aucune video", await t.lis(`!${DIRECT}`));
  await dors(600); await photo(t, "pc-reduite");
  const mi = await t.lis(`(()=>{const a=${MINI}.getBoundingClientRect();return (a.left+a.right)/2-document.documentElement.clientWidth/2})()`);
  v("reduite : au centre", Math.abs(mi) < 9, mi);
  const h0 = await t.lis("__tv.S.t");
  await clic(t, `${MINI}.querySelectorAll('.as-tele-mini-commandes button')[2]`);
  v("reduite : +5 s", await t.attends(`__tv.S.t>${h0 + 3.5}`, 2500), h0);
  await clic(t, bouton("Agrandir", MINI));
  v("etendue : la video en direct joue", await t.attends(`${DIRECT}?.readyState>=2&&!${DIRECT}.paused`, 10000));
  await dors(4500);
  const ecart = await t.lis(`Math.abs(${DIRECT}.currentTime-__tv.S.t)`);
  v("ecart avec la tele sous 1 s", ecart < 1.05, ecart);
  v("les sous-titres de la tele, sur la petite aussi", await t.attends("document.querySelector('[data-tele-repliques]')?.textContent==='Bonjour'", 4000));
  await clic(t, bouton("Mettre la télé en pause"));
  v("cliquer la petite tele met en pause", await t.attends(`!__tv.S.play&&${DIRECT}.paused`, 2500));
  await clic(t, bouton("Reprendre sur la télé"));
  v("et relance", await t.attends(`__tv.S.play&&!${DIRECT}.paused`, 3000));
  const avant = await t.lis("__tv.S.t");
  const pas = await t.lis(`+([...document.querySelectorAll('.as-tele-pc button')].find(b=>/^Avancer de/.test(b.getAttribute('aria-label')||''))?.textContent)`);
  await clic(t, bouton(`Avancer de ${pas} s`));
  await dors(400);
  v("avancer : le pas des reglages (5 s d'office)", pas === 5 && Math.abs((await t.lis("__tv.sauts.at(-1)")) - avant - 5) < 2, { pas, avant });
  // Raccourcis du lecteur
  const touche = (code) => t.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"${code}",key:"${code}",bubbles:true,cancelable:true})),0)`);
  await dors(400);
  const ou = await t.lis("(__tv.sauts.length=0,__tv.S.t)");
  await t.lis(`(()=>{for(let i=0;i<4;i++)window.dispatchEvent(new KeyboardEvent("keydown",{code:"ArrowRight",key:"ArrowRight",bubbles:true,cancelable:true}));return 0})()`);
  await dors(700);
  const vus = await t.lis("__tv.sauts");
  v("quatre fleches : deux envois au plus, 20 s plus loin", vus.length <= 2 && Math.abs(vus.at(-1) - ou - 20) < 2, { vus, ou });
  await touche("Space");
  v("espace met la tele en pause", await t.attends("!__tv.S.play", 1500));
  v("sans lancer la video d'ici", await t.lis(`${V}.paused`));
  await touche("Space"); await t.attends("__tv.S.play", 1500);
  await t.lis(`(()=>{const i=document.querySelector('.as-tele-liste input');i.focus();window.__n=__tv.sauts.length;i.dispatchEvent(new KeyboardEvent("keydown",{code:"ArrowRight",key:"ArrowRight",bubbles:true,cancelable:true}));i.blur();return 0})()`);
  await dors(400);
  v("rien pendant qu'on ecrit", await t.lis("__tv.sauts.length===window.__n"));
  await clic(t, bouton("Automatisation", "document.querySelector('.as-tele-pc')"));
  await dors(300); await photo(t, "pc-auto");
  await clic(t, `document.querySelector('.as-tele-pc [role=switch]')`); await dors(1500);
  v("lecture auto : retenue, et la page ne joue pas en double", await t.lis(`localStorage.autoplay==="true"&&${V}.paused`));
  await clic(t, `document.querySelector('.as-tele-pc [role=switch]')`);
  await clic(t, `document.querySelectorAll('.as-tele-pc [role=switch]')[3]`);
  v("episode suivant automatique : le reglage du site", await t.attends(`JSON.parse(localStorage.getItem("aniscroll:playerPrefs")||"{}").autoNextEpisode===true`, 1000));
  await clic(t, `document.querySelectorAll('.as-tele-pc [role=switch]')[3]`);
  await clic(t, bouton("Automatisation", "document.querySelector('.as-tele-pc')"));
  v("aucun sous-titre du flux dans la petite tele", await t.lis(`[...${DIRECT}.textTracks].every(x=>x.mode!=="showing")`));
  await t.lis("(__tv.sauts.length=0,0)");
  v("elle est muette", await t.lis(`${DIRECT}.muted`));
  v("5 capsules", (await t.lis("document.querySelectorAll('.as-capsules>span').length")) === 5);
  v("capsules = barre du lecteur", await t.lis(`(()=>{const a=[...document.querySelectorAll('.as-capsules>span')].map(e=>parseFloat(e.style.width).toFixed(1)).join();const b=[...document.querySelectorAll('.vds-time-slider .vds-slider-chapter')].map(e=>parseFloat(e.style.width).toFixed(1)).join();return !b||a===b})()`));
  v("la liste montre les episodes", await t.attends("document.querySelectorAll('.as-tele-liste [data-eplist] a').length>5", 15000));
  await dors(500); await photo(t, "pc-etendue");
  const d = await t.lis(`(()=>{const p=document.querySelector('.as-tele-pc');return [p.scrollHeight-p.clientHeight,p.scrollWidth-p.clientWidth]})()`);
  v("rien ne deborde", d[0] <= 1 && d[1] <= 1, d);
  // Barre : tirer envoie un seul saut, au lacher.
  const b = await t.lis("(()=>{const r=document.querySelector('.as-capsules').getBoundingClientRect();return [r.x,r.y+r.height/2,r.width]})()");
  const souris = (type, x) => t.cdp("Input.dispatchMouseEvent", { type, x, y: b[1], button: "left", clickCount: 1, buttons: type === "mouseReleased" ? 0 : 1 });
  await souris("mousePressed", b[0] + b[2] * 0.3); await souris("mouseMoved", b[0] + b[2] * 0.45); await souris("mouseMoved", b[0] + b[2] * 0.1); await souris("mouseReleased", b[0] + b[2] * 0.1);
  const sauts = await t.lis("__tv.sauts");
  v("un seul saut, au lacher", sauts.length === 1 && Math.abs(sauts[0] - 60) < 3, sauts);
  v("« Passer » pendant l'intro", await t.attends(bouton("Passer l'intro", "document.querySelector('.as-tele-cadre')"), 2500));
  await clic(t, bouton("Passer l'intro", "document.querySelector('.as-tele-cadre')"));
  v("et il saute a sa fin", await t.attends("__tv.sauts.at(-1)===120", 1000));
  // Sous-titres
  await clic(t, bouton("Sous-titres", "document.querySelector('.as-tele-pc')"));
  await dors(400); await photo(t, "pc-soustitres");
  await clic(t, `[...document.querySelectorAll('.as-tele-pc [role=radio]')].find(b=>b.textContent==='English')`);
  v("changer de piste", await t.attends("__tv.styles.at(-1)?.ids[0]===1", 2000));
  await t.lis(`(()=>{const i=document.querySelector('.as-tele-pc input[type=range][max="200"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'150');i.dispatchEvent(new Event('input',{bubbles:true}));return 0})()`);
  v("la taille part a la tele", await t.attends("__tv.styles.at(-1)?.style.fontScale===1.5", 2000), await t.lis("__tv.styles.at(-1)"));
  await clic(t, bouton("Sous-titres sur la télé", "document.querySelector('.as-tele-pc')"));
  // Episode
  const adresse = await t.lis("location.href");
  await clic(t, "document.querySelector('.as-tele-liste [data-eplist] a[href$=\"#ep-5\"]')");
  v("choisir un episode l'envoie", await t.attends("__tv.charges.at(-1).ep===5", 6000));
  v("sans changer de page", (await t.lis("location.href")) === adresse, await t.lis("location.href"));
  await clic(t, bouton("Épisode suivant", "document.querySelector('.as-tele-pc')"));
  v("suivant", await t.attends("__tv.charges.at(-1).ep===6", 6000));
  // Reduire, changer de page
  await t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
  v("Echap reduit, la video disparait", await t.attends(`${MINI}&&!${DIRECT}`, 3000));
  await t.lis(`(next.router.push("/en/discover"),0)`);
  await t.attends("location.pathname.includes('discover')", 15000);
  v("elle suit sur une autre page", await t.lis(`!!${MINI}`));
  // Elle ne se deplace plus (Luc, 26/12/2026)
  await t.attends(`(()=>{const r=${MINI}.getBoundingClientRect();return document.elementFromPoint(r.x+60,r.y+30)?.closest('.as-tele-mini')})()`, 8000);
  const m = await t.lis(`(()=>{const r=${MINI}.getBoundingClientRect();return [r.x,r.y]})()`);
  const s2 = (type, x, y) => t.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, buttons: type === "mouseReleased" ? 0 : 1 });
  await s2("mousePressed", m[0] + 60, m[1] + 30); await s2("mouseMoved", m[0] + 200, m[1] - 100); await s2("mouseReleased", m[0] + 360, m[1] - 270);
  const m2 = await t.lis(`(()=>{const r=${MINI}.getBoundingClientRect();return [r.x,r.y]})()`);
  v("la carte reste a sa place", m2[0] === m[0] && m2[1] === m[1], { m, m2 });
  // Recharger
  await t.cdp("Page.reload");
  await t.attends("document.readyState==='complete'", 30000);
  v("elle revient apres un rechargement", await t.attends(MINI, 12000));
  v("avec le bon episode", (await t.lis(`${MINI}.textContent`)).includes("pisode 6"), await t.lis(`${MINI}.textContent`));
  v("position enregistree", (await t.lis(`JSON.stringify(localStorage).includes("154587")`)));
  await clic(t, bouton("Agrandir", MINI));
  await clic(t, bouton("Arrêter"));
  v("arreter coupe tout", await t.attends(`!${MINI}&&!document.querySelector('.as-tele-pc')&&!__tv.S.on`, 3000));
};
pc.options = { w: 1366, h: 768, pc: true };

/* La tele refuse megaplay : on passe seul a un autre lecteur de la meme langue. */
const repli = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__refuse=true" });
  await ouvre(t, v);
  await lance(t, v);
  const c = await t.lis("__tv.charges.map(x=>x.server)");
  v("refus, puis un lecteur VO", c.length === 2 && c[0] !== c[1] && c.every((x) => /-vo$|^megaplay$/.test(x)), c);
  v("c'est dit", await t.attends("document.body.textContent.includes('le lecteur choisi ne marche pas')", 3000));
  await t.lis(`(localStorage.setItem("aniscroll:playerPrefs",JSON.stringify({autoNextEpisode:true})),0)`);
  await t.lis("(__tv.S.t=300,0)");
  await dors(1500);
  // « Arrêter la diffusion » rend la main a la page, ou la tele en etait.
  await clic(t, bouton("Arrêter la diffusion"));
  v("fini", await t.attends("!__tv.S.on", 3000));
  v("la page reprend ou la tele en etait", await t.attends(`Math.abs(${V}.currentTime-301)<6`, 3000), await t.lis(`${V}.currentTime`));
  await vraiClic(t);
  await t.lis(`(${V}.play().catch(()=>{}),0)`);
  v("et sa video rejoue", await t.attends(`!${V}.paused`, 3000));
};
repli.options = { w: 1366, h: 768, pc: true };

/* « Lecture auto » coupe le son le temps de demarrer : une diffusion ne doit pas le laisser coupe (Luc, 27/12/2026). */
/** Un clic de la souris, pas un `click()` : sans lui, Chrome refuse de lancer une video qui a son son. */
const vraiClic = async (t) => { for (const type of ["mousePressed", "mouseReleased"]) await t.cdp("Input.dispatchMouseEvent", { type, x: 5, y: 400, button: "left", clickCount: 1 }); };
const son = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX + ";localStorage.autoplay='true'" });
  await t.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await t.va(`${BASE}/fr/anime/watch/154587/watch?id=megaplay-154587-2&num=2&server=megaplay`);
  v("la page joue seule", await t.attends(`${V}?.readyState>=2&&!${V}.paused`, 25000));
  await vraiClic(t);
  v("avec le son", await t.attends(`!${V}.muted`, 3000));
  await lance(t, v);
  await t.attends(MINI, 8000);
  await t.lis(`(next.router.push("/en/anime/watch/154587/watch?id=megaplay-154587-3&num=3&server=megaplay","/fr/anime/watch/154587/watch?id=megaplay-154587-3&num=3&server=megaplay"),0)`);
  await t.attends(`location.search.includes("num=3")&&${V}?.readyState>=1`, 20000);
  await dors(2500);
  v("la page attend, en pause", await t.lis(`${V}.paused`));
  await clic(t, bouton("Agrandir", MINI));
  await clic(t, bouton("Arrêter"));
  await t.attends("!__tv.S.on", 3000);
  await dors(500);
  await t.lis(`(${V}.play().catch(()=>{}),0)`);
  v("diffusion arretee : la video a son son", await t.attends(`!${V}.paused&&!${V}.muted&&${V}.volume>0`, 3000), await t.lis(`[${V}.paused,${V}.muted,${V}.volume,localStorage["aniscroll:muted"]]`));
  v("le muet n'est pas retenu", await t.lis(`localStorage["aniscroll:muted"]!=="1"`));
  // Un muet reste d'avant : apres la tele, le son revient quand meme.
  await t.lis(`(localStorage["aniscroll:muted"]="1",0)`);
  await t.va(`${BASE}/fr/anime/watch/154587/watch?id=megaplay-154587-2&num=2&server=megaplay`);
  v("muet garde : la page part muette", await t.attends(`${V}?.readyState>=2&&${V}.muted`, 20000));
  await lance(t, v);
  await t.attends(MINI, 8000);
  await t.lis("(__tv.S.muet=true,0)"); // comme la page tele jamais cliquee
  await dors(1500);
  await clic(t, bouton("Arrêter la diffusion"));
  await t.attends("!__tv.S.on", 3000);
  await vraiClic(t);
  await t.lis(`(${V}.play().catch(()=>{}),0)`);
  await dors(1500);
  v("diffusion arretee : le son revient quand meme", await t.lis(`!${V}.paused&&!${V}.muted&&${V}.volume>0`), await t.lis(`[${V}.paused,${V}.muted,${V}.volume,localStorage["aniscroll:muted"]]`));
};
son.options = { w: 1366, h: 768, pc: true };

/* L'apercu en retard : pas de sous-titre sur une image noire (Luc, 27/12/2026, Frieren). */
const apercu = async (t, v) => {
  await ouvre(t, v);
  await lance(t, v);
  await t.attends(MINI, 8000);
  retient = true;
  await clic(t, bouton("Agrandir", MINI));
  await dors(2500);
  v("l'apercu n'est pas arrive", await t.lis(`!(${DIRECT}?.readyState>=2)`));
  v("pas de sous-titre sur du noir", await t.lis("!document.querySelector('[data-tele-repliques]')"), await t.lis("document.querySelector('[data-tele-repliques]')?.textContent"));
  await photo(t, "apercu-retard");
  retient = false;
  retenues.splice(0).forEach((f) => f());
  v("l'image arrive, le sous-titre aussi", await t.attends(`${DIRECT}?.readyState>=2&&document.querySelector('[data-tele-repliques]')?.textContent==='Bonjour'`, 12000));
};
apercu.options = { w: 1366, h: 768, pc: true };

/* Le panneau « Lecteur » : choisir, echouer, garder, et ce que la tele ne sait pas lire. */
const LECTEURS = "[role=radiogroup] [role=radio]";
const lecteur = (nom, n = 0) => `[...document.querySelectorAll('${LECTEURS}')].filter(b=>b.textContent.startsWith(${JSON.stringify(nom)}))[${n}]`;
const ouvreLecteurs = async (t) => { await clic(t, `[...document.querySelectorAll('.as-tele-pc button')].find(b=>/ · /.test(b.textContent)&&b.hasAttribute('aria-pressed'))`); await t.attends(`document.querySelectorAll('${LECTEURS}').length>3`, 5000); };
const PUCE_ANIZONE = "[...document.querySelectorAll('.as-servers button')].some(b=>b.textContent==='Anizone')";

/* Un navigateur sans HLS integre (Firefox, Chrome d'avant 142) : anizone n'existe pas, ni sur le
   site ni sur la tele, et la page ne l'ouvre pas d'elle-meme. Puis l'ordinateur ne peut pas. */
const sanshls = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const c=HTMLMediaElement.prototype.canPlayType;HTMLMediaElement.prototype.canPlayType=function(x){return /mpegurl/i.test(x)?"":c.call(this,x)};window.PresentationRequest=class{start(){return Promise.reject(new DOMException("","OperationError"))}}})()` });
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX });
  await t.va(`${BASE}/fr/anime/watch/154587/watch?id=megaplay-154587-2&num=2`);
  v("la video se charge", await t.attends(`${V}?.readyState>=2`, 25000));
  v("pas anizone", !(await t.lis(`${V}.currentSrc`)).includes("anizone"), await t.lis(`${V}.currentSrc`));
  await dors(1500);
  v("aucune puce anizone", !(await t.lis(PUCE_ANIZONE)) && (await t.lis("document.querySelectorAll('.as-servers button').length>3")));
  await t.va(`${BASE}/fr/anime/watch/154587/watch?id=frembed-vo-154587-2&num=2&server=frembed-vo`);
  await t.attends(`${V}?.readyState>=2`, 25000);
  await t.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
  const cc = "[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Chromecast'))";
  await t.attends(cc, 6000); await dors(600);
  v("un seul bouton Chromecast, en direct", !(await t.lis(`${cc}.textContent.includes('gardez cet onglet ouvert')`)) && (await t.lis("[...document.querySelectorAll('[role=dialog] button')].filter(b=>b.textContent.includes('Chromecast')).length")) === 1);
  await photo(t, "choix-direct");
  await clic(t, cc);
  v("frembed part en direct, meme langue", await t.attends("__tv.charges.length&&__tv.charges.at(-1).server==='animesama-ansembed-vo'", 8000), await t.lis("__tv.charges"));
  v("et c'est dit", await t.attends("document.body.textContent.includes('Envoyé avec Ansembed : meilleure image')", 3000));
  await clic(t, bouton("Agrandir", MINI));
  await ouvreLecteurs(t);
  v("anizone absent de la telecommande", await t.lis(`!${lecteur("Anizone")}&&!!${lecteur("Frembed")}`));
};
sanshls.options = { w: 1366, h: 768, pc: true };

const lecteurs = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__refuses=['voiranime-vidmoly-vo']" });
  await ouvre(t, v);
  v("anizone est sur le site", await t.attends(PUCE_ANIZONE, 8000), "Chrome 142 ou plus (CHROME_PATH)");
  await lance(t, v);
  await clic(t, bouton("Agrandir", MINI));
  await ouvreLecteurs(t);
  await dors(300); await photo(t, "pc-lecteurs");
  v("les 8 lecteurs, rien de grise", await t.lis(`(()=>{const b=[...document.querySelectorAll('${LECTEURS}')];return b.length===8&&!b.some(x=>x.disabled)})()`), await t.lis(`[...document.querySelectorAll('${LECTEURS}')].map(b=>b.textContent)`));
  await t.lis(`(()=>{window.__plein=0;window.__vide=0;const f=()=>{const c=[...document.querySelectorAll('.as-tele-pc .as-capsules>span')];const d=c.at(-1)?.firstChild;if(d&&parseFloat(d.style.width)>50)window.__plein++;if(c.length<5)window.__vide++;requestAnimationFrame(f)};f();window.__place=1;return 0})()`);
  await clic(t, lecteur("Ansembed"));
  v("un autre lecteur, choisi", await t.attends("__tv.charges.at(-1).server==='animesama-ansembed-vo'", 5000));
  await dors(800);
  v("la barre ne se remplit ni ne se vide", await t.lis("!window.__plein&&!window.__vide"), await t.lis("[__plein,__vide]"));
  const lue = await t.lis("document.querySelector('.as-tele-pc [role=slider]').getAttribute('aria-valuetext')");
  v("video pas encore placee : la barre garde l'heure", /^3:/.test(lue), lue);
  await t.lis("(window.__place=0,0)");
  v("a la meme seconde", Math.abs((await t.lis("__tv.charges.at(-1).t")) - 200) < 15, await t.lis("__tv.charges.at(-1)"));
  await t.attends(`[...document.querySelectorAll('.as-tele-pc button')].some(b=>/^Ansembed · /.test(b.textContent))`, 3000);
  await dors(400);
  await ouvreLecteurs(t);
  await clic(t, lecteur("Vidmoly"));
  v("il echoue : retour au precedent", await t.attends("__tv.charges.at(-1).server==='animesama-ansembed-vo'&&__tv.charges.at(-2).server==='voiranime-vidmoly-vo'", 6000), await t.lis("__tv.charges.map(c=>c.server)"));
  v("et c'est dit", await t.attends("document.body.textContent.includes('retour à Ansembed')", 3000));
  await clic(t, bouton("Épisode suivant", "document.querySelector('.as-tele-pc')"));
  v("le choix suit a l'episode suivant", await t.attends("__tv.charges.at(-1).ep===3&&__tv.charges.at(-1).server==='animesama-ansembed-vo'", 6000));
  await dors(400);
  await ouvreLecteurs(t);
  // Vers frembed : Chrome montre sa liste. La refermer ne coupe rien ; un echec non plus.
  await t.lis(`(window.PresentationRequest=class{start(){return Promise.reject(new DOMException("",window.__casse?"OperationError":"NotAllowedError"))}},0)`);
  const n = await t.lis("__tv.charges.length");
  await clic(t, lecteur("Frembed"));
  await dors(500);
  await t.lis("(window.__casse=1,0)");
  await ouvreLecteurs(t);
  await clic(t, lecteur("Frembed"));
  v("l'ordinateur echoue : c'est dit", await t.attends("document.body.textContent.includes(\"n'a pas marché\")", 3000));
  v("et la tele continue", await t.lis(`__tv.S.on&&__tv.S.play&&__tv.charges.length===${n}`));
  await ouvreLecteurs(t);
  await clic(t, lecteur("Ansembed", 1));
  v("une VF", await t.attends("/vf$|ansembed$/.test(__tv.charges.at(-1).server)&&!/-vo$/.test(__tv.charges.at(-1).server)", 6000), await t.lis("__tv.charges.at(-1).server"));
  await dors(500);
  await ouvreLecteurs(t);
  v("megaplay est propose depuis une VF", await t.lis(`!!${lecteur("Megaplay")}`), await t.lis(`[...document.querySelectorAll('${LECTEURS}')].map(b=>b.textContent)`));
};
lecteurs.options = { w: 1366, h: 768, pc: true };

/* La position suit la tele, pas la video en pause de la page (Luc, 26/12/2026). */
const position = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__pas=2.4" });
  await ouvre(t, v);
  await lance(t, v);
  const lis = () => t.lis(`JSON.parse(localStorage.getItem("aniscroll:progress")||"{}")["154587:2"]?.time||0`);
  await dors(33000); // plus d'une minute regardee, a 2,4 fois la vitesse
  const ici = await t.lis("__tv.S.t");
  v("la tele enregistre sa position", ici - (await lis()) < 10 && ici > 265, { ici, garde: await lis() });
  await t.lis(`(next.router.push("/en/discover"),0)`);
  await t.attends("location.pathname.includes('discover')", 15000);
  await dors(300);
  v("quitter la page ne remet pas l'ancienne", (await lis()) >= ici - 10, { ici, garde: await lis() });
};
position.options = { w: 1366, h: 768, pc: true };

const doigt = async (t, v) => {
  await ouvre(t, v);
  await lance(t, v);
  v("barre reduite", await t.attends(MINI, 8000));
  await dors(700); await photo(t, "tel-reduite");
  const r = await t.lis(`(()=>{const a=${MINI}.getBoundingClientRect(),o=document.querySelector('.as-tabbar')?.getBoundingClientRect();return {b:a.bottom,o:o?.top,g:a.left,d:innerWidth-a.right}})()`);
  v("pause et suivant, 44 px au moins", (await t.lis(`[...${MINI}.querySelectorAll('.as-tele-mini-commandes button')].map(b=>Math.min(b.offsetWidth,b.offsetHeight))`)).filter((x) => x >= 44).length === 2);
  v("une seule ligne", (await t.lis(`${MINI}.offsetHeight`)) < 80);
  v("au-dessus des onglets, dans l'ecran", r.b <= r.o && r.g >= 0 && r.d >= 0, r);
  const m = await t.ou(".as-tele-mini");
  await t.glisse(m.x - 40, m.y, m.x - 40, m.y - 120, 180);
  v("tirer vers le haut agrandit", await t.attends("document.querySelector('.as-sheet .as-tele-cadre')", 3000));
  v("la video en direct joue", await t.attends(`${DIRECT}?.readyState>=2`, 10000));
  await t.attends("document.querySelectorAll('.as-tele-liste [data-eplist] a').length>5", 15000);
  await dors(900); await photo(t, "tel-etendue");
  const d = await t.lis(`(()=>{const p=document.querySelector('.as-sheet-body.as-tele'),l=p.querySelector('[data-eplist]');return {v:p.scrollHeight-p.clientHeight,h:p.scrollWidth-p.clientWidth,liste:l.clientHeight,defile:l.scrollHeight>l.clientHeight}})()`);
  v("rien ne depasse en largeur", d.h <= 1, d);
  v("la liste a une vraie hauteur et defile", d.liste >= 250 && d.defile, d);
  await t.lis("(document.querySelector('.as-tele-liste').scrollIntoView({block:'end'}),0)"); await dors(300); await photo(t, "tel-liste-" + t.h);
  await t.lis("(document.querySelector('.as-sheet-body.as-tele').scrollTo(0,0),0)"); await dors(200);
  await t.touche(bouton("Sous-titres", "document.querySelector('.as-tele')"));
  v("panneau des sous-titres", await t.attends("document.querySelector('.as-sheet .as-sheet input[type=range][max=\"200\"],.as-sheet input[type=range][max=\"200\"]')", 3000));
  await dors(700); await photo(t, "tel-soustitres");
  await t.retour(); await dors(700);
  await t.touche(`([...document.querySelectorAll('.as-tele button')].find(b=>/ · /.test(b.textContent)&&b.hasAttribute('aria-pressed')))`);
  v("panneau des lecteurs", await t.attends(`document.querySelectorAll('.as-sheet ${LECTEURS}').length>3`, 4000));
  v("rien que la tele ne lise pas", await t.lis(`!${lecteur("Anizone")}&&!${lecteur("Frembed")}`));
  await dors(600); await photo(t, "tel-lecteurs");
  await t.retour(); await dors(700);
  v("retour ne ferme que lui", await t.lis("!document.querySelector('.as-sheet input[type=range][max=\"200\"]')&&!!document.querySelector('.as-sheet .as-tele-cadre')"));
  const p = await t.ou(".as-sheet-handle");
  await t.glisse(p.x, p.y, p.x, p.y + 480, 220);
  const a = Date.now();
  v("tirer vers le bas reduit", await t.attends(`${MINI}&&!${DIRECT}`, 6000));
  if (Date.now() - a > 1500) console.log(`    en ${Date.now() - a} ms`);
};
doigt.options = { w: 390, h: 844, encoche: 59 };
const petit = async (t, v) => doigt(t, v);
petit.options = { w: 375, h: 667 };

/* Le site et la vraie page tele, relies par le code. Demande un site construit avec
   NEXT_PUBLIC_TELE_BASE=http://localhost:8799 et `wrangler dev --port 8799` (worker-tele). */
const code = async (t, v) => {
  const tele = await telephone({ w: 1280, h: 720, pc: true });
  try {
    await tele.cdp("Page.navigate", { url: process.env.TELE });
    await tele.attends("/^[A-Z2-9]{3} [A-Z2-9]{3}$/.test(document.getElementById('code').textContent)", 10000);
    const c = (await tele.lis("document.getElementById('code').textContent")).replace(" ", "");
    await ouvre(t, v);
    await t.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
    v("la fenetre de choix", await t.attends("document.querySelector('[role=dialog] form input')", 6000));
    const ecris = async (x) => { await t.lis("(document.querySelector('[role=dialog] form input').focus(),document.querySelector('[role=dialog] form input').select(),0)"); await t.cdp("Input.insertText", { text: x }); await clic(t, "document.querySelector('[role=dialog] form button[type=submit]')"); };
    await ecris("ZZZZZZ");
    v("un mauvais code est explique", await t.attends("document.querySelector('[role=dialog] [role=alert]')", 5000));
    await ecris(c.toLowerCase());
    v("la tele joue l'episode", await tele.attends("document.getElementById('v').currentTime>199&&!document.getElementById('v').paused", 12000));
    v("ses sous-titres aussi", await tele.attends("document.querySelector('#st span')?.textContent==='Bonjour'", 4000));
    v("la telecommande est la", await t.attends(MINI, 5000));
    await clic(t, bouton("Pause", MINI));
    v("pause depuis le site", await tele.attends("document.getElementById('v').paused", 3000));
    await clic(t, bouton("Lecture", MINI));
    v("lecture depuis le site", await tele.attends("!document.getElementById('v').paused", 3000));
    await clic(t, bouton("Agrandir", MINI));
    await dors(5000);
    const e = Math.abs((await t.lis(`${DIRECT}.currentTime`)) - (await tele.lis("document.getElementById('v').currentTime")));
    v("ecart avec la vraie page tele sous 1 s", e < 1, e);
    await t.cdp("Page.reload"); await t.attends("document.readyState==='complete'", 30000);
    v("rechargee, elle se relie seule", await t.attends(`${MINI}?.textContent.includes("pisode 2")`, 12000));
    v("sans couper la tele", !(await tele.lis("document.getElementById('v').paused")));
    await clic(t, bouton("Épisode suivant", MINI));
    v("suivant", await tele.attends("document.getElementById('sous').textContent.includes('pisode 3')&&!document.getElementById('v').paused", 10000));
    await clic(t, bouton("Agrandir", MINI));
    await clic(t, bouton("Arrêter"));
    v("arreter rend un code neuf a la tele", await tele.attends(`document.body.className==='attente'&&document.getElementById('code').textContent.replace(' ','')!=='${c}'`, 6000));
  } finally { if (process.env.DEBUG) console.log(await tele.lis("document.getElementById('st').outerHTML"), await t.lis("localStorage.getItem('aniscroll.tele.code')"), tele.erreurs); await tele.ferme(); }
};
code.options = { w: 1366, h: 768, pc: true };

/* « Par cet ordinateur » : une fausse liste d'appareils, mais la vraie page tele et le vrai relais. */
const ordi = async (t, v) => {
  const tele = await telephone({ w: 1280, h: 720, pc: true });
  try {
    await tele.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const c={state:"connected",send:m=>{window.__recu=m}};Object.defineProperty(navigator,"presentation",{value:{receiver:{connectionList:Promise.resolve({connections:[c]})}},configurable:true})})()` });
    await tele.cdp("Page.navigate", { url: process.env.TELE + "/?presente=1" });
    v("la page tele donne son code au site", await tele.attends("window.__recu&&/^[A-Z2-9]{6}$/.test(JSON.parse(__recu).code)", 10000));
    const recu = await tele.lis("__recu");
    await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.PresentationRequest=class{constructor(u){window.__urls=u}start(){const l=new EventTarget();l.state="connected";l.terminate=()=>{window.__termine=true};setTimeout(()=>l.dispatchEvent(new MessageEvent("message",{data:${JSON.stringify(recu)}})),300);window.__lien=l;return Promise.resolve(l)}}` });
    const direct = !process.env.ORDI_SEUL;
    if (!direct) await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__dispo=['frembed-vo','anizone-vo']" });
    await ouvre(t, v, direct ? "animesama-ansembed-vo" : "frembed-vo");
    await lance(t, v, direct);
    if (direct) {
      v("ansembed part en direct", await t.lis("!window.__urls&&__tv.charges.at(-1).server==='animesama-ansembed-vo'"));
      await clic(t, bouton("Agrandir", MINI));
      await ouvreLecteurs(t);
      await clic(t, lecteur("Frembed"));
    }
    v("il ouvre notre page", await t.attends("window.__urls?.[0].endsWith('/?presente=1')", 3000));
    v("elle dessine la barre du site", await tele.attends("document.querySelectorAll('#rail span').length>=4", 8000), await tele.lis("document.querySelectorAll('#rail span').length"));
    v("la page tele joue frembed", await tele.attends("document.getElementById('v').currentTime>199&&document.getElementById('v').src.includes('frembed-vo')", 12000), await tele.lis("document.getElementById('v').src"));
    if (direct) v("la diffusion directe s'arrete, la telecommande reste", await t.attends("!__tv.S.on&&!!document.querySelector('.as-tele-pc')", 3000));
    else await clic(t, bouton("Agrandir", MINI));
    await dors(500);
    await ouvreLecteurs(t);
    v("l'ordinateur est annonce", await t.lis("document.querySelector('.as-tele-pc').textContent.includes(\"L'image passe par cet ordinateur\")"));
    v("la mesure s'affiche", await t.attends("/% d'images perdues ici/.test(document.querySelector('.as-tele-pc').textContent)", 14000));
    v("aucune deuxieme video ici", await t.lis(`!${DIRECT}`));
    await photo(t, "ordi-lecteurs");
    await clic(t, lecteur("Anizone"));
    v("changer sans rouvrir la liste", await tele.attends("document.getElementById('v').src.includes('anizone')&&document.getElementById('v').currentTime>199", 8000), await tele.lis("document.getElementById('v').src"));
    if (!direct) {
      await clic(t, bouton("Arrêter"));
      v("arreter ferme la page tele", await t.attends("window.__termine", 3000));
      return;
    }
    // Vers un lecteur direct : Chrome redemande l'appareil. Refermer sa liste ne coupe rien.
    await t.lis("(window.__ferme=true,window.__demandes=0)");
    await dors(500); await ouvreLecteurs(t);
    await clic(t, lecteur("Vidmoly"));
    v("Chrome redemande l'appareil", await t.attends("window.__demandes===1", 3000));
    await dors(1500);
    v("liste refermee : l'ordinateur continue", (await t.lis("!window.__termine&&!!document.querySelector('.as-tele-pc')")) && (await tele.lis("document.getElementById('v').src.includes('anizone')&&!document.getElementById('v').paused")));
    const avant = await t.lis("(window.__ferme=false,__tv.charges.length)");
    await ouvreLecteurs(t);
    await clic(t, lecteur("Vidmoly"));
    v("retour en direct", await t.attends(`__tv.charges.length>${avant}&&__tv.charges.at(-1).server==='voiranime-vidmoly-vo'&&__tv.S.on`, 8000), await t.lis("__tv.charges"));
    v("a la meme seconde", Math.abs((await t.lis("__tv.charges.at(-1).t")) - 210) < 40, await t.lis("__tv.charges.at(-1)"));
    v("la page de l'ordinateur se ferme", await t.attends("window.__termine", 3000));
    await dors(6000);
    v("la telecommande reste, sans mention de l'ordinateur", await t.lis("!!document.querySelector('.as-tele-pc')&&!document.querySelector('.as-tele-pc').textContent.includes(\"L'image passe par\")&&__tv.S.play"));
  } finally { await tele.ferme(); }
};
ordi.options = { w: 1366, h: 768, pc: true };

/* La telecommande attend que la tele ait dit qu'elle lit. */
const JOINT = "[...document.querySelectorAll('[role=status]')].some(p=>p.textContent==='Connexion à la télé…')";
const preuve = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__muette=true;window.__vue=0;setInterval(()=>{if(document.querySelector('.as-tele-mini,.as-tele-pc'))window.__vue++},50)" });
  await ouvre(t, v);
  await t.lis(`(${V}.play().catch(()=>{}),0)`);
  await lance(t, v);
  v("le lecteur dit « Connexion »", await t.attends(JOINT, 3000));
  await dors(1500); await photo(t, "connexion");
  v("pas de telecommande avant la preuve", (await t.lis("window.__vue")) === 0);
  v("la video d'ici attend", await t.lis(`${V}.paused`));
  await clic(t, bouton("Annuler"));
  v("Annuler coupe la liaison", await t.attends("!__tv.S.on", 3000));
  v("et la video reprend ici", await t.attends(`!${JOINT}&&!${V}.paused&&${V}.currentTime>195`, 4000), await t.lis(`[${V}.paused,${V}.currentTime]`));
  v("toujours pas vue", (await t.lis("window.__vue")) === 0);
  await lance(t, v);
  await t.attends(JOINT, 3000);
  await t.lis("(window.__muette=false,0)");
  v("elle lit : la telecommande arrive", await t.attends(MINI, 4000));
  v("et la page dit « Lecture sur »", await t.attends("document.body.textContent.includes('Lecture sur Télé du salon')", 2000));
  await clic(t, bouton("Agrandir", MINI));
  await t.lis("(window.__trou=0,new MutationObserver(()=>{if(!document.querySelector('.as-tele-pc'))window.__trou++}).observe(document.body,{childList:true,subtree:true}),0)");
  await clic(t, bouton("Épisode suivant", "document.querySelector('.as-tele-pc')"));
  await t.attends("__tv.charges.at(-1).ep===3", 6000); await dors(600);
  v("elle reste au changement d'episode", (await t.lis("window.__trou")) === 0);
  await clic(t, bouton("Arrêter"));
  await t.attends("!__tv.S.on", 3000);
};
preuve.options = { w: 1366, h: 768, pc: true };
const refus = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__refuseTout=true;window.__vue=0;setInterval(()=>{if(document.querySelector('.as-tele-mini,.as-tele-pc'))window.__vue++},50)" });
  await ouvre(t, v);
  await t.lis(`(${V}.play().catch(()=>{}),0)`);
  await lance(t, v, false);
  v("la tele refuse tout : c'est dit", await t.attends("document.body.textContent.includes('Aucun lecteur ne marche')", 12000));
  v("liaison coupee, video rendue", await t.attends(`!__tv.S.on&&!${V}.paused`, 4000));
  v("telecommande jamais vue", (await t.lis("window.__vue")) === 0);
};
refus.options = { w: 1366, h: 768, pc: true };
/* 2 fois 25 s sans reponse : le vrai delai. */
const silence = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__muette=true" });
  await ouvre(t, v);
  await lance(t, v);
  v("tele muette : dit apres deux essais", await t.attends("document.body.textContent.includes('La télé ne répond pas')", 60000), await t.lis("__tv.charges.map(c=>c.server)"));
  v("liaison coupee, rien d'affiche", await t.attends(`!__tv.S.on&&!${MINI}&&!${JOINT}`, 3000));
};
silence.options = { w: 1366, h: 768, pc: true };
/* La tele n'accuse meme pas reception : 12 s, puis un autre lecteur. */
const sourde = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__sourde=true" });
  await ouvre(t, v);
  await t.lis("(window.__sources.length=0)");
  await t.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
  v("la source se cherche des l'ouverture", await t.attends("document.querySelector('[role=dialog]')&&window.__sources.length===1&&!__tv.S.on", 5000), await t.lis("window.__sources"));
  await clic(t, "[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Chromecast'))");
  await t.attends("__tv.charges.length===1", 4000);
  v("et n'est pas redemandee", (await t.lis("window.__sources.length")) === 1, await t.lis("window.__sources"));
  const debut = Date.now();
  v("sans reponse : un autre lecteur", await t.attends("__tv.charges.length===2&&__tv.charges[1].server!==__tv.charges[0].server", 16000));
  v("en 12 s environ", Math.abs(Date.now() - debut - 12000) < 2500, Date.now() - debut);
  v("qui part", await t.attends(MINI, 5000));
  await clic(t, bouton("Agrandir", MINI));
  await ouvreLecteurs(t);
  v("les durees s'affichent", await t.attends("/essais : 2/.test(document.querySelector('[data-tele-chrono]')?.textContent)", 2000), await t.lis("document.querySelector('[data-tele-chrono]')?.textContent"));
};
sourde.options = { w: 1366, h: 768, pc: true };
/* iPhone : le lien vers l'app, pret avant l'appui. */
const iphone = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__sansCast=true;Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'})" });
  await ouvre(t, v, "frembed-vo");
  await t.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
  const cc = "[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Web Video Cast'))";
  v("une entree Chromecast", await t.attends(cc, 6000));
  await dors(700); await photo(t, "iphone-choix");
  await t.touche(`(${cc})`);
  const lien = "document.querySelector('[data-tele-iphone] a[href^=\"wvc-x-callback://open?\"]')";
  v("le lien est pret", await t.attends(lien, 5000));
  const p = await t.lis(`Object.fromEntries(new URL(${lien}.href).searchParams)`);
  v("video, titre, sous-titres", /animesama-ansembed-vo/.test(p.url) && p.title && /^data:text\/vtt/.test(p.subtitle), p);
  await dors(500); await photo(t, "iphone-lien");
};
iphone.options = { w: 390, h: 844, encoche: 59 };
/* La vraie page tele perd le Wi-Fi, revient, puis s'eteint. */
const eteinte = async (t, v) => {
  const tele = await telephone({ w: 1280, h: 720, pc: true });
  try {
    await tele.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "(()=>{const W=WebSocket;window.WebSocket=function(u){return window.__ws=new W(window.__coupe?'ws://localhost:1':u)}})()" });
    await tele.cdp("Page.navigate", { url: process.env.TELE });
    await tele.attends("/^[A-Z2-9]{3} [A-Z2-9]{3}$/.test(document.getElementById('code').textContent)", 10000);
    const c = (await tele.lis("document.getElementById('code').textContent")).replace(" ", "");
    await ouvre(t, v);
    await t.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
    await t.attends("document.querySelector('[role=dialog] form input')", 6000);
    await dors(500);
    await t.lis("(document.querySelector('[role=dialog] form input').focus(),0)"); await t.cdp("Input.insertText", { text: c });
    await clic(t, "document.querySelector('[role=dialog] form button[type=submit]')");
    v("reliee : telecommande", await t.attends(MINI, 12000));
    await tele.lis("(window.__coupe=true,window.__ws.close(),0)");
    await dors(3000);
    v("3 s sans tele : elle reste", await t.lis(`!!${MINI}`));
    v("puis elle s'en va", await t.attends(`!${MINI}`, 4000));
    await tele.lis("(window.__coupe=false,0)");
    v("la tele revient : elle aussi", await t.attends(MINI, 18000));
    await tele.cdp("Page.navigate", { url: "about:blank" });
    await dors(500);
    await t.cdp("Page.reload"); await t.attends("document.readyState==='complete'", 30000);
    await dors(4000);
    v("tele eteinte, page rechargee : rien", await t.lis(`!${MINI}`));
    v("la liaison est oubliee", await t.attends(`!localStorage.getItem('aniscroll.tele.code')&&!${JOINT}`, 22000));
  } finally { await tele.ferme(); }
};
eteinte.options = { w: 1366, h: 768, pc: true };

const { jetonsDe } = await import("../../lib/tele/jeton.ts");
const jetons = (qui) => JSON.stringify(jetonsDe(qui, 0, process.env.TELE_SECRET));
const session = (x, qui) => x.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const f=window.fetch;window.__jetons=0;window.fetch=function(u){const s=String(u?.url||u);
    if(s.includes("/api/auth/session"))return Promise.resolve(new Response(sessionStorage.sorti?"{}":JSON.stringify({user:{uid:"${qui}",name:"Essai"},expires:"2099-01-01"}),{headers:{"content-type":"application/json"}}));
    if(s.includes("/api/v2/tele-jeton")){if(arguments[1]?.method==="POST"){(window.__alertes||=[]).push(JSON.parse(arguments[1].body));return Promise.resolve(new Response("{}"))}window.__jetons++;if(window.__faux&&window.__jetons===1)return Promise.resolve(new Response(${JSON.stringify(jetons(qui).replace(/\.(\d{13})\.[\w-]{43}/g, ".$1." + "A".repeat(43)))},{headers:{"content-type":"application/json"}}));return Promise.resolve(new Response(${JSON.stringify(jetons(qui))},{headers:{"content-type":"application/json"}}))}
    return f.apply(this,arguments)};try{localStorage.setItem("aniscroll:lang","fr")}catch{}})()` });
/* Un ordinateur a lance la tele ; un telephone et un autre ordinateur du meme compte la commandent.
   Demande un site construit avec NEXT_PUBLIC_CAST_APP_ID, et TELE_SECRET (le meme que le relais). */
const compte = async (t, v) => {
  const { FAUX: RECEPTEUR } = await import("../tele/faux-recepteur.mjs");
  const tele = await telephone({ w: 1280, h: 720, pc: true }), autre = await telephone({ w: 1280, h: 800, pc: true });
  const V2 = "document.getElementById('v')";
  try {
    await tele.cdp("Page.addScriptToEvaluateOnNewDocument", { source: RECEPTEUR });
    await tele.cdp("Page.navigate", { url: `${process.env.TELE}/?cast=1` });
    await tele.attends("window.__cc?.demarre&&window.__cc.msg", 10000);
    const media = { aniId: 154587, malId: 52991, episode: 2, server: "animesama-ansembed-vo", url: VIDEO, hls: false, audioLang: null, titre: "Frieren", sousTitre: "Épisode 2", image: null, pistes: [], incrustes: false };
    await tele.lis(`(__cc.pc=true,__cc.msg({data:{type:"compte",jeton:${JSON.stringify(jetonsDe("u1", 0, process.env.TELE_SECRET).tele)},nom:"Salle TV"}}),__cc.pm.load({currentTime:100,media:{contentUrl:"${VIDEO}",customData:{media:${JSON.stringify(media)},piste:-1}}}),0)`);
    v("la tele joue", await tele.attends(`${V2}.currentTime>100.5`, 8000));
    await Promise.all([session(t, "u1"), session(autre, "u2")]);
    await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX });
    await Promise.all([t.cdp("Page.navigate", { url: `${BASE}/fr` }), autre.cdp("Page.navigate", { url: `${BASE}/fr` })]);
    v("le telephone voit la tele, sans code", await t.attends(`${MINI}?.textContent.includes("Frieren")`, 20000), await t.lis("document.body.innerText.slice(0,200)"));
    v("un autre compte ne voit rien", !(await autre.lis(MINI + "&&1")) && (await autre.lis("window.__jetons")) === 1);
    v("l'ordinateur garde la main", await tele.lis("!__cc.envoyes.some(m=>m.type==='pilote'&&!m.toi)"));
    await clic(t, bouton("Pause", MINI));
    v("pause depuis le telephone", await tele.attends(`${V2}.paused`, 3000));
    v("l'ordinateur passe la main", await tele.attends("__cc.envoyes.filter(m=>m.type==='pilote').at(-1)?.toi===false", 1000));
    await clic(t, bouton("Lecture", MINI));
    v("lecture", await tele.attends(`!${V2}.paused`, 3000));
    await clic(t, bouton("Agrandir", MINI));
    v("la telecommande complete, au nom de la tele", await t.attends("document.body.innerText.includes('Salle TV')&&document.querySelector('.as-tele-cadre')", 5000));
    await dors(600); await photo(t, "compte-tel");
    const ou = await tele.lis(`${V2}.currentTime`);
    await clic(t, bouton("Avancer de 5 s"));
    v("avancer", await tele.attends(`${V2}.currentTime>${ou + 4}`, 3000), await tele.lis(`${V2}.currentTime`));
    await clic(t, bouton("Épisode suivant", "document.querySelector('.as-tele')"));
    v("episode suivant, charge par la tele", await tele.attends("__cc.charges.length===2&&__cc.charges[1].media.customData.media.episode===3", 10000), await tele.lis("__cc.charges.map(q=>q.media.customData.media.episode)"));
    v("l'ordinateur l'apprend", await tele.lis("__cc.envoyes.filter(m=>m.type==='episode').at(-1).media.episode===3"));
    v("le telephone suit", await t.attends("document.querySelector('.as-tele-cadre')&&document.body.innerText.includes('pisode 3')&&!document.querySelector('.as-tele-cadre [role=status]')", 8000));
    await tele.lis("(__cc.pc=false,__cc.ev.PARTI(),0)");
    await t.cdp("Page.reload"); await t.attends("document.readyState==='complete'", 30000);
    v("ordinateur ferme : la tele obeit encore", await t.attends(`${MINI}?.textContent.includes("pisode 3")`, 15000));
    v("sans redemander de jeton", (await t.lis("window.__jetons")) === 0);
    await t.lis("(sessionStorage.sorti=1,0)"); await t.cdp("Page.reload"); await t.attends("document.readyState==='complete'", 30000); await dors(4000);
    v("deconnecte du compte : plus rien", !(await t.lis(MINI + "&&1")) && !(await t.lis("localStorage.getItem('aniscroll.tele.compte2')")));
    await t.lis("(sessionStorage.removeItem('sorti'),0)"); await t.cdp("Page.reload");
    await t.attends(`${MINI}?.textContent.includes("pisode 3")`, 15000);
    await clic(t, bouton("Agrandir", MINI));
    await clic(t, bouton("Arrêter"));
    v("arreter arrete la tele", await tele.attends("__cc.arrete", 3000));
    v("et la telecommande s'en va", await t.attends(`!${MINI}&&!document.querySelector('.as-tele-cadre')`, 4000));
  } finally {
    await Promise.all([tele.ferme(), autre.ferme()]);
  }
};
compte.options = { w: 390, h: 844, encoche: 59 };

/* La meme chose avec une tele jointe par CODE (Luc, 27/12/2026). Le telephone est deja ouvert, et attend. */
const compteCode = async (t, v) => {
  const tele = await telephone({ w: 1280, h: 720, pc: true }), pc = await telephone({ w: 1366, h: 768, pc: true });
  const V2 = "document.getElementById('v')";
  try {
    await Promise.all([session(t, "u3"), session(pc, "u3"), t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX })]);
    await tele.cdp("Page.navigate", { url: process.env.TELE });
    await tele.attends("/^[A-Z2-9]{3} [A-Z2-9]{3}$/.test(document.getElementById('code').textContent)", 10000);
    const c = (await tele.lis("document.getElementById('code').textContent")).replace(" ", "");
    await t.cdp("Page.navigate", { url: `${BASE}/fr` });
    await ouvre(pc, v);
    await pc.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
    await pc.attends("document.querySelector('[role=dialog] form input')", 6000);
    await pc.lis("(document.querySelector('[role=dialog] form input').focus(),0)");
    await pc.cdp("Input.insertText", { text: c });
    await clic(pc, "document.querySelector('[role=dialog] form button[type=submit]')");
    v("la tele joue", await tele.attends(`${V2}.currentTime>199&&!${V2}.paused`, 12000));
    v("le telephone, deja ouvert, la recoit seul", await t.attends(`${MINI}?.textContent.includes("pisode 2")`, 8000), await t.lis("document.body.innerText.slice(0,200)"));
    await photo(t, "compte-code-tel");
    await clic(t, bouton("Pause", MINI));
    const al = await pc.lis("window.__alertes");
    v("les autres appareils sont prevenus, une fois", al?.length === 1 && al[0].episode === 2 && !!al[0].titre, al);
    v("pause depuis le telephone", await tele.attends(`${V2}.paused`, 3000));
    v("vue sur l'ordinateur", await pc.attends(bouton("Lecture", MINI), 3000));
    await clic(t, bouton("Lecture", MINI));
    await tele.attends(`!${V2}.paused`, 3000);
    await clic(t, bouton("Agrandir", MINI));
    await clic(t, bouton("Épisode suivant", "document.querySelector('.as-tele')"));
    v("episode suivant depuis le telephone", await tele.attends(`document.getElementById('sous').textContent.includes('pisode 3')&&!${V2}.paused`, 10000));
    v("l'ordinateur suit", await pc.attends(`${MINI}?.textContent.includes("pisode 3")`, 4000));
    await dors(1500);
    v("pas d'alerte a l'episode suivant, ni du telephone", (await pc.lis("window.__alertes.length")) === 1 && !(await t.lis("window.__alertes")));
    v("une seule fois", (await tele.lis("document.getElementById('sous').textContent")).includes("pisode 3"));
    await pc.cdp("Page.reload"); await pc.attends("document.readyState==='complete'", 30000);
    v("ordinateur recharge : le bon episode", await pc.attends(`${MINI}?.textContent.includes("pisode 3")`, 12000));
    await pc.cdp("Page.navigate", { url: "about:blank" }); await dors(800);
    await t.lis(`(${bouton("Pause", "document.querySelector('.as-tele')")}?.click(),0)`);
    v("ordinateur parti : la tele obeit encore", await tele.attends(`${V2}.paused`, 3000));
    await clic(t, bouton("Arrêter"));
    v("arreter rend un code neuf", await tele.attends(`getComputedStyle(document.getElementById('mode-code')).display!=='none'&&!document.getElementById('code').textContent.replace(' ','').includes('${c}')`, 6000));
    v("et la telecommande s'en va", await t.attends(`!${MINI}&&!document.querySelector('.as-tele-cadre')`, 4000));
  } finally {
    await Promise.all([tele.ferme(), pc.ferme()]);
  }
};
/* La page tele dans un onglet cache, jamais clique (Luc, 27/12/2026) : Chrome ne charge pas la video. */
const cachee = async (t, v) => {
  const tele = await telephone({ w: 1280, h: 720, pc: true, args: ["--autoplay-policy=document-user-activation-required"] });
  const V2 = "document.getElementById('v')", dit = (x) => t.attends(`document.body.innerText.includes(${JSON.stringify(x)})`, 9000);
  try {
    await session(t, "u8");
    await tele.cdp("Page.navigate", { url: process.env.TELE });
    await tele.attends("document.getElementById('code').textContent.length===7", 10000);
    const c = (await tele.lis("document.getElementById('code').textContent")).replace(" ", "");
    const page = (await tele.cdp("Target.getTargetInfo")).result.targetInfo.targetId;
    await tele.cdp("Target.createTarget", { url: "about:blank" });
    v("l'onglet de la tele est cache", await tele.attends("document.hidden", 3000));
    await t.va(`${BASE}/fr`);
    const w = new WebSocket(`${process.env.TELE.replace("http", "ws")}/ws?role=manette&code=${c}`, { headers: { origin: BASE } }), recus = [];
    w.onmessage = (e) => recus.push(JSON.parse(e.data).type);
    await new Promise((ok) => (w.onopen = ok));
    w.send(JSON.stringify({ type: "compte", jeton: jetonsDe("u8", 0, process.env.TELE_SECRET).tele, nom: "Salon" }));
    await dors(1500);
    await t.va(`${BASE}/fr?x=1#n=tele%3A1`);
    v("tele allumee sans episode : on le dit", await dit("La télé est allumée, mais aucun épisode"));
    const media = { aniId: 154587, malId: 52991, episode: 2, server: "animesama-ansembed-vo", url: VIDEO.replace("/v.", "/son."), hls: false, audioLang: null, titre: "Frieren", sousTitre: "Épisode 2", image: null, pistes: [], incrustes: false };
    w.send(JSON.stringify({ type: "charge", media, temps: 50, piste: -1, reglages: {} }));
    v("la barre arrive, video pas partie", await t.attends(MINI, 3000) && !(await tele.lis(`${V2}.currentTime>0&&!${V2}.paused`)));
    v("les deux telecommandes savent quoi faire", (await dit("cliquez une fois dessus")) && recus.includes("bloque"), recus);
    await photo(t, "cachee-tel");
    await t.va(`${BASE}/fr?x=2#n=tele%3A2`);
    v("alerte touchee : la grande telecommande", await t.attends("document.querySelector('.as-sheet .as-tele-cadre')", 10000));
    await clic(t, bouton("Lecture", "document.querySelector('.as-tele')")); await dors(800);
    await tele.cdp("Target.activateTarget", { targetId: page });
    v("l'onglet revient : la video part, au bon endroit", await tele.attends(`!document.hidden&&${V2}.currentTime>50.5&&!${V2}.paused`, 10000), await tele.lis(`[document.hidden,${V2}.currentTime,${V2}.paused]`));
    await clic(t, bouton("Pause", "document.querySelector('.as-tele')"));
    v("pause depuis le telephone", await tele.attends(`${V2}.paused`, 3000));
    await tele.lis("(document.dispatchEvent(new Event('visibilitychange')),0)"); await dors(800);
    v("une pause voulue reste une pause", await tele.lis(`${V2}.paused`));
    w.close();
  } finally {
    await tele.ferme();
  }
};
cachee.options = { w: 390, h: 844, encoche: 59 };
/* L'alerte touchee, le jeton refuse, la mise a jour. Une tele a code, reliee par le jeton du compte. */
const alerte = async (t, v) => {
  const tele = await telephone({ w: 1280, h: 720, pc: true });
  const ligne = (x) => t.attends(`document.querySelector('[data-tele-ligne=${x}]')`, 6000);
  try {
    await session(t, "u7");
    await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__faux=!localStorage.deja;localStorage.deja=1" });
    await t.va(`${BASE}/fr#n=tele%3A1`);
    v("jeton refuse : un neuf est demande, une fois", (await t.attends("window.__jetons===2", 8000)) && (await dors(1500), await t.lis("window.__jetons")) === 2, await t.lis("window.__jetons"));
    v("alerte touchee, plus de tele : on le dit", await t.attends("document.body.innerText.includes('Aucune télé ne joue')", 11000));
    const { jetonsDe } = await import("../../lib/tele/jeton.ts");
    await tele.cdp("Page.navigate", { url: process.env.TELE });
    await tele.attends("document.getElementById('code').textContent.length===7", 10000);
    const media = { aniId: 154587, malId: 52991, episode: 2, server: "animesama-ansembed-vo", url: VIDEO, hls: false, audioLang: null, titre: "Frieren", sousTitre: "Épisode 2", image: null, pistes: [], incrustes: false };
    const c = (await tele.lis("document.getElementById('code').textContent")).replace(" ", "");
    const w = new WebSocket(`${process.env.TELE.replace("http", "ws")}/ws?role=manette&code=${c}`, { headers: { origin: BASE } });
    await new Promise((ok) => (w.onopen = ok));
    w.send(JSON.stringify({ type: "compte", jeton: jetonsDe("u7", 0, process.env.TELE_SECRET).tele, nom: "Salon" }));
    w.send(JSON.stringify({ type: "charge", media, temps: 5, piste: -1, reglages: {} }));
    v("la barre arrive", await t.attends(MINI, 8000));
    // Une page ouverte avant la fin de l'installation n'a rien a remplacer.
    await t.attends("navigator.serviceWorker.controller", 30000);
    await t.va(`${BASE}/fr?x=1#n=tele%3A2`);
    v("alerte touchee : la telecommande en grand", await t.attends("document.querySelector('.as-sheet .as-tele-cadre')", 10000));
    w.close();
    // La page se recharge apres une mise a jour : au retour, jamais sous les yeux ni avec une tele.
    await t.lis("(window.__la=1,Object.defineProperty(document,'hidden',{configurable:true,get:()=>!!window.__h}),0)");
    const dormir = (ms) => t.lis(`(()=>{const d=Date.now;window.__h=1;document.dispatchEvent(new Event("visibilitychange"));Date.now=()=>d()+${ms};window.__h=0;document.dispatchEvent(new Event("visibilitychange"));return 0})()`);
    const neuf = () => t.lis("(navigator.serviceWorker.dispatchEvent(new Event('controllerchange')),0)");
    await neuf(); await dormir(120000); await dors(1200);
    v("une tele en cours : pas de rechargement", await t.lis("window.__la===1"));
    await clic(t, bouton("Arrêter"));
    await t.attends("!document.querySelector('.as-tele-cadre')&&!document.querySelector('[role=dialog]')", 5000);
    await dormir(30000); await dors(1200);
    v("un aller-retour rapide : non plus", await t.lis("window.__la===1"));
    await dormir(120000);
    v("retour apres une mise a jour : la page est neuve", await t.attends("window.__la!==1&&document.readyState==='complete'", 15000), await t.lis("JSON.stringify({m:!!document.querySelector('.as-tele-mini'),d:[...document.querySelectorAll('[role=dialog]')].map(e=>e.outerHTML.slice(0,200)),a:document.activeElement?.outerHTML.slice(0,120),p:location.href,v:[...document.querySelectorAll('video,audio')].map(m=>[m.paused,m.muted]),h:document.hidden})"));
    await ouvreFenetre(t);
    v("la fenetre dit ou en est le compte", await ligne("attente"), await t.lis("document.querySelector('[data-tele-ligne]')?.outerHTML"));
  } finally {
    await tele.ferme();
  }
};
const ouvreFenetre = async (t) => {
  await t.va(`${BASE}/fr/anime/watch/154587/watch?id=megaplay-154587-2&num=2&server=megaplay`);
  await t.lis(`(window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",key:"d",bubbles:true})),0)`);
  if (!(await t.attends("document.querySelector('[role=dialog] form input')", 4000))) await clic(t, bouton("Diffuser"));
};
alerte.options = { w: 390, h: 844, encoche: 59 };
compteCode.options = { w: 390, h: 844, encoche: 59 };

const TOUT = { ...(process.env.TELE && { code, ordi, eteinte }), ...(process.env.TELE_SECRET && { compte, compteCode, alerte, cachee }), pc, position, preuve, refus, silence, sourde, iphone, lecteurs, sanshls, repli, son, apercu, doigt, petit };
const seul = process.env.SEUL?.split(",");
const ko = await scenarios(Object.fromEntries(Object.entries(TOUT).filter(([n]) => !seul || seul.includes(n))), { photos: PHOTOS });
serveur.close();
process.exit(ko ? 1 : 0);
