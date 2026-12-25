/**
 * Parametres, compte, pages fixes et hors ligne au doigt :
 *   node tools/browser-check/mobile-reglages.mjs <base> <dossier-captures>
 *   SEUL=choix,compte,irreversible,fixes,francais,tablette,paysage   POOL=2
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
  const petits = await t.lis("[...document.querySelectorAll('.as-settings button')].filter(b=>b.offsetWidth&&b.getBoundingClientRect().height<43.5&&b.getAttribute('role')!=='switch').map(b=>b.textContent.trim().slice(0,30)+' '+Math.round(b.getBoundingClientRect().height))");
  v(`${ou} : boutons d'au moins 44 px`, !petits.length, petits);
  const fins = await t.lis("[...document.querySelectorAll('.as-settings input:not([type=range],[type=file],[type=checkbox])')].filter(b=>b.offsetWidth&&parseFloat(getComputedStyle(b).fontSize)<16).length");
  v(`${ou} : champs d'au moins 16 px`, !fins, fins);
};
const reglages = async (t, langue = "en") => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage["aniscroll:lang"]=${JSON.stringify(langue)}}catch{}` });
  await t.va(base + "/en/settings");
  await t.attends("document.querySelector('.as-set-choice')", 10000);
  await dors(5500); // le badge « reglages » passe
};
const QUI = `{id:"banc",uid:"banc",name:"Banc",username:"Banc",tag:"123456",email:"banc@example.invalid",emailVerified:true,hasPassword:true,visibility:"public"}`;
const COMPTE = String.raw`{const f=window.fetch;const j=(o)=>Promise.resolve(new Response(JSON.stringify(o),{headers:{"content-type":"application/json"}}));window.fetch=(u,o)=>{const s=String(u?.url||u);
if(/\/api\/auth\/session/.test(s))return j({expires:"2099-01-01T00:00:00Z",user:${QUI}});
if(/\/api\/v2\/account\//.test(s))return j({user:${QUI},data:{},sessions:[],appareils:[]});return f(u,o)}}`;

async function choix(t, v) {
  await reglages(t);
  await propre(t, v, "reglages");
  await ouvre(t, v, "(document.querySelector('.as-set-choice'))", "lecteur par defaut");
  await photo(t, "lecteur");
  const nom = await t.lis("document.querySelectorAll('.as-sheet-root [role=option]')[1].textContent.trim()");
  await t.touche("(document.querySelectorAll('.as-sheet-root [role=option]')[1])");
  v("choisir ferme", await t.attends(`${PANNEAU}===0`, 4000));
  v("le choix s'affiche", nom.startsWith(await t.lis("document.querySelector('.as-set-choice span').textContent.trim()")), nom);
  await dors(500);
  await ouvre(t, v, "(document.querySelector('#theme button[style*=conic]')||[...document.querySelectorAll('#theme button.rounded-full')].pop())", "couleur");
  await photo(t, "couleur");
  await tire(t, v, "couleur");
  const larges = await t.lis("[...document.querySelectorAll('.as-settings input[type=range]')].filter(e=>e.offsetWidth).map(e=>Math.round(e.offsetWidth))");
  v("curseurs assez longs pour le doigt", larges.length > 2 && larges.every((x) => x > 200), larges);
  v("aucun reglage de survol", !(await t.lis("/hover|pointer/i.test(document.querySelector('#browsing').innerText)")));
  await montre(t, "document.querySelector('.as-settings input[type=range]')");
  await photo(t, "curseurs");
  v("aucune entree d'historique en trop", (await t.lis("typeof history.state?.__asLayer")) === "undefined");
}
async function irreversible(t, v) {
  await reglages(t);
  await ouvre(t, v, par("/^ *Clear$/", "#advanced button"), "vider l'historique");
  await photo(t, "irreversible");
  await t.retour();
  v("le retour ferme", await t.attends(`${PANNEAU}===0`, 4000));
  await dors(500);
  await ouvre(t, v, par("/Configure/", "#player button"), "raccourcis");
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
  for (const s of ["browsing", "player", "theme", "sync", "list"]) { await t.lis(`document.getElementById("${s}").scrollIntoView()`); await dors(500); await photo(t, `fr-${s}`); }
}
francais.options = { w: 360, h: 780 };
const RECOUVRE = "(()=>{const n=document.querySelector('.as-settings-rail');return !n||!!n.offsetWidth&&n.getBoundingClientRect().right>document.querySelector('#account').getBoundingClientRect().left+4})()";
async function tablette(t, v) { await reglages(t); v("le sommaire ne recouvre pas la page", !(await t.lis(RECOUVRE))); await propre(t, v, "tablette"); await photo(t, `tablette-${t.w}`); await ouvre(t, v, "(document.querySelector('.as-set-choice'))", "lecteur"); await photo(t, `tablette-lecteur-${t.w}`); }
tablette.options = { w: 820, h: 1180 };

const paysage = (t, v) => tablette(t, v);
paysage.options = { w: 1180, h: 820 };

const tous = { choix, compte, irreversible, fixes, francais, tablette, paysage };
const seul = process.env.SEUL?.split(",");
const liste = Object.fromEntries(Object.entries(tous).filter(([k]) => !seul || seul.includes(k)));
const ko = await scenarios(liste, { photos });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
