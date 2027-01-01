/**
 * Accueil, Decouvrir, recherche, programme, historique et Ma liste au doigt :
 *   node tools/browser-check/mobile-listes.mjs <base> <dossier-captures>
 *   SEUL=recherche,maliste   POOL=2
 *
 * Historique et liste sont semes dans le localStorage (invite, aucun compte).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { scenarios, dors } from "./telephone.mjs";

const [base, photos] = process.argv.slice(2);
if (!base || !photos) { console.error("usage : node tools/browser-check/mobile-listes.mjs <base> <dossier>"); process.exit(2); }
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
  v("la page ne deborde pas", (await t.lis("document.documentElement.scrollWidth")) <= t.w);
};

async function recherche(t, v) {
  await t.va(base + "/en/search/anime");
  await t.attends("document.querySelectorAll('.as-stagger').length>6", 20000);
  await ouvre(t, v, par("/^filt/i"), "filtres");
  await photo(t, "recherche-filtres");
  await t.touche(par("/^\\s*Movie$/", ".as-sheet .as-chip"));
  await dors(200);
  await t.touche(par("/^\\s*Drama$/", ".as-sheet .as-chip"));
  await dors(200);
  v("les pastilles se cochent", (await t.lis("document.querySelectorAll('.as-sheet .as-chip[aria-pressed=true]').length")) === 2);
  const avant = t.requetes.filter((u) => /anilist-search/.test(u)).length;
  v("rien ne part avant la sortie", avant <= 1, avant);
  await t.touche(".as-sheet .as-sheet-btn.is-main");
  v("le panneau se ferme", await t.attends(`${PANNEAU}===0`, 4000));
  v("les filtres choisis restent affiches", await t.attends("[...document.querySelectorAll('main .as-chip')].filter(b=>b.offsetWidth).length===2", 3000));
  v("la recherche part filtree", await t.attends("true", 100) && (await dors(1500), t.requetes.some((u) => /MOVIE/.test(decodeURIComponent(u)) && /Drama/.test(decodeURIComponent(u)))));
  await dors(1500);
  await photo(t, "recherche-filtree");
  await t.touche("main .as-chip");
  v("un appui retire un filtre", await t.attends("[...document.querySelectorAll('main .as-chip')].filter(b=>b.offsetWidth).length===1", 3000));
  await t.touche(par("/^\\s*Manga$/", ".as-seg button"));
  v("Manga change la page", await t.attends("/search\\/manga/.test(location.pathname)", 8000));
  await sansReste(t, v);
}

async function decouvrir(t, v) {
  await t.va(base + "/en/discover");
  const REGARDER = "[data-active=true] a[href*='/watch']";
  v("les cartes arrivent", await t.attends(`document.querySelector("${REGARDER}")`, 20000));
  await dors(1200);
  const b = await t.ou(REGARDER);
  const barre = await t.ou(".as-tabbar");
  v("« Regarder » est au-dessus de la barre", b && barre && b.b <= barre.t, [b?.b, barre?.t]);
  v("la page ne defile pas", await t.lis("document.scrollingElement.scrollHeight<=innerHeight+1"));
  await photo(t, "decouvrir");
  await ouvre(t, v, par("/swipe settings/i"), "reglages");
  await photo(t, "decouvrir-reglages");
  await t.touche(par("/edit/i", ".as-sheet button"));
  v("le choix du statut monte", await t.attends(`${PANNEAU}===2`, 4000));
  await dors(700);
  await photo(t, "decouvrir-statut");
  await t.touche(par("/dropped/i", ".as-swipe-pick button"));
  v("choisir referme le choix seul", await t.attends(`${PANNEAU}===1`, 4000));
  await dors(700);
  v("le choix est enregistre", /DROPPED/.test(await t.lis("JSON.stringify(localStorage)")));
  await ferme(t, v, "reglages");
  await ouvre(t, v, par("/for you|recommend/i"), "pour toi");
  await photo(t, "decouvrir-pour-toi");
  await t.retour();
  v("le geste retour ferme", await t.attends(`${PANNEAU}===0`, 4000));
  const titre = () => t.lis("document.querySelector('[data-active=true] h1').textContent");
  const un = await titre();
  await t.glisse(195, 560, 195, 260, 160);
  await dors(700);
  v("glisser vers le haut change de carte", (await titre()) !== un);
  await sansReste(t, v);
}

async function programme(t, v) {
  await t.va(base + "/en/schedule");
  await t.attends("document.querySelector('.as-sched-bar [aria-pressed=true]')", 15000);
  await dors(900);
  const jour = () => t.lis("document.querySelector('.as-sched-bar [aria-pressed=true]').textContent.trim()");
  const un = await jour();
  await photo(t, "programme");
  await t.lis("window.scrollTo(0,900)");
  await dors(400);
  const haut = await t.ou(".as-sched-bar");
  const nav = { b: await t.lis("document.querySelector('.as-haut-voile').offsetHeight/1.25") };
  v("les jours restent sous la barre", Math.abs(haut.t - nav.b) <= 1.5, [haut.t, nav.b]);
  await photo(t, "programme-defile");
  const versDroite = !/^(Sunday|Dimanche)$/.test(un);
  await t.glisse(versDroite ? 330 : 90, 500, versDroite ? 70 : 330, 500, 160);
  await dors(900);
  v("glisser change de jour", (await jour()) !== un, [un, await jour()]);
  v("le nouveau jour part de son debut, sous la barre", Math.abs((await t.ou(".as-pg-corps")).t - (await t.ou(".as-sched-bar")).b) < 5);
  await t.lis("window.scrollTo(0,0)");
  await dors(400);
  await t.touche("[data-section=annee]");
  v("la section Annee s'ouvre", await t.attends("location.search==='?vue=annee' && document.querySelectorAll('.as-so-grille > li').length>0", 5000));
  await dors(700);
  await photo(t, "programme-annee");
  await sansReste(t, v);
}

async function historique(t, v) {
  await t.va(base + "/en/anime/recently-watched");
  const N = "document.querySelectorAll('.as-hist-actions').length";
  v("les quatre episodes sont la", await t.attends(`${N}===4`, 15000), await t.lis(N));
  const x = await t.ou(".as-hist-actions > button");
  v("la croix est une vraie cible visible", x.w >= 44 && x.h >= 44 && (await t.lis("getComputedStyle(document.querySelector('.as-hist-actions')).opacity")) === "1", x);
  await photo(t, "historique");
  await ouvre(t, v, ".as-hist-actions > button", "retirer");
  await photo(t, "historique-retirer");
  await t.touche(".as-touch-list .as-list-opt");
  v("un episode part", await t.attends(`${N}===3`, 4000), await t.lis(N));
  v("le panneau est parti", await t.attends(`${PANNEAU}===0`, 3000));
  await dors(500);
  await sansReste(t, v);
  await t.va(base + "/en");
  v("accueil : la croix aussi", await t.attends("(()=>{const e=document.querySelector('[data-rangee=vus] .as-hist-actions');return e&&getComputedStyle(e).visibility==='visible'})()", 15000));
  await t.lis("document.querySelector('[data-rangee=vus]').scrollIntoView({block:'center'})");
  await dors(800);
  await photo(t, "accueil-historique");
}

async function maliste(t, v) {
  await t.va(base + "/en/profile/me");
  await t.attends(par("/My list/", "[role=tab],button"), 15000);
  await t.touche(par("/My list/", "[role=tab],button"));
  await t.attends("document.querySelectorAll('.as-list-row').length>4", 8000);
  await dors(900);
  await t.lis("document.querySelector('.as-list-ib').scrollIntoView({block:'start'});window.scrollBy(0,-90)");
  await dors(300);
  await photo(t, "liste");
  const nLignes = "document.querySelectorAll('.as-list-row').length";
  await ouvre(t, v, par("/^\\s*Status/", ".as-list-field"), "statut");
  await photo(t, "liste-statut");
  await t.touche(par("/Completed/", ".as-touch-list button"));
  v("le statut filtre", await t.attends(`${nLignes}===6`, 4000), await t.lis(nLignes));
  await dors(600);
  await ouvre(t, v, par("/^\\s*Completed/", ".as-list-field"), "statut, encore");
  await t.touche(".as-touch-list button");
  await dors(900);
  // Trier & filtrer
  await ouvre(t, v, par("/sort & filter/i"), "trier");
  await photo(t, "liste-trier");
  await t.touche(".as-sheet .as-sfp-select");
  v("le tri monte par-dessus", await t.attends(`${PANNEAU}===2`, 4000));
  await dors(700);
  await photo(t, "liste-tri");
  await t.touche(par("/title/i", ".as-touch-list button"));
  v("choisir le tri garde les filtres ouverts", await t.attends(`${PANNEAU}===1`, 4000));
  await dors(700);
  // La note, connue sans AniList (formats et saisons viennent de lui).
  await t.touche(".as-sheet .as-sfp-num");
  await t.lis("document.activeElement.select()");
  await t.cdp("Input.insertText", { text: "9" });
  await t.lis("document.activeElement.blur()");
  v("les filtres actifs se voient dans l'en-tete", await t.attends("document.querySelector('.as-sheet .as-sfp-active .as-sfp-chip')?.offsetWidth>0", 3000));
  await dors(300);
  await photo(t, "liste-filtre-actif");
  await ferme(t, v, "trier");
  v("tirer applique le filtre", await t.attends(`${nLignes}===3`, 4000), await t.lis(nLignes));
  // Tirage au hasard
  await ouvre(t, v, par("/sort & filter/i"), "trier, encore");
  await t.touche(".as-sheet .as-sfp-reset");
  await dors(300);
  await t.touche(".as-sheet .as-sfp-rand");
  v("le tirage remplace les filtres", await t.attends(`${PANNEAU}===1 && document.querySelector('.as-sheet .as-rr-body')`, 5000));
  await dors(1000);
  v("le tirage reste ouvert", (await t.lis(PANNEAU)) === 1);
  await photo(t, "liste-hasard");
  await ferme(t, v, "tirage");
  // Gestionnaire
  await ouvre(t, v, ".as-list-ib", "mes listes");
  await photo(t, "liste-gestion");
  const noms = () => t.lis("[...document.querySelectorAll('.as-sheet .as-lm-name')].map(e=>e.textContent).join()");
  const ordre = await noms();
  const g = await t.ou(".as-sheet .as-lm-grip");
  await t.glisse(g.x, g.y, g.x, g.y + 70, 300, 120);
  await dors(500);
  v("la poignee reordonne sans tirer le panneau", (await noms()) !== ordre && (await t.lis(PANNEAU)) === 1);
  await t.touche(".as-sheet .as-lm-row .as-lm-swatch");
  v("la couleur monte", await t.attends(`${PANNEAU}===2`, 4000));
  await dors(800);
  await photo(t, "liste-couleur");
  await ferme(t, v, "couleur");
  await t.touche(par("/custom/i", ".as-sheet [role=tab]"));
  await t.touche(".as-sheet .as-lm-new input");
  await t.cdp("Input.insertText", { text: "Essai" });
  await t.touche(".as-sheet .as-lm-add");
  v("une liste se cree", await t.attends("/Essai/.test(document.querySelector('.as-sheet .as-lm-body').textContent)", 3000));
  await dors(500);
  await t.touche(".as-sheet .as-lm-del");
  v("la confirmation monte", await t.attends(`${PANNEAU}===2`, 4000));
  await dors(700);
  await photo(t, "liste-supprimer");
  await t.touche(".as-sheet .is-danger");
  v("la liste est supprimee", await t.attends("!/Essai/.test(document.querySelector('.as-sheet .as-lm-body').textContent)", 4000));
  await dors(700);
  await ferme(t, v, "mes listes");
  await sansReste(t, v);
}

async function notice(t, v) {
  await t.va(base + "/en/schedule");
  v("la notice arrive", await t.attends("document.querySelector('.as-toast-page')", 12000));
  await dors(500);
  const n = await t.ou(".ip-toast-front");
  const barre = await t.ou(".as-tabbar");
  v("elle laisse la barre d'onglets libre", n.b <= barre.t && n.t > 0, [n.b, barre.t]);
  await photo(t, "notice");
  await t.va(base + "/en/search/anime");
  await t.attends("document.querySelector('.as-toast-page')", 12000);
  await ouvre(t, v, par("/^filt/i"), "filtres");
  const b = await t.ou(".as-sheet .as-sheet-btn.is-main");
  v("elle passe derriere le panneau", await t.lis(`!!document.elementFromPoint(${b.x},${b.y})?.closest('.as-sheet')`));
  await t.retour();
  await dors(900);
  const m = await t.ou(".ip-toast-front");
  await t.glisse(m.x, m.y, m.x + 20, m.y, 160);
  await dors(400);
  v("un petit glissement ne la chasse pas", await t.lis("!!document.querySelector('.ip-toast-front')"));
  await t.glisse(m.x, m.y, m.x + 170, m.y, 160);
  v("glisser la chasse", await t.attends("!document.querySelector('.ip-toast-front')", 3000));
  await sansReste(t, v);
}

async function tablette(t, v) {
  await t.va(base + "/en/search/anime");
  await dors(1500);
  await ouvre(t, v, par("/^filt/i"), "filtres");
  v("le panneau tient dans l'ecran", await dansEcran(t, ".as-sheet"));
  await photo(t, "tablette-filtres");
  await ferme(t, v, "filtres");
  await t.va(base + "/en/schedule");
  await dors(1200);
  await photo(t, "tablette-programme");
  await t.va(base + "/en/discover");
  await dors(2500);
  await photo(t, "tablette-decouvrir");
  await sansReste(t, v);
}
for (const f of [recherche, decouvrir, programme, historique, maliste, notice]) f.options = {};
tablette.options = { w: 1180, h: 820 };

const tous = { recherche, decouvrir, programme, historique, maliste, notice, tablette };
const seul = process.env.SEUL?.split(",");
const liste = Object.fromEntries(Object.entries(tous).filter(([n]) => !seul || seul.includes(n)).map(([n, f]) => {
  const g = async (t, v) => { await pret(t, n !== "notice"); await f(t, v); };
  g.options = f.options;
  return [n, g];
}));
const ko = await scenarios(liste, { photos });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
