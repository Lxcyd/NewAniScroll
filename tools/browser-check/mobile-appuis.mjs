/**
 * Au doigt (24/12/2026) : l'appui long sur un anime, les rangees de l'accueil, le
 * heros couche, les pochettes sans grande image, la bande-annonce sans bouton de
 * YouTube. (Menus et volume du lecteur : mobile-lecteur.mjs.)
 *   node tools/browser-check/mobile-appuis.mjs [base] [dossier-photos]
 * `SEUL=apercu,bande` n'en rejoue que quelques-uns.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { dors, scenarios } from "./telephone.mjs";

const BASE = process.argv[2] || "http://localhost:3124";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);
const appuiLong = async (t, x, y) => {
  await t.doigt("touchStart", [[x, y]]);
  await dors(650);
  await t.doigt("touchEnd", []);
};
const POCHETTE = "([...document.querySelectorAll('[data-anime-preview] img')].map(i=>i.closest('[data-anime-preview]')).find(e=>{const r=e.getBoundingClientRect();return r.width>90&&r.left>=0&&r.right<innerWidth&&r.top>80&&r.bottom<innerHeight-90}))";
const PANNEAU = "document.querySelector('.as-sheet-root[data-open] .as-apercu')";

const apercu = async (t, v) => {
  await t.va(BASE + "/en/search/anime");
  v("des pochettes", await t.attends(POCHETTE, 25000));
  await dors(1200);
  const id = await t.lis(`${POCHETTE}.getAttribute('data-anime-preview')`);
  const c = await t.ou(POCHETTE);
  const chemin = await t.lis("location.pathname");
  const ouvre = async () => {
    await appuiLong(t, c.x, c.y);
    const ok = await t.attends(PANNEAU, 4000);
    await dors(1500);
    return ok;
  };
  v("l'appui long ouvre le panneau", await ouvre());
  v("sans quitter la page", (await t.lis("location.pathname")) === chemin);
  const BOUTONS = `[...${PANNEAU}.querySelectorAll('.as-apercu-corps :is(button, a)')]`;
  v("les boutons de la carte du PC, ni partager ni copier", await t.lis(`${BOUTONS}.length>=4&&!/share|copy|partager|copier/i.test(${PANNEAU}.innerText)`), await t.lis(`${BOUTONS}.map(b=>b.getAttribute('aria-label')||b.innerText.slice(0,20))`));
  v("aucune carte flottante", !(await t.lis("!!document.querySelector('.as-preview-root')")));
  await photo(t, "apercu");
  if (await t.attends(`${PANNEAU}.querySelector('.as-apercu-video[data-vue]')`, 20000)) {
    v("la bande-annonce part seule, puis avec le son", await t.attends(`${PANNEAU}.querySelector('.as-apercu-video[data-joue]:not([data-muet])')`, 20000));
    v("la vignette s'efface une fois YouTube range", await t.attends(`!!${PANNEAU}.querySelector('.as-apercu-touches')`, 12000));
    await dors(600);
    await photo(t, "apercu-video");
    v("lumieres au bord haut", await t.lis("!!document.querySelector('.as-apercu-lumiere')?.children.length"));
    await t.touche(`(${PANNEAU}.querySelector('.as-apercu-touches > button:last-child'))`);
    v("le bouton coupe le son", await t.attends(`${PANNEAU}.querySelector('.as-apercu-video').hasAttribute('data-muet')`, 4000));
  }
  await t.touche(`(${PANNEAU}.querySelector('.as-apercu-corps .as-preview-iconbtn:last-of-type'))`);
  v("liste : l'editeur", await t.attends("document.querySelector('.list-editor-save-btn')", 8000));
  await dors(900);
  await t.retour();
  v("retour : il se ferme", await t.attends("!document.querySelector('.as-sheet-root')", 5000));
  await dors(600);
  await ouvre();
  await t.touche(`(${PANNEAU}.querySelector('.as-apercu-corps a[href$="/anime/${id}"]'))`);
  v("titre : la fiche", await t.attends(`location.pathname.includes('/anime/${id}')&&document.querySelector('.as-fiche-sheet .as-fiche-tabs')`, 20000));
  await dors(1500);
  v("le panneau est parti", !(await t.lis("!!document.querySelector('.as-sheet-root')")));
  await t.touche("([...document.querySelectorAll('.as-fiche-chrome button')].pop())");
  v("croix : la page de depart", await t.attends(`location.pathname===${JSON.stringify(chemin)}&&!document.querySelector('.as-fiche-sheet')`, 6000));
};

/* Un faux compte, cote navigateur seulement : ni AniList ni la base ne sont lus. */
const EN_COURS = [[21, "One Piece", 12], [178005, "Un titre assez long pour prendre toute la largeur", 7], [154587, "Frieren", 9], [16498, "Attack on Titan", 1165], [1535, "Death Note", 3]]
  .map(([id, nom, ep], i) => ({ progress: Math.max(0, ep - 1 - (i % 3)), mediaId: id, status: "CURRENT", media: { id, status: "RELEASING", episodes: null, title: { romaji: nom, english: nom, userPreferred: nom }, coverImage: { large: "", extraLarge: "" }, nextAiringEpisode: { episode: ep, timeUntilAiring: [86000, 5 * 86400 + 80000, 3000, 7100, 23 * 3600][i] } } }));
const COMPTE = `(()=>{localStorage.setItem("aniscroll:lang","fr");const f=window.fetch;const j=(o)=>Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{"content-type":"application/json"}}));
window.fetch=function(u,o){const s=String(u?.url||u);
if(s.includes("/api/auth/session"))return j({user:{name:"Banc",id:1,token:"x",version:"1.0.1",list:[],image:{large:""}},expires:"2099-01-01"});
if(s.includes("/api/user")||s.includes("/api/v2/notif"))return j({});
if(s.includes("graphql.anilist.co")){const q=String(o?.body||"");return j({data:{Page:{recommendations:[]},anime:{lists:[{status:"CURRENT",name:"Watching",entries:${JSON.stringify(EN_COURS)}}]}}})}
return f.apply(this,arguments)}})()`;

const accueil = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: COMPTE });
  await t.va(BASE + "/en");
  await t.attends("document.querySelector('[data-rangee=series]')", 30000);
  await dors(1500);
  await t.lis("(document.querySelector('[data-rangee=series] [data-onglet=encours]')?.click(),0)");
  v("animes en cours", await t.attends("document.querySelector('[data-rangee=series][data-onglet=encours] .as-large')", 5000));
  // La fenetre d'une premiere connexion couvrirait la page.
  if (await t.attends("document.querySelector('.as-sheet-root[data-open]')", 3000)) { await dors(500); await t.retour(); await t.attends("!document.querySelector('.as-sheet-root')", 4000); }
  await dors(1500);
  await t.lis("(document.querySelector('[data-rangee=series][data-onglet=encours] .as-large').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await dors(1200);
  await photo(t, "encours");
  const c = await t.ou("[data-rangee=series][data-onglet=encours] .as-large");
  const X = "(()=>{let e=document.querySelector('[data-rangee=series][data-onglet=encours] .as-large');while(e&&!(e.scrollWidth>e.clientWidth+40&&/auto|scroll/.test(getComputedStyle(e).overflowX)))e=e.parentElement;return e.scrollLeft})()";
  const x0 = await t.lis(X);
  await t.glisse(Math.min(300, c.x + 90), c.y, 40, c.y, 180);
  await dors(700);
  v("la rangee defile depuis le milieu d'une carte", (await t.lis(X)) > x0 + 60, [x0, await t.lis(X)]);
  const l = await t.lis("[...document.querySelectorAll('[data-rangee=series][data-onglet=encours] .as-large .as-etiquette')].map(p=>[p.innerText,p.getClientRects().length===1&&p.offsetHeight<30,p.scrollWidth<=p.clientWidth+1])");
  v("l'episode et le delai, entiers", l.length > 0 && l.every((x) => x[1] && x[2]), l);
};

const couche = async (t, v) => {
  await t.va(BASE + "/en");
  await t.attends("document.querySelector('.as-hero-box img')", 20000);
  await dors(1500);
  const i = await t.lis("(()=>{const e=document.querySelector('.as-hero-box img');return [e.currentSrc,e.naturalWidth/e.naturalHeight]})()");
  v("couche, l'image large", i[1] > 1.4, i);
  await photo(t, "accueil-couche");
};

/** Deux titres dont AniList n'a pas de grande pochette. */
const pochettes = async (t, v) => {
  await t.va(BASE + "/en/search/anime");
  await t.attends(POCHETTE, 25000);
  await dors(2500);
  const jeux = await t.lis("[...new Set([...document.querySelectorAll('img[srcset]')].map(i=>i.srcset))]");
  const vues = await t.lis("[...document.querySelectorAll('[data-anime-preview] img')].filter(i=>{const r=i.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0}).map(i=>[i.currentSrc,i.complete&&i.naturalWidth])");
  v("toutes les pochettes visibles sont la", vues.length > 2 && vues.every((x) => x[1] > 0), vues);
  v("de vraies grandes images", jeux.length > 2);
};

const bande = async (t, v) => {
  await t.va(BASE + "/en/anime/154587");
  v("la fiche", await t.attends("document.querySelector('.as-trailer-cover')", 25000));
  await dors(1500);
  await t.lis("(document.querySelector('.as-trailer-cover').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await t.attends("document.querySelector('.as-trailer-player[data-can-play]')", 15000);
  const c = await t.ou(".as-trailer-cadre");
  v("le doigt tombe sur notre vignette", await t.lis(`!!document.elementFromPoint(${c.x},${c.y}).closest('.as-trailer-cover')`));
  await t.touche(".as-trailer-cover");
  v("elle part", await t.attends("document.querySelector('.as-trailer-player[data-playing]')&&!document.querySelector('.as-trailer-cover:not(.as-trailer-cover-off)')", 15000));
  v("YouTube n'a jamais eu le doigt", await t.lis("document.activeElement?.tagName!=='IFRAME'"));
  await dors(400);
  await photo(t, "bande-0");
  await dors(2600);
  await photo(t, "bande-3s");
  v("avec le son, ou le bouton pour l'activer", await t.lis("!document.querySelector('.as-trailer-player').hasAttribute('data-muted')||!!document.querySelector('.as-trailer-son')"));
  /* Le refus de Safari, joue a la main : « Activer le son » laisse passer le doigt. */
  await t.lis("(sessionStorage.setItem('aniscroll:trailer-son-refuse','1'),0)");
  await t.va(BASE + "/en/anime/154587");
  await t.attends("document.querySelector('.as-trailer-cover')", 25000);
  await dors(1500);
  await t.lis("(document.querySelector('.as-trailer-cover').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await t.attends("document.querySelector('.as-trailer-player[data-can-play]')", 15000);
  await t.touche(".as-trailer-cover");
  v("refus : « Activer le son »", await t.attends("document.querySelector('.as-trailer-son')", 15000));
  await dors(900);
  await t.touche(".as-trailer-son");
  // Pas de photo avant cet appui : Chrome sans ecran n'y retrouve plus l'iframe.
  v("un appui le rend", await t.attends("!document.querySelector('.as-trailer-son')&&!document.querySelector('.as-trailer-player').hasAttribute('data-muted')", 6000), await t.lis("[!!document.querySelector('.as-trailer-son'),document.querySelector('.as-trailer-player').className,document.querySelector('.as-trailer-player').hasAttribute('data-muted'),document.activeElement?.tagName,localStorage.getItem('aniscroll:muted')]"));
  await dors(1200);
  v("et la video continue", await t.lis("document.querySelector('.as-trailer-player').hasAttribute('data-playing')"));
};

const enc = (f, o = {}) => Object.assign(f, { options: { encoche: 47, ...o } });
const tous = { apercu: enc(apercu), accueil: enc(accueil), couche: enc(couche, { w: 844, h: 390 }), pochettes: enc(pochettes), bande: enc(bande) };
const seuls = process.env.SEUL?.split(",");
const ko = await scenarios(seuls ? Object.fromEntries(Object.entries(tous).filter(([n]) => seuls.includes(n))) : tous, { photos: PHOTOS });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
