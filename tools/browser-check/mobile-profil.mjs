/**
 * Profil (invite) et studio au doigt :
 *   node tools/browser-check/mobile-profil.mjs <base> <dossier-captures>
 *   SEUL=profil,badges,widgets,studio,avatar,tablette   POOL=2
 *
 * La liste est semee dans le localStorage : aucun compte, rien n'est enregistre
 * ailleurs que dans le Chrome du banc.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { scenarios, dors } from "./telephone.mjs";

const [base, photos] = process.argv.slice(2);
if (!base || !photos) { console.error("usage : node tools/browser-check/mobile-profil.mjs <base> <dossier>"); process.exit(2); }
mkdirSync(photos, { recursive: true });

const TITRES = [[154587, "Frieren: Beyond Journey’s End", "CURRENT", 12, 28], [21, "ONE PIECE", "CURRENT", 1100, null], [16498, "Attack on Titan", "COMPLETED", 25, 25], [101922, "Demon Slayer: Kimetsu no Yaiba", "COMPLETED", 26, 26], [113415, "JUJUTSU KAISEN", "COMPLETED", 24, 24], [1535, "Death Note", "PAUSED", 10, 37], [21459, "My Hero Academia", "PLANNING", 0, 13], [5114, "Fullmetal Alchemist: Brotherhood", "COMPLETED", 64, 64], [9253, "Steins;Gate", "COMPLETED", 24, 24], [20605, "Tokyo Ghoul", "DROPPED", 6, 12], [20, "Naruto", "REPEATING", 40, 220], [21519, "Your Name.", "COMPLETED", 1, 1]];
const LISTE = Object.fromEntries(TITRES.map(([id, nom, status, progress, total], i) => [id, { mediaId: id, status, score: status === "COMPLETED" ? 7.5 + (i % 3) : null, progress, total, title: { english: nom, romaji: nom, userPreferred: nom }, coverImage: null, startedAt: null, completedAt: null, notes: null, updatedAt: 1.78e12 - i * 864e5, genres: ["Action", i % 2 ? "Drama" : "Fantasy"], tags: ["Shounen", "Magic"], year: 2000 + i * 2, format: i === 11 ? "MOVIE" : "TV", mediaStatus: total ? "FINISHED" : "RELEASING", studio: "MADHOUSE" }]));
const HISTORIQUE = Object.fromEntries(TITRES.slice(0, 4).map(([id, nom], i) => [`x-${id}-${i + 2}`, { watchId: `x-${id}-${i + 2}`, aniId: String(id), aniTitle: nom, title: `Episode ${i + 2}`, image: "", episode: i + 2, duration: 1440, timeWatched: 300 * (i + 1), provider: "x", dub: false, createdAt: new Date(Date.now() - i * 864e5).toISOString(), nextId: `x-${id}-${i + 3}`, nextNumber: i + 3 }]));
const SEME = `try{const m=(k,v)=>localStorage[k]||localStorage.setItem(k,v);m("aniscroll:localList",${JSON.stringify(JSON.stringify(LISTE))});m("artplayer_settings",${JSON.stringify(JSON.stringify(HISTORIQUE))})}catch{}`;

const PANNEAU = "document.querySelectorAll('.as-sheet-root[data-open]').length";
const par = (texte, sel = "button,[role=button],a") => `([...document.querySelectorAll(${JSON.stringify(sel)})].filter(b=>b.offsetWidth&&${texte}.test((b.getAttribute('aria-label')||'')+' '+b.textContent)).pop())`;
// L'etat d'AniList est impose : le bandeau « AniList en panne » ne depend pas du jour.
const SANTE = (up) => `{const f=window.fetch;window.fetch=(u,o)=>/anilist-health/.test(String(u?.url||u))?Promise.resolve(new Response('{"up":${up},"message":null}')):f(u,o)}`;
const pret = (t, up = true) => t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: SEME + SANTE(up) });
const photo = (t, nom) => t.photo(join(photos, nom + ".png"));
const dansEcran = (t, sel) => t.lis(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1})()`);
/** Ouvre, attend le panneau et la fin de son ressort. */
const ouvre = async (t, v, sel, quoi, n = 1) => {
  await t.touche(sel);
  v(`${quoi} : le panneau monte`, await t.attends(`${PANNEAU}===${n}`, 4000));
  await dors(700);
};
const ferme = async (t, v, quoi) => {
  const p = await t.lis(`(()=>{const r=[...document.querySelectorAll('.as-sheet-root[data-open] .as-sheet')].pop().getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+14}})()`);
  const avant = await t.lis(PANNEAU);
  await t.glisse(p.x, p.y, p.x, p.y + 380, 180);
  v(`${quoi} : tirer ferme`, await t.attends(`${PANNEAU}===${avant - 1}`, 4000));
  await dors(700);
};
const sansReste = async (t, v) => {
  v("aucune entree d'historique en trop", (await t.lis("typeof history.state?.__asLayer")) === "undefined");
  v("la page ne deborde pas", (await t.lis("document.documentElement.scrollWidth")) <= t.w, await t.lis("document.documentElement.scrollWidth"));
};

const profil = async (t) => {
  await t.va(base + "/en/profile/me");
  await t.attends("document.querySelector('.as-profile-tabs')&&document.querySelectorAll('[data-widget]').length>3", 25000);
  await dors(1500);
};
const onglet = (t) => t.lis("document.querySelector('.as-profile-tabs [aria-selected=true],.as-profile-tabs [aria-current],.as-profile-tabs [data-active=true]')?.textContent.trim()??location.hash");
const studio = async (t, v) => {
  await profil(t);
  await t.touche(".as-hero-tools > button");
  v("le studio s'ouvre", await t.attends("document.querySelector('.as-scene-ui-left')", 10000));
  await dors(2200);
  // Le tour de bienvenue s'ouvre une fois par navigateur.
  v("la visite guidee tient a l'ecran", await t.lis("(()=>{const c=document.querySelector('.as-tour-card');if(!c)return true;const r=c.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()"));
  if (await t.lis("!!document.querySelector('.as-tour-card')")) { await photo(t, `studio-visite-${t.w}`); await t.touche(par("/skip/i", ".as-tour-card button")); await dors(700); }
};
const menu = async (t, nom) => {
  await t.lis(`document.querySelector('[data-tour="${nom}"]').scrollIntoView({inline:"center",block:"nearest"})`);
  await dors(200);
  await t.touche(`(document.querySelector('[data-tour="${nom}"]').matches('button')?document.querySelector('[data-tour="${nom}"]'):document.querySelector('[data-tour="${nom}"] button'))`);
  await dors(1500);
};
const SANS_CHEVAUCHER = "(()=>{const c=(s)=>document.querySelector(s).getBoundingClientRect();const m=c('.as-scene-ui-left'),b=c('.as-scene-ui-bottom > div'),p=c('.as-scene-screen');const t=(a,z)=>a.left<z.right-1&&z.left<a.right-1&&a.top<z.bottom-1&&z.top<a.bottom-1;return[t(m,b),t(m,p),t(b,p)]})()";

async function lecture(t, v) {
  await profil(t);
  const nom = await t.ou("(document.querySelector('.as-hero-measured h1,.as-hero-band-slim h1,header h1'))");
  /* Plus de barre du haut au doigt : seule l'encoche compte. */
  v("le pseudo est sous l'encoche", nom && nom.t >= Number(process.env.ENCOCHE || 0) + 8, nom);
  await photo(t, "profil");
  const un = await t.lis("location.hash");
  await t.lis("document.querySelector('.as-profile-tabs').scrollIntoView({block:'start'});scrollBy(0,-80)");
  await dors(500);
  await t.glisse(330, 560, 60, 565, 160);
  v("glisser change d'onglet", await t.attends(`location.hash!==${JSON.stringify(un)}`, 4000), await onglet(t));
  await dors(1200);
  await photo(t, "profil-glisse");
  await t.glisse(60, 560, 330, 565, 160);
  await dors(1200);
  await sansReste(t, v);
}

/* « Ma liste » amene a la liste, le bingo est carre, la carte musique suit la page
   et la page s'arrete au pied (23/12/2026, Luc). */
async function apercu(t, v) {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("aniscroll:profileBanner",JSON.stringify({kind:"color",color:"#243b55",music:{url:"${base}/x.mp3",title:"Essai",artist:"A",slug:"OP1",cover:null}}))}catch{}` });
  await pret(t);
  await t.va(base + "/en");
  await dors(1500);
  const lien = par("/list/i", ".as-tab");
  const EN_VUE = "(()=>{const e=document.querySelector('.as-profile-tabs');if(location.hash!=='#list'||!e)return false;const y=e.getBoundingClientRect().top;return y>=0&&y<200})()";
  await t.touche(lien);
  v("Ma liste ouvre la liste, en vue", await t.attends(EN_VUE, 20000), await t.lis("location.hash+' '+scrollY"));
  await dors(1500);
  await photo(t, "ma-liste");
  await t.touche("([...document.querySelectorAll('.as-profile-tabs button')][0])");
  await dors(1500);
  await t.lis("(scrollTo({top:0,behavior:'instant'}),0)");
  await dors(400);
  await t.touche(lien);
  v("aussi depuis le profil", await t.attends(EN_VUE, 5000), await t.lis("location.hash+' '+scrollY"));
  await t.touche("([...document.querySelectorAll('.as-profile-tabs button')][0])");
  await dors(1500);
  // La carte se place par le navigateur : aucun style ne change pendant le defilement.
  await t.lis("(window.__m=0,new MutationObserver((m)=>window.__m+=m.length).observe(document.querySelector('.as-music-corner'),{attributes:true,attributeFilter:['style']}),0)");
  const hauteurs = [];
  for (let k = 0; k < 30; k++) {
    await t.lis("(scrollBy({top:400,behavior:'instant'}),0)");
    await dors(140);
    hauteurs.push(await t.lis("[Math.round(document.querySelector('.as-music-corner').getBoundingClientRect().bottom),Math.round([...document.querySelectorAll('footer')].pop().getBoundingClientRect().top)]"));
  }
  /* La page grandit pendant qu'on descend, sans que le script ait eu le temps de suivre. */
  await t.lis("(scrollTo({top:300,behavior:'instant'}),0)");
  await dors(500);
  const carte = await t.lis(`new Promise(ok=>{const r=document.querySelector('.as-music-rail'),c=document.querySelector('.as-music-corner'),a=Math.round(c.getBoundingClientRect().bottom);r.style.height='500px';requestAnimationFrame(()=>ok([a,Math.round(c.getBoundingClientRect().bottom)]))})`);
  v("la carte musique reste a l'ecran quand son rail est en retard", carte[0] === carte[1], carte);
  await t.lis("(dispatchEvent(new Event('resize')),0)");
  v("la carte musique ne passe jamais sur le pied de page", hauteurs.every(([b, f]) => b <= f + 1), hauteurs.filter(([b, f]) => b > f + 1));
  v("et rien ne la replace par script", (await t.lis("window.__m")) === 0, await t.lis("window.__m"));
  await dors(600);
  await photo(t, "pied");
  await t.lis("(document.querySelector('[data-widget^=bingo]').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await dors(2200);
  const c = await t.lis("[...document.querySelectorAll('.as-bingo-cell')].map(e=>[e.offsetWidth,e.offsetHeight])");
  v("les cases du bingo sont carrees", c.length >= 9 && c.every(([w, h]) => Math.abs(w - h) <= 2), c.slice(0, 3));
  await photo(t, "bingo");
  await ouvre(t, v, ".as-bingo-cell", "case du bingo");
  await photo(t, "bingo-case");
  await t.lis("(history.back(),0)");
  await dors(900);
  // Tous les blocs : rien ne sort de sa carte sans pouvoir defiler.
  const sortis = await t.lis("[...document.querySelectorAll('[data-widget]')].flatMap(w=>{const r=w.getBoundingClientRect();return [...w.querySelectorAll('svg,img,button,span')].filter(e=>{const q=e.getBoundingClientRect();if(!q.width||getComputedStyle(e).visibility==='hidden'||e.closest('.as-heat-grid'))return false;for(let p=e.parentElement;p&&p!==w;p=p.parentElement){const o=getComputedStyle(p);if(/auto|scroll|hidden|clip/.test(o.overflowX+o.overflowY))return false}return q.right>r.right+1||q.left<r.left-1||q.bottom>r.bottom+1}).slice(0,3).map(e=>w.dataset.widget+' '+e.tagName+' '+(e.textContent||'').slice(0,20))})");
  v("rien ne sort d'un bloc", !sortis.length, sortis);
  await sansReste(t, v);
}

async function badges(t, v) {
  await profil(t);
  await t.touche(par("/^\\s*Badges/", ".as-profile-tabs button"));
  v("la grille des badges arrive", await t.attends("document.querySelectorAll('.as-badge-token').length>6", 15000));
  await dors(900);
  await photo(t, "badges");
  await t.touche(par("/rarit/i", "button"));
  if (await t.attends(`${PANNEAU}===1`, 3000)) {
    await dors(700);
    await photo(t, "badges-rarete");
    v("les choix de rarete font 44 px", (await t.lis("Math.min(...[...document.querySelectorAll('.as-dd-touch button')].map(b=>b.offsetHeight))")) >= 44);
    await ferme(t, v, "rarete");
  } else v("la rarete s'ouvre en panneau", false);
  // La pastille « 3/12 » (paliers) d'une suite de badges ouvre son detail.
  const PASTILLE = par("/tiers|paliers/i", "button");
  await t.lis(PASTILLE + ".scrollIntoView({block:'center'})");
  await dors(500);
  await ouvre(t, v, PASTILLE, "badge");
  await photo(t, "badge-ouvert");
  await ferme(t, v, "badge");
  await sansReste(t, v);
}

async function widgets(t, v) {
  await studio(t, v);
  await t.lis("document.querySelector('[data-widget]').scrollIntoView({block:'start'})");
  await dors(900);
  const cadre = await t.ou(".as-scene-screen");
  const w = await t.lis(`(()=>{const c=${JSON.stringify(cadre)};for(const e of document.querySelectorAll('[data-widget]')){const r=e.getBoundingClientRect();const y=Math.max(r.top,c.t)+40;if(y<Math.min(r.bottom,c.b)-20)return{x:r.left+r.width/2,y}}})()`);
  v("un bloc est visible dans le cadre", !!w);
  await t.doigt("touchStart", [[w.x, w.y]]);
  await dors(60);
  await t.doigt("touchEnd", []);
  v("un appui ouvre les reglages du bloc", await t.attends(`${PANNEAU}===1`, 4000));
  await dors(800);
  await photo(t, "bloc-reglages");
  v("le panneau passe devant le studio", await t.lis("(()=>{const p=document.querySelector('.as-sheet-root[data-open] .as-sheet').getBoundingClientRect();return!!document.elementFromPoint(p.x+p.width/2,p.y+60)?.closest('.as-sheet')})()"));
  const c = await t.ou(".as-sheet-root[data-open] .as-sheet");
  await t.doigt("touchStart", [[c.x, c.t + 50]]);
  await dors(40);
  await t.doigt("touchEnd", []);
  await dors(500);
  v("toucher dans le panneau ne le ferme pas", (await t.lis(PANNEAU)) === 1);
  const dd = await t.lis("!!document.querySelector('.as-sheet .le-dd-trigger')");
  if (dd) {
    await t.lis("document.querySelector('.as-sheet .le-dd-trigger').scrollIntoView({block:'center'})");
    await dors(300);
    await ouvre(t, v, ".as-sheet .le-dd-trigger", "liste de choix", 2);
    await photo(t, "bloc-choix");
    await ferme(t, v, "liste de choix");
  }
  await ferme(t, v, "reglages du bloc");
  // Appui long puis glisser : le bloc bouge, aucun panneau.
  await t.doigt("touchStart", [[w.x, w.y]]);
  await dors(600);
  await t.doigt("touchMove", [[w.x, w.y + 30]]);
  await dors(100);
  await t.doigt("touchMove", [[w.x, w.y + 60]]);
  await dors(100);
  await t.doigt("touchEnd", []);
  await dors(700);
  v("un appui long ne laisse pas de panneau", (await t.lis(PANNEAU)) === 0);
}

async function menus(t, v) {
  await studio(t, v);
  v("menu, barre et profil ne se chevauchent pas", !(await t.lis(SANS_CHEVAUCHER)).some(Boolean), await t.lis(SANS_CHEVAUCHER));
  for (const m of ["bg-color", "bg-image", "bg-video", "bg-upload", "layout", "widgets", "avatar", "badges", "music"]) {
    await menu(t, m);
    await photo(t, `studio-${t.w}-${m}`);
    const trop = await t.lis("[...document.querySelectorAll('.as-scene-ui-left button,.as-scene-ui-left input')].filter(e=>{if(e.closest('[aria-hidden=true]'))return false;const r=e.getBoundingClientRect();return r.width&&(r.right>innerWidth+1||r.left<-1)}).length");
    v(`${m} : rien hors de l'ecran`, trop === 0, trop);
    v(`${m} : champs a 16 px`, await t.lis("[...document.querySelectorAll('.as-scene-ui-left input:not([type=range]):not([type=file])')].every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)"));
  }
  if (t.h > t.w) {
    const g = await t.ou(".as-studio-grip");
    const avant = await t.ou(".as-scene-ui-left");
    await t.touche(".as-studio-grip");
    await dors(600);
    const apres = await t.ou(".as-scene-ui-left");
    v("la poignee agrandit le menu", apres.h > avant.h + 150, [avant.h, apres.h]);
    await photo(t, `studio-${t.w}-agrandi`);
    const g2 = await t.ou(".as-studio-grip");
    await t.glisse(g2.x, g2.y, g2.x, g2.y + 160, 180);
    await dors(600);
    const fin = await t.ou(".as-studio-grip");
    v("glisser vers le bas le reduit", Math.abs(fin.y - g.y) < 2, [fin.y, g.y]);
    // Il suit le doigt, puis finit sa course en ressort (26/12/2026).
    const haut = () => t.lis("document.querySelector('.as-scene-ui-left').firstElementChild.getBoundingClientRect().top");
    const repos = await haut();
    await t.doigt("touchStart", [[g.x, g.y]]);
    for (const d of [20, 60, 100]) { await t.doigt("touchMove", [[g.x, g.y - d]]); await dors(30); }
    const suivi = repos - (await haut());
    v("le menu suit le doigt", suivi > 70 && suivi < 105, suivi);
    await photo(t, `studio-${t.w}-tire`);
    await t.lis("(window.__h=[],(function f(){window.__h.push(document.querySelector('.as-scene-ui-left').firstElementChild.getBoundingClientRect().top);window.__h.length<60&&requestAnimationFrame(f)})(),0)");
    for (const d of [150, 210]) { await t.doigt("touchMove", [[g.x, g.y - d]]); await dors(30); }
    await t.doigt("touchEnd", []);
    await dors(1100);
    const pas = await t.lis("new Set(window.__h.map(Math.round)).size");
    v("il monte en plusieurs images, pas d'un coup", pas > 8, pas);
    v("et reste grand", (await haut()) < repos - 150 && await t.lis("document.querySelector('.as-scene-ui-left').hasAttribute('data-tall')&&!document.querySelector('.as-scene-ui-left').style.top"));
    let tete = await t.ou(".as-studio-head");
    await t.glisse(tete.x, tete.y, tete.x, tete.y + 90, 90);
    await dors(1000);
    v("un petit geste vif sur l'en-tete le redescend", Math.abs((await haut()) - repos) < 2, [await haut(), repos]);
    // Range tout en bas : seul son en-tete depasse, et le profil prend la place.
    const profilH = () => t.lis("document.querySelector('.as-scene-screen').getBoundingClientRect().height");
    const p0 = await profilH();
    const g3 = await t.ou(".as-studio-grip");
    await t.glisse(g3.x, g3.y, g3.x, g3.y + 330, 300);
    await dors(1200);
    const bas = await t.lis("(r=>r.height)(document.querySelector('.as-scene-ui-left').getBoundingClientRect())");
    v("tire vers le bas, il se range", bas > 50 && bas < 110, bas);
    v("et le profil grandit", (await profilH()) > p0 + 150, [p0, await profilH()]);
    await photo(t, `studio-${t.w}-range`);
    await t.touche(".as-studio-grip");
    await dors(1100);
    v("un appui le remonte", Math.abs((await haut()) - repos) < 2 && Math.abs((await profilH()) - p0) < 2, [await haut(), repos, await profilH(), p0]);
  }
  await t.touche(par("/^\\s*Cancel/"));
  v("Annuler rend le profil", await t.attends("!document.querySelector('.as-scene-ui-left')", 6000));
}

async function avatar(t, v) {
  await studio(t, v);
  await menu(t, "avatar");
  const liste = await t.lis("(()=>{const s=document.querySelector('.as-scene-ui-left .as-menu-body');return s.clientHeight})()");
  v("la liste des avatars garde de la place", liste >= 90, liste);
  await t.touche(par("/^\\s*Frame/", ".as-scene-ui-left button"));
  await dors(1800);
  if (await t.lis("!!document.querySelector('.as-scene-ui-left [aria-haspopup=listbox]')")) {
    await ouvre(t, v, ".as-scene-ui-left [aria-haspopup=listbox]", "tri des cadres");
    await photo(t, "cadres-tri");
    await t.touche(".as-sheet .as-list-opt:nth-child(2)");
    v("choisir un tri ferme", await t.attends(`${PANNEAU}===0`, 4000));
  }
  await dors(800);
  await photo(t, "cadres");
}

async function tablette(t, v) { await menus(t, v); }
tablette.options = { w: 820, h: 1180 };
async function couche(t, v) { await menus(t, v); }
couche.options = { w: 844, h: 390 };

const tous = { apercu, profil: lecture, badges, widgets, studio: menus, avatar, tablette, couche };
const seul = process.env.SEUL?.split(",");
const liste = Object.fromEntries(Object.entries(tous).filter(([n]) => !seul || seul.includes(n)).map(([n, f]) => {
  const g = async (t, v) => { await pret(t); await f(t, v); };
  g.options = f.options;
  return [n, g];
}));
const ko = await scenarios(liste, { photos });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
