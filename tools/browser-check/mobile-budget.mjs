/**
 * Les budgets de docs/mobile/PERFORMANCE.md, page par page, processeur ralenti x4 :
 *   node tools/browser-check/mobile-budget.mjs <base> [pages…]
 * Fluidite (95e centile des images au defilement), taches longues pendant le
 * geste, reaction a l'appui, flous en direct visibles, memoire JS.
 * `PASSE=2` mesure le deuxieme passage.
 * Compare des versions entre elles : seul un iPhone dit si c'est fluide.
 */
import { telephone, dors } from "./telephone.mjs";

const [base, ...pages] = process.argv.slice(2);
if (!base) { console.error("usage : node tools/browser-check/mobile-budget.mjs <base> [pages…]"); process.exit(2); }
const PAGES = pages.length ? pages : ["/en", "/en/discover", "/en/search/anime", "/en/schedule", "/en/profile/me", "/en/anime/154587", "/en/settings"];
const TITRES = Array.from({ length: 300 }, (_, i) => [100000 + i, `Anime ${i}`]);
const LISTE = JSON.stringify(Object.fromEntries(TITRES.map(([id, nom], i) => [id, { mediaId: id, status: ["CURRENT", "COMPLETED", "PLANNING", "PAUSED"][i % 4], score: null, progress: i % 12, total: 12, title: { english: nom, romaji: nom, userPreferred: nom }, coverImage: null, updatedAt: 1.78e12 - i * 864e5, genres: ["Action"], year: 2020, format: "TV" }])));
const MESURE = `new Promise((fin)=>{const f=[];const longues=[];let po;try{po=new PerformanceObserver(l=>l.getEntries().forEach(e=>longues.push(Math.round(e.duration))));po.observe({entryTypes:["longtask"]})}catch{}
let p=0;const t=(n)=>{if(p)f.push(n-p);p=n;if(!window.__stop)requestAnimationFrame(t);else{po?.disconnect();f.sort((a,b)=>a-b);fin({n:f.length,p95:+(f[Math.floor(f.length*.95)]||0).toFixed(1),pire:Math.round(f.at(-1)||0),longues:longues.length,pireTache:Math.max(0,...longues)})}};window.__stop=false;requestAnimationFrame(t)})`;
const FLOUS = `[...document.querySelectorAll("body *")].filter(e=>{const c=getComputedStyle(e);const b=c.backdropFilter||c.webkitBackdropFilter;if(!(b&&b!=="none"||/blur\\(/.test(c.filter)))return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&c.visibility!=="hidden"&&+c.opacity>0}).map(e=>e.tagName+"."+String(e.className?.baseVal??e.className).slice(0,60))`;

for (const page of PAGES) {
  const t = await telephone({ w: 390, h: 844 });
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage["aniscroll:localList"]||(localStorage["aniscroll:localList"]=${JSON.stringify(LISTE)})}catch{}` });
  await t.va(base + page);
  await dors(5000);
  // PASSE=2 : la page a deja ete parcourue, tout est monte.
  if (process.env.PASSE === "2") {
    for (let i = 0; i < 12; i++) { await t.lis("scrollBy(0,500)"); await dors(400); }
    await t.lis("scrollTo(0,0)"); await dors(1200);
  }
  await t.cdp("Emulation.setCPUThrottlingRate", { rate: 4 });
  const flous = new Set(await t.lis(FLOUS));
  const m = t.lis(MESURE);
  await dors(100);
  for (let i = 0; i < 6; i++) { await t.glisse(195, 640, 195, 200, 180, 0, 11); await dors(500); }
  await t.lis("(window.__stop=true,0)");
  const r = await m;
  for (const f of await t.lis(FLOUS)) flous.add(f);
  const y = Math.round(await t.lis("scrollY"));
  const appui = await t.lis(`new Promise((ok)=>{const f=()=>{const t0=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>ok(Math.round(performance.now()-t0))))};addEventListener("pointerdown",f,{once:true,capture:true});window.__appui=1;setTimeout(()=>ok(-1),1500)})`.replace("window.__appui=1", "setTimeout(()=>dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})),50)"));
  const mo = Math.round((await t.lis("performance.memory?.usedJSHeapSize||0")) / 1048576);
  const n = await t.lis("document.querySelectorAll('*').length");
  console.log(`${page.padEnd(20)} p95 ${String(r.p95).padStart(5)} ms  pire ${String(r.pire).padStart(4)}  taches ${String(r.longues).padStart(2)} (max ${r.pireTache})  appui ${appui} ms  js ${mo} Mo  noeuds ${n}  y ${y}  flous ${flous.size}${flous.size ? " " + [...flous].slice(0, 4).join(" | ") : ""}`);
  await t.ferme();
}
process.exit(0);
