/**
 * Au doigt : la pile des pages (le bord recule d'une page, la croix et tirer vers
 * le bas rendent la page principale : lib/mobile/pile.ts), les retours d'une fiche, la page immobile sous une fenetre, le
 * zoom coupe, les miniatures 16:9 et le bouton Enregistrer (23/12/2026).
 *   node tools/browser-check/mobile-retours.mjs [base] [dossier-photos]
 * `SEUL=croix,page` n'en rejoue que quelques-uns.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { dors, scenarios } from "./telephone.mjs";

const BASE = process.argv[2] || "http://localhost:3124";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);
const LECTURE = BASE + "/en/anime/watch/154587/1";
const CHEMIN = "location.pathname";
const CROIX = "([...document.querySelectorAll('.as-fiche-chrome button')].filter(b=>b.getClientRects().length).pop())";

const gestes = {
  croix: (t) => t.touche(CROIX),
  // Le geste du bord est celui de Safari : pour la page, c'est un retour du navigateur.
  bord: (t) => t.retour(),
  tirer: (t) => t.glisse(190, 250, 190, 640, 260),
};

/** Lecture -> titre -> fiche (une vraie page), puis un des trois retours. */
const depuisLecture = (geste) => async (t, v) => {
  await t.va(LECTURE);
  const TITRE = "([...document.querySelectorAll('a[href*=\"/anime/154587\"]')].find(a=>!a.href.includes('watch')&&a.getClientRects().length&&a.innerText.trim()))";
  v("le titre mene a la fiche", await t.attends(TITRE, 25000));
  v("la pochette n'est plus un lien", await t.lis("!document.querySelector('a .as-pochette, a.as-pochette')&&!!document.querySelector('.as-pochette')"));
  await dors(1500);
  await t.lis(`(${TITRE}.scrollIntoView({block:'center',behavior:'instant'}),0)`);
  await dors(300);
  await t.lis(`(${TITRE}.click(),0)`);
  v("la fiche s'ouvre", await t.attends(`/\\/anime\\/154587/.test(${CHEMIN})&&document.querySelector('.as-fiche-tabs')`, 25000));
  await dors(2000);
  const c = await t.ou(CROIX);
  v("la croix est visible en haut a droite", c && c.t < 70 && c.x > 330, c);
  await photo(t, "retour-" + geste);
  await gestes[geste](t);
  // Arrive par un lien direct sur la lecture : la page principale est l'accueil.
  const la = geste === "bord" ? `${CHEMIN}.includes('/watch/')` : `/^\\/en\\/?$/.test(${CHEMIN})`;
  v(`${geste} : retour ${geste === "bord" ? "a la lecture" : "a l'accueil"}`, await t.attends(la, 6000), await t.lis(CHEMIN));
  await dors(900);
  v("rien ne reste decale", await t.lis("!document.querySelector('[data-pulled]')&&Math.abs(document.getElementById('__next').getBoundingClientRect().left)<1"));
};

/** Recherche -> fiche A -> fiche B : le bord remonte d'UNE page, le reste vide la pile. */
const enchaine = async (t, v) => {
  await t.va(BASE + "/en/search/anime");
  const CARTE = "([...document.querySelectorAll('a[href*=\"/anime/\"]')].find(a=>/\\/anime\\/\\d+/.test(a.href)&&a.querySelector('img')&&a.getBoundingClientRect().top>150&&a.getBoundingClientRect().bottom<760))";
  await t.attends(CARTE, 25000);
  await dors(600);
  for (const g of Object.keys(gestes)) {
    await t.touche(CARTE);
    v("fiche A", await t.attends("document.querySelector('.as-fiche-sheet .as-fiche-tabs')", 25000));
    await dors(2000);
    const a = await t.lis(CHEMIN);
    const REC = "([...document.querySelectorAll('.as-fiche-sheet a[href*=\"/anime/\"]')].find(x=>/\\/anime\\/\\d+/.test(x.href)&&!x.pathname.includes(location.pathname.match(/anime\\/(\\d+)/)[1])&&x.querySelector('img')&&x.closest('.hide-scroll')))";
    if (await t.attends(REC, 8000)) {
      await t.lis(`(${REC}.click(),0)`);
      v("fiche B", await t.attends(`${CHEMIN}!==${JSON.stringify(a)}`, 15000));
      await dors(2500);
      await t.lis("(document.querySelector('.as-fiche-sheet')?.scrollTo({top:0,behavior:'instant'}),0)");
      await dors(400);
      await gestes[g](t);
      if (g === "bord") {
        v("bord : retour a la fiche A", await t.attends(`${CHEMIN}===${JSON.stringify(a)}`, 6000), await t.lis(CHEMIN));
        await dors(1500);
      }
    } else v("une recommandation dans la fiche", false);
    if (g !== "bord") {
      v(`${g} : tout droit a la recherche`, await t.attends("location.pathname.includes('/search')&&!document.querySelector('.as-fiche-sheet')", 6000), await t.lis(CHEMIN));
      await dors(1000);
      continue;
    }
    await t.lis("(document.querySelector('.as-fiche-sheet')?.scrollTo({top:0,behavior:'instant'}),0)");
    await dors(300);
    await gestes[g](t);
    v(`${g} : retour a la recherche`, await t.attends("location.pathname.includes('/search')&&!document.querySelector('.as-fiche-sheet')", 6000), await t.lis(CHEMIN));
    await dors(1000);
  }
};

/** Les deux exemples de Luc (24/12/2026). */
const FICHE = "document.querySelector('.as-fiche-tabs')";
const LIEN = (id) => `(()=>{const a=document.createElement('a');a.href='/en/anime/${id}';a.textContent='x';a.style.cssText='position:absolute;top:0';(document.querySelector('.as-fiche-sheet')||document.getElementById('__next')).append(a);a.click();a.remove();return 1})()`;
const est = (t, re, ms = 12000) => t.attends(`${re}.test(${CHEMIN})`, ms);
const versLecture = async (t, id) => {
  const B = `([...document.querySelectorAll('a[href*="/anime/watch/${id}"]')].filter(a=>a.getClientRects().length).pop())`;
  await t.attends(B, 20000);
  await dors(1200);
  await t.lis(`(${B}.click(),0)`);
  const ok = await est(t, `/watch\\/${id}/`, 20000);
  await dors(2500);
  return ok;
};
// La fenetre du premier passage (ordre des langues) prendrait le premier retour.
const DEJA_VU = { source: `try{localStorage.setItem("lang_pref_order",'["vo","vf","multi"]')}catch{}` };
const pile = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", DEJA_VU);
  // profil -> A -> B -> video ; le bord rend B, puis A, puis le profil.
  await t.va(BASE + "/en/profile/me");
  await dors(1500);
  const monte = async () => {
    await t.lis(LIEN(21));
    v("fiche A", (await est(t, "/anime\\/21\\b/")) && (await t.attends(FICHE, 20000)));
    await dors(1800);
    await t.lis(LIEN(154587));
    v("fiche B", (await est(t, "/anime\\/154587\\b/")) && (await t.attends(FICHE, 20000)));
    await dors(1800);
    v("video", await versLecture(t, 154587));
  };
  await monte();
  await t.retour();
  v("bord : B", await est(t, "/^\\/en\\/anime\\/154587\\b/"), await t.lis(CHEMIN));
  await t.attends(FICHE, 15000);
  await dors(1500);
  await t.retour();
  v("bord : A", await est(t, "/^\\/en\\/anime\\/21\\b/"), await t.lis(CHEMIN));
  await dors(1500);
  await t.retour();
  v("bord : profil", await est(t, "/profile\\/me/"), await t.lis(CHEMIN));
  await dors(1500);
  // Le meme chemin, la croix de B rend le profil d'un coup.
  await monte();
  await t.retour();
  await est(t, "/^\\/en\\/anime\\/154587\\b/");
  await t.attends(FICHE, 15000);
  await dors(1500);
  await t.touche(CROIX);
  v("croix de B : profil", await est(t, "/profile\\/me/"), await t.lis(CHEMIN));
  await dors(1500);
  v("rien ne reste decale", await t.lis("!document.querySelector('[data-pulled]')&&!document.querySelector('.as-fiche-sheet')"));
};
/** Fiche -> video -> autre fiche -> croix ; lien direct ; page rechargee. */
const pile2 = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", DEJA_VU);
  await t.va(BASE + "/en/discover");
  await dors(1200);
  await t.lis(LIEN(154587));
  v("fiche", (await est(t, "/anime\\/154587/")) && (await t.attends(FICHE, 20000)));
  await dors(1800);
  v("video", await versLecture(t, 154587));
  await t.lis(LIEN(21));
  v("autre fiche", (await est(t, "/anime\\/21\\b/")) && (await t.attends(FICHE, 20000)));
  await dors(2000);
  await t.touche(CROIX);
  v("croix : decouvrir", await est(t, "/discover/"), await t.lis(CHEMIN));
  await dors(1500);
  // Rechargee au milieu : la pile est gardee.
  await t.lis(LIEN(21));
  await est(t, "/anime\\/21\\b/");
  await dors(2000);
  await t.lis("(location.reload(),0)");
  await dors(1500);
  await t.attends("document.querySelector('.as-fiche-sheet .as-fiche-tabs')", 20000);
  await dors(3500);
  await t.touche(CROIX);
  v("rechargee, croix : une page principale", await t.attends(`/^\\/en(\\/discover)?\\/?$/.test(${CHEMIN})&&!document.querySelector('.as-fiche-sheet')`, 8000), await t.lis(CHEMIN));
  // Lien direct : l'accueil.
  await t.va(BASE + "/en/anime/154587");
  await t.attends(FICHE, 20000);
  await dors(4000);
  await t.touche(CROIX);
  v("lien direct, croix : accueil", await t.attends(`/^\\/en\\/?$/.test(${CHEMIN})&&!document.querySelector('.as-fiche-sheet')`, 8000), await t.lis(CHEMIN));
};

/** Sous l'editeur, la page ne bouge pas, quel que soit l'endroit du doigt. */
const page = async (t, v) => {
  await t.va(BASE + "/en/anime/154587");
  await t.attends("document.querySelector('.as-fiche-tabs')", 20000);
  await dors(2500);
  // Defilee un peu : un glissement vers le bas comme vers le haut se verrait.
  await t.lis("(window.scrollTo({top:90,behavior:'instant'}),0)");
  await dors(300);
  await t.lis("([...document.querySelectorAll('button')].find(b=>/add to list/i.test(b.innerText)&&b.getClientRects().length).click(),0)");
  v("l'editeur s'ouvre", await t.attends("document.querySelector('.as-sheet-root[data-open] .list-editor-save-btn')", 8000));
  await dors(1200);
  v("Enregistrer est rose sans survol", (await t.lis("getComputedStyle(document.querySelector('.list-editor-save-btn')).backgroundColor")) === "rgb(233, 69, 96)");
  v("pas de petit trait sur la banniere", !(await t.lis("(()=>{const h=document.querySelector('.as-sheet-root[data-open] .as-sheet-handle');return !!h&&h.getClientRects().length>0})()")));
  const avant = await t.lis("scrollY");
  const zones = await t.lis("[...document.querySelectorAll('.as-sheet-root[data-open] :is(input,textarea,select,button,label)')].map(e=>{const r=e.getBoundingClientRect();return [e.tagName+'.'+(e.type||''),r.x+r.width/2,r.y+r.height/2,r.width]}).filter(z=>z[3]>0&&z[2]>0&&z[2]<innerHeight-10)");
  const vus = new Set();
  const bouges = [];
  for (const [nom, x, y] of zones) {
    if (vus.has(nom)) continue;
    vus.add(nom);
    await t.glisse(x, y, x, Math.max(10, y - 130), 160);
    await dors(200);
    const s = await t.lis("scrollY");
    if (Math.abs(s - avant) > 1) bouges.push([nom, avant, s]);
  }
  v(`page immobile (${[...vus].join(", ")})`, vus.size >= 3 && !bouges.length, bouges);
};

const zoom = async (t, v) => {
  await t.va(BASE + "/en/anime/154587");
  await t.attends("document.querySelector('.as-fiche-tabs')", 20000);
  await dors(1500);
  await t.doigt("touchStart", [[150, 400], [240, 400]]);
  for (let i = 1; i <= 10; i++) { await t.doigt("touchMove", [[150 - i * 11, 400], [240 + i * 11, 400]]); await dors(16); }
  await t.doigt("touchEnd", []);
  await dors(500);
  v("pincer ne zoome pas la page", (await t.lis("visualViewport.scale")) === 1, await t.lis("visualViewport.scale"));
  for (let i = 0; i < 2; i++) { await t.doigt("touchStart", [[200, 640]]); await dors(30); await t.doigt("touchEnd", []); await dors(80); }
  await dors(600);
  v("deux appuis non plus", (await t.lis("visualViewport.scale")) === 1);
};

const vignettes = async (t, v) => {
  await t.va(LECTURE);
  v("les episodes sont la", await t.attends("document.querySelector('.as-epvign')", 25000));
  await dors(1500);
  await t.lis("(document.querySelector('.as-epvign').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await dors(800);
  const r = await t.lis("[...document.querySelectorAll('.as-epvign')].slice(0,6).map(e=>e.offsetWidth/e.offsetHeight)");
  v("miniatures en 16:9", r.length && r.every((x) => Math.abs(x - 16 / 9) < 0.04), r);
  await photo(t, "lecture-episodes");
  const s = await t.lis("(()=>{const b=document.querySelector('.as-epvign').closest('.scroll-smooth,[class*=overflow-y]');return b?b.clientHeight/innerHeight:0})()");
  v("la liste laisse au moins 20 % d'ecran", s > 0 && s <= 0.8, s);
};

const enc = (f) => Object.assign(f, { options: { encoche: 47 } });
const tous = { croix: enc(depuisLecture("croix")), bord: enc(depuisLecture("bord")), tirer: enc(depuisLecture("tirer")), enchaine: enc(enchaine), pile: enc(pile), pile2: enc(pile2), page: enc(page), zoom: enc(zoom), vignettes: enc(vignettes) };
const seuls = process.env.SEUL?.split(",");
const ko = await scenarios(seuls ? Object.fromEntries(Object.entries(tous).filter(([n]) => seuls.includes(n))) : tous, { photos: PHOTOS });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
