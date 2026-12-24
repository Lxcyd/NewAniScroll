/**
 * La fiche anime au doigt : fermeture en tirant, onglets, graphe, panneaux, images.
 *   node tools/browser-check/mobile-fiche.mjs [base] [dossier-photos]
 * `SEUL=tirer,onglets` n'en rejoue que quelques-uns.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { dors, scenarios } from "./telephone.mjs";

const BASE = process.argv[2] || "http://localhost:3124";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);
const FICHE = BASE + "/en/anime/154587";
const OUVERT = "document.querySelector('.as-sheet-root[data-open]')";
const FERME = "!document.querySelector('.as-sheet-root[data-open]')";
const CROIX = "([...document.querySelectorAll('.as-fiche-chrome button')].filter(b=>b.getClientRects().length).pop())";
const ONGLET = "document.querySelector('.as-fiche-tabs [aria-selected=true]')?.textContent";
const COUCHE = "typeof history.state?.__asLayer === 'number'";
const ouvre = async (t) => {
  await t.va(FICHE);
  const ok = await t.attends("document.querySelector('.as-fiche-tabs')", 20000);
  await dors(2200);
  return ok;
};
const onglet = async (t, n) => {
  await t.lis(`(document.querySelectorAll('.as-fiche-tabs [role=tab]')[${n}].scrollIntoView({inline:'center',block:'nearest',behavior:'instant'}),0)`);
  await dors(250);
  await t.touche(`([...document.querySelectorAll('.as-fiche-tabs [role=tab]')][${n}])`);
  await dors(900);
};
const montre = (t, sel, block = "center") => t.lis(`(document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({block:'${block}',behavior:'instant'}),0)`);

const tirer = async (t, v) => {
  await t.va(BASE + "/en/search/anime");
  const carte = "([...document.querySelectorAll('a[href*=\"/anime/\"]')].find(a=>/\\/anime\\/\\d+/.test(a.href)&&a.querySelector('img')&&a.getBoundingClientRect().top>150&&a.getBoundingClientRect().bottom<760))";
  await t.attends(carte, 25000);
  await dors(600);
  await t.touche(carte);
  v("la fiche s'ouvre", await t.attends("document.querySelector('.as-fiche-sheet .as-fiche-tabs')", 25000));
  await dors(2500);
  await t.glisse(190, 250, 190, 330, 350, 200);
  await dors(900);
  v("petit tirer : la fiche revient", await t.lis("(()=>{const e=document.querySelector('.as-fiche-sheet');return !!e&&Math.abs(e.getBoundingClientRect().top)<1&&!e.hasAttribute('data-pulled')})()"));
  await t.doigt("touchStart", [[190, 250]]);
  for (let i = 1; i <= 12; i++) { await t.doigt("touchMove", [[190, 250 + i * 18]]); await dors(16); }
  await photo(t, "tirer");
  const pris = await t.lis("(()=>{const e=document.querySelector('.as-fiche-sheet'),n=document.querySelector('.as-page'),b=document.querySelector('.as-tabbar').getBoundingClientRect(),r=e.getBoundingClientRect();return{top:r.top,l:r.width,cv:getComputedStyle(n).contentVisibility,barre:b.bottom}})()");
  v("la fiche suit le doigt", pris.top > 120, pris);
  v("elle garde toute sa largeur, la barre ne bouge pas", pris.l === t.w && Math.abs(pris.barre - t.h) < 1, pris);
  v("la page dessous est visible", pris.cv !== "hidden", pris);
  await t.doigt("touchMove", [[190, 620]]);
  await t.doigt("touchEnd", []);
  v("tirer franchement : la fiche se ferme", await t.attends("!document.querySelector('.as-fiche-sheet')", 4000));
  await dors(500);
  v("la recherche est revenue", (await t.lis("location.pathname")).includes("/search") && (await t.lis("getComputedStyle(document.querySelector('.as-page')).position")) !== "fixed");
  await photo(t, "apres-tirer");
};

/* Safari iOS fermait la page (22/12/2026) : un iframe YouTube de 71 600 px de
   large monte sur chaque fiche. Aucun iframe sans appui. ×100 depuis le 24/12/2026, a la demande de Luc. */
const bandeAnnonce = async (t, v) => {
  v("la fiche se charge", await ouvre(t));
  await dors(1500);
  v("aucun iframe a l'ouverture", (await t.lis("document.querySelectorAll('iframe').length")) === 0);
  const LECT = "document.querySelector('.as-trailer-player')";
  await montre(t, ".as-trailer-cover");
  v("a l'approche, le lecteur se monte", await t.attends("document.querySelector('iframe.vds-youtube')", 15000));
  v("un seul lecteur", (await t.lis("document.querySelectorAll('iframe').length")) === 1);
  v("le lecteur est pret", await t.attends(LECT + "?.hasAttribute('data-can-play')", 15000));
  const dessus = await t.lis("(()=>{const r=document.querySelector('.as-trailer-cover').getBoundingClientRect();return [.5,.15,.85].every(k=>document.elementFromPoint(r.left+r.width/2,r.top+r.height*k)?.closest('.as-trailer-cover'))})()");
  v("le doigt ne touche que notre vignette", dessus);
  v("rien ne joue sans appui", !(await t.lis(LECT + ".hasAttribute('data-playing')")));
  // Pas de capture ici : apres elle, Chrome sans ecran n'atteint plus l'iframe.
  const taille = await t.lis("(()=>{const e=document.querySelector('iframe.vds-youtube');return [e.offsetWidth,e.offsetHeight]})()");
  v("l'iframe nait a sa taille (x100, demande de Luc)", taille[0] > 30000 && taille[0] < 42000, taille);
  await t.touche(".as-trailer-cover");
  v("un appui : la vignette s'efface", await t.attends("!document.querySelector('.as-trailer-cover:not(.as-trailer-cover-off)')", 12000));
  v("la video joue, avec le son", await t.lis(`(p=>p.hasAttribute('data-playing')&&!p.hasAttribute('data-muted'))(${LECT})`));
  await dors(1500);
  const joue = await t.lis("(()=>{const e=document.querySelector('iframe.vds-youtube'),r=e.getBoundingClientRect(),c=document.querySelector('.as-trailer-cadre').getBoundingClientRect();return{l:e.offsetWidth,centre:Math.round(r.top+r.height/2-c.top-c.height/2),couvre:r.top<=c.top&&r.bottom>=c.bottom&&r.left<=c.left+1&&r.right>=c.right-1}})()");
  v("en lecture : l'interface de YouTube est hors du cadre", joue.l > 30000 && joue.l < 42000 && joue.couvre && Math.abs(joue.centre) <= 2, joue);
  v("la lumiere passe devant le fond de la fiche", await t.lis("(()=>{for(let p=document.querySelector('.as-trailer-cadre').parentElement;p;p=p.parentElement){const c=getComputedStyle(p);if(c.isolation==='isolate')return true;if(!/, 0\\)$/.test(c.backgroundColor))return false}return false})()"));
  await photo(t, "bande-annonce");
  await t.lis(`(${LECT}.pause?.(),scrollTo({top:0,behavior:'instant'}),0)`);
  await dors(600);
  // Appui trop tot : depart sans le son, et le bouton pour l'activer.
  await t.va(FICHE);
  await t.attends("document.querySelector('.as-trailer-cover')", 15000);
  await montre(t, ".as-trailer-cover");
  await t.touche(".as-trailer-cover");
  v("appui avant que le lecteur soit pret : la video part", await t.attends("!document.querySelector('.as-trailer-cover:not(.as-trailer-cover-off)')", 15000));
  if (await t.lis("!!document.querySelector('.as-trailer-son')")) {
    await dors(1200);
    await t.touche(".as-trailer-son");
    await dors(900);
    await photo(t, "bande-annonce-son");
    v("« Activer le son » rend le son", await t.lis(`!${LECT}.hasAttribute('data-muted')&&!document.querySelector('.as-trailer-son')`));
  } else v("le lecteur etait deja pret : son direct", await t.lis(`!${LECT}.hasAttribute('data-muted')`));
};

const onglets = async (t, v) => {
  v("la fiche se charge", await ouvre(t));
  await photo(t, "haut");
  const croix = await t.ou(CROIX);
  await t.glisse(320, 700, 90, 705, 180);
  await dors(900);
  v("glisser a gauche : Episodes", /^Episodes/.test(await t.lis(ONGLET)), await t.lis(ONGLET));
  v("le contenu est en place", await t.lis("(()=>{const b=document.querySelector('.as-fiche-tabs').nextElementSibling;return Math.abs(b.getBoundingClientRect().left)<1})()"));
  await montre(t, ".as-fiche-tabs", "start");
  await t.lis("window.scrollBy({top:260,behavior:'instant'})");
  await dors(300);
  const barre = await t.ou(".as-fiche-tabs");
  v("les onglets defilent avec la page", barre.b < 0, barre);
  v("la croix ne bouge pas", Math.abs((await t.ou(CROIX)).y - croix.y) < 1, croix);
  await photo(t, "episodes");
  await t.glisse(320, 250, 90, 255, 180);
  await dors(900);
  v("puis Scores", /^Scores/.test(await t.lis(ONGLET)), await t.lis(ONGLET));
  const b2 = await t.lis("(()=>{const a=document.querySelector('.as-fiche-tabs'),b=a.nextElementSibling;return b.getBoundingClientRect().top-a.getBoundingClientRect().bottom})()");
  v("le nouvel onglet commence en haut", Math.abs(b2) < 30, b2);
  await photo(t, "scores");
  await t.glisse(90, 300, 320, 305, 180);
  await dors(900);
  v("glisser a droite : retour a Episodes", /^Episodes/.test(await t.lis(ONGLET)), await t.lis(ONGLET));
  await t.glisse(190, 600, 200, 380, 200);
  await dors(500);
  v("glisser vertical : l'onglet ne change pas", /^Episodes/.test(await t.lis(ONGLET)));
  // Annule avant la fin : Chrome sans ecran ferait sinon son propre retour.
  await t.doigt("touchStart", [[6, 300]]);
  for (let i = 1; i <= 8; i++) { await t.doigt("touchMove", [[6 + i * 20, 301]]); await dors(16); }
  v("le bord gauche ne deplace rien", await t.lis("(()=>{const b=document.querySelector('.as-fiche-tabs').nextElementSibling;return Math.abs(b.getBoundingClientRect().left)<1})()"));
  await t.doigt("touchCancel", []);
  await dors(500);
  v("le bord gauche est laisse a Safari", /^Episodes/.test(await t.lis(ONGLET)));
  await onglet(t, 3);
  await photo(t, "personnages");
  v("aucun debordement horizontal", (await t.lis("document.documentElement.scrollWidth")) <= t.w);
};

const graphe = async (t, v) => {
  await ouvre(t);
  await montre(t, ".as-graph-embed");
  await dors(2500);
  await photo(t, "graphe");
  v("les affiches sont chargees", (await t.lis("[...document.querySelectorAll('.as-graph-embed img')].filter(i=>i.naturalWidth).length")) > 0);
  await t.lis("(window.__vu=0,addEventListener('popstate',()=>__vu++),0)");
  const ouEst = () => t.lis("[Math.round(scrollY),document.querySelector('.as-graph-plateau > div:not(.as-graph-controls)').style.transform]");
  // Le doigt pose sur une affiche : le graphe suit tout de suite, la page ne bouge pas.
  const im = await t.lis("(()=>{const b=document.querySelector('.as-graph-embed').getBoundingClientRect();const i=[...document.querySelectorAll('.as-graph-embed img')].map(e=>e.getBoundingClientRect()).find(r=>r.width>20&&r.left>b.left&&r.right<b.right&&r.top>b.top&&r.bottom<b.bottom);return i&&[i.left+i.width/2,i.top+i.height/2]})()");
  v("une affiche ou poser le doigt", !!im);
  const g0 = await ouEst();
  await t.glisse(im[0], im[1], im[0] - 60, im[1] - 90, 300, 0, 20);
  await dors(700);
  const g1 = await ouEst();
  const d = (s) => s.match(/-?[\d.]+/g).map(Number);
  v("depuis une affiche, il suit le doigt jusqu'au bout", g1[0] === g0[0] && Math.abs(d(g1[1])[1] - d(g0[1])[1] + 90) < 30, [g0, g1]);
  await montre(t, ".as-graph-embed");
  await dors(500);
  await t.glisse(300, 480, 140, 482, 200);
  await dors(700);
  v("glisser horizontal sur le graphe : l'onglet reste", /^Overview/.test(await t.lis(ONGLET)));
  await t.touche(".as-graph-filter-btn");
  v("les filtres montent du bas", await t.attends(OUVERT, 5000));
  await dors(800);
  await photo(t, "graphe-filtres");
  await t.retour();
  v("retour : filtres fermes", await t.attends(FERME, 4000));
  await dors(500);
  v("Next n'a pas vu ce retour, la page n'a pas bouge", (await t.lis("__vu")) === 0 && (await t.lis("scrollY")) > 100, [await t.lis("__vu"), await t.lis("scrollY")]);
  await montre(t, ".as-graph-embed");
  await dors(400);
  await t.lis("(window.__vu=0,0)");
  // Au bord du graphe, un nouveau glissement rend la page : on n'y reste pas coince.
  const b0 = await t.lis("scrollY");
  const g = await t.ou(".as-graph-embed");
  for (let k = 0; k < 14 && (await t.lis("scrollY")) === b0; k++) await t.glisse(200, g.y + 100, 200, g.y - 100, 120);
  await dors(500);
  v("arrive au bord, la page defile", (await t.lis("scrollY")) > b0 + 30, [b0, await t.lis("scrollY")]);
  const plein = "(document.querySelector('.as-graph-controls [data-plein]'))";
  await t.lis(`(${plein}.scrollIntoView({block:'center',behavior:'instant'}),0)`);
  await dors(400);
  await t.touche(plein);
  v("plein ecran : entree d'historique", await t.attends(COUCHE, 4000));
  await dors(1200);
  await photo(t, "graphe-plein");
  v("rien hors de l'ecran", await t.lis("[...document.querySelectorAll('.as-graph-tools button,.as-graph-controls button')].every(b=>{const r=b.getBoundingClientRect();return !r.width||(r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight)})"));
  await t.touche(".as-graph-filter-btn");
  v("filtres par-dessus le plein ecran", await t.attends(OUVERT, 5000));
  await dors(800);
  await photo(t, "graphe-plein-filtres");
  await t.retour();
  await t.attends(FERME, 4000);
  await dors(500);
  await t.retour();
  await dors(900);
  v("retour : plein ecran ferme, fiche toujours la", !(await t.lis(COUCHE)) && (await t.lis("!!document.querySelector('.as-fiche-sheet')")));
};

const images = async (t, v) => {
  await ouvre(t);
  await onglet(t, 4);
  await dors(2500);
  await photo(t, "images");
  const vignette = "([...document.querySelector('.as-fiche-tabs').nextElementSibling.querySelectorAll('button')].filter(b=>b.querySelector('img')&&b.getBoundingClientRect().height>100)[0])";
  if (!(await t.lis(`!!${vignette}`))) return v("une image a ouvrir", false);
  await t.lis(`(${vignette}.scrollIntoView({block:"center",behavior:"instant"}),0)`);
  await dors(700);
  await t.touche(vignette);
  v("l'image s'ouvre en plein ecran", await t.attends("document.querySelector('.as-viewer')", 4000));
  await dors(1500);
  await photo(t, "image-ouverte");
  const nb = await t.lis("document.querySelectorAll('.as-viewer-slide').length");
  const pos = "Math.round(document.querySelector('.as-viewer-strip').scrollLeft/innerWidth)";
  if (nb > 1) {
    const avant = await t.lis(pos);
    const s = avant < nb - 1 ? 1 : -1;
    await t.glisse(195 + 130 * s, 420, 195 - 130 * s, 422, 160);
    await dors(900);
    v("glisser : image suivante", (await t.lis(pos)) === avant + s, [avant, await t.lis(pos), nb]);
  }
  const tape = async () => { await t.doigt("touchStart", [[200, 420]]); await dors(30); await t.doigt("touchEnd", []); };
  await tape(); await dors(90); await tape();
  await dors(500);
  v("double appui : zoom", /scale\(2\.5\)/.test(await t.lis("[...document.querySelectorAll('.as-viewer-slide img')].map(i=>i.style.transform).join()")));
  await tape(); await dors(90); await tape();
  await dors(500);
  await t.glisse(200, 350, 205, 640, 200);
  v("tirer : l'image se ferme", await t.attends("!document.querySelector('.as-viewer')", 4000));
  await dors(500);
  v("la fiche reste ouverte, sans entree morte", (await t.lis("!!document.querySelector('.as-fiche-sheet')")) && !(await t.lis(COUCHE)));
};

const panneaux = async (t, v) => {
  await ouvre(t);
  await onglet(t, 2);
  await dors(600);
  const plein = "([...document.querySelectorAll('.as-touch-44')].at(-1))";
  await t.lis(`(${plein}.scrollIntoView({block:'center',behavior:'instant'}),0)`);
  await dors(400);
  await t.touche(plein);
  v("notes en plein ecran", await t.attends("document.querySelector('.as-fs-inner')", 4000));
  await dors(800);
  await photo(t, "notes-plein");
  const avant = await t.lis("document.querySelector('.as-fs-inner [style*=zoom]')?.style.zoom");
  await t.doigt("touchStart", [[150, 420], [240, 420]]);
  for (let i = 1; i <= 10; i++) { await t.doigt("touchMove", [[150 - i * 6, 420], [240 + i * 6, 420]]); await dors(16); }
  await t.doigt("touchEnd", []);
  await dors(300);
  const apres = await t.lis("document.querySelector('.as-fs-inner [style*=zoom]')?.style.zoom");
  v("pincer agrandit", Number(apres) > Number(avant) * 1.5, [avant, apres]);
  await t.retour();
  v("retour ferme le plein ecran", await t.attends("!document.querySelector('.as-fs-inner')", 4000));
  await dors(500);
  await onglet(t, 1);
  await photo(t, "episodes-haut");
  const themes = "([...document.querySelectorAll('.as-fiche-sheet button')].find(b=>/Opening|OP.?\\/.?ED/.test(b.textContent)))";
  if (await t.attends(themes, 6000)) await t.touche(themes);
  await dors(700);
  const theme = "([...document.querySelectorAll('.as-fiche-sheet button')].find(b=>/^(OP|ED)\\d*/.test(b.textContent.trim())))";
  if (await t.attends(theme, 8000)) {
    await t.lis(`(${theme}.scrollIntoView({block:'center',behavior:'instant'}),0)`);
    await dors(500);
    await photo(t, "oped");
    await t.touche(theme);
    v("OP/ED : monte du bas", await t.attends(OUVERT, 5000));
    await dors(1200);
    await photo(t, "oped-panneau");
    await t.retour();
    v("OP/ED : retour ferme", await t.attends(FERME, 4000));
  } else v("OP/ED present", false);
};

const seul = process.env.SEUL?.split(",");
const tous = { onglets, graphe, images, panneaux, tirer, bandeAnnonce };
const ko = await scenarios(seul ? Object.fromEntries(Object.entries(tous).filter(([n]) => seul.includes(n))) : tous, { photos: PHOTOS });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
