/**
 * Les retouches du 26/12/2026, au doigt : apercu (son, lumieres), recommandations, graphe centre,
 * vignettes et barre des episodes, illustrations, affiche en grand, langue du compte, menu du studio.
 *   node tools/browser-check/mobile-retouches.mjs [base] [dossier-photos]
 * `SEUL=apercu,langue` n'en rejoue que quelques-uns.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { dors, scenarios } from "./telephone.mjs";

const BASE = process.argv[2] || "http://localhost:3124";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);
const avant = (t, source) => t.cdp("Page.addScriptToEvaluateOnNewDocument", { source });
const appuiLong = async (t, x, y) => { await t.doigt("touchStart", [[x, y]]); await dors(650); await t.doigt("touchEnd", []); };
const PANNEAU = "document.querySelector('.as-sheet-root[data-open] .as-apercu')";
const fiche = async (t, id = 154587) => {
  await t.va(`${BASE}/en/anime/${id}`);
  await t.attends("document.querySelector('.as-fiche-tabs')", 20000);
  await dors(1500);
};
const montre = (t, sel) => t.lis(`(${sel}.scrollIntoView({block:'center',behavior:'instant'}),0)`);
const onglet = async (t, nom) => {
  const o = `([...document.querySelectorAll('.as-fiche-tabs [role=tab]')].find(b=>${nom}.test(b.textContent)))`;
  await t.lis(`(${o}.scrollIntoView({inline:'center',block:'center',behavior:'instant'}),0)`);
  await dors(400);
  await t.touche(o);
};

/* Recommandations : l'appui long ouvre l'apercu, et tout ce qu'il contient. */
const apercu = async (t, v) => {
  await avant(t, "localStorage.setItem('ambient_lights','true')");
  await fiche(t);
  const reco = "([...document.querySelectorAll('.as-fade-x a[data-anime-preview]')].find(a=>{const r=a.getBoundingClientRect();return r.left>=0&&r.right<innerWidth}))";
  v("les recommandations sont des apercus", await t.attends(reco, 12000));
  v("le lecteur se prepare, cache", await t.attends("document.querySelector('.as-sheet-garde .as-apercu-video iframe')", 15000));
  /* Seul un vrai clic compte pour Safari ; et un appui muet ne prouve rien. */
  const SON = "document.querySelector('.as-apercu-video').dataset.son";
  await dors(1500);
  await t.lis("(document.body.dispatchEvent(new TouchEvent('touchend',{bubbles:true})),0)");
  const IF = "document.querySelector('.as-apercu-video iframe')";
  await t.lis("(window.__etats=[],addEventListener('message',e=>{try{const d=JSON.parse(e.data);const p=d.event==='onStateChange'?d.info:d.info?.playerState;if(p!==undefined)__etats.push(p)}catch{}}),0)");
  v("en attente : visible pour Safari, dans l'ecran", await t.lis(`(f=>{const r=f.getBoundingClientRect();return getComputedStyle(f).visibility==='visible'&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})(${IF})`));
  v("il ne prend aucun doigt", await t.lis(`(f=>{const r=f.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==f})(${IF})`));
  v("un doigt leve n'est pas un appui", (await t.lis(SON)) === "inconnu", await t.lis(SON));
  v("la video en attente joue", await t.attends("window.__etats.at(-1)===1", 20000), await t.lis("JSON.stringify(__etats)"));
  // Le lecteur met un moment a repondre : comme un visiteur, on touche plusieurs fois.
  for (let i = 0; i < 12 && (await t.lis(SON)) === "inconnu"; i++) { await t.lis("(document.body.click(),0)"); await dors(500); }
  v("un appui essaie, sans se croire autorise", (await t.lis(SON)) === "essaye", await t.lis(SON));
  v("puis la video en attente s'arrete", await t.attends("window.__etats.at(-1)===2", 3000), await t.lis("JSON.stringify(__etats)"));
  /* Trois appuis au plus, et rien ne tourne entre deux. */
  for (let i = 0; i < 4; i++) {
    await t.lis("(window.__etats.length=0,document.body.dispatchEvent(Object.assign(new Event('touchstart',{bubbles:true}),{touches:[{clientX:5,clientY:5}],changedTouches:[]})),0)");
    await dors(500);
    await t.lis("(document.body.click(),0)");
    await dors(1900);
    const e = JSON.parse(await t.lis("JSON.stringify(__etats)"));
    v(i < 2 ? `appui ${i + 2} : elle repart puis s'arrete` : "ensuite, plus rien ne tourne", i < 2 ? e.includes(1) && e.at(-1) === 2 : !e.includes(1), e);
    if (i === 2) break;
  }
  await montre(t, reco);
  await dors(900);
  const c = await t.ou(reco);
  await appuiLong(t, c.x, c.t + 60);
  v("l'appui long ouvre la bande-annonce", await t.attends(PANNEAU, 5000));
  v("pas de petit trait sur l'image", !(await t.lis("!!document.querySelector('.as-sheet-root[data-open] .as-sheet-handle')")));
  v("la video joue", await t.attends(`${PANNEAU}.querySelector('.as-apercu-video[data-joue]')`, 20000));
  v("avec le son", await t.attends(`${PANNEAU}.querySelector('.as-apercu-video[data-joue]:not([data-muet])')`, 6000));
  v("une seule video YouTube", (await t.lis("document.querySelectorAll('iframe').length")) === 1);
  const l = await t.lis("document.querySelector('.as-apercu-video iframe').offsetWidth");
  v("pas plus de trois fois sa taille", l > 1000 && l <= 390 * 3 * 1.6 + 1, l);
  await dors(1500);
  await photo(t, "apercu");
  /* Un autre anime : LE MEME lecteur, donc toujours le droit au son. */
  await t.lis("(document.querySelectorAll('.as-sheet-root iframe').forEach(f=>f.__meme=1),0)");
  await t.retour();
  v("ferme : silence et a l'arret", await t.attends("!document.querySelector('.as-sheet-root .as-apercu')&&!document.querySelector('.as-apercu-video').hasAttribute('data-joue')", 4000));
  const autre = "([...document.querySelectorAll('.as-fade-x a[data-anime-preview]')].filter(a=>{const r=a.getBoundingClientRect();return r.left>=0&&r.right<innerWidth}).at(-1))";
  await dors(500);
  const d = await t.ou(autre);
  await appuiLong(t, d.x, d.t + 60);
  v("le second joue, avec le son", await t.attends(`${PANNEAU}?.querySelector('.as-apercu-video[data-joue]:not([data-muet])')`, 20000));
  v("sans nouveau lecteur", await t.lis("[...document.querySelectorAll('.as-sheet-root iframe')].every(f=>f.__meme)&&document.querySelectorAll('.as-sheet-root iframe').length===1"));
  await photo(t, "apercu-2");
  /* Safari refuse : la video se met en pause des qu'on demande le son. */
  await t.retour();
  await dors(900);
  const f = await t.ou(autre);
  await appuiLong(t, f.x, f.t + 60);
  await t.attends("document.querySelector('.as-apercu-video[data-joue]')", 15000);
  // Une vraie pause, comme celle que Safari impose.
  await t.lis(`(document.querySelector('.as-apercu-video iframe').contentWindow.postMessage(JSON.stringify({event:'command',func:'pauseVideo',args:[]}),'https://www.youtube-nocookie.com'),0)`);
  v("refus : muet, mais la video continue", (await t.attends(SON + "==='refuse'", 3000)) && await t.attends("document.querySelector('.as-apercu-video[data-joue][data-muet]')", 4000));
  v("un bouton pour activer le son", await t.attends("document.querySelector('.as-apercu-touches .as-trailer-son')", 3000));
  await photo(t, "apercu-refus");
  await t.touche(".as-apercu-touches .as-trailer-son");
  v("l'appui suivant rend le son", await t.attends(SON + "==='oui'&&!document.querySelector('.as-apercu-video').dataset.muet", 5000), await t.lis(SON));
  const TOILE = "(c=>c?[...c.getContext('2d').getImageData(0,34,64,1).data].join():'')(document.querySelector('.as-apercu-couleurs[data-on] canvas'))";
  {
    v("les couleurs de la video sont la", await t.attends("document.querySelector('.as-apercu-couleurs[data-on]')", 8000));
    const avant = await t.lis(TOILE);
    await dors(2500);
    v("et elles changent avec elle", !!avant && (await t.lis(TOILE)) !== avant);
    await photo(t, "apercu-couleurs");
  }
  await t.touche(".as-apercu-touches button:last-of-type");
  v("le bouton du son coupe", await t.attends("document.querySelector('.as-apercu-video').dataset.muet", 3000));
  await t.touche(".as-apercu-touches button:last-of-type");
  v("et remet, sans se contredire", await t.attends("!document.querySelector('.as-apercu-video').dataset.muet", 3000));
};

/** Le son refuse : le bouton touche AUSSITOT suffit, et la page touchee ensuite recompte (27/12/2026). */
const son = async (t, v) => {
  await fiche(t);
  const reco = "(document.querySelector('.as-fade-x a[data-anime-preview]'))";
  await t.attends(reco, 12000);
  await montre(t, reco);
  await t.attends("document.querySelector('.as-sheet-garde .as-apercu-video iframe')", 15000);
  await dors(2500);
  const ETAT = "(e=>[e.dataset.son,!!e.dataset.muet,!!e.dataset.joue].join())(document.querySelector('.as-apercu-video'))";
  const PAUSE = `(document.querySelector('.as-apercu-video iframe').contentWindow.postMessage(JSON.stringify({event:'command',func:'pauseVideo',args:[]}),'https://www.youtube-nocookie.com'),0)`;
  const ouvre = async () => { const c = await t.ou(reco); await appuiLong(t, c.x, c.t + 60); await t.attends("document.querySelector('.as-apercu-video[data-joue]')", 20000); };
  /** Refus de Chrome lui-meme, ou une vraie pause au meme moment. */
  const refus = async () => { if (!(await t.lis(ETAT)).startsWith("refuse")) await t.lis(PAUSE); return t.attends(ETAT + ".startsWith('refuse')", 4000); };
  await ouvre();
  v("refuse", await refus());
  await dors(1200);
  await t.retour();
  await dors(900);
  await t.lis("(document.body.dispatchEvent(Object.assign(new Event('touchstart',{bubbles:true}),{touches:[{clientX:5,clientY:5}],changedTouches:[]})),0)");
  await dors(600);
  await t.lis("(document.body.click(),0)");
  v("ferme : l'appui sur la page recompte", await t.attends(ETAT + ".startsWith('essaye')", 2000), await t.lis(ETAT));
  await dors(900);
  await t.lis("(window.__b=0,new MutationObserver(()=>{const b=document.querySelector('.as-apercu-touches .as-trailer-son');if(b&&!window.__b){window.__b=1;b.click()}}).observe(document.body,{subtree:true,childList:true}),0)");
  await ouvre();
  if (!(await t.lis("window.__b"))) await t.lis(PAUSE);
  v("de nouveau refuse, le bouton touche aussitot", await t.attends("window.__b", 5000));
  v("un seul toucher suffit", await t.attends(ETAT + "==='oui,false,true'", 6000), await t.lis(ETAT));
  await dors(1500);
  v("et cela reste", (await t.lis(ETAT)) === "oui,false,true", await t.lis(ETAT));
};

const graphe = async (t, v) => {
  await fiche(t, 21);
  await t.attends("document.querySelector('.as-graph-embed')", 20000);
  await montre(t, "document.querySelector('.as-graph-embed')");
  await dors(2500);
  /* Ecart entre le milieu du cadre et celui de la carte de la fiche. */
  const ECART = "(()=>{const g=document.querySelector('.as-graph-embed').getBoundingClientRect();const c=document.querySelector('.as-graph-embed [data-ici]').getBoundingClientRect();return[Math.round(c.x+c.width/2-g.x-g.width/2),Math.round(c.y+c.height/2-g.y-g.height/2),Math.round(c.width)]})()";
  const a = await t.lis(ECART);
  v("l'anime de la fiche est au centre", Math.abs(a[0]) <= 2 && Math.abs(a[1]) <= 2, a);
  await photo(t, "graphe");
  const c = await t.ou(".as-graph-embed");
  await t.doigt("touchStart", [[c.x - 40, c.y], [c.x + 40, c.y]]);
  for (let i = 1; i <= 8; i++) { await t.doigt("touchMove", [[c.x - 40 - i * 8, c.y + i * 3], [c.x + 40 + i * 8, c.y + i * 3]]); await dors(20); }
  await t.doigt("touchEnd", []);
  await dors(600);
  v("le zoom a change", (await t.lis(ECART))[2] !== a[2]);
  for (const n of [1, 2]) {
    await t.touche("(document.querySelector('.as-graph-controls [data-depart]'))");
    await dors(500);
    const b = await t.lis(ECART);
    v(`appui ${n} sur la fleche : la vue de depart`, b.every((x, i) => Math.abs(x - a[i]) <= 2), [a, b]);
  }
};

const VIGN = "[...document.querySelectorAll('.as-ep-row img')]";
const episodes = async (t, v) => {
  await fiche(t);
  const t0 = Date.now();
  await onglet(t, "/^(Episodes|Épisodes)/");
  v("les lignes arrivent", await t.attends(`${VIGN}.length>3`, 15000));
  v("les vignettes aussi", await t.attends(`${VIGN}.slice(0,6).every(i=>i.complete&&i.naturalWidth)`, 8000));
  console.log("   vignettes de la fiche :", Date.now() - t0, "ms", JSON.stringify(await t.lis(`[${VIGN}[0].naturalWidth,${VIGN}[0].src]`)));
  await dors(600);
  await montre(t, "document.querySelector('.as-grip-host')");
  await dors(500);
  const g = await t.ou(".as-grip > div");
  v("la barre des episodes est la", g && g.h >= 48 && g.w > 0, g);
  await photo(t, "episodes");
  await t.glisse(g.x, g.y, g.x, g.y + 150, 300, 100);
  await dors(400);
  v("elle fait defiler la liste", (await t.lis("document.querySelector('.as-grip-host').scrollTop")) > 300);
  v("la page garde zero barre", !(await t.lis("[...document.querySelectorAll('.as-page-rail')].some(e=>e.offsetWidth&&getComputedStyle(e).display!=='none')")));
};

const illustrations = async (t, v) => {
  await fiche(t);
  await onglet(t, "/^(Artwork|Illustration)/i");
  const cases = "[...document.querySelectorAll('[class*=artworkCols] > button img')]";
  v("des illustrations", await t.attends(`${cases}.length>1`, 15000));
  await dors(1500);
  await t.lis(`(${cases}.at(-1).scrollIntoView({block:'center',behavior:'instant'}),0)`);
  await dors(800);
  const y = await t.lis("scrollY");
  await t.lis("(window.__min=1e9,addEventListener('scroll',()=>window.__min=Math.min(window.__min,scrollY)),0)");
  for (let i = 0; i < 3; i++) {
    await t.touche(`(${cases}.at(-1))`);
    v(`ouverture ${i + 1}`, await t.attends("document.querySelector('.as-viewer img')", 5000));
    await dors(1500);
    if (!i) {
      const l = await t.lis("[...document.querySelectorAll('.as-viewer img')].map(i=>i.naturalWidth)");
      v("aucune image geante", l.every((n) => n <= 1920), l);
      v("la page n'est pas figee en haut", (await t.lis("getComputedStyle(document.body).position")) !== "fixed" && (await t.lis("scrollY")) === y);
    }
    await t.touche(".as-viewer-bar button");
    v(`fermeture ${i + 1}`, await t.attends("!document.querySelector('.as-viewer')", 3000));
    await dors(700);
  }
  v("la page n'a pas bouge", (await t.lis("scrollY")) === y && (await t.lis("window.__min")) >= y - 2, [y, await t.lis("scrollY"), await t.lis("window.__min")]);
};

const affiche = async (t, v) => {
  await fiche(t);
  const P = ".as-pochette img";
  await montre(t, `document.querySelector('${P}')`);
  await dors(500);
  const avantR = await t.ou(P);
  /* A chaque image : l'arrondi visible, et si l'affiche deborde de l'ecran. */
  await t.lis("(window.__r=[],(function f(){const e=document.querySelector('.as-affiche > img');if(e){const c=getComputedStyle(e).clipPath,k=new DOMMatrixReadOnly(getComputedStyle(e).transform).a;window.__r.push((parseFloat((c.match(/round ([\\d.]+)/)||[])[1])||0)*k)}requestAnimationFrame(f)})(),0)");
  await t.touche(P);
  v("un appui l'agrandit", await t.attends("document.querySelector('.as-affiche > img')", 3000));
  await dors(700);
  const g = await t.ou(".as-affiche > img");
  v("elle prend l'ecran, sans deborder", g.w > 330 && g.w <= 390 && g.t >= 0 && g.b <= 844, g);
  await photo(t, "affiche");
  await t.touche(".as-affiche > img");
  await dors(150);
  await photo(t, "affiche-retour");
  v("un appui la ramene", await t.attends("!document.querySelector('.as-affiche')", 2000));
  const r = await t.lis("[window.__r.length,Math.min(...window.__r)]");
  v("les coins sont ronds a chaque image", r[0] > 10 && r[1] > 6, r);
  const apres = await t.ou(P);
  v("l'affiche est a sa place", Math.abs(apres.t - avantR.t) < 1 && (await t.lis(`getComputedStyle(document.querySelector('${P}')).visibility`)) === "visible");
  await dors(500);
  await appuiLong(t, avantR.x, avantR.y);
  await dors(700);
  v("rester appuye l'agrandit aussi, et elle reste", await t.lis("!!document.querySelector('.as-affiche')"));
  await t.glisse(195, 420, 200, 640, 200);
  v("tirer la ferme", await t.attends("!document.querySelector('.as-affiche')", 2000));
  await t.touche(P);
  await dors(700);
  await t.retour();
  v("le geste retour aussi", await t.attends("!document.querySelector('.as-affiche')", 2000));
};

/* Un compte regle sur VF, un telephone neuf : la langue arrive avec le compte. */
const faux = (reponse, compte) => `(()=>{const f=window.fetch,j=(o)=>new Response(JSON.stringify(o),{status:200,headers:{"content-type":"application/json"}});window.__src=[];
window.fetch=function(u,o){const s=String(u?.url||u);
if(s.includes("/api/auth/session"))return Promise.resolve(j(${compte ? '{user:{name:"Banc",id:"1",uid:"u1",version:"1.0.1",list:[],image:{large:""}},expires:"2099-01-01"}' : "{}"}));
if(s.includes("/api/v2/account/sync"))return new Promise(r=>setTimeout(()=>r(j({data:${JSON.stringify(reponse)},revs:{}})),1500));
if(s.includes("/api/v2/source")){window.__src.push(new URL(s,location.href).searchParams.get("server"));return new Promise(()=>{})}
return f.apply(this,arguments)}})()`;
const langue = async (t, v) => {
  await avant(t, faux([{ kind: "prefs", rev: 1, payload: { lang_pref_order: '["vf","vo","multi"]' } }], true));
  await t.va(`${BASE}/en/anime/watch/154587/watch?id=megaplay-154587-1&num=1`);
  v("la langue du compte arrive", await t.attends("localStorage.getItem('lang_pref_order')?.startsWith('[\"vf\"')", 20000));
  v("et la page demande un lecteur VF", await t.attends("window.__src.some(s=>/^(frembed|animesama-ansembed|voiranime-vidmoly)$/.test(s))", 8000), await t.lis("window.__src"));
  v("sans poser la question", !(await t.lis("[...document.querySelectorAll('.as-sheet-root[data-open]')].some(e=>/VOSTFR/.test(e.textContent))")));
};
const langueNeuve = async (t, v) => {
  await avant(t, faux([], false));
  await t.va(`${BASE}/en/anime/watch/154587/watch?id=megaplay-154587-1&num=1`);
  v("telephone neuf sans compte : la fenetre des langues s'ouvre", await t.attends("[...document.querySelectorAll('.as-sheet-root[data-open]')].some(e=>/VOSTFR/.test(e.textContent))", 15000));
  await dors(900);
  await photo(t, "langues");
};

const tous = { apercu, son, graphe, episodes, illustrations, affiche, langue, langueNeuve };
const choix = process.env.SEUL?.split(",");
process.exit((await scenarios(Object.fromEntries(Object.entries(tous).filter(([n]) => !choix || choix.includes(n))), { photos: PHOTOS })) ? 1 : 0);
