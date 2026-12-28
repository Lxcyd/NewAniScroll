/**
 * Portrait → paysage → portrait : a l'arrivee, chaque element doit avoir repris
 * la place et la taille du depart, et le meme contenu rester sous les yeux.
 *
 *   ENCOCHE=59 node tools/browser-check/mobile-rotation.mjs <base> <dossier> [noms...]
 *   STOCKAGE=f (JSON pour localStorage)  LANGUE=fr
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { telephone, zones, dors } from "./telephone.mjs";

const [base, dossier, ...noms] = process.argv.slice(2);
if (!dossier) { console.error("usage : mobile-rotation.mjs <base> <dossier> [noms...]"); process.exit(2); }
const ENCOCHE = Number(process.env.ENCOCHE ?? 59);
const P = [390, 844], L = [844, 390];
mkdirSync(dossier, { recursive: true });

const appui = (sel, ms = 1300) => async (t) => { if (!(await t.attends(sel.startsWith("(") ? sel : `document.querySelector(${JSON.stringify(sel)})`, 12000))) throw new Error("introuvable : " + sel); await t.touche(sel); await dors(ms); };
const defile = (y) => async (t) => { await t.lis(`window.scrollTo({top:${y},behavior:"instant"})`); await dors(900); };
const texte = (re) => `([...document.querySelectorAll('button,a,[role=tab]')].filter(b=>b.offsetWidth&&${re}.test((b.getAttribute('aria-label')||'')+' '+b.textContent)).pop())`;
const FICHE = "/en/anime/154587";

/** nom : [chemin, etapes avant la rotation]. */
const CAS = {
  accueil: ["/en"], "accueil-bas": ["/en", defile(900)],
  programme: ["/en/schedule", defile(600)], decouvrir: ["/en/discover"],
  "decouvrir-carte3": ["/en/discover", async (t) => { for (let i = 0; i < 2; i++) { await t.glisse(190, 600, 190, 200, 180); await dors(900); } }],
  recherche: ["/en/search/anime", defile(500)], filtres: ["/en/search/anime", appui("[role=button][aria-label='Filters']")],
  palette: ["/en/schedule", appui(".as-tabbar li:nth-child(3) button")],
  liste: ["/en/profile/me#list", defile(300)], profil: ["/en/profile/me"], "profil-bas": ["/en/profile/me", defile(1100)],
  reglages: ["/en/settings", defile(1200)], menu: ["/en/schedule", appui(".as-tab-profil")],
  fiche: [FICHE], "fiche-bas": [FICHE, defile(1500)],
  episodes: [FICHE, appui(texte("/^\\s*(Episodes|Épisodes)/"))], scores: [FICHE, appui(texte("/^\\s*(Scores|Notes)/"))],
  recents: ["/en/anime/recent", defile(500)], historique: ["/en/anime/recently-watched"],
  lecture: ["/en/anime/watch/154587/1", defile(300)],
};

/* Un element par chemin dans l'arbre : comparer « le 3e lien » apres un
   changement de contenu inventerait des ecarts. Un bloc en plein glissement
   (le carrousel change seul toutes les 7 s) est laisse de cote. */
const RELEVE = `(()=>{const o={},r=(e,k,d)=>{if(d>26||/^(SCRIPT|STYLE|IFRAME|CANVAS|VIDEO|NOSCRIPT)$/.test(e.tagName)||/translateX\\((?!0(px)?\\))/.test(e.style.transform))return;const b=e.getBoundingClientRect();if(b.width&&b.height&&b.bottom>-400&&b.top<innerHeight+400&&getComputedStyle(e).visibility!=="hidden")o[k]=[b.left,b.top,b.width,b.height].map(Math.round).concat((typeof e.className==="string"?e.className:"").slice(0,70)+" «"+(e.textContent||"").trim().slice(0,24)+"»");let i=0;for(const c of e.children)r(c,k+"/"+c.tagName[0]+i++,d+1)};r(document.body,"",0);return o})()`;
const REPERE = `(()=>{let e=document.elementFromPoint(195,innerHeight*0.45);while(e&&!(e.textContent||"").trim())e=e.parentElement;return e?(e.textContent||"").trim().slice(0,60):""})()`;
const FLOU = `[...document.getAnimations()].forEach(a=>{try{if(a.effect?.getComputedTiming().iterations===Infinity)a.pause()}catch{}})`;

const tourne = async (t, [w, h]) => {
  await t.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenWidth: w, screenHeight: h, screenOrientation: w > h ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 } });
  if (ENCOCHE) await t.cdp("Emulation.setSafeAreaInsetsOverride", { insets: zones(ENCOCHE, w, h) });
};

let ko = 0;
for (const nom of noms.length ? noms : Object.keys(CAS)) {
  const [chemin, ...etapes] = CAS[nom];
  const t = await telephone({ w: P[0], h: P[1], encoche: ENCOCHE });
  try {
    await t.va(base + "/en/about");
    const stock = { "aniscroll:lang": process.env.LANGUE || "en", ...(process.env.STOCKAGE ? JSON.parse(readFileSync(process.env.STOCKAGE, "utf8")) : {}) };
    await t.lis(`Object.entries(${JSON.stringify(stock)}).forEach(([k,v])=>localStorage.setItem(k,typeof v==="string"?v:JSON.stringify(v)))`);
    await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent=".ip-toast-anchor,div:has(>.as-ach-token){display:none!important}";document.head.append(s)})` });
    await t.va(base + chemin);
    await dors(2500);
    for (const e of etapes) await e(t);
    await dors(500);
    await t.lis(FLOU);
    const a = await t.lis(RELEVE), sa = await t.lis("scrollY"), ra = await t.lis(REPERE);
    await t.photo(join(dossier, `${nom}-1.png`));
    await tourne(t, L); await dors(1300);
    const large = await t.lis("document.documentElement.scrollWidth-innerWidth");
    await t.photo(join(dossier, `${nom}-2.png`));
    await tourne(t, P); await dors(1500);
    await t.lis(FLOU);
    const c = await t.lis(RELEVE), sc = await t.lis("scrollY"), rc = await t.lis(REPERE);
    await t.photo(join(dossier, `${nom}-3.png`));
    // Le decalage du defilement est juge a part ; ici, tailles et cotes.
    const dy = sa - sc;
    const ecarts = Object.keys(a).filter((k) => c[k] && c[k][4] === a[k][4] && (Math.abs(a[k][0] - c[k][0]) > 2 || Math.abs(a[k][2] - c[k][2]) > 2 || Math.abs(a[k][3] - c[k][3]) > 2));
    const fautes = [];
    if (ecarts.length) fautes.push(`${ecarts.length} elements : ` + ecarts.sort((x, y) => x.length - y.length).slice(0, 4).map((k) => `${a[k].slice(0, 4)} → ${c[k].slice(0, 4)} ${a[k][4]}`).join("\n      "));
    if (Math.abs(dy) > 24) fautes.push(`defilement ${sa} → ${sc} (« ${ra.slice(0, 30)} » → « ${rc.slice(0, 30)} »)`);
    if (large > 1) fautes.push(`paysage : deborde de ${large} px`);
    if (t.erreurs.length) fautes.push(t.erreurs[0].slice(0, 160));
    if (fautes.length) ko++;
    console.log(`${fautes.length ? "✗" : "✓"} ${nom}${fautes.map((f) => "\n    " + f).join("")}`);
  } catch (e) { ko++; console.log(`✗ ${nom}\n    ${String(e.message).slice(0, 200)}`); }
  await t.ferme();
}
process.exit(ko ? 1 : 0);
