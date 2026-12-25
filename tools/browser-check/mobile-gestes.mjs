/**
 * Les gestes des panneaux du bas, joues au doigt (docs/mobile/GESTES.md).
 *   node tools/browser-check/mobile-gestes.mjs [base] [dossier-photos]
 * Environ une minute ; sortie 1 au premier comportement casse.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { dors, scenarios } from "./telephone.mjs";

const BASE = process.argv[2] || "http://localhost:3124";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);

const AVATAR = ".as-tab-profil";
const OUVERT = "document.querySelector('.as-sheet-root[data-open]')";
// Ferme = plus de panneau OUVERT. Son demontage suit l'animation : sans carte
// graphique et a trois navigateurs, il peut tarder (seul : ~0,5 s, mesure).
const FERME = "!document.querySelector('.as-sheet-root[data-open]')";
const COUCHE = "typeof history.state?.__asLayer === 'number'";
const ouvreCompte = async (t) => { await t.touche(AVATAR); const ok = await t.attends(OUVERT, 15000); await dors(700); return ok; };
// Le panneau OUVERT : celui des notifications reste dans la page, cache (`garde`).
const poignee = (t) => t.ou(".as-sheet-root[data-open] .as-sheet-handle");
const panneau = async (t, v) => {
  await t.va(BASE + "/en/settings");
  await t.lis("window.scrollTo({top:300,behavior:\"instant\"})");
  // Une notification de badge arrive en haut, sous l'appui « sur le fond ».
  await t.lis("(()=>{const s=document.createElement('style');s.textContent='[class*=as-ach]{pointer-events:none!important}';document.head.append(s);return 0})()");
  const y = await t.lis("scrollY");
  v("l'avatar ouvre le panneau", await ouvreCompte(t));
  await photo(t, "compte");
  v("une entree d'historique est posee", await t.lis(COUCHE));
  const bas = await t.ou(".as-sheet-root[data-open] .as-sheet");
  v("colle au bas de l'ecran", Math.abs(bas.b - t.h) < 2, bas);

  await t.glisse(190, 120, 190, 400, 200);
  v("la page dessous ne defile pas", (await t.lis("scrollY")) === y, await t.lis("scrollY"));

  let p = await poignee(t);
  await t.glisse(p.x, p.y, p.x, p.y + 60, 300, 150);
  await dors(600);
  v("petit glisser lent : revient en place", (await t.lis(OUVERT + "!=null")) && Math.abs((await t.ou(".as-sheet-root[data-open] .as-sheet")).b - t.h) < 2);
  p = await poignee(t);
  await t.glisse(p.x, p.y, p.x, p.y - 200, 200, 120);
  await dors(700);
  v("tire vers le haut : elastique, revient", Math.abs((await t.ou(".as-sheet-root[data-open] .as-sheet")).b - t.h) < 2);
  p = await poignee(t);
  await t.glisse(p.x, p.y, p.x, p.y + 130, 90, 0, 4);
  v("lance vers le bas : se ferme", await t.attends(FERME, 5000));
  await dors(600);
  v("l'entree d'historique est retiree", !(await t.lis(COUCHE)));
  v("toujours sur la page, au meme defilement", (await t.lis("location.pathname")).endsWith("/settings") && (await t.lis("scrollY")) === y, await t.lis("scrollY"));

  await ouvreCompte(t);
  const avant = t.requetes.length;
  await t.retour();
  v("geste retour : se ferme", await t.attends(FERME, 5000));
  await dors(500);
  v("sans recharger la page", !t.requetes.slice(avant).some((u) => u.includes("/_next/data/")) && (await t.lis("location.pathname")).endsWith("/settings"));

  await ouvreCompte(t);
  await t.glisse(190, 60, 190, 61, 30, 0, 1);
  v("appui sur le fond : se ferme", await t.attends(FERME, 5000));
  await dors(500);
  // Fermer puis revenir a la main avant que l'entree soit retiree.
  await ouvreCompte(t);
  await t.glisse(190, 60, 190, 61, 30, 0, 1);
  await dors(60);
  await t.retour();
  await dors(900);
  v("fond puis retour immediat : on reste sur la page", (await t.lis("location.pathname")).endsWith("/settings") && !(await t.lis(COUCHE)));
};

const enchaine = async (t, v) => {
  await t.va(BASE + "/en/schedule");
  await ouvreCompte(t);
  await t.touche("(document.querySelector('.as-sheet nav button'))");
  v("menu -> connexion : le panneau change", await t.attends("document.querySelector('.as-sheet-root[data-open] form')", 15000));
  await dors(900);
  await photo(t, "connexion");
  v("un seul panneau reste", (await t.lis("document.querySelectorAll('.as-sheet-root').length")) === 1);
  v("champs a 16 px (Safari ne zoome pas)", (await t.lis("Math.min(...[...document.querySelectorAll('.as-sheet input')].map(i=>parseFloat(getComputedStyle(i).fontSize)))")) >= 16);
  await t.retour();
  v("un seul retour ferme la connexion", await t.attends(FERME, 5000));
  await dors(500);
  v("et l'on est toujours au programme", (await t.lis("location.pathname")).endsWith("/schedule") && !(await t.lis(COUCHE)));

  await ouvreCompte(t);
  await t.touche("(document.querySelector('.as-sheet nav a[href*=settings]'))");
  v("un lien du panneau navigue", await t.attends("location.pathname.endsWith('/settings')", 30000));
  await dors(1200);
  v("la page visee reste affichee", (await t.lis("location.pathname")).endsWith("/settings"));
  await t.retour();
  v("retour : page d'avant", await t.attends("location.pathname.endsWith('/schedule')", 15000));
  await dors(1200);
  v("sans entree morte ni panneau", (await t.lis("location.pathname")).endsWith("/schedule") && (await t.lis(FERME)));

  for (const [nom, sel] of [["notifications", "document.querySelectorAll('.as-sheet nav .grid button')[document.querySelectorAll('.as-sheet nav .grid button').length-1]"], ["nouveautes", "document.querySelector('.as-sheet nav .divide-y > button')"], ["signalement", "document.querySelectorAll('.as-sheet nav .divide-y > button')[1]"]]) {
    await ouvreCompte(t);
    await t.touche(`(${sel})`);
    await t.attends("document.querySelectorAll('.as-sheet-root[data-open]').length>1", 15000);
    v(`${nom} : monte du bas`, await t.attends(OUVERT, 15000));
    await dors(1100);
    await photo(t, nom);
    const s = await t.ou("([...document.querySelectorAll('.as-sheet')].pop())");
    v(`${nom} : tient dans l'ecran`, s && s.t >= 0 && Math.abs(s.b - t.h) < 2 && s.w <= t.w, s);
    if (nom === "nouveautes") {
      await t.glisse(190, 700, 190, 300, 200);
      await dors(500);
      const d = await t.lis("[...document.querySelectorAll('.as-sheet-body')].pop().scrollTop");
      v("nouveautes : le contenu defile", d > 100, d);
      await t.glisse(190, 400, 190, 460, 200, 100);
      await dors(300);
      v("nouveautes : remonter ne ferme pas", await t.lis(OUVERT + "!=null"));
    }
    await t.retour();
    v(`${nom} : retour ramene au menu`, await t.attends("document.querySelectorAll('.as-sheet-root[data-open]').length===1", 5000));
    await dors(700);
    await t.retour();
    v(`${nom} : second retour ferme`, await t.attends(FERME, 5000));
    await dors(400);
  }
};

const surFiche = async (t, v) => {
  await t.va(BASE + "/en/search/anime");
  await t.attends("document.querySelector('a[href*=\"/anime/\"] img')", 20000);
  const carte = "([...document.querySelectorAll('a[href*=\"/anime/\"]')].find(a=>/\\/anime\\/\\d+/.test(a.href)&&a.querySelector('img')&&a.getBoundingClientRect().top>150&&a.getBoundingClientRect().bottom<760))";
  await t.attends(carte, 25000);
  await dors(600);
  await t.touche(carte);
  v("la fiche s'ouvre en pop-up", await t.attends("document.querySelector('.as-fiche-sheet')", 25000));
  await dors(2500);
  await t.touche(".as-tab-profil");
  v("panneau par-dessus la fiche", await t.attends(OUVERT, 15000));
  await dors(700);
  await t.retour();
  v("1er retour : le panneau seul", (await t.attends(FERME, 5000)) && (await t.lis("!!document.querySelector('.as-fiche-sheet')")));
  await dors(500);
  await t.retour();
  v("2e retour : la fiche", await t.attends("!document.querySelector('.as-fiche-sheet')", 3000));
  await dors(400);
  v("la recherche est intacte dessous", (await t.lis("location.pathname")).includes("/search"));
};

/* AniList n'accepte que 30 requetes par minute : figer sa reponse, sinon le banc
   se prive lui-meme de resultats et accuse le site. */
const ANILIST_FIGE = `(()=>{const f=window.fetch;const un=(id,nom)=>({id,title:{userPreferred:nom,english:nom,romaji:nom,native:null},coverImage:{medium:""},type:"ANIME",format:"TV",bannerImage:null,isLicensed:true,genres:[],episodes:28,duration:24,chapters:null,averageScore:91,startDate:{year:2023}});
window.fetch=(...a)=>/graphql\\.anilist/.test(String(a[0]?.url||a[0]))&&/perPage: 8/.test(String(a[1]?.body))?Promise.resolve(new Response(JSON.stringify({data:{Page:{pageInfo:{total:9,hasNextPage:true},results:[154587,1,5114,16498,21,101922,113415,11061].map((id,i)=>un(id,i?"Titre "+i:"Sousou no Frieren : un titre volontairement tres long pour la ligne"))}}}),{status:200})):f(...a)})()`;

const recherche = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: ANILIST_FIGE });
  await t.va(BASE + "/en/schedule");
  await t.touche(".as-tabbar li:nth-child(3) button");
  v("recherche : monte du bas", await t.attends(OUVERT, 15000));
  await dors(800);
  v("la saisie a le focus (clavier ouvert)", await t.lis("document.activeElement?.tagName") === "INPUT", await t.lis("document.activeElement?.outerHTML.slice(0,80)"));
  await t.cdp("Input.insertText", { text: "frieren" });
  const res = ".as-search-sheet [role=option]";
  v("des resultats arrivent", await t.attends(`document.querySelector('${res}')`, 20000));
  await dors(900);
  await photo(t, "recherche");
  v("rien ne depasse en largeur", await t.lis("document.documentElement.scrollWidth") <= t.w);
  await t.touche(res);
  v("un appui ouvre la fiche", await t.attends("/\\/anime\\/\\d+/.test(location.pathname)", 20000));
  v("et ferme la recherche", await t.attends(FERME, 5000));
  await dors(1500);
  await t.retour();
  v("retour : la page d'avant, en un seul geste", await t.attends("location.pathname.endsWith('/schedule') && !document.querySelector('.as-fiche-sheet')", 10000), await t.lis("location.pathname"));
};

const editeur = async (t, v) => {
  await t.va(BASE + "/en/anime/154587");
  await dors(1500);
  const bouton = "([...document.querySelectorAll('button')].find(b=>/add to list|my list|not in list/i.test(b.innerText+' '+(b.getAttribute('aria-label')||''))&&b.offsetParent&&!b.closest('.as-tabbar')))";
  await t.attends(bouton, 15000);
  await t.touche(bouton);
  v("editeur : monte du bas", await t.attends(OUVERT + "&&document.querySelector('.list-editor-sheet')", 15000));
  await dors(900);
  await photo(t, "editeur");
  const s = await t.ou(".as-sheet");
  v("tient dans l'ecran", s.t >= 0 && Math.abs(s.b - t.h) < 2 && s.w <= t.w, s);
  const barre = await t.ou(".le-score-bar-click");
  await t.glisse(barre.x - 40, barre.y, barre.x + 40, barre.y + 25, 250);
  v("glisser la note regle la note sans tirer le panneau", (await t.lis("parseFloat(document.querySelector('.le-score-input').value)")) > 0 && Math.abs((await t.ou(".as-sheet")).b - t.h) < 2, await t.lis("document.querySelector('.le-score-input').value"));
  await dors(350); // un doigt ne se repose pas dans la meme milliseconde
  await t.touche(".le-dd-trigger");
  await dors(400);
  await photo(t, "editeur-statut");
  const o = await t.ou(".le-dd-list");
  v("le menu des statuts est dans l'ecran", o && o.b <= t.h, o);
  await t.touche(".le-dd-option");
  await t.touche(".list-editor-save-btn");
  v("enregistrer ferme avec l'animation", await t.attends(FERME, 5000) && await t.attends("!document.querySelector('.list-editor-sheet')", 5000));
  v("la fiche affiche le statut", await t.attends("/watching/i.test(document.body.innerText)", 5000));
  v("la liste locale est ecrite", (await t.lis("localStorage.getItem('aniscroll:localList')||''")).includes("154587"));
};

const langue = async (t, v) => {
  await t.va(BASE + "/en/settings");
  const b = "([...document.querySelectorAll('button')].find(b=>/^(change|edit|set)/i.test(b.innerText)&&/language|order/i.test(b.parentElement.innerText)&&b.offsetParent))";
  await t.attends(b, 15000);
  await t.lis(b + ".scrollIntoView({block:'center'})");
  await dors(500);
  await t.touche(b);
  v("ordre des langues : monte du bas", await t.attends(OUVERT, 8000));
  await dors(900);
  await photo(t, "langue");
  const c = "([...document.querySelectorAll('.as-sheet .select-none')])";
  v("les trois cartes sont visibles", await t.lis(c + ".length===3&&" + c + ".every(e=>e.offsetWidth>80&&getComputedStyle(e.parentElement).opacity==='1')"));
  const avant = await t.lis(c + ".map(e=>e.style.transform).join()");
  const a = await t.ou(c.replace(/\)$/, "[0])"));
  await t.glisse(a.x, a.y, a.x + 130, a.y + 10, 300);
  await dors(500);
  v("glisser une carte la reclasse", (await t.lis(c + ".map(e=>e.style.transform).join()")) !== avant && (await t.lis("!!(" + OUVERT + ")")));
  await t.touche("([...document.querySelectorAll('.as-sheet button')].pop())");
  v("confirmer ferme", await t.attends(FERME, 5000));
};

const vitrine = async (t, v) => {
  await t.va(BASE + "/en/lab/mobile");
  const b = (re) => `([...document.querySelectorAll('main button')].find(b=>${re}.test(b.innerText)))`;
  // L'appui enfonce le bouton, et le relacher le rend a sa taille.
  const p = await t.ou(b("/court/"));
  await t.doigt("touchStart", [[p.x, p.y]]);
  await dors(220);
  const enfonce = await t.lis(`getComputedStyle(${b("/court/")}).scale`);
  v("le bouton s'enfonce sous le doigt", enfonce !== "none" && Number(enfonce) < 1, enfonce);
  await t.doigt("touchEnd", []);
  v("panneau court", await t.attends(OUVERT, 5000));
  await dors(900);
  v("le bouton est revenu a sa taille", ["none", "1"].includes(await t.lis(`getComputedStyle(${b("/court/")}).scale`)));
  await t.retour();
  await t.attends(FERME, 5000);
  await dors(500);
  await t.touche(b("/non refermable/"));
  await t.attends(OUVERT, 5000);
  await dors(700);
  const s = await t.ou(".as-sheet");
  await t.glisse(t.w / 2, s.t + 12, t.w / 2, t.h - 5, 200);
  await dors(700);
  v("non refermable : le glissement ne ferme pas", await t.lis("!!(" + OUVERT + ")"));
  await t.touche(".as-sheet button.bg-action");
  v("son bouton ferme", await t.attends(FERME, 5000));
  await dors(500);
  await t.touche(b("/long/"));
  await t.attends(OUVERT, 5000);
  await dors(700);
  const f = await t.ou(".as-sheet-footer button");
  v("le pied reste visible", f.b <= t.h && f.h >= 44, f);
  await photo(t, "vitrine");
};

const paysage = async (t, v) => {
  await t.va(BASE + "/en/settings");
  v("couche : le panneau s'ouvre", await ouvreCompte(t));
  const s = await t.ou(".as-sheet");
  v("tient dans 390 px de haut, 640 px de large au plus", s.t >= 0 && s.b <= t.h + 1 && s.w <= 640, s);
  await photo(t, "paysage");
};
paysage.options = { w: 844, h: 390 };

const souris = async (t, v) => {
  await t.va(BASE + "/en/schedule");
  await t.lis("document.querySelector('.as-navbar button.rounded-full.w-10').click()");
  v("PC : la connexion reste une fenetre centree", await t.attends("document.querySelector('.as-overlay .as-dialog form')", 15000));
  await dors(400);
  await photo(t, "pc-connexion");
  v("PC : aucun panneau, aucune entree d'historique", (await t.lis(FERME)) && !(await t.lis(COUCHE)));
};
souris.options = { w: 1440, h: 900, pc: true };

const premiereVisite = async (t, v) => {
  await t.cdp("Network.setBlockedURLs", { urls: [] });
  await t.va(BASE + "/en/settings");
  v("premiere visite : les nouveautes montent du bas", await t.attends(OUVERT, 15000));
  await dors(1200);
  await photo(t, "premiere-visite");
  const b = await t.ou(".as-sheet-footer button");
  v("le bouton est visible sans defiler", b && b.b <= t.h && b.h >= 44, b);
  await t.touche(".as-sheet-footer button");
  v("il ferme", await t.attends(FERME, 5000));
};

/* `overscroll-behavior: none` sur <body> bloquait la page sous Chrome Android (25/12/2026). */
const defile = async (t, v) => {
  for (const page of ["/en", "/en/settings", "/en/search/anime"]) {
    await t.va(BASE + page);
    await t.lis("window.scrollTo({top:0,behavior:'instant'})");
    await t.attends("document.documentElement.scrollHeight > innerHeight + 700");
    const ys = [];
    for (let i = 0; i < 2; i++) {
      await t.glisse(200, 650, 200, 300, 220, 100);
      await dors(300);
      ys.push(await t.lis("Math.round(scrollY)"));
    }
    v(`${page} defile au doigt, deux fois de suite`, ys[0] > 200 && ys[1] > ys[0] + 200, ys);
  }
};

// `SEUL=recherche,editeur` n'en rejoue que quelques-uns.
const seul = process.env.SEUL?.split(",");
const tous = { defile, editeur, premiereVisite, panneau, enchaine, surFiche, recherche, langue, vitrine, paysage, souris };
const ko = await scenarios(seul ? Object.fromEntries(Object.entries(tous).filter(([n]) => seul.includes(n))) : tous, { photos: PHOTOS });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
