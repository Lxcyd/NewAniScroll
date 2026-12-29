/**
 * La demande de source, tiree AVANT le bundle.
 *
 * Sur une arrivee franche, la page ne demandait la video qu'apres avoir
 * telecharge et execute ~360 Ko de JavaScript, hydrate React et lu les
 * preferences. Mesure a l'appui, le lecteur lui-meme ne pese qu'un cinquieme de
 * l'attente : le reste est ce chemin-la, et rien dedans n'est un travail dont
 * la requete ait besoin.
 *
 * Ce module exporte donc un script pose en clair dans le `<head>` du document
 * (cf. pages/_document.tsx). Il s'execute a l'analyse du HTML, avant tout
 * React, lit ce qu'il lui faut dans l'URL et dans `localStorage` — deux acces
 * synchrones — et lance le `fetch`. La promesse attend sur `window`, ou
 * `requestSource` vient la chercher au lieu d'en emettre une seconde.
 *
 * ── Ce qu'il ne fait pas ────────────────────────────────────────────────────
 * Il ne rejoue PAS toute la resolution du lecteur. Elle vit en TypeScript
 * (lib/prefs/animeServerPref, lib/prefs/lecteursPref, lib/prefs/langPref, et le
 * classement mesure de lib/watch/serverPerf) et la traduire ici en vanilla
 * serait une regle dupliquee qui derive au premier changement.
 *
 * Il ne traite que les cas SANS AMBIGUITE, ceux ou la page de lecture arrivera
 * forcement au meme lecteur que lui :
 *
 *   1. une exception memorisee pour cet anime          → ce lecteur
 *   2. un ordre de lecteurs choisi (lecteursPref)      → directement au 4
 *   3. le lecteur qui a REELLEMENT joue cette serie    → ce lecteur
 *   4. l'ordre deja calcule au chargement precedent    → son premier viable
 *   5. aucun ordre de langues actif                    → DEFAULT_SERVER_ID
 *
 * Et si la carte des lecteurs (window.__asDispo.sources) donne deja sa source,
 * il n'y a meme pas de requete (12/12/2026).
 *
 * Les points 3 et 4, ajoutes le 20/09/2026, sont ce qui debloque le cas
 * courant. Le script s'abstenait des qu'un ordre de langues etait regle — donc
 * presque toujours — et la requete attendait alors le bundle entier,
 * l'hydratation et deux tours d'effet.
 *
 *   3. `aniscroll:animeHost` : une OBSERVATION, pas une regle — « la derniere
 *      fois, c'est cet hote qui a rendu une image pour cette serie ». La page
 *      de lecture la consulte au meme rang (cf. `souvenir`).
 *   4. `aniscroll:earlyPick` : l'ordre que la vraie regle a produit au
 *      chargement precedent, ecrit PAR elle (cf. lib/watch/earlyPick.ts). Ce
 *      n'est pas une copie de la regle — qui deriverait — mais un cache de sa
 *      sortie, invalide des que l'ordre de langues change. Le seul filtre
 *      applique ici est celui qui depend de la SERIE : frembed, quand son
 *      catalogue est connu et ne la contient pas.
 *
 * Reste le tout premier chargement d'un appareil neuf avec ordre de langues :
 * rien n'a encore ete calcule, il s'abstient, et la page fait comme avant. Il
 * ne peut pas faire mieux sans deviner.
 *
 * Ce fichier lit donc des cles ecrites ailleurs. Leur FORME est un contrat :
 * animeHost `{aniId:{s,at,r?}}` (r : repli, cf. animeHostMemory), earlyPick `{order,lang,at}`, frembedCatalog
 * `{ids,at}`. Les changer sans toucher ici ferait retomber le script dans son
 * abstention silencieuse — pas de panne, juste la lenteur qui revient.
 */

/** Ou la promesse attend. Un seul objet, remplace a chaque chargement. */
import SERVERS, { DEFAULT_SERVER_ID } from "@/lib/servers";
import { LECTEURS, LECTEURS_KEY, SOURCES, estInterdit, getLecteurs, ordreChoisi } from "@/lib/prefs/lecteursPref";
import { ANIME_LANG_KEY } from "@/lib/prefs/animeLangPref";
import { FREMBED_CATALOG_KEY } from "./frembedCatalog";
import { FINIES_KEY, SEANCE_MS } from "./progress";

/** La langue de chaque lecteur : celle choisie sur la fiche ecarte ceux de l'autre. */
const LANGUES: Record<string, string> = Object.fromEntries((SERVERS as { id: string; lang: string }[]).map((s) => [s.id, s.lang]));

export const EARLY_SOURCE_KEY = "__asEarlySource";

export type EarlySource = { url: string; promise: Promise<Response> };

/**
 * FLUX NATIF (anizone, 11/12/2026) : des la reponse, playlists et premier
 * segment dans le cache HTTP, sans attendre le bundle ni le montage du lecteur
 * (~0,6 s gagnees a l'arrivee franche, mesure CDP). C'est la regle de
 * `prechargeNatif` (lib/watch/nativeHls.ts) recopiee en ES5 : piste son de la
 * langue du chip, sinon japonais, sinon la premiere ; plus haute variante si
 * la connexion suit (`natifHaut` : toujours, sauf economie de donnees, depuis le
 * 15/12/2026), sinon la plus basse >= 720p ; segment `00000.ts` seulement si la lecture part du debut
 * (cf. getResumeTime : reprise >= 5 s et pas dans les 30 dernieres). Si les
 * deux derivent, on precharge une piste que le lecteur ne prendra pas : de la
 * bande passante perdue, jamais une panne. Safari (audioTracks, WebKit seul : un
 * Chrome qui l'expose lit le blob:, cf. pistesNatives) : rien.
 * `r.clone()` lit une copie : la page relit la reponse d'origine.
 */
/**
 * LA PREMIERE IMAGE AVANT LE BUNDLE (12/12/2026). Rechargement : celle qu'on
 * avait sous les yeux, gardee par `gardeImageQuittee` (lib/watch/premiereImage).
 * Flux natif (anizone, pixels illisibles) : decodee ici, par un <video> detache
 * place a la reprise, sur ordinateur ; l'adresse du flux est gardee pour
 * l'onglet (`aniscroll:natif`), un rechargement decode donc sans attendre la
 * source. `pose` la met dans le cadre du lecteur
 * rendu par le serveur ([data-image-depart]) ; la page la reprend ensuite
 * (`adopteImageDepart`). Un lien horodate vise ailleurs : rien.
 * Position (P, lue aussi par NATIF_SCRIPT) : meme regle que getResumeTime,
 * serie terminee comprise.
 * `pose` rend `false` si la video n'a encore rien peint (dessin transparent) :
 * on relit au tour suivant.
 */
const IMAGE_SCRIPT = `var P=0,cle=aniId+":"+ep+":"+s+":"+sub,pose=null;
try{var g0=JSON.parse(localStorage.getItem("aniscroll:progress")||"{}")[aniId+":"+ep];
if(g0&&g0.time>=5&&!(g0.duration&&g0.time>=g0.duration-30))P=Math.round(g0.time*100)/100;
if(P&&Date.now()-g0.updatedAt>${SEANCE_MS}&&JSON.parse(localStorage.getItem("${FINIES_KEY}")||"[]").indexOf(+aniId)>=0)P=0;}catch(e){}
if(!/[?&]tf?=/.test(location.search))pose=function(src,w,h){
if(!w||!h)return;
var k=Math.min(1,1920/w),c=document.createElement("canvas");c.width=Math.round(w*k);c.height=Math.round(h*k);
var cx2=c.getContext("2d");cx2.drawImage(src,0,0,c.width,c.height);
try{if(!cx2.getImageData(c.width>>1,c.height>>1,1,1).data[3])return false;}catch(e){}
c.style.cssText="display:block;width:100%;height:100%;object-fit:contain";
window.__asImage={cle:cle,pos:P,canvas:c};window.dispatchEvent(new Event("aniscroll:image-depart"));
var n=0,id=setInterval(function(){var b=document.querySelector("[data-image-depart]");
if(new URLSearchParams(location.search).get("num")!==ep)n=600;else if(!c.parentNode&&b)b.appendChild(c);if(c.parentNode||++n>600)clearInterval(id);},16);};
try{var g=JSON.parse(sessionStorage.getItem("aniscroll:image")||"null");
if(pose&&g&&g.cle===cle&&Math.abs(g.pos-P)<.5){var im=new Image();im.onload=function(){pose(im,im.naturalWidth,im.naturalHeight);};im.src=g.url;}}catch(e){}
var vuNatif=false,decode=function(inf,uri){
if(!pose||vuNatif||matchMedia("(pointer: coarse)").matches)return;vuNatif=true;
try{sessionStorage.setItem("aniscroll:natif",JSON.stringify({cle:cle,inf:inf,uri:uri}));}catch(e){}
var b=URL.createObjectURL(new Blob(["#EXTM3U\\n#EXT-X-VERSION:3\\n"+inf.replace(/,?AUDIO="[^"]*"/,"")+"\\n"+uri+"\\n"],{type:"application/vnd.apple.mpegurl"}));
var x=document.createElement("video"),vu=0,n=0;x.muted=true;x.preload="auto";
if(P)x.addEventListener("loadedmetadata",function(){x.currentTime=P;},{once:true});x.src=b;
var id=setInterval(function(){var bon=x.readyState>=2&&!x.seeking&&x.videoWidth&&Math.abs(x.currentTime-P)<1;
var la=document.querySelector("[data-media-player] video");la=la&&la.readyState>=2&&!la.seeking;
if(bon&&!la&&!vu++)return;if(bon&&!la&&pose(x,x.videoWidth,x.videoHeight)===false&&++n<400)return;
if(bon||la||++n>400){clearInterval(id);x.removeAttribute("src");x.load();URL.revokeObjectURL(b);}},30);};
try{var gn=JSON.parse(sessionStorage.getItem("aniscroll:natif")||"null");if(gn&&gn.cle===cle)decode(gn.inf,gn.uri);}catch(e){}`;

const NATIF_SCRIPT = `if(!("audioTracks" in HTMLMediaElement.prototype&&!/Chrome\\//.test(navigator.userAgent))&&document.createElement("video").canPlayType("application/vnd.apple.mpegurl")){
pr.then(function(r){return r.ok?r.clone().json():null;}).then(function(d){
var src=d&&((d.sources&&d.sources[0])||(d.streams&&d.streams[0]));var n=src&&src.native;if(!n)return;
var au=n.audios||[],a=null,i;for(i=0;i<au.length&&!a;i++)if(src.audioLang&&au[i].lang===src.audioLang)a=au[i];
for(i=0;i<au.length&&!a;i++)if(au[i].lang==="ja")a=au[i];a=a||au[0];
var ha=window.__asNatifHaut;if(typeof ha!=="boolean"){var cx=navigator.connection||{};ha=window.__asNatifHaut=!cx.saveData;}
var vs=n.variants||[],hd=[],v=null;for(i=0;i<vs.length;i++)if(+((vs[i].inf.match(/RESOLUTION=\\d+x(\\d+)/)||[])[1]||0)>=720)hd.push(vs[i]);
if(!hd.length)hd=vs;var bw=function(x){return +((x.inf.match(/BANDWIDTH=(\\d+)/)||[])[1]||0);};
for(i=0;i<hd.length;i++)if(!v||(ha?bw(hd[i])>bw(v):bw(hd[i])<bw(v)))v=hd[i];
var deb=!P;
var l=[v&&v.uri,a&&a.uri],z=window.__asNatifPre=window.__asNatifPre||[];
var go=function(x){if(z.indexOf(x)>=0)return;z.push(x);fetch(x,{mode:"no-cors",credentials:"include",priority:"low"}).catch(function(){});};
for(i=0;i<2;i++){if(!l[i])continue;go(l[i]);
if(deb&&/\\/playlist\\.m3u8(\\?|$)/.test(l[i]))go(new URL("00000.ts",l[i]).toString());}
if(v)decode(v.inf,v.uri);
}).catch(function(){});}`;

/**
 * LA PAGE DU LECTEUR AVANT LE BUNDLE (12/12/2026) : ansembed et voembed donnent
 * leur adresse de flux dans leur page, que seul le navigateur du visiteur peut
 * lire (jeton lie a l'IP). `fetchEmbed` (lib/clientVidmoly) la reprend.
 */
const EMBED_SCRIPT = `pr.then(function(r){return r.ok?r.clone().json():null;}).then(function(d){
var c=d&&d.clientExtract,v=c&&c.type==="vidmoly"&&c.embedUrl;if(!v||!/\\/\\/(ansembed|voembed)\\.net\\//.test(v))return;
window.__asEmbed={url:v,at:Date.now(),p:fetch(v,{credentials:"omit"}).then(function(r){return r.ok?r.text():null;}).catch(function(){return null;})};
}).catch(function(){});`;

/**
 * LA MEME REGLE, cote page (11/12/2026) : le lecteur que la page de lecture
 * prendra sans ambiguite pour cet anime, ou "" s'il faut la laisser choisir.
 * Sert a l'intention sur un lien de lecture (lib/watch/watchInstant.ts)
 * venu de l'accueil, de « Continuer » ou du profil, ou aucune fiche n'a
 * retenu de lecteur. Toute modification de l'une se reporte sur l'autre
 * (`EARLY_SOURCE_SCRIPT` plus bas) : memes cles, meme ordre.
 */
export function serveurAnticipe(
  aniId: number | string,
  force?: string | null,
  dispo?: { ok: string[]; absent: string[]; probable?: string[] } | null,
): string {
  try {
    if (force && /^[a-z0-9-]+$/.test(force)) return force;
    /* L'instantane de disponibilite (12/12/2026, lib/watch/dispo.ts) : un
       lecteur connu ABSENT sur cet episode n'est jamais anticipe, et dans
       l'ordre des langues un lecteur connu PRESENT passe devant. */
    const absent = (x: string) => estInterdit(x) || (!!dispo && dispo.absent.indexOf(x) >= 0);
    const present = (x: string) => !!dispo && (dispo.ok.indexOf(x) >= 0 || (dispo.probable || []).indexOf(x) >= 0);
    const lis = (k: string) => {
      try {
        return JSON.parse(localStorage.getItem(k) || "null");
      } catch {
        return null;
      }
    };
    const voulue: string = lis(ANIME_LANG_KEY)?.[aniId] || "";
    const bonne = (x: string) => !voulue || LANGUES[x] === voulue;
    const exc = lis("aniscroll:animeServer");
    if (exc && typeof exc === "object" && exc[aniId] && !absent(String(exc[aniId])) && bonne(String(exc[aniId]))) return String(exc[aniId]);
    const choisis = ordreChoisi().length > 0;
    const hote = lis("aniscroll:animeHost")?.[aniId];
    const premiere = voulue ? "" : lis("lang_pref_order")?.[0] || "";
    const suit = !premiere || LANGUES[hote?.s] === premiere || (!!hote?.r && Date.now() - hote.at < 259200000);
    if (!choisis && hote?.s && suit && Date.now() - (hote.at || 0) < 2592000000 && !absent(String(hote.s)) && bonne(String(hote.s))) return String(hote.s);
    const ordreBrut = localStorage.getItem("lang_pref_order") || "null";
    const ordre = lis("lang_pref_order");
    if (!voulue && !choisis && !getLecteurs().interdits.length && (!Array.isArray(ordre) || !ordre.length)) return absent(DEFAULT_SERVER_ID) ? "" : DEFAULT_SERVER_ID;
    const fc = lis(FREMBED_CATALOG_KEY);
    const ids: number[] | null = fc?.ids && Date.now() - (fc.at || 0) < 43200000 ? fc.ids : null;
    const horsFrembed = !!ids && ids.indexOf(+aniId) < 0;
    const p = lis("aniscroll:earlyPick");
    if (p && p.lang === ordreBrut + (localStorage.getItem(LECTEURS_KEY) || "") && Array.isArray(p.order)) {
      const tous = (p.order as unknown[]).map(String);
      const libres = [...tous.filter(bonne), ...tous.filter((s) => !bonne(s))]
        .filter((s) => !(horsFrembed && s.indexOf("frembed") === 0) && !absent(s));
      return libres.find(present) || libres[0] || "";
    }
  } catch {}
  return "";
}

/**
 * Le script, en une expression immediatement appelee. Ecrit en ES5 sans
 * dependance : il tourne avant tout polyfill, et une erreur ici serait une
 * erreur AVANT la page — d'ou le `try` global et le silence complet en cas
 * d'echec. Ne rien tirer n'a aucune consequence, la page fait son travail.
 */
export const EARLY_SOURCE_SCRIPT = `(function(){try{
var L=${JSON.stringify(LANGUES)},al="";
var m=location.pathname.match(/\\/anime\\/watch\\/(\\d+)/);if(!m)return;
var aniId=m[1];var q=new URLSearchParams(location.search);
var ep=q.get("num");if(!ep||!/^\\d+$/.test(ep))return;
var sub=q.get("dub")==="true"?"dub":"sub";var s="";
var f=q.get("server");if(f&&/^[a-z0-9-]+$/.test(f))s=f;
try{al=(JSON.parse(localStorage.getItem("${ANIME_LANG_KEY}")||"{}")||{})[aniId]||"";}catch(e){}
function hl(x){return !!al&&L[x]!==al;}
var S=${JSON.stringify(SOURCES)},lb="",np=false,ni=[];
try{lb=localStorage.getItem("${LECTEURS_KEY}")||"";var lp=JSON.parse(lb||"{}")||{};var cn=function(x){return x.filter(function(y,i){return ${JSON.stringify(LECTEURS.map((l) => l.id))}.indexOf(y)>=0&&x.indexOf(y)===i;});};
ni=cn(lp.interdits||[]);if(ni.length>=${LECTEURS.length})ni=[];np=lp.auto===false&&cn(lp.ordre||[]).length>0;}catch(e){}
var D=window.__asDispo||null;
try{if(D&&localStorage.getItem("aniscroll:carte")==="0")D={ok:D.ok,absent:D.absent};}catch(e){}
function ab(x){return ni.indexOf(S[x])>=0||!!(D&&D.absent&&D.absent.indexOf(x)>=0);}
function ok(x){return !!(D&&((D.ok&&D.ok.indexOf(x)>=0)||(D.probable&&D.probable.indexOf(x)>=0)));}
if(!s){try{var a=JSON.parse(localStorage.getItem("aniscroll:animeServer")||"{}");
if(a&&typeof a==="object")s=a[aniId]||"";}catch(e){}if(ab(s)||hl(s))s="";}
if(!s&&!np){try{var h=JSON.parse(localStorage.getItem("aniscroll:animeHost")||"{}");
var he=h&&h[aniId],pl="";if(!al)pl=(JSON.parse(localStorage.getItem("lang_pref_order")||"null")||[])[0]||"";
if(he&&he.s&&(!pl||L[he.s]===pl||(he.r&&Date.now()-he.at<259200000))&&Date.now()-(he.at||0)<2592000000&&!ab(he.s)&&!hl(he.s))s=he.s;}catch(e){}}
if(!s){var ordreBrut=null,order=null;
try{ordreBrut=localStorage.getItem("lang_pref_order")||"null";
order=JSON.parse(ordreBrut);}catch(e){}
if(!al&&!np&&!ni.length&&(!order||!order.length)){s=ab("${DEFAULT_SERVER_ID}")?"":"${DEFAULT_SERVER_ID}";}
else{var fr=null;
try{var fc=JSON.parse(localStorage.getItem("${FREMBED_CATALOG_KEY}")||"null");
if(fc&&fc.ids&&Date.now()-(fc.at||0)<43200000)fr=fc.ids;}catch(e){}
var horsFrembed=fr&&fr.indexOf(+aniId)<0;
try{var p=JSON.parse(localStorage.getItem("aniscroll:earlyPick")||"null");
if(p&&p.lang===ordreBrut+lb&&p.order&&p.order.length){
var o=p.order.filter(function(x){return !hl(x);}).concat(p.order.filter(hl)),l1="";for(var i=0;i<o.length;i++){var c=o[i];
if(horsFrembed&&c.indexOf("frembed")===0)continue;if(ab(c))continue;
if(!l1)l1=c;if(ok(c)){s=c;break;}}if(!s)s=l1;}}catch(e){}
if(!s)return;}}
var u="/api/v2/source?server="+encodeURIComponent(s)+"&aniId="+aniId+"&episode="+ep+"&sub="+sub;
var ca=D&&D.sources&&D.sources[s],pr;
if(ca)pr=Promise.resolve(new Response(JSON.stringify(ca)));
else{pr=fetch(u,{priority:"high"});window.${EARLY_SOURCE_KEY}={url:u,promise:pr};}
${EMBED_SCRIPT}
${IMAGE_SCRIPT}
${NATIF_SCRIPT}
}catch(e){}})();`;
