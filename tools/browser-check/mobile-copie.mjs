/**
 * Son profil et les images, gardes sur le telephone (lib/profile/copieProfil.ts, next.config.js) :
 *   node tools/browser-check/mobile-copie.mjs <base>   (un build, pas `next dev`)
 * Aucun compte : la session et la reponse du profil sont imitees dans la page, 3 s de reseau.
 */
import http from "node:http";
import { scenarios, telephone, dors } from "./telephone.mjs";

const site = process.argv[2];
if (!site) { console.error("usage : node tools/browser-check/mobile-copie.mjs <base>"); process.exit(2); }
/* Un relais devant le site : la fiche 21 y repond toujours, sans base de donnees. */
let fiches = 0;
let autreVersion = false; // la page annonce un autre numero de version du site
const relais = http.createServer((q, r) => {
  if (q.url.startsWith("/api/v2/fiche/21?")) return void r.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "x-fiche": "entry" }).end(JSON.stringify({ n: ++fiches }));
  const html = autreVersion && /html/.test(q.headers.accept || "");
  if (html) delete q.headers["accept-encoding"];
  q.pipe(http.request(site + q.url, { method: q.method, headers: q.headers }, (s) => {
    if (html) {
      delete s.headers["content-length"];
      const m = [];
      s.on("data", (d) => m.push(d)).on("end", () => r.writeHead(s.statusCode, s.headers).end(Buffer.concat(m).toString().replace(/"buildId":"[^"]+"/, '"buildId":"autre-version"')));
      return;
    }
    r.writeHead(s.statusCode, s.headers); s.pipe(r); }).on("error", () => r.destroy()));
});
await new Promise((r) => relais.listen(0, r));
const base = `http://localhost:${relais.address().port}`;
const ATTENTE = 3000;
const PROFIL = "/en/profile/Testeur-000000";
const entrees = Array.from({ length: 800 }, (_, i) => ({ mediaId: i + 1, status: ["COMPLETED", "CURRENT", "PLANNING"][i % 3], score: i % 11, progress: i % 12, total: 12, title: { romaji: `Titre ${i + 1}`, english: null, userPreferred: `Titre ${i + 1}` }, cover: null, genres: ["Action"], year: 2010, format: "TV", studio: "MADHOUSE", updatedAt: 1.7e12, repeat: 0 }));
const props = { identity: { name: "Testeur", tag: "000000", avatar: null, anilistName: null, createdAt: null }, stats: { total: 800, episodes: 4000, minutes: 96000, completed: 267, meanScore: 5 }, entries: entrees, champsDiff: "Testeur-000000", characters: [], banner: { url: null, animeId: null, title: null }, topAnimes: [], pinned: false, isOwner: true, profileLayout: null, activity: null, ownerProgress: {}, ownerFeed: [], ownerHistory: [], streak: 0, watchDays: null, anilistDays: null, binge: null, badges: { v: 1, got: {} }, badgeProgress: null, badgeFacts: null, listeFiable: true, musicPaused: false };
const IMITE = `{const P=${JSON.stringify(props)};const f=window.fetch;window.__profils=0;const j=(o)=>new Response(JSON.stringify(o),{status:200,headers:{"content-type":"application/json"}});
window.fetch=async(u,o)=>{const s=String(u?.url||u);
if(/\\/api\\/auth\\/session/.test(s))return j(window.__sorti||sessionStorage.sorti?{}:{user:{name:"Testeur",uid:"banc",tag:"000000",token:null},expires:"2099-01-01T00:00:00Z"});
if(/_next\\/data\\/.*profile/.test(s)){window.__profils++;const n=+(localStorage.n||0)+1;localStorage.n=n;await new Promise(r=>setTimeout(r,${ATTENTE}));const p=structuredClone(P);p.entries[0].title={romaji:"Version "+n,english:null,userPreferred:"Version "+n};p.stats.episodes=4000+n;return j({pageProps:p,__N_SSP:true})}
if(/\\/api\\/v2\\/account\\//.test(s))return j({});
return f(u,o)}}`;
const VISIBLE = "location.pathname.includes('/profile/')&&document.querySelector('.as-profile-tabs')&&document.querySelector('h1')?.textContent.includes('Testeur')";
/** Part vers son profil ; rend le delai, en ms, jusqu'a sa premiere image. */
const ouvre = (t) => t.lis(`new Promise(ok=>{const t=performance.now();next.router.push(${JSON.stringify(PROFIL)});const v=()=>(${VISIBLE})?ok(Math.round(performance.now()-t)):performance.now()-t>15000?ok(-1):setTimeout(v,16);v()})`);

async function profil(t, v) {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: IMITE });
  await t.va(base + "/en");
  await t.attends("window.__profils", 8000);
  const avant = await ouvre(t);
  await dors(ATTENTE + 500);
  v("la copie est rangee", await t.attends("caches.has('as-profil')", 4000));
  // Site ferme puis rouvert : nouvelle page, sessionStorage vide.
  await t.lis("sessionStorage.clear()");
  await t.va("about:blank");
  await t.va(base + "/en");
  const apres = await ouvre(t);
  console.log(`premiere fois ${avant} ms, site rouvert ${apres} ms (reseau ${ATTENTE} ms)`);
  v("rouvert : le profil s'ouvre sans attendre", apres > 0 && apres < 1200, apres);
  v("une seule requete de profil", (await t.lis("window.__profils")) === 1, await t.lis("window.__profils"));
  await t.lis("[...document.querySelectorAll('.as-profile-tabs button,.as-profile-tabs [role=tab]')][1].click()");
  await dors(500);
  await t.lis("scrollTo(0,1500)");
  await dors(300);
  const etat = () => t.lis("JSON.stringify([location.hash,Math.round(scrollY),location.pathname])");
  const a = await etat();
  const texte = () => t.lis("document.body.textContent.match(/Version \\d+/)?.[0]??null");
  const vu = await texte();
  v("la version fraiche remplace la copie", await t.attends(`(document.body.textContent.match(/Version \\d+/)?.[0]??null)!==${JSON.stringify(vu)}`, ATTENTE + 4000), [vu, await texte()]);
  await dors(600);
  v("ni l'onglet ni la page ne bougent", (await etat()) === a, [a, await etat()]);
  await t.lis("sessionStorage.sorti=1");
  await t.va(base + "/en");
  await dors(800);
  v("deconnecte : plus de copie", !(await t.lis("caches.has('as-profil')")));
}

/** L'app balayee juste apres une visite, puis rouverte apres une mise a jour du site. */
async function reouverte(t, v) {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: IMITE });
  await t.va(base + "/en");
  await ouvre(t);
  await dors(ATTENTE + 1500);
  await t.tue();
  autreVersion = true;
  const t2 = await telephone({ profil: t.profil });
  try {
    await t2.cdp("Page.addScriptToEvaluateOnNewDocument", { source: IMITE });
    await t2.va(base + "/en");
    v("la page annonce une autre version", (await t2.lis("__NEXT_DATA__.buildId")) === "autre-version");
    const ms = await ouvre(t2);
    console.log(`app tuee, site mis a jour, rouverte : ${ms} ms`);
    v("le profil s'ouvre sans attendre", ms > 0 && ms < 1200, ms);
    await t2.va(base + "/en/lab/mobile");
    v("la page de test lit la copie", await t2.attends("/Copie du profil : \\d/.test(document.querySelector('[data-stockage]')?.textContent)", 8000), await t2.lis("document.querySelector('[data-stockage]')?.textContent"));
    v("aucune exception apres reouverture", !t2.erreurs.length, t2.erreurs.slice(0, 2));
  } finally { autreVersion = false; await t2.ferme(); }
}

async function images(t, v) {
  const fiche = "/api/v2/fiche/21?lang=en&v=banc";
  const URLS = ["cover/medium/bx21-YCDoj1EkAxFn.jpg", "cover/large/bx21-YCDoj1EkAxFn.jpg"].map((x) => "https://s4.anilist.co/file/anilistcdn/media/anime/" + x);
  await t.va(base + "/en");
  v("le service worker tient la page", await t.attends("navigator.serviceWorker.controller", 30000));
  const charge = () => t.lis(`Promise.all(${JSON.stringify(URLS)}.map(u=>new Promise(r=>{const i=new Image();i.onload=()=>r(i.naturalWidth);i.onerror=()=>r(0);i.src=u}))).then(x=>x.join())`);
  const un = await charge();
  await dors(500);
  v("images vues, rangees", (await t.lis("caches.open('affiches-vues').then(c=>c.keys()).then(k=>k.length)")) >= 2, un);
  const lit = () => t.lis(`fetch(${JSON.stringify(fiche)}).then(r=>r.json()).then(j=>j.n)`);
  const lus = []; // l'accueil demande aussi des fiches : on compare entre elles
  for (let i = 0; i < 3; i++) { lus.push(await lit()); await dors(400); }
  v("fiche revue : la copie, mise a jour derriere", lus[1] === lus[0] && lus[2] === lus[0] + 1, [lus, fiches]);
  await t.lis("fetch('/api/v2/fiche/999999999?lang=en&v=banc').then(r=>r.text())");
  await dors(500);
  v("fiche introuvable, pas rangee", !(await t.lis("caches.open('fiches').then(c=>c.keys()).then(k=>k.some(r=>r.url.includes('999999999')))")));
  v("API du compte jamais rangee", !(await t.lis("caches.open('fiches').then(c=>c.keys()).then(k=>k.some(r=>!r.url.includes('/fiche/')))")));
  // Sans reseau du tout : les images deja vues restent la.
  await t.lis("caches.open('affiches-vues').then(c=>c.match(" + JSON.stringify(URLS[1]) + ")).then(r=>r.type)").then((x) => v("image rangee non opaque", x === "cors", x));
}

const tous = { profil, images, reouverte };
const seul = process.env.SEUL?.split(",");
const ko = await scenarios(Object.fromEntries(Object.entries(tous).filter(([k]) => !seul || seul.includes(k))));
process.exit(ko ? 1 : 0);
