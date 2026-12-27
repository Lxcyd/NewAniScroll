/**
 * Parametres, compte, pages fixes et hors ligne au doigt :
 *   node tools/browser-check/mobile-reglages.mjs <base> <dossier-captures>
 *   SEUL=choix,groupes,sorties,etroit,sommaire,aides,lecteurs,compte,irreversible,fixes,francais,tablette,paysage   POOL=2
 *
 * Le compte est simule dans le navigateur (reponse de session inventee) :
 * aucun vrai compte, aucune ecriture.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { scenarios, dors } from "./telephone.mjs";

const [base, photos] = process.argv.slice(2);
if (!base || !photos) { console.error("usage : node tools/browser-check/mobile-reglages.mjs <base> <dossier>"); process.exit(2); }
mkdirSync(photos, { recursive: true });

const PANNEAU = "document.querySelectorAll('.as-sheet-root[data-open]').length";
const par = (texte, sel = "button,[role=button],a") => `([...document.querySelectorAll(${JSON.stringify(sel)})].filter(b=>b.offsetWidth&&${texte}.test((b.getAttribute('aria-label')||'')+' '+b.textContent)).pop())`;
const photo = (t, nom) => t.photo(join(photos, nom + ".png"));
const montre = async (t, sel) => { await t.lis(`${sel}.scrollIntoView({block:"center"})`); await dors(500); };
const appuie = async (t, sel) => { await montre(t, sel); await t.touche(sel); };
const ouvre = async (t, v, sel, quoi) => { await appuie(t, sel); v(`${quoi} : le panneau monte`, await t.attends(`${PANNEAU}===1`, 5000)); await dors(800); };
const tire = async (t, v, quoi) => {
  const p = await t.lis("(()=>{const r=document.querySelector('.as-sheet-root[data-open] .as-sheet').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+14}})()");
  await t.glisse(p.x, p.y, p.x, p.y + 380, 180);
  v(`${quoi} : tirer ferme`, await t.attends(`${PANNEAU}===0`, 4000));
  await dors(600);
};
/** Rien ne deborde, rien de trop petit : boutons >= 44 (un interrupteur a toute sa ligne), champs >= 16 px. */
const propre = async (t, v, ou) => {
  v(`${ou} : la page ne deborde pas`, (await t.lis("document.documentElement.scrollWidth")) <= t.w, await t.lis("document.documentElement.scrollWidth"));
  const petits = await t.lis("[...document.querySelectorAll('.as-settings button')].filter(b=>b.offsetWidth&&b.getBoundingClientRect().height<43.5&&b.getAttribute('role')!=='switch'&&!b.dataset.aide).map(b=>b.textContent.trim().slice(0,30)+' '+Math.round(b.getBoundingClientRect().height))");
  v(`${ou} : boutons d'au moins 44 px`, !petits.length, petits);
  const fins = await t.lis("[...document.querySelectorAll('.as-settings input:not([type=range],[type=file],[type=checkbox])')].filter(b=>b.offsetWidth&&parseFloat(getComputedStyle(b).fontSize)<16).length");
  v(`${ou} : champs d'au moins 16 px`, !fins, fins);
};
const reglages = async (t, langue = "en") => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage["aniscroll:lang"]=${JSON.stringify(langue)}}catch{}` });
  await t.va(base + "/en/settings");
  await t.attends("document.querySelector('[data-lecteurs]')", 10000);
  await dors(5500); // le badge « reglages » passe
};
const QUI = `{id:"banc",uid:"banc",name:"Banc",username:"Banc",tag:"123456",email:"banc@example.invalid",emailVerified:true,hasPassword:true,visibility:"public"}`;
const COMPTE = String.raw`try{localStorage["aniscroll:ici:proposee"]='["banc"]'}catch{};{const f=window.fetch;const j=(o)=>Promise.resolve(new Response(JSON.stringify(o),{headers:{"content-type":"application/json"}}));window.fetch=(u,o)=>{const s=String(u?.url||u);
if(/\/api\/auth\/session/.test(s))return j({expires:"2099-01-01T00:00:00Z",user:${QUI}});
if(/\/api\/v2\/account\//.test(s))return j({user:${QUI},data:{},sessions:[1,2,3].map(i=>({id:"s"+i,nom:"Appareil "+i,sorte:"pc",ici:i===1,vuLe:Date.now()-i*1e6,creeLe:Date.now()-i*1e8})),appareils:[{id:"p1",nom:"Mon PC",sorte:"pc",actif:true,creeLe:1,vuLe:Date.now()-1e6}]});return f(u,o)}}`;

async function choix(t, v) {
  await reglages(t);
  await propre(t, v, "reglages");
  await ouvre(t, v, "(document.querySelector('[data-couleur-libre]'))", "couleur");
  await photo(t, "couleur");
  await tire(t, v, "couleur");
  const larges = await t.lis("[...document.querySelectorAll('.as-settings input[type=range]')].filter(e=>e.offsetWidth).map(e=>Math.round(e.offsetWidth))");
  v("curseurs assez longs pour le doigt", larges.length > 2 && larges.every((x) => x > 240), larges);
  v("aucun reglage de survol", !(await t.lis("/hover|pointer/i.test(document.querySelector('#browsing').innerText)")));
  await montre(t, "document.querySelector('.as-settings input[type=range]')");
  await photo(t, "curseurs");
  v("aucune entree d'historique en trop", (await t.lis("typeof history.state?.__asLayer")) === "undefined");
}
/** Un interrupteur eteint grise ses options et les bloque ; allume, il les rend. Rien ne disparait. */
async function groupes(t, v) {
  await reglages(t);
  const G = "[...document.querySelectorAll('[data-groupe]')]";
  const etat = (i) => t.lis(`(()=>{const g=${G}[${i}],o=g.children[1],c=o?[...o.querySelectorAll('button,input')]:[];return{nom:g.querySelector('[role=switch]').getAttribute('aria-label'),muet:g.querySelector('[role=switch]').disabled,allume:g.querySelector('[role=switch]').getAttribute('aria-checked')==='true',options:c.length,bloquees:c.filter(e=>e.disabled).length,inerte:!!o?.hasAttribute('inert'),h:o?.offsetHeight||0}})()`);
  const n = await t.lis(`${G}.length`);
  v("cinq groupes", n === 5, n);
  for (let i = 0; i < n; i++) {
    const a = await etat(i);
    if (!a.options) continue; // l'apercu au doigt n'a pas de delai
    const juste = (e) => (e.allume && !e.muet ? !e.bloquees && !e.inerte : e.bloquees === e.options && e.inerte);
    v(`${a.nom} : options ${a.allume ? "libres" : "bloquees"}`, juste(a), a);
    if (a.muet) continue; // AniList, sans compte
    await appuie(t, `(${G}[${i}].querySelector('[role=switch]'))`);
    await dors(300);
    const b = await etat(i);
    v(`${a.nom} : l'autre sens`, b.allume !== a.allume && juste(b) && b.h === a.h, b);
  }
}
/** « Un episode sort » et « … en VF » : les anciennes cles, et le nombre de jours grise si rien n'est allume. */
async function sorties(t, v) {
  await reglages(t);
  const I = (n) => `(document.querySelectorAll('#notifications [role=switch]')[${n}])`;
  const lu = () => t.lis("(()=>{const p=JSON.parse(localStorage['aniscroll:notifPrefs']||'{}');return [p.newEpisode,p.langue]+''})()");
  const gris = () => t.lis("document.querySelector('[data-recent] input').disabled");
  await appuie(t, I(1)); await dors(300);
  v("les deux", (await lu()) === "true,deux", await lu());
  await appuie(t, I(0)); await dors(300);
  v("la VF seule", (await lu()) === "true,vf" && !(await gris()), await lu());
  await photo(t, "sorties");
  await appuie(t, I(1)); await dors(300);
  v("aucune : le nombre de jours est grise", (await lu()).startsWith("false") && (await gris()), await lu());
  await appuie(t, I(0)); await dors(300);
  v("la sortie seule", (await lu()) === "true,vostfr", await lu());
}
/** Le panneau de droite du PC descend a 400 px : aucun choix ne sort de sa case. */
async function etroit(t, v) {
  await reglages(t, "fr");
  for (const w of [400, 470, 768]) {
    await t.lis(`(document.querySelector('.as-settings').style.maxWidth="${w}px",0)`); await dors(300);
    const hors = await t.lis("[...document.querySelectorAll('.as-settings [role=radiogroup],.as-settings [data-ligne-curseur]')].filter(e=>{const c=e.closest('.rounded-xl')?.getBoundingClientRect(),r=e.getBoundingClientRect();return c&&(r.right>c.right-8||e.scrollWidth>e.clientWidth+1)}).map(e=>e.innerText.replace(/\\n/g,' | '))");
    v(`${w} px : rien ne deborde`, !hors.length, hors);
    /* La case finit sous l'interrupteur, les choix ont des cases egales et tous la meme largeur. */
    const bords = await t.lis("[...document.querySelectorAll('.as-settings [data-case]')].map(e=>{const c=e.closest('.rounded-xl'),s=c.querySelector('[role=switch]');return s?Math.round(e.getBoundingClientRect().right-s.getBoundingClientRect().right):0})");
    v(`${w} px : cases sous l'interrupteur`, bords.length > 3 && bords.every((x) => Math.abs(x) <= 1), bords);
    const cases = await t.lis("[...document.querySelectorAll('.as-settings .as-choix')].map(e=>[e.offsetWidth,...[...e.children].map(b=>b.offsetWidth)])");
    v(`${w} px : choix tous pareils`, cases.length > 3 && cases.every((c) => Math.abs(c[0] - cases[0][0]) <= 1 && Math.max(...c.slice(1)) - Math.min(...c.slice(1)) <= 1), cases);
    const mots = await t.lis("[...document.querySelectorAll('.as-settings .as-choix button')].filter(b=>b.scrollWidth>b.clientWidth).map(b=>b.textContent)");
    v(`${w} px : chaque mot tient`, !mots.length, mots);
    await montre(t, "document.querySelector('#browsing')"); await photo(t, `large-${w}`);
    await montre(t, "document.querySelector('#list')"); await photo(t, `large-${w}-liste`);
  }
}
etroit.options = { w: 820, h: 1180 };
/** Le sommaire suit la page dans les deux sens, et garde la section touchee. */
async function sommaire(t, v) {
  await reglages(t, "fr");
  const IDS = ["account", "sync", "language", "appearance", "browsing", "player", "notifications", "badges", "list", "data"];
  const actif = () => t.lis("document.querySelector('[data-sections] .text-action')?.dataset.sec");
  const pas = async (sens) => {
    const vus = [];
    const n = await t.lis("Math.ceil((document.documentElement.scrollHeight-innerHeight)/90)");
    for (let i = 0; i <= n; i++) { await t.lis(`(scrollTo(0,${sens > 0 ? i : n - i}*90),0)`); await dors(45); const a = await actif(); if (vus.at(-1) !== a) vus.push(a); }
    return vus;
  };
  await t.lis("window.dispatchEvent(new Event('wheel'))");
  const bas = await pas(1), haut = await pas(-1);
  v("en descendant, toutes dans l'ordre", String(bas) === String(IDS), bas);
  v("en remontant, pareil a l'envers", String(haut) === String([...IDS].reverse()), haut);
  const rates = [];
  for (const id of [...IDS].reverse()) { await t.lis(`document.querySelector('[data-sec="${id}"]').click()`); await dors(700); if ((await actif()) !== id) rates.push([id, await actif()]); }
  v("la section touchee reste allumee", !rates.length, rates);
}
/** Chaque « i » s'ouvre, explique, et se ferme. */
async function aides(t, v, langue = "fr") {
  /* En anglais, l'appareil demande moins de mouvement et YouTube est coupe : tout bouge quand meme. */
  /* Densite 1 : en 2, Chrome sans ecran ne dessine qu'un quart de l'iframe YouTube. */
  await t.cdp("Emulation.setDeviceMetricsOverride", { width: t.w, height: t.h, deviceScaleFactor: 1, mobile: true });
  if (langue === "en") {
    await t.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  }
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: COMPTE });
  await reglages(t, langue);
  const ids = await t.lis("[...document.querySelectorAll('[data-aide]')].map(e=>e.dataset.aide)");
  v("dix explications", new Set(ids).size === 10, ids);
  const garde = () => t.lis("({...localStorage})");
  const avant = await garde();
  const seules = await t.lis("[...document.querySelectorAll('[data-aide]')].filter(b=>{const p=b.parentElement,r=document.createRange();r.selectNodeContents(p);const m=[...r.getClientRects()].filter(x=>x.width>20),y=b.getBoundingClientRect();return m.length&&!m.some(x=>x.bottom>y.top+4&&x.top<y.bottom-4)}).map(b=>b.dataset.aide)");
  v("aucun « i » seul sur sa ligne", !seules.length, seules);
  for (const id of ids) {
    await appuie(t, `(document.querySelector('[data-aide="${id}"]'))`);
    const la = await t.attends(`${PANNEAU}===1&&document.querySelector('[data-aide-fenetre="${id}"] dd')`, 5000);
    const S = `document.querySelector('[data-aide-fenetre="${id}"] [data-scene]')`;
    v(`${id} : la scene est la`, await t.attends(S, 6000));
    /* La scene se compare a elle-meme, quatre fois en neuf secondes. */
    const vues = new Set();
    for (let i = 0; i < 4; i++) {
      await dors(2300);
      vues.add(await t.lis(`(e=>e?[...e.querySelectorAll('*')].map(x=>x.className?.baseVal??x.className+(x.getAttribute('style')||'')+(x.children.length?'':x.textContent)).join('|'):'')(${S})`));
      if (langue === "fr") await photo(t, `aide-${id}-${i}`);
    }
    v(`${id} : bouge toute seule`, vues.size > 1, vues.size);
    const cassees = await t.lis(`[...${S}.querySelectorAll('img')].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src)`);
    v(`${id} : toutes les images`, !cassees.length, cassees);
    if (id === "ambiance") {
      const video = await t.lis(`(e=>({iframes:e.querySelectorAll('iframe').length,photo:[...e.querySelectorAll('img')].some(i=>i.className.includes('object-cover')&&getComputedStyle(i).opacity==='0')}))(${S})`);
      v(langue === "fr" ? "la video joue" : "YouTube coupe : la photo reste", video.photo === (langue === "fr"), video);
    }
    const texte = await t.lis(`document.querySelector('[data-aide-fenetre="${id}"]')?.innerText||''`);
    v(`${id} : s'ouvre et explique`, la && texte.length > 80 && !/settings\.\w/.test(texte), texte.slice(0, 80));
    await t.retour();
    v(`${id} : se ferme`, await t.attends(`${PANNEAU}===0`, 4000));
    await dors(450);
  }
  const apres = await garde();
  /* Le badge « Parametres » et le repere de synchro viennent de la visite, pas des scenes. */
  const ecrits = Object.keys({ ...avant, ...apres }).filter((k) => avant[k] !== apres[k] && !/badges|cloudRev/.test(k));
  v("rien n'est ecrit", !ecrits.length, ecrits.map((k) => `${k} = ${String(apres[k]).slice(0, 120)}`));
}
const aidesEn = (t, v) => aides(t, v, "en");
/* `setBlockedURLs` n'arrete pas une iframe d'un autre site. */
aidesEn.options = { args: ["--host-resolver-rules=MAP *.youtube-nocookie.com ~NOTFOUND"] };
/** Classer au doigt, interdire, autoriser : garde tout de suite. */
async function lecteurs(t, v) {
  await reglages(t);
  await ouvre(t, v, "(document.querySelector('[data-lecteurs]'))", "lecteurs");
  const pref = () => t.lis("JSON.parse(localStorage['aniscroll:lecteurs']||'null')");
  const ordre = () => t.lis("[...document.querySelectorAll('[data-lecteur]')].sort((a,b)=>a.dataset.place-b.dataset.place).map(e=>e.dataset.lecteur)");
  const ligne = (n) => t.lis(`(()=>{const r=document.querySelector('[data-lecteur][data-place="${n}"] [data-poignee]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const depart = await ordre();
  v("cinq lecteurs", depart.length === 5, depart);
  await photo(t, "lecteurs-auto");
  /* « Auto » allume, comme chez tout le monde : tirer suffit, et l'eteint. */
  const p = await ligne(3);
  await t.glisse(p.x, p.y, p.x, p.y - 200, 500);
  await dors(500);
  const apres = await ordre();
  v("tirer eteint Auto", (await pref())?.auto === false, await pref());
  v("tirer en haut le met premier", apres[0] === depart[3] && String((await pref()).ordre) === String(apres), [depart, apres]);
  v("la fenetre est restee ouverte", (await t.lis(PANNEAU)) === 1);
  await t.touche(`(document.querySelector('[data-lecteur="${apres[1]}"] [data-interdit]'))`);
  await dors(400);
  v("interdit", String((await pref()).interdits) === apres[1] && (await ordre()).length === 4, await pref());
  await photo(t, "lecteurs-choisis");
  for (let i = 0; i < 3; i++) { await t.touche("(document.querySelector('[data-lecteur] [data-interdit]'))"); await dors(300); }
  v("le dernier ne peut pas etre interdit", (await ordre()).length === 1 && (await t.lis("document.querySelector('[data-lecteur] [data-interdit]').disabled")));
  await t.touche(`(document.querySelector('[data-autorise="${apres[1]}"]'))`);
  await dors(400);
  v("autorise de nouveau", (await ordre()).includes(apres[1]));
  await tire(t, v, "lecteurs");
  v("la ligne dit l'etat", /3/.test(await t.lis("document.querySelector('[data-lecteurs-resume]').textContent")), await t.lis("document.querySelector('[data-lecteurs-resume]').textContent"));
}
async function irreversible(t, v) {
  await reglages(t);
  await ouvre(t, v, "(document.querySelector('[data-danger=historique]'))", "vider l'historique");
  await photo(t, "irreversible");
  await t.retour();
  v("le retour ferme", await t.attends(`${PANNEAU}===0`, 4000));
  await dors(500);
  await ouvre(t, v, "([...document.querySelectorAll('#player button')].filter(b=>!b.closest('[role=radiogroup]')&&b.getAttribute('role')!=='switch'&&!b.dataset.aide)[2])", "raccourcis");
  await photo(t, "raccourcis");
  const touche1 = () => t.lis("document.querySelector('.as-key-chip').textContent");
  const avant = await touche1();
  await t.touche("(document.querySelector('.as-key-chip').closest('button'))");
  v("le clavier monte", await t.attends(`${PANNEAU}===2`, 4000));
  await dors(800);
  await photo(t, "clavier");
  const kb = await t.lis("(()=>{const k=[...document.querySelectorAll('.as-key')].map(e=>e.getBoundingClientRect());return{n:k.length,min:Math.min(...k.map(r=>Math.min(r.width,r.height))),droite:Math.max(...k.map(r=>r.right))}})()");
  v("toutes les touches, assez grandes, dans l'ecran", kb.n > 60 && kb.min >= 44 && kb.droite <= t.w, kb);
  await t.touche("([...document.querySelectorAll('.as-key')].find(k=>k.getBoundingClientRect().top>300&&k.getAttribute('aria-pressed')==='false'&&k.querySelector('svg')))");
  await t.attends(`${PANNEAU}===1`, 4000);
  await dors(600);
  v("la touche change et l'autre action prend l'ancienne", (await touche1()) !== avant && (await t.lis(`[...document.querySelectorAll('.as-key-chip')].filter(e=>e.textContent===${JSON.stringify(avant)}).length`)) === 1, [avant, await touche1()]);
  await t.touche(par("/Reset/", ".as-sheet-root button"));
  await dors(300);
  v("retablir remet la touche", (await touche1()) === avant);
}
async function compte(t, v) {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: COMPTE });
  await reglages(t);
  await t.attends("document.querySelector('#account')", 10000);
  await montre(t, "document.querySelector('#account')");
  await photo(t, "compte");
  await t.lis("scrollBy(0,650)"); await dors(400);
  await photo(t, "compte-suite");
  await propre(t, v, "compte connecte");
  const D = "document.querySelector('[data-sessions] [data-deroulant]')", haut = () => t.lis(`${D}.offsetHeight`);
  const h = await haut();
  v("appareils connectes replies", (await t.lis(`${D}.dataset.deroulant`)) === "ferme" && h < 80, h);
  await appuie(t, `(${D}.querySelector('button'))`); await dors(500);
  v("la fleche les ouvre", (await haut()) > h + 60, await haut());
  await photo(t, "compte-appareils");
  const M = "document.querySelector('[data-mes-appareils] [data-deroulant]')";
  v("mes appareils : une liste repliee, meme pour un seul", (await t.lis(`${M}?.dataset.deroulant`)) === "ferme");
  await appuie(t, `(${M}.querySelector('button'))`); await dors(500);
  v("mes appareils s'ouvre", (await t.lis(`${M}.offsetHeight`)) > 100);
  await photo(t, "mes-appareils");
}
async function fixes(t, v) {
  for (const p of ["about", "contact", "dmca", "sources", "removed"]) {
    await t.va(`${base}/en/${p}`); await dors(500);
    v(`${p} ne deborde pas`, (await t.lis("document.documentElement.scrollWidth")) <= t.w);
    await photo(t, `fixe-${p}`);
  }
  await t.va(base + "/_offline");
  v("hors ligne : reessayer", (await t.ou(par("/Retry/"))).h >= 44);
  await photo(t, "hors-ligne");
}
async function francais(t, v) {
  await reglages(t, "fr");
  await propre(t, v, "francais 360");
  for (const s of ["account", "sync", "language", "appearance", "browsing", "player", "notifications", "badges", "list", "data"]) { await t.lis(`document.getElementById("${s}").scrollIntoView()`); await dors(500); await photo(t, `fr-${s}`); }
}
francais.options = { w: 360, h: 780 };
const RECOUVRE = "(()=>{const n=document.querySelector('.as-settings-rail');return !n||!!n.offsetWidth&&n.getBoundingClientRect().right>document.querySelector('#account').getBoundingClientRect().left+4})()";
async function tablette(t, v) { await reglages(t); v("le sommaire ne recouvre pas la page", !(await t.lis(RECOUVRE))); await propre(t, v, "tablette"); await photo(t, `tablette-${t.w}`); await ouvre(t, v, "(document.querySelector('[data-lecteurs]'))", "lecteur"); await photo(t, `tablette-lecteur-${t.w}`); }
tablette.options = { w: 820, h: 1180 };

const paysage = (t, v) => tablette(t, v);
paysage.options = { w: 1180, h: 820 };

const tous = { choix, groupes, sorties, etroit, sommaire, aides, aidesEn, lecteurs, compte, irreversible, fixes, francais, tablette, paysage };
const seul = process.env.SEUL?.split(",");
const liste = Object.fromEntries(Object.entries(tous).filter(([k]) => !seul || seul.includes(k)));
const ko = await scenarios(liste, { photos });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
