#!/usr/bin/env node
/**
 * SAUTS EN LECTURE NATIVE (anizone), sur une page vide : temps entre l'appui et
 * l'image, en ms, sans un appel au site. Joue le vrai `suisNatif` (lib/watch/nativeHls).
 *
 *   node tools/browser-check/natif-saut.mjs https://<cdn>/<uuid> [0_ja] [1080]
 *   AVANCE=0 : sans prechargement (comparer). DEBIT=5 : connexion bridee, en Mbit/s.
 *   Un episode deja mesure est au bord du CDN : comparer sur des passages voisins.
 */
import ts from "typescript"; import { readFileSync } from "node:fs";
import { spawn } from "node:child_process"; import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const dors=(ms)=>new Promise(r=>setTimeout(r,ms));
const [base,audio="0_ja",h="1080"]=process.argv.slice(2); const avance=process.env.AVANCE!=="0"; const PORT=9377;
const ch=spawn((process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome-stable"),["--headless=new",`--remote-debugging-port=${PORT}`,`--user-data-dir=${mkdtempSync(join(tmpdir(),"cdp-"))}`,"--no-first-run","--mute-audio","--autoplay-policy=no-user-gesture-required",...(process.env.NOGPU?["--disable-gpu"]:[])],{stdio:"ignore"});
try{
for(let i=0;i<60;i++){try{await fetch(`http://127.0.0.1:${PORT}/json/version`).then(async r=>console.log((await r.json()).Browser));break}catch{await dors(300)}}
const tab=await fetch(`http://127.0.0.1:${PORT}/json/new?https://example.com/`,{method:"PUT"}).then(r=>r.json());
const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const w=new Map();const rq=new Map();let log=[];
ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){w.get(d.id)?.(d.result);w.delete(d.id);return}const p=d.params;
 if(d.method==="Network.requestWillBeSent"&&/\.ts|\.key|m3u8/.test(p.request.url)){rq.set(p.requestId,{u:p.request.url.split("/").slice(-2).join("/"),t:Date.now(),p:p.type});}
 const q=rq.get(p?.requestId);if(!q)return; if(d.method==="Network.responseReceived")q.c=p.response.fromDiskCache?"disque":"reseau"; if(d.method==="Network.requestServedFromCache")q.c="memoire";
 if(d.method==="Network.loadingFinished"||d.method==="Network.loadingFailed"){q.fin=1;log.push({...q,f:Date.now(),e:d.method.slice(8)+(p.canceled?" ANNULE":"")});}};
const cdp=(method,params={})=>new Promise(r=>{w.set(++n,r);ws.send(JSON.stringify({id:n,method,params}))});
const ev=async e=>(await cdp("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true}))?.result?.value;
await cdp("Network.enable");await cdp("Runtime.enable");if(process.env.DEBIT)await cdp("Network.emulateNetworkConditions",{offline:false,latency:40,downloadThroughput:+process.env.DEBIT*1e6/8,uploadThroughput:1e6});await dors(5000);
const inf=`#EXT-X-STREAM-INF:BANDWIDTH=3476000,RESOLUTION=1920x1080,CODECS="avc1.640032,mp4a.40.2",AUDIO="a"`;
const M=`#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="J",DEFAULT=YES,AUTOSELECT=YES,LANGUAGE="ja",CHANNELS="2",URI="${base}/audio/${audio}/playlist.m3u8"\n${inf}\n${base}/video/${h}/playlist.m3u8\n`;
await ev(`(()=>{const v=window.v=document.createElement('video');v.muted=true;document.body.appendChild(v);v.width=1280;v.src=URL.createObjectURL(new Blob([${JSON.stringify(M)}],{type:'application/vnd.apple.mpegurl'}));v.play();
 window.saut=(d)=>new Promise(r=>{const a=v.currentTime,t=performance.now();let s;v.addEventListener('seeked',()=>{s=performance.now()-t;v.requestVideoFrameCallback(()=>r({de:+a.toFixed(1),vers:+(a+d).toFixed(1),seeked:Math.round(s),image:Math.round(performance.now()-t)}))},{once:true});setTimeout(()=>r({de:a,timeout:1,rs:v.readyState}),9000);v.currentTime=a+d;});})()`);

if(avance){// Le module du site, sans son import (videoGardee, inutile a suisNatif).
 const js="var N={};(function(exports,require){"+ts.transpileModule(readFileSync("lib/watch/nativeHls.ts","utf8"),{compilerOptions:{module:"commonjs",target:"es2020"}}).outputText+"})(N,()=>({}))";
 await ev(js+";window.stop=N.suisNatif({audios:[{uri:'"+base+"/audio/"+audio+"/playlist.m3u8'}],variants:[{inf:'',uri:'"+base+"/video/"+h+"/playlist.m3u8'}]});1");}
let simul=0;setInterval(()=>{simul=Math.max(simul,[...rq.values()].filter(x=>x.p==="Fetch"&&!x.fin).length)},50);
await dors(12000);console.log("ct",await ev("v.currentTime"));log=[];
for(const [nom,d,k,pause] of [["avant",5,8,350],["arriere",-5,8,350],["avant 10",10,4,350]]){const l=[];for(let i=0;i<k;i++){const r=await ev(`saut(${d})`);l.push(r.timeout?"9000+":r.image);await dors(pause);}console.log(nom,l.join(" "));await dors(6000);}
const c={};for(const x of log)if(/ts/.test(x.u)&&x.p!=="Fetch")c[x.c]=(c[x.c]||0)+1;console.log("requetes du lecteur",c,"| prechargements",log.filter(x=>x.p==="Fetch").length,"| ensemble au plus",simul);
}finally{ch.kill();process.exit(0)}
