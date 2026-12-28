/**
 * La barre de defilement du profil, tiree au doigt, dans les conditions d'un vrai compte :
 * 800 titres avec affiches, fond floute (studio), onglet OUVERT AU DOIGT (son animation
 * d'entree se rejouait sur chaque ligne creee), processeur ralenti.
 *   node tools/browser-check/mobile-barre.mjs <base> <dossier-captures>
 *   SEUL=cartes,grille,compacte,badges,tuiles,apercu,stats   CPU=4   POOL=2
 * LES IMAGES DE LA PAGE NE VOIENT PAS LE FLOU : 17 ms avec comme sans, alors que la carte
 * graphique passe de 7 a 68 % (24/12/2026, la barre declaree fluide a tort). D'ou `gpu` :
 * le temps du processus graphique de Chrome pendant le geste.
 */
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { scenarios, dors } from "./telephone.mjs";

const [base, photos] = process.argv.slice(2);
if (!base || !photos) { console.error("usage : node tools/browser-check/mobile-barre.mjs <base> <dossier>"); process.exit(2); }
mkdirSync(photos, { recursive: true });
const N = Number(process.env.N || 800);
// De vraies affiches : une page de 50 titres suffit, AniList n'est pas la question ici.
const affiches = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{Page(perPage:50){media(sort:POPULARITY_DESC,type:ANIME){coverImage{extraLarge}}}}" }) }).then((r) => r.json()).then((j) => j.data.Page.media.map((m) => m.coverImage.extraLarge)).catch(() => ["https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg"]);
const LISTE = Object.fromEntries(Array.from({ length: N }, (_, i) => [i + 1, { mediaId: i + 1, status: ["COMPLETED", "COMPLETED", "CURRENT", "PLANNING"][i % 4], score: i % 11, progress: i % 12, total: 12, title: { romaji: `Titre numero ${i + 1}${i % 4 ? "" : " avec un nom nettement plus long que les autres"}`, english: null }, coverImage: affiches[i % affiches.length] ?? null, startedAt: null, completedAt: null, notes: null, updatedAt: 1.7e12 + i * 1e6, genres: ["Action"], year: 2000 + (i % 24), format: "TV", studio: "MADHOUSE" }]));
const seme = (vue) => `try{localStorage.setItem("aniscroll:localList",${JSON.stringify(JSON.stringify(LISTE))});localStorage.setItem("as-profile-list-view",${JSON.stringify(vue)});localStorage.setItem("as-profile-badges-view",${JSON.stringify(vue)});localStorage.setItem("as-cache-neuf","2")}catch{}
addEventListener("DOMContentLoaded",()=>{const d=document.documentElement,p=()=>{if(${Number(process.env.FLOU ?? 1)}&&!d.classList.contains("as-plate-frosted")){d.classList.add("as-plate-frosted");d.style.setProperty("--as-plate-blur","26px")}};p();new MutationObserver(p).observe(d,{attributes:true,attributeFilter:["class"]})})`;

/** Temps processeur (ms) du processus graphique des Chrome lances par ce banc (Linux). */
const tempsGpu = () => {
  const m = {};
  try {
    for (const p of readdirSync("/proc")) if (/^\d+$/.test(p)) try {
      const s = readFileSync(`/proc/${p}/stat`, "utf8"), f = s.slice(s.lastIndexOf(")") + 2).split(" ");
      m[p] = { pere: f[1], t: (+f[11] + +f[12]) * 10, gpu: /type=gpu-process/.test(readFileSync(`/proc/${p}/cmdline`, "utf8")) };
    } catch { /* deja parti */ }
  } catch { return 0; }
  const mien = (p) => { for (let k = 0; p && k < 8; k++, p = m[p]?.pere) if (p === String(process.pid)) return true; return false; };
  return Object.keys(m).reduce((n, p) => n + (m[p].gpu && mien(p) ? m[p].t : 0), 0);
};

/** Safari iOS, ce que Luc a vu (26/12/2026) : `screenY` part du haut de la PAGE et grandit avec le
    defilement ; `clientY` est juste, sauf par moments, ou il est calcule avec le defilement d'il y a
    deux images, et saute en butee environ une fois par seconde. SUPPOSITION : la partie de WebKit
    qui le calcule n'est pas publique. */
const COMME_IOS = `(()=>{const g=Object.getOwnPropertyDescriptor(MouseEvent.prototype,'clientY').get;window.__vraiY=e=>g.call(e);
let a=0,b=0,n=0,saut=performance.now();const f=()=>{a=b;b=scrollY;requestAnimationFrame(f)};requestAnimationFrame(f);const vus=new WeakMap();
const faux=e=>{const y=g.call(e);if(e.type!=='pointermove'||!document.documentElement.hasAttribute('data-tire-barre'))return y;
const t=performance.now();n++;if(t-saut>900){if(t-saut>930)saut=t;return y+(n%2?900:-900)}return n%7?y:y+a-scrollY};
Object.defineProperty(PointerEvent.prototype,'clientY',{get(){if(!vus.has(this))vus.set(this,faux(this));return vus.get(this)}});
Object.defineProperty(PointerEvent.prototype,'screenY',{get(){return g.call(this)+scrollY}})})()`;

/** Images par image : ecart poignee/doigt, trous a l'ecran, hauteur, lignes creees. */
const ESPION = `(()=>{const th=document.querySelector('.as-page-thumb'),r=document.querySelector('.as-page-rail');const o=window.__b={img:[],haut:[],vide:0,sans:0,crees:0,ecart:0,ecarts:[],n:0,fin:false};let der=performance.now();
o.recus=0;o.faux=0;addEventListener('pointermove',e=>{o.y=__vraiY(e);o.recus++;const m=y=>Math.min(720,Math.max(0,y));if(Math.abs(m(e.clientY)-m(o.y))>60)o.faux++},true);addEventListener('pointerdown',e=>{const t=th.getBoundingClientRect();o.dans=e.clientY-t.top;o.y=e.clientY},true);
o.long=[];new PerformanceObserver(l=>{for(const x of l.getEntries())o.long.push(Math.round(x.duration))}).observe({type:'longtask'});
const mo=new MutationObserver(l=>{for(const m of l)for(const a of m.addedNodes)if(a.matches?.('.as-list-row,.as-list-card,.as-badge-row'))o.crees++});mo.observe(document.body,{childList:true,subtree:true});
const f=()=>{if(o.fin)return;const n=performance.now();o.img.push(n-der);der=n;o.n++;const max=document.documentElement.scrollHeight-innerHeight;o.haut.push(max);
const t=th.getBoundingClientRect(),R=r.getBoundingClientRect(),c=R.height-t.height;const voulu=Math.min(c,Math.max(0,o.y-R.top-o.dans));if(o.dans!==undefined&&r.hasAttribute('data-drag')){const d=Math.abs(t.top-R.top-voulu);o.ecarts.push(d);o.ecart=Math.max(o.ecart,d)}
if(document.querySelector('[data-rangs]')?.offsetParent)for(const y of [.25,.5,.75]){const e=document.elementFromPoint(150,innerHeight*y);if(e?.closest('.as-list-cale'))o.vide++;}
for(const i of document.querySelectorAll('[data-rangs] img')){const b=i.getBoundingClientRect();if(b.top>0&&b.bottom<innerHeight&&!(i.complete&&i.naturalWidth))o.sans++}
requestAnimationFrame(f)};requestAnimationFrame(f);return 1})()`;

const essai = (ongletRe, vue, pretSi) => Object.assign(async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: seme(vue) });
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: COMME_IOS });
  await t.va(base + "/en/profile/me");
  await t.attends("document.querySelector('.as-profile-tabs')", 25000);
  await dors(2500);
  if (ongletRe) {
    await t.touche(`([...document.querySelectorAll('.as-profile-tabs button')].find(b=>${ongletRe}.test(b.textContent)))`);
    const t0 = Date.now();
    v("l'onglet se prepare en entier", await t.attends(pretSi, 25000), await t.lis("document.querySelectorAll('[data-rangs] > a').length"));
    console.log(`  (${vue} : pret en ${Date.now() - t0} ms)`);
    await dors(1200);
  }
  if (/adges/.test(ongletRe ?? "")) await dors(9000); // les notifications de badges couvrent le haut du rail
  await t.lis("scrollTo(0,0)"); await dors(400);
  // Un lancer : la barre est prise pendant que la page glisse encore.
  await t.glisse(180, 600, 180, 300, 70, 0, 5);
  await dors(500);
  const p = await t.ou(".as-page-thumb");
  await t.lis(ESPION);
  await t.doigt("touchStart", [[p.x, p.y]]);
  await dors(150);
  const g0 = tempsGpu(), tg = Date.now();
  v("la barre est prise", await t.lis("document.querySelector('.as-page-rail').hasAttribute('data-drag')"));
  const y0 = p.y, bas = 720;
  // Le geste de Luc : 10 px, et la page n'avance que de la part correspondante.
  for (let i = 1; i <= 10; i++) { await t.doigt("touchMove", [[p.x, y0 + i]]); await dors(30); }
  await dors(500);
  const peu = await t.lis("(()=>{const r=document.querySelector('.as-page-rail').getBoundingClientRect(),h=document.querySelector('.as-page-thumb').getBoundingClientRect(),m=document.documentElement.scrollHeight-innerHeight;return{page:scrollY/m,barre:(h.top-r.top)/(r.height-h.height),y:scrollY}})()");
  v("un petit geste reste petit", peu.page < 0.25 && Math.abs(peu.page - peu.barre) < 0.05, peu);
  let y = y0;
  for (const [cible, ms] of [[bas, 500], [y0 + 40, 350], [bas - 150, 1500], [bas - 60, 900], [y0 + 200, 250]]) {
    const de = y, t0 = Date.now();
    for (let f = 0; f < 1; ) { f = Math.min(1, (Date.now() - t0) / ms); y = de + (cible - de) * f; await t.doigt("touchMove", [[p.x, y]]); await dors(8); }
  }
  const gpu = Math.round(((tempsGpu() - g0) / (Date.now() - tg)) * 100);
  await dors(250);
  const tenu = await t.lis("[scrollY,document.querySelector('.as-page-thumb').getBoundingClientRect().top]");
  if (vue !== "x") await t.photo(join(photos, `barre-${ongletRe ? vue + (/adges/.test(ongletRe) ? "-badges" : "") : "apercu"}.png`));
  await t.doigt("touchEnd", []);
  await dors(700);
  const lache = await t.lis("[scrollY,document.querySelector('.as-page-thumb').getBoundingClientRect().top]");
  const b = await t.lis("(()=>{const o=window.__b;o.fin=true;const i=o.img.slice(2).sort((a,b)=>a-b);return{p50:Math.round(i[i.length>>1]),p95:Math.round(i[Math.floor(i.length*.95)]),max:Math.round(i.at(-1)),n:o.n,haut:Math.max(...o.haut)-Math.min(...o.haut),vide:o.vide,sans:o.sans,crees:o.crees,ecart:+o.ecart.toFixed(1),loin:+(100*o.ecarts.filter(x=>x>60).length/o.ecarts.length).toFixed(1),sansFiltre:+(100*o.faux/o.recus).toFixed(1),ecart50:+o.ecarts.sort((a,b)=>a-b)[o.ecarts.length>>1].toFixed(1),long:o.long}})()");
  v("la poignee colle au doigt", b.ecart50 < 1.5, b);
  // Part des images a plus de 60 px du doigt, contre ce que donneraient les sauts simules sans lib/mobile/doigt.ts.
  v("la poignee ne clignote pas", b.loin <= b.sansFiltre / 2, b);
  v("rien ne saute au lacher", Math.abs(tenu[0] - lache[0]) < 2 && Math.abs(tenu[1] - lache[1]) < 2, [tenu, lache]);
  v("la page garde sa hauteur", b.haut < 2, b);
  v("aucune ligne creee pendant le geste", b.crees === 0, b);
  v("aucun trou, aucune affiche absente", b.vide === 0 && b.sans === 0, b);
  // Un scenario a la fois (POOL=1), sinon les Chrome s'additionnent.
  if (process.env.POOL === "1") v("la carte graphique respire", gpu <= 30, gpu + " %");
  if (process.env.CPU === "1") v("fluide", b.p95 <= 50, b);
  console.log("  ", ongletRe ?? "apercu", vue, JSON.stringify(b));
}, { options: { cpu: Number(process.env.CPU || 4) } });

const LISTE_PRETE = `document.querySelectorAll('[data-rangs] > a').length===${N}`;
const L = "/list|liste/i", B = "/badges/i", BP = "document.querySelectorAll('.as-badge-row').length>90";
const tous = { cartes: essai(L, "cards", LISTE_PRETE), grille: essai(L, "grid", LISTE_PRETE), compacte: essai(L, "compact", LISTE_PRETE), badges: essai(B, "cards", BP), tuiles: essai(B, "grid", BP), apercu: essai(null, "x"), stats: essai("/stat/i", "x", "true") };
const seul = process.env.SEUL?.split(",");
const ko = await scenarios(seul ? Object.fromEntries(Object.entries(tous).filter(([n]) => seul.includes(n))) : tous, { photos });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
