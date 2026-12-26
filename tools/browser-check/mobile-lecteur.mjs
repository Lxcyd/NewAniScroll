/**
 * Le lecteur au doigt : appuis, glissement, menus en panneau, plein ecran, rotation.
 *   node tools/browser-check/mobile-lecteur.mjs [base] [dossier-photos]
 * `SEUL=gestes,menus` n'en rejoue que quelques-uns. La vraie page de lecture, mais
 * une video de mire (ffmpeg) a la place de la source : aucun lecteur distant appele.
 */
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dors, scenarios, zones } from "./telephone.mjs";

const BASE = process.argv[2] || "http://localhost:3124";
const PHOTOS = process.argv[3] || null;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const photo = (t, n) => (PHOTOS ? t.photo(join(PHOTOS, n + ".png")) : null);

const MIRE = join(tmpdir(), "aniscroll-mire.mp4");
if (!existsSync(MIRE)) execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=12:d=600", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "34", "-g", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", MIRE]);
const TAILLE = statSync(MIRE).size;
const serveur = http.createServer((q, r) => {
  const h = { "access-control-allow-origin": "*", "accept-ranges": "bytes", "content-type": "video/mp4" };
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
  if (!m) { r.writeHead(200, { ...h, "content-length": TAILLE }); return createReadStream(MIRE).pipe(r); }
  const a = +m[1], b = m[2] ? +m[2] : TAILLE - 1;
  r.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${TAILLE}`, "content-length": b - a + 1 });
  createReadStream(MIRE, { start: a, end: b }).pipe(r);
});
await new Promise((r) => serveur.listen(0, r));
const VIDEO = `http://localhost:${serveur.address().port}/v.mp4`;

const FAUX = `(()=>{const f=window.fetch;const vtt=(l)=>"data:text/vtt,"+encodeURIComponent("WEBVTT\\n\\n00:00.000 --> 09:59.000\\n"+l+"\\n");
const st=(n,c)=>({url:vtt(n),src:vtt(n),file:vtt(n),lang:n,label:n,language:c});
window.fetch=function(u){const s=String(u?.url||u);if(s.includes("/api/v2/source"))return Promise.resolve(new Response(JSON.stringify({streams:[{url:"${VIDEO}",directUrl:true,isM3U8:false,quality:"720p"}],subtitles:[st("English","en"),st("French","fr")]}),{status:200,headers:{"content-type":"application/json"}}));return f.apply(this,arguments)};
try{localStorage.setItem("lang_pref_order",'["vo","vf","multi"]');localStorage.setItem("ambient_lights","false")}catch{}})()`;
// Halo eteint : sans carte graphique il retarde les appuis de 800 ms.

const V = "document.querySelector('[data-media-player] video')";
const PLEIN = "document.querySelector('[data-media-player]')?.hasAttribute('data-fullscreen')";
const COMMANDES = "document.querySelector('[data-media-player] .vds-controls')?.hasAttribute('data-visible')";
const MENU = "document.querySelector('.vds-menu-items:not([data-submenu])[aria-hidden=false]')";
const ouvre = async (t, v, lumiere = false) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: lumiere ? FAUX.replace('"ambient_lights","false"', '"ambient_lights","true"') : FAUX });
  await t.va(`${BASE}/en/anime/watch/154587/watch?id=megaplay-154587-2&num=2`);
  v("la video se charge", await t.attends(`${V}?.readyState>=2`, 22000));
  await t.lis(`(${V}.muted=true,${V}.play().catch(()=>{}),0)`);
  await t.attends(`${V}.currentTime>0.3`, 6000);
  await t.lis(`(${V}.currentTime=200,0)`);
  await dors(3200); // les commandes se cachent
};
const montre = (t, sel) => t.lis(`(document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({block:'center',behavior:'instant'}),0)`);
const cadre = (t) => t.lis("(()=>{const r=document.querySelector('[data-media-player]').getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()");
const tape = async (t, x, y) => { await t.doigt("touchStart", [[x, y]]); await dors(35); await t.doigt("touchEnd", []); };
const temps = (t) => t.lis(`${V}.currentTime`);
const tourne = async (t, w, h) => { await t.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenWidth: w, screenHeight: h, screenOrientation: { type: w > h ? "landscapePrimary" : "portraitPrimary", angle: w > h ? 90 : 0 } }); if (Number(process.env.ENCOCHE)) await t.cdp("Emulation.setSafeAreaInsetsOverride", { insets: zones(Number(process.env.ENCOCHE), w, h) }); await dors(900); };

const gestes = async (t, v) => {
  await ouvre(t, v);
  const c = await cadre(t);
  const milieu = c.y + c.h * 0.4;
  const avant = await t.lis(COMMANDES);
  await tape(t, c.x + c.w * 0.34, milieu);
  await dors(500);
  v("un appui bascule les commandes", (await t.lis(COMMANDES)) !== avant, { avant });
  await dors(1500);
  v("et elles restent", (await t.lis(COMMANDES)) !== avant);
  await tape(t, c.x + c.w * 0.34, milieu);
  await dors(700);
  v("un second appui les recache", (await t.lis(COMMANDES)) === avant);
  v("un appui ne met pas en pause", !(await t.lis(`${V}.paused`)));
  // En pause : sous charge, la lecture fausserait les ecarts mesures.
  await t.lis(`(${V}.pause(),0)`);
  await dors(300);
  let a = await temps(t);
  await tape(t, c.x + c.w * 0.85, milieu); await dors(110); await tape(t, c.x + c.w * 0.85, milieu); await dors(150);
  v("l'indication de saut s'affiche", await t.lis("!!document.querySelector('.as-gest-jump[data-side=right]')"));
  await dors(150);
  await tape(t, c.x + c.w * 0.85, milieu); await dors(200);
  const affiche = await t.lis("document.querySelector('.as-gest-jump')?.textContent||''");
  await dors(250);
  // Pas avant : une capture entre deux appuis depasse le delai du geste.
  await photo(t, "saut");
  let d = (await temps(t)) - a;
  v("double appui a droite, puis un de plus : 2 x 5 s (le reglage)", d > 9 && d < 11, d);
  v("et l'affichage dit la meme chose", /10/.test(affiche), affiche);
  v("et pas de plein ecran", !(await t.lis(PLEIN)));
  await dors(900);
  a = await temps(t);
  await tape(t, c.x + c.w * 0.15, milieu); await dors(110); await tape(t, c.x + c.w * 0.15, milieu); await dors(500);
  d = (await temps(t)) - a;
  v("double appui a gauche : -5 s", d < -4 && d > -6, d);
  await dors(900);
  // En lecture : rien que « +5 s », ni boutons ni barre, du premier appui a la fin.
  const VUES = "[...document.querySelectorAll('.vds-controls,.as-tc button,.vds-time-slider,.vds-mute-button')].filter(e=>{let o=1;for(let n=e;n&&n!==document.body;n=n.parentElement){const c=getComputedStyle(n);if(c.visibility==='hidden'||c.display==='none')return false;o*=+c.opacity}return o>0.02&&e.getClientRects().length}).length";
  await t.lis(`(${V}.muted=true,${V}.play(),0)`);
  await t.attends(`${VUES}===0`, 9000);
  await t.lis(`(()=>{window.__vues=0;window.__t0=performance.now();window.__suit=1;(function f(){if(!window.__suit)return;{const n=${VUES};if(n)(window.__quand??=[]).push(Math.round(performance.now()-window.__t0));window.__vues=Math.max(window.__vues,n)};requestAnimationFrame(f)})()})()`);
  await tape(t, c.x + c.w * 0.85, milieu); await dors(110); await tape(t, c.x + c.w * 0.85, milieu); await dors(200);
  await photo(t, "saut-lecture");
  await dors(1800);
  v("en lecture, un saut ne ressort pas l'interface", (await t.lis("(window.__suit=0,window.__vues)")) === 0, await t.lis("[window.__vues,(window.__quand||[])[0],(window.__quand||[]).slice(-1)[0],(window.__quand||[]).length]"));
  await t.lis(`(${V}.pause(),0)`);
  await dors(300);
  a = await temps(t);
  await t.doigt("touchStart", [[120, milieu]]);
  for (let i = 1; i <= 10; i++) { await t.doigt("touchMove", [[120 + i * 16, milieu]]); await dors(16); }
  await photo(t, "glisse");
  await t.doigt("touchEnd", []);
  await dors(600);
  v("glisser de cote ne deplace pas la video", Math.abs((await temps(t)) - a) < 0.5, (await temps(t)) - a);
  const y = await t.lis("scrollY");
  // Sur l'image : plus bas, le doigt se posait sur la barre de lecture.
  await t.glisse(c.x + c.w * 0.2, milieu, c.x + c.w * 0.2, milieu - 80, 200);
  await dors(500);
  v("glisser vers le haut fait defiler la page", (await t.lis("scrollY")) > y + 30);
};

/* L'habillage du lecteur dans les deux sens (TouchChrome.tsx) : rien ne depasse
   de l'image, rien en haut en portrait, et le pas choisi dans les reglages. */
const VUS = `[...document.querySelectorAll('[data-media-player] :is(.as-tc button,.vds-controls button,.vds-controls .vds-slider,.vds-controls .vds-time-group)')].filter(e=>e.offsetWidth&&getComputedStyle(e).visibility==='visible'&&!e.closest('.vds-menu-items')).map(e=>{const r=e.getBoundingClientRect();return{n:(e.getAttribute('aria-label')||e.className).slice(0,26),g:Math.round(r.left),d:Math.round(r.right),h:Math.round(r.top),b:Math.round(r.bottom)}}).filter(r=>r.d>r.g)`;
const IMAGE = `(()=>{const e=${V},r=e.getBoundingClientRect(),k=Math.min(r.width/e.videoWidth,r.height/e.videoHeight),w=e.videoWidth*k,h=e.videoHeight*k;return{g:Math.round(r.left+(r.width-w)/2),d:Math.round(r.right-(r.width-w)/2),h:Math.round(r.top+(r.height-h)/2),b:Math.round(r.bottom-(r.height-h)/2)}})()`;
const montreBarre = async (t) => { if (!(await t.lis(COMMANDES))) { const c = await cadre(t); await tape(t, c.x + c.w * 0.3, c.y + c.h * 0.3); } await t.lis(`(${V}.pause(),0)`); await t.attends(COMMANDES, 2000); await dors(450); };
const habillage = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{const k=${JSON.stringify("aniscroll:playerPrefs")};localStorage.setItem(k,JSON.stringify({...JSON.parse(localStorage.getItem(k)||"{}"),seekStep:15}))}catch{}` });
  await ouvre(t, v);
  await montreBarre(t);
  await photo(t, "portrait");
  let c = await cadre(t), i = await t.lis(IMAGE), b = await t.lis(VUS);
  const chevauche = (l) => l.flatMap((x, n) => l.slice(n + 1).filter((y) => x.g < y.d - 1 && y.g < x.d - 1 && x.h < y.b - 1 && y.h < x.b - 1).map((y) => `${x.n} / ${y.n}`)).filter((s) => !/Seek/.test(s));
  v("portrait : la video a des marges", c.x >= 8 && Math.abs(c.x - (t.w - c.x - c.w)) <= 1, c);
  v("portrait : aucun bouton en haut", !b.some((x) => x.h < c.y + c.h * 0.2), b);
  v("portrait : rien ne depasse de l'image", b.length > 4 && b.every((x) => x.g >= i.g - 1 && x.d <= i.d + 1 && x.b <= i.b + 1), { i, b });
  v("portrait : aucun bouton sur un autre", !chevauche(b).length, chevauche(b));
  await t.lis("(document.querySelector('.as-servers')?.scrollIntoView({block:'center',behavior:'instant'}),0)");
  const o = await t.lis(`(()=>{const y=(s)=>document.querySelector(s)?.getBoundingClientRect().top??null;return{video:y('[data-media-player]'),serveurs:y('.as-servers'),episodes:y('.as-eptools'),boite:document.querySelector('.as-servers')?.getBoundingClientRect().left}})()`);
  v("ordre : video, serveurs, episodes", o.video < o.serveurs && o.serveurs < o.episodes, o);
  v("meme marge que la boite des serveurs", Math.abs(o.boite - c.x) <= 1, o);
  await photo(t, "page");
  const cadres = "JSON.stringify([...document.querySelectorAll('.as-servers *')].filter(e=>e.offsetWidth).map(e=>{const r=e.getBoundingClientRect(),q=document.querySelector('.as-servers').getBoundingClientRect();return [r.left-q.left,r.top-q.top,r.width,r.height].map(Math.round).join()}))";
  const avant = await t.lis(cadres);
  await t.lis(`(scrollTo({top:0,behavior:'instant'}),${V}.play(),0)`);
  await tourne(t, 844, 390);
  v("couche : plein ecran", await t.lis(PLEIN));
  await dors(500);
  await montreBarre(t);
  await photo(t, "paysage");
  i = await t.lis(IMAGE); b = await t.lis(VUS);
  v("couche : rien ne depasse de l'image", b.length > 6 && b.every((x) => x.g >= i.g - 1 && x.d <= i.d + 1), { i, b });
  v("couche : aucun bouton sur un autre", !chevauche(b).length, chevauche(b));
  const a = await temps(t);
  await t.touche(".as-tc-jump:last-child");
  await dors(500);
  v("le bouton avance du reglage (15 s)", Math.abs((await temps(t)) - a - 15) < 1, (await temps(t)) - a);
  await tourne(t, 390, 844);
  await dors(700);
  v("redresse : les cadres des serveurs reviennent", (await t.lis(cadres)) === avant);
  await photo(t, "redresse");
};

const menus = async (t, v) => {
  await ouvre(t, v);
  const c = await cadre(t);
  const ouvreMenu = async () => {
    if (!(await t.lis(COMMANDES))) { await tape(t, c.x + c.w / 2, c.y + c.h * 0.35); await dors(500); }
    await t.touche(".vds-settings-menu > .vds-menu-button, .vds-settings-menu .vds-menu-button");
    const ok = await t.attends(MENU, 3000);
    await dors(700);
    return ok;
  };
  v("les parametres s'ouvrent", await ouvreMenu());
  await photo(t, "parametres");
  const p = await t.lis(`(()=>{const e=${MENU},r=e.getBoundingClientRect();return{bas:Math.round(innerHeight-r.bottom),gauche:Math.round(r.left),droite:Math.round(innerWidth-r.right),haut:Math.round(r.top),op:getComputedStyle(e).opacity,petits:[...e.querySelectorAll('[role^=menuitem]')].filter(b=>b.offsetHeight&&b.offsetHeight<44).length,dessus:e.contains(document.elementFromPoint(innerWidth/2,r.top+40))}})()`);
  v("le menu est colle en bas", p.bas === 0 && p.gauche === p.droite && p.haut > 40 && p.op === "1" && p.dessus, p);
  v("nos lignes y sont (lumieres, plus…)", (await t.lis(`${MENU}.querySelectorAll('.as-menu-row').length`)) >= 2, await t.lis(`${MENU}.innerText`));
  v("ses lignes font 44 px", p.petits === 0, p);
  await t.lis("(history.back(),0)");
  v("le geste retour ferme le menu", await t.attends(`!${MENU}`, 3000));
  v("et reste sur la page", (await t.lis("location.pathname")).includes("/watch"));
  await dors(700);
  v("il se rouvre", await ouvreMenu());
  const h = await t.lis(`${MENU}.getBoundingClientRect().top`);
  await t.glisse(195, h + 14, 195, h + 260, 220);
  v("tirer vers le bas ferme", await t.attends(`!${MENU}`, 3000));
  await dors(900);
  v("il se rouvre encore", await ouvreMenu());
  await tape(t, 195, 60);
  v("toucher a cote ferme", await t.attends(`!${MENU}`, 3000));
  await dors(700);
  v("le voile est parti", !(await t.lis("!!document.querySelector('.as-menu-veil')")));
  v("aucune entree d'historique en trop", (await t.lis("typeof history.state?.__asLayer")) === "undefined", await t.lis("JSON.stringify(history.state).slice(0,200)"));
  const ligne = (re) => `([...${MENU}.querySelectorAll('[role^=menuitem]')].find(b=>b.offsetHeight&&${re}.test(b.textContent)))`;
  /* Une section ouverte est seule a l'ecran, a l'aller comme au retour. */
  const lignes = () => t.lis(`[...${MENU}.querySelectorAll('.vds-menu-button,[role^=menuitem],input[type=range]')].filter(b=>b.offsetHeight).map(b=>b.textContent.trim().slice(0,24))`);
  v("il se rouvre pour les sections", await ouvreMenu());
  const liste = await lignes();
  for (const [nom, re, intrus] of [["lumieres", "/^Ambient/", /Speed|Automation|More|Subtitles/], ["automatisation", "/^Automation/", /Speed|Ambient|More|Subtitles/], ["plus", "/^More/", /Speed|Ambient|Automation|Subtitles/]]) {
    await t.touche(ligne(re));
    await dors(500);
    const l = await lignes();
    await photo(t, "section-" + nom);
    v(`${nom} : seule a l'ecran`, l.length > 1 && !l.slice(1).some((x) => intrus.test(x)), l);
    await t.touche(`(${MENU}.querySelector('[data-panel] > *'))`);
    await dors(500);
    v(`${nom} : le retour rend la liste`, JSON.stringify(await lignes()) === JSON.stringify(liste), await lignes());
  }
  await tape(t, 195, 60);
  await t.attends(`!${MENU}`, 3000);
  await dors(900);
  v("il se rouvre pour la vitesse", await ouvreMenu());
  await t.lis(`(${ligne("/Speed/")}.scrollIntoView({block:'end',behavior:'instant'}),0)`);
  await dors(300);
  await t.touche(ligne("/Speed/"));
  await dors(900);
  await photo(t, "vitesse");
  const plage = await t.lis(`(()=>{const m=${MENU},e=m?.querySelector('[data-submenu] [role=slider], [data-submenu] [role=menuitemradio]');const r=e?.getBoundingClientRect();return r?{h:r.height,dedans:r.top>m.getBoundingClientRect().top&&r.bottom<=innerHeight}:null})()`);
  v("le reglage de vitesse est visible", plage && plage.h > 0 && plage.dedans, plage);
  await tape(t, 195, 60);
  await t.attends(`!${MENU}`, 3000);
  await dors(900);
  v("il se rouvre pour les sous-titres", await ouvreMenu());
  await t.touche(ligne("/^Subtitles/"));
  const pistes = "document.querySelector('.as-sheet-root[data-open] .as-touch-rows')";
  v("les sous-titres montent du bas", await t.attends(pistes, 3000));
  await dors(800);
  await photo(t, "sous-titres");
  await t.touche(`([...${pistes}.querySelectorAll('[role=menuitemradio]')].find(b=>/French/.test(b.textContent)))`);
  v("choisir une langue ferme le panneau", await t.attends(`!${pistes}`, 3000));
  v("et change les sous-titres", await t.attends("/French/.test(document.querySelector('.vds-captions')?.textContent||'')", 4000));
  await dors(700);
  v("le menu est bien parti", !(await t.lis(`!!${MENU}||!!document.querySelector('.as-menu-veil')`)));
  v("toujours aucune entree en trop", (await t.lis("typeof history.state?.__asLayer")) === "undefined");
};

const plein = async (t, v) => {
  await ouvre(t, v);
  await tourne(t, 844, 390);
  v("ni boule sur la barre, ni bouton a cote du titre", (await t.lis("[...document.querySelectorAll('.vds-time-slider .vds-slider-thumb,.as-tc-top button')].filter(e=>e.offsetWidth).length")) === 0);
  v("tourner met en plein ecran", await t.lis(PLEIN));
  await photo(t, "couche");
  const c = await cadre(t);
  v("la video remplit l'ecran", c.w >= 843 && c.h >= 389, c);
  /* Le zoom : sous les doigts, puis il finit sa course seul. */
  const large = () => t.lis(`${V}.getBoundingClientRect().height*16/9`);
  const doigts = (e, type) => t.doigt(type, [[422 - e / 2, 190], [422 + e / 2, 190]]);
  const suivi = `(()=>{window.__z=[];const g=()=>{window.__z.push(Math.round(${V}.getBoundingClientRect().height*16/9));if(window.__z.length<45)requestAnimationFrame(g)};requestAnimationFrame(g);return 0})()`;
  const entiere = await large();
  await doigts(300, "touchStart");
  for (const e of [306, 312, 318, 324]) { await doigts(e, "touchMove"); await dors(20); }
  const sous = await large();
  v("l'image suit les doigts", Math.abs(sous / entiere - 1.08) < 0.01, sous / entiere);
  for (const e of [336, 348]) { await doigts(e, "touchMove"); await dors(20); }
  await t.lis(suivi);
  await t.doigt("touchEnd", []);
  await dors(1000);
  const courses = await t.lis("window.__z");
  v("puis finit en douceur, sans revenir en arriere", new Set(courses).size >= 4 && courses.every((x, k) => !k || x >= courses[k - 1] - 1), courses);
  v("pincer remplit", (await large()) >= 843, await large());
  await photo(t, "zoom");
  await doigts(300, "touchStart");
  const quand = await temps(t); // un doigt est sur « reculer »
  for (const e of [280, 260, 245]) { await doigts(e, "touchMove"); await dors(20); }
  await t.doigt("touchEnd", []);
  await dors(700);
  v("pincer sur un bouton ne l'actionne pas", (await temps(t)) >= quand && !(await t.lis(`${V}.paused`)));
  v("le pincement inverse rend l'image entiere", Math.abs((await large()) - entiere) < 2, [entiere, await large()]);
  await doigts(300, "touchStart");
  await doigts(310, "touchMove");
  await t.doigt("touchEnd", []);
  await dors(700);
  /* Un doigt glisse, le second se pose : le zoom prend la main, la video ne bouge pas. */
  const heure = await temps(t);
  await t.doigt("touchStart", [[540, 120]]);
  for (const x of [520, 500, 470]) { await t.doigt("touchMove", [[x, 120]]); await dors(20); }
  await t.doigt("touchStart", [[470, 120], [370, 120]]);
  for (const e of [60, 80]) { await t.doigt("touchMove", [[470 + e, 120], [370 - e, 120]]); await dors(20); }
  await t.doigt("touchEnd", []);
  await dors(900);
  v("et ne deplace pas la video", Math.abs((await temps(t)) - heure) < 4, [heure, await temps(t)]);
  await t.doigt("touchStart", [[540, 120], [300, 120]]);
  for (const e of [30, 60]) { await t.doigt("touchMove", [[540 - e, 120], [300 + e, 120]]); await dors(20); }
  await t.doigt("touchEnd", []);
  await dors(700);
  v("un pincement hesitant revient en place", Math.abs((await large()) - entiere) < 2, await large());
  await doigts(300, "touchStart");
  for (const e of [330, 360]) { await doigts(e, "touchMove"); await dors(20); }
  await t.doigt("touchEnd", []);
  await dors(600);
  await tourne(t, 932, 430);
  await dors(300);
  v("rempli, il le reste sur un autre format", Math.abs((await large()) - Math.max(932, 430 * 16 / 9)) < 8, await large());
  await tourne(t, 390, 844);
  v("redresser en sort", !(await t.lis(PLEIN)));
  const p = await cadre(t);
  await tape(t, p.x + p.w / 2, p.y + p.h * 0.15); await dors(110); await tape(t, p.x + p.w / 2, p.y + p.h * 0.15);
  v("double appui au centre : plein ecran", await t.attends(PLEIN, 2000));
  await dors(500);
  await photo(t, "plein-vertical");
  await t.glisse(195, 300, 195, 520, 250);
  v("tirer vers le bas en sort", await t.attends(`!${PLEIN}`, 2000));
  await dors(700);
  await tape(t, p.x + p.w / 2, p.y + p.h * 0.15); await dors(110); await tape(t, p.x + p.w / 2, p.y + p.h * 0.15);
  await t.attends(PLEIN, 2000);
  await dors(500);
  await t.lis("(history.back(),0)");
  v("le geste retour en sort", await t.attends(`!${PLEIN}`, 2000));
  v("sans quitter la page", (await t.lis("location.pathname")).includes("/watch"));
};

const autour = async (t, v) => {
  await ouvre(t, v);
  await t.lis("(document.querySelector('.as-servers').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await dors(500);
  await photo(t, "serveurs");
  const petits = (sel) => t.lis(`JSON.stringify([...document.querySelectorAll('${sel}')].filter(b=>{const z=getComputedStyle(b,'::after'),h=b.offsetHeight-(z.position==='absolute'?parseFloat(z.top)+parseFloat(z.bottom):0);return b.offsetWidth&&(h<40||b.offsetWidth<40)}).map(b=>(b.textContent||b.ariaLabel||'').trim().slice(0,20)+' '+b.offsetWidth+'x'+b.offsetHeight))`);
  let p = await petits(".as-servers button");
  v("serveurs et langues a la taille du doigt", p === "[]", p);
  await t.lis("(document.querySelector('.as-eptools').scrollIntoView({block:'center',behavior:'instant'}),0)");
  await dors(500);
  await photo(t, "episodes");
  p = await petits(".as-eptools button, .as-eptools a, .as-eptools input");
  v("barre des episodes a la taille du doigt", p === "[]", p);
  v("rien ne deborde", (await t.lis("document.documentElement.scrollWidth-innerWidth")) <= 0);
  if (await t.lis("!!document.querySelector('.as-eptools > div:not(.as-eptools-search) > button')")) {
    await t.touche(".as-eptools > div:not(.as-eptools-search) > button");
    v("les saisons montent du bas", await t.attends("document.querySelector('.as-sheet-root[data-open] .as-touch-rows button')", 3000));
    await dors(700);
    await photo(t, "saisons");
    await t.lis("(history.back(),0)");
    v("le geste retour les ferme", await t.attends("!document.querySelector('.as-sheet-root[data-open]')", 3000));
  }
};

/* « Regarder ensemble » sans serveur : la reponse de `join` est jouee ici. */
const SALON = `(()=>{const f=window.fetch;const j=(o)=>Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{"content-type":"application/json"}}));
const m=(id,name)=>({userId:id,name,online:true,isHost:id==="moi"});
window.fetch=function(u){const s=String(u?.url||u);if(!s.includes("/watch2gether/"))return f.apply(this,arguments);if(s.includes("/join"))return j({me:{userId:"moi"},members:[m("moi","Moi"),m("ami","Un ami")],chat:[{id:"1",userId:"ami",name:"Un ami",text:"Salut",ts:Date.now()}],snapshot:{aniId:"154587",epiNumber:"2",dub:false,server:"anizone",position:200,paused:true,rate:1,hostId:"moi",updatedAt:Date.now(),positionKnown:true}});return j({})}})()`;
const PANNEAU = "document.querySelector('.as-sheet-root[data-open]')";
const salon = async (t, v) => {
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: FAUX });
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: SALON });
  await t.va(`${BASE}/en/anime/watch/154587/watch?id=megaplay-154587-2&num=2&party=ABCDEF`);
  v("le salon s'ouvre", await t.attends("document.querySelector('.as-party-head')&&document.querySelectorAll('[data-member-menu]').length", 20000));
  await dors(1500);
  await montre(t, ".as-party-head");
  await photo(t, "salon");
  const petits = await t.lis("JSON.stringify([...document.querySelectorAll('.as-party-head button')].filter(b=>b.offsetWidth).filter(b=>b.offsetHeight<44||b.offsetWidth<44).map(b=>b.textContent))");
  v("en-tete a la taille du doigt", petits === "[]", petits);
  await t.touche("([...document.querySelectorAll('[data-member-menu]')].map(e=>e.parentElement).find(e=>e.offsetWidth))");
  v("le menu d'un membre monte du bas", await t.attends(PANNEAU + "?.querySelectorAll('.as-touch-rows button').length>=5", 3000));
  await dors(600);
  await photo(t, "membre");
  await tape(t, 195, 60);
  v("toucher a cote le ferme", await t.attends(`!${PANNEAU}`, 3000));
  await dors(900);
  v("et il ne se rouvre pas", !(await t.lis(`!!${PANNEAU}`)));
  await t.touche("button[title=Emoji]");
  v("les emojis montent du bas", await t.attends(PANNEAU + "?.querySelectorAll('.w2g-emoji-btn').length>10", 4000));
  await dors(700);
  await photo(t, "emojis");
  await t.lis("(history.back(),0)");
  v("le geste retour les ferme", await t.attends(`!${PANNEAU}`, 3000));
  await dors(700);
  await t.lis("(window.scrollTo({top:0,behavior:'instant'}),0)");
  await tourne(t, 844, 390);
  if (!(await t.lis(PLEIN))) { await tape(t, 422, 150); await dors(110); await tape(t, 422, 150); await dors(900); }
  v("plein ecran", await t.lis(PLEIN));
  if (!(await t.lis(COMMANDES))) { await tape(t, 422, 120); await dors(700); }
  await photo(t, "salon-couche");
  await t.touche(".as-fs-chat");
  v("le chat s'ouvre en plein ecran", await t.attends(PANNEAU + "?.querySelector('.w2g-fs-send')", 3000));
  await dors(700);
  await photo(t, "chat-couche");
  await t.lis("(history.back(),0)");
  v("le geste retour ferme le chat", await t.attends(`!${PANNEAU}`, 3000));
  v("et reste en plein ecran", await t.lis(PLEIN));
};

const tablette = async (t, v) => {
  await ouvre(t, v);
  await photo(t, "ipad");
  const c = await cadre(t);
  if (!(await t.lis(COMMANDES))) { await tape(t, c.x + c.w / 2, c.y + c.h * 0.35); await dors(500); }
  await t.touche(".vds-settings-menu > .vds-menu-button, .vds-settings-menu .vds-menu-button");
  v("les parametres s'ouvrent", await t.attends(MENU, 3000));
  await dors(700);
  await photo(t, "ipad-parametres");
  const p = await t.lis(`(()=>{const e=${MENU},r=e.getBoundingClientRect();return{bas:Math.round(innerHeight-r.bottom),w:r.width,ecart:Math.round(Math.abs(r.left-(innerWidth-r.right))),dessus:e.contains(document.elementFromPoint(innerWidth/2,r.top+40))}})()`);
  v("en panneau centre du bas", p.bas === 0 && p.w <= 641 && p.ecart <= 2 && p.dessus, p);
  await tape(t, 60, 500);
  v("toucher a cote ferme", await t.attends(`!${MENU}`, 3000));
};
tablette.options = { w: 820, h: 1180 };

const seul = process.env.SEUL?.split(",");
/** Couleur moyenne d'une zone de l'ecran (en pixels CSS), lue sur une capture. */
const ecranLu = async (t) => {
  const { data } = (await t.cdp("Page.captureScreenshot", { format: "png" })).result;
  const png = Buffer.from(data, "base64");
  const L = png.readUInt32BE(16), e = L / (await t.lis("innerWidth"));
  const px = execFileSync("ffmpeg", ["-v", "error", "-i", "pipe:0", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { input: png, maxBuffer: 1 << 26 });
  return (x, y, w, h) => {
    const s = [0, 0, 0]; let n = 0;
    for (let j = Math.round(y * e); j < (y + h) * e; j++) for (let i = Math.round(x * e); i < (x + w) * e; i++, n++) for (let k = 0; k < 3; k++) s[k] += px[(j * L + i) * 3 + k];
    return s.map((q) => Math.round((q / n) * 10) / 10);
  };
};
/* Les lumieres d'ambiance au doigt (components/watch/primary/AmbiantLeger.tsx). */
const lumieres = async (t, v) => {
  await ouvre(t, v, true);
  const C = "document.querySelector('.as-ambiant-leger')";
  v("le moteur leger est la, pas celui du PC", await t.attends(C, 6000) && !(await t.lis("!!document.querySelector('.ambientlight__projector')")));
  await t.lis(`(${V}.muted=true,${V}.play(),0)`);
  // Sur dev, c'est la vraie video du serveur : elle peut mettre du temps a repartir.
  v("la video joue", await t.attends(`!${V}.paused&&${V}.currentTime>200.5`, 25000));
  v("la lumiere s'allume", await t.attends(`${C}.style.opacity==='1'`, 6000));
  await dors(2500);
  await photo(t, "lumieres");
  const EMPREINTE = `(()=>{const d=${C}.getContext('2d').getImageData(0,0,80,64).data;let s=0;for(let i=0;i<d.length;i+=4)s=(s*31+d[i]+d[i+1]*3+d[i+3]*7)>>>0;return s})()`;
  const a = await t.lis(EMPREINTE);
  await dors(1200);
  v("elle suit la video", (await t.lis(EMPREINTE)) !== a);
  v("les bords sont transparents", await t.lis(`(()=>{const c=${C}.getContext('2d');return [[0,0],[79,0],[0,63],[40,0],[0,32]].every(([x,y])=>c.getImageData(x,y,1,1).data[3]<14)})()`));
  await t.lis(`(${V}.pause(),0)`);
  await dors(1800);
  const dessins = await t.lis(COMPTE);
  v("en pause, plus rien n'est dessine", dessins === 0, dessins);
  const B = `(()=>{const r=${C}.getBoundingClientRect(),q=document.querySelector('[data-media-player]').getBoundingClientRect();return [r.left-q.left,r.top-q.top,r.width-q.width,r.height-q.height].map(Math.round).join()})()`;
  const avant = await t.lis(B);
  for (const [w, h] of [[844, 390], [390, 844]]) {
    await t.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenWidth: w, screenHeight: h });
    await dors(1400);
    if (w > h) await photo(t, "lumieres-couche");
  }
  v("apres rotation, elle entoure toujours le lecteur", (await t.lis(B)) === avant, [avant, await t.lis(B)]);
  v("elle ne fait pas deborder la page", (await t.lis("document.documentElement.scrollWidth")) <= t.w);
};

/* Plein ecran couche : le bord de l'image a la place des bandes noires
   (components/watch/primary/AmbiantBandes.tsx). */
const COMPTE = `new Promise(ok=>{const p=CanvasRenderingContext2D.prototype,o=p.drawImage;let n=0;p.drawImage=function(){n++;return o.apply(this,arguments)};setTimeout(()=>{p.drawImage=o;ok(n)},1200)})`;
const C = "document.querySelector('.as-ambiant-bandes,.as-ambiant-plein')";
const joue = async (t, v) => {
  await t.lis(`(${V}.muted=true,${V}.play(),0)`);
  v("la video joue", await t.attends(`!${V}.paused&&${V}.currentTime>200.5`, 25000));
};
const remplir = (t, oui) => t.lis(`(document.querySelector('.aniscroll-player-fs').toggleAttribute('data-fill',${oui}),0)`);
/** L'image peinte par la page, quand elle couvre la video. */
const PEINTE = "[...document.querySelectorAll('.as-ambiant-image')].find(e=>getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).display!=='none')";
/** Entre l'image A L'ECRAN qui change et la bande qui suit, en ms, a la coupe la plus franche. */
const RETARD = `new Promise(ok=>{const v=${PEINTE}||${V},L=v.videoWidth||v.width,H=v.videoHeight||v.height,lit=(s,...z)=>{const c=document.createElement('canvas');c.width=1;c.height=6;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(s,...z,0,0,1,6);return [...x.getImageData(0,0,1,6).data].filter((_,i)=>i%4<3)};
const n=document.querySelector('.as-ambiant-bande'),b=n||document.querySelector('.as-ambiant-plein'),l=[];const t0=performance.now();
const g=()=>{const t=performance.now();l.push([t,lit(v,0,0,L/32,H),lit(b,n?b.width-1:6,0,1,b.height)]);if(t-t0<14000)return requestAnimationFrame(g);
const d=(a,b)=>a.reduce((s,x,i)=>s+Math.abs(x-b[i]),0);let k=2,m=0;for(let i=2;i<l.length-60;i++){const e=d(l[i][1],l[i-2][1]);if(e>m){m=e;k=i}}
const A=l[k-2],B=l[k+1][1],av=(x,a)=>{let s=0,q=0;x.forEach((y,i)=>{s+=(y-a[i])*(B[i]-a[i]);q+=(B[i]-a[i])**2});return s/q};
const quand=(j)=>{for(let i=k-2;i<l.length;i++)if(av(l[i][j],A[j])>=.8)return l[i][0];return Infinity};ok({peinte:v.tagName==='CANVAS',retard:Math.round(quand(2)-quand(1)),saut:Math.round(m/18),images:l.length})};requestAnimationFrame(g)})`;
const bandes = async (t, v) => {
  await ouvre(t, v, true);
  await joue(t, v);
  await tourne(t, 844, 390);
  v("couche : plein ecran", await t.attends(PLEIN, 4000));
  await dors(1500);
  await photo(t, "lumieres-plein");
  const retard = await t.lis(RETARD);
  console.log("  retard", JSON.stringify(retard));
  v("l'image et les bandes changent ensemble", retard.saut > 15 && retard.peinte && retard.retard === 0, retard);
  /* L'iPhone montrait du noir la ou Chrome est transparent : un fond opaque sur la
     video le rejoue, et c'est l'ecran qu'on lit, pas la toile. */
  await t.lis(`(${V}.style.setProperty('background-color','#000','important'),${V}.pause(),${V}.currentTime=206,0)`);
  await t.attends(`!${V}.seeking&&${V}.readyState>=2`, 15000);
  await dors(2500);
  const vu = await ecranLu(t);
  await photo(t, "lumieres-plein-iphone");
  const cotes = [vu(5, 150, 60, 90), vu(779, 150, 60, 90)];
  v("les deux bandes sont colorees a l'ecran", cotes.every((c) => Math.max(...c) > 15), cotes); // sous le voile des commandes ; noir = 0
  // Contre l'image, la bande a la couleur de son bord, au flou pres (plus lisse = moins exact).
  // `avant` : ce que collait la version d'avant (l'image etiree sur tout l'ecran).
  const ecarts = (xs) => {
    const e = [20, 70, 120, 170, 220, 270, 320].flatMap((y) => xs.map(([x, bord]) => { const p = vu(x, y, 5, 20), q = vu(bord, y, 5, 20); return Math.max(...p.map((c, k) => Math.abs(c - q[k]))); }));
    return Math.round((e.reduce((x, y) => x + y) / e.length) * 10) / 10;
  };
  const joint = ecarts([[69, 77], [769, 761]]), avantMiroir = ecarts([[134, 77], [704, 761]]);
  v("la bande prolonge le bord de l'image", joint < 20 && joint < avantMiroir * 0.75, { joint, avantMiroir });
  // Aucun lisere : pas de ligne plus sombre que ses deux voisines, ni au bord de l'ecran.
  const clair = (...z) => vu(...z).reduce((x, y) => x + y) / 3;
  const colonne = (x) => clair(x / 2, 20, 0.5, 340), ligne = (y) => clair(100, y / 2, 640, 0.5);
  const creux = Math.max(...[146, 1530].flatMap((d) => Array.from({ length: 13 }, (_, k) => Math.min(colonne(d + k - 3), colonne(d + k + 3)) - colonne(d + k))));
  const lisere = [creux, ligne(3) - ligne(0), ligne(776) - ligne(779)].map((x) => Math.round(x * 10) / 10);
  console.log("  lisere", JSON.stringify(lisere));
  v("aucun lisere autour de l'image", Math.max(...lisere) < 2, lisere);
  // Lisse : aucune cassure de pente en descendant la bande (les facettes d'un agrandissement).
  const cassures = [20, 40, 789, 809].map((x) => {
    const l = Array.from({ length: 128 }, (_, k) => vu(x, 3 + k * 3, 10, 0.5));
    return Math.max(...l.slice(2).flatMap((c, k) => c.map((y, i) => Math.abs(y - 2 * l[k + 1][i] + l[k][i]))));
  });
  console.log("  cassures", cassures.map((x) => x.toFixed(1)).join(" "));
  v("la bande est lisse", Math.max(...cassures) < 4, cassures);
  await t.lis(`(${C}.style.visibility='hidden',0)`);
  await dors(200);
  const sans = await ecranLu(t);
  await t.lis(`(${C}.style.visibility='',0)`);
  const ecart = Math.max(...[[80, 10, 684, 370], [80, 10, 20, 370], [744, 10, 20, 370]].flatMap((z) => vu(...z).map((x, k) => Math.abs(x - sans(...z)[k]))));
  v("l'image n'est pas couverte", ecart < 1, ecart);
  v("sans elle, les bandes sont noires", Math.max(...sans(5, 150, 60, 90)) < 5, sans(5, 150, 60, 90));
  await t.lis(`(${V}.play(),0)`);
  await dors(600);
  const compte = () => t.lis(COMPTE);
  await remplir(t, true);
  await dors(200);
  const rempli = await compte();
  v("image qui remplit l'ecran : plus rien n'est dessine", rempli === 0 && !(await t.lis(`!!${PEINTE}`)), rempli);
  await remplir(t, false);
  v("et elle reprend apres", (await compte()) > 0 && (await t.lis(`!!${PEINTE}`)));
  const CADRES = `(()=>{const e=${PEINTE};return e?[e,${V}].map(x=>{const r=x.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join()}):['absente','']})()`;
  await t.doigt("touchStart", [[340, 120], [540, 120]]);
  for (const e of [20, 40]) { await t.doigt("touchMove", [[340 - e, 120], [540 + e, 120]]); await dors(60); }
  const tenus = await t.lis(CADRES);
  for (const e of [20, -20]) { await t.doigt("touchMove", [[340 - e, 120], [540 + e, 120]]); await dors(30); }
  await t.doigt("touchEnd", []);
  await dors(700);
  const poses = await t.lis(CADRES);
  v("l'image peinte suit la video, tenue puis lachee", tenus[0] === tenus[1] && poses[0] === poses[1] && tenus[0] !== poses[0], { tenus, poses });
  await t.lis(`(${V}.pause(),0)`);
  await dors(1800);
  const arret = await compte();
  v("en pause en plein ecran, plus rien n'est dessine", arret === 0, arret);
  await tourne(t, 390, 844);
  await t.attends(`!${PLEIN}`, 4000);
  await dors(900);
  v("en sortant, la lumiere ordinaire revient", await t.lis(`!${C}&&document.querySelector('.as-ambiant-leger')?.style.opacity==='1'`));

  // Plein ecran debout : les bandes du haut et du bas restent noires.
  const c = await cadre(t);
  await tape(t, c.x + c.w / 2, c.y + c.h * 0.15); await dors(110); await tape(t, c.x + c.w / 2, c.y + c.h * 0.15);
  v("debout : plein ecran", await t.attends(PLEIN, 2500));
  await dors(600);
  const BARRE = "!!document.querySelector('.as-tabbar')?.getClientRects().length";
  v("debout, pas de barre d'onglets sur la video", !(await t.lis(BARRE)));
  v("debout, pas de lumiere", await t.lis(`getComputedStyle(${C}).display==='none'`));
  await t.glisse(195, 300, 195, 520, 250);
  v("sorti du plein ecran, la barre revient", (await t.attends(`!${PLEIN}`, 2000)) && (await t.lis(BARRE)));
};

/* Ce que les bandes coutent a la video, processeur ralenti x4. A lancer SEUL. */
const cadence = async (t, v) => {
  await ouvre(t, v, true);
  await joue(t, v);
  await tourne(t, 844, 390);
  v("couche : plein ecran", await t.attends(PLEIN, 4000));
  await t.cdp("Emulation.setCPUThrottlingRate", { rate: 4 });
  const mesure = async (bande) => {
    await remplir(t, !bande);
    await dors(1500);
    return t.lis(`new Promise(ok=>{const v=${V},a=v.getVideoPlaybackQuality(),d=v.currentTime,t0=performance.now();let n=0,pire=0,l=t0;const g=(t)=>{n++;pire=Math.max(pire,t-l);l=t;if(t-t0<8000)return requestAnimationFrame(g);const b=v.getVideoPlaybackQuality();ok({perdues:b.droppedVideoFrames-a.droppedVideoFrames,images:b.totalVideoFrames-a.totalVideoFrames,avance:+(v.currentTime-d).toFixed(1),ips:Math.round(n/8),pire:Math.round(pire)})};requestAnimationFrame(g)})`);
  };
  const sans = await mesure(false), avec = await mesure(true);
  console.log("  cadence", JSON.stringify({ sans, avec, tient: await t.lis(`!!${PEINTE}`) }));
  v("la video ne perd pas d'images pour les bandes", avec.perdues / Math.max(1, avec.images) - sans.perdues / Math.max(1, sans.images) < 0.05, { sans, avec });
  // Un telephone qui ne suit pas perd l'image peinte, pas la video.
  await t.cdp("Emulation.setCPUThrottlingRate", { rate: 20 });
  v("trop lent : l'image peinte s'en va", await t.attends(`!(${PEINTE})`, 20000));
  await t.cdp("Emulation.setCPUThrottlingRate", { rate: 1 });
  const h = await temps(t);
  await dors(2000);
  v("et la video continue", (await temps(t)) > h + 1);
};

/** Rien ne bouge derriere un menu, sa sortie est animee, et le son se coupe d'un appui. */
const verrou = async (t, v) => {
  await ouvre(t, v);
  const c = await t.ou(".as-touch-player");
  const reveille = async () => {
    if (await t.lis("document.querySelector('.as-touch-player').hasAttribute('data-controls')")) return;
    await t.doigt("touchStart", [[c.x, c.y - c.h * 0.2]]); await dors(40); await t.doigt("touchEnd", []);
    await dors(500);
  };
  await t.lis("(window.scrollTo({top:40,behavior:'instant'}),0)");
  await dors(300);
  await reveille();
  await t.touche("(document.querySelector('.vds-settings-menu .vds-menu-button'))");
  v("le menu s'ouvre", await t.attends(MENU, 4000));
  await dors(800);
  const y0 = await t.lis("scrollY");
  const m = await t.ou(`(${MENU})`);
  for (const [a, b] of [[m.t + 12, m.t - 140], [120, 330], [m.t + 12, m.t + 40]]) { await t.glisse(195, a, 195, b, 200, 120); await dors(250); }
  v("la page ne bouge pas derriere", (await t.lis("scrollY")) === y0, [y0, await t.lis("scrollY")]);
  if (!(await t.lis(`!!${MENU}`))) { await reveille(); await t.touche("(document.querySelector('.vds-settings-menu .vds-menu-button'))"); await t.attends(MENU, 4000); await dors(800); }
  const h0 = (await t.ou(`(${MENU})`)).t;
  /* La sortie se mesure image par image. */
  await t.lis(`(()=>{const e=${MENU};window.__h=[];const g=()=>{window.__h.push(e.isConnected&&e.getClientRects().length?Math.round(e.getBoundingClientRect().top):-1);if(window.__h.length<40)requestAnimationFrame(g)};requestAnimationFrame(g);return 0})()`);
  await t.doigt("touchStart", [[195, 60]]); await t.doigt("touchEnd", []);
  await dors(1000);
  const h = await t.lis("window.__h");
  v("la fermeture est animee", h.filter((x) => x > h0 + 8 && x < 844).length >= 4, h);
  v("aucune bulle de survol", !(await t.lis("[...document.querySelectorAll('.vds-tooltip-content')].some(e=>e.getClientRects().length)")));
  // Le volume : un bouton, rien d'autre. Le niveau est celui du telephone.
  await reveille();
  const muet = () => t.lis("document.querySelector('.as-touch-player').hasAttribute('data-muted')");
  const avant = await muet();
  await t.touche(".vds-mute-button"); await dors(500);
  v("le haut-parleur coupe ou remet le son", (await muet()) !== avant);
  v("ni curseur ni message", !(await t.lis("[...document.querySelectorAll('[class*=as-vol],.as-touch-player .vds-volume-slider')].some(e=>e.getClientRects().length)")));
  await photo(t, "volume");
  await reveille();
  await t.touche(".vds-mute-button"); await dors(500);
  v("un second appui revient", (await muet()) === avant);
  v("la video est a 100 %, meme avec un vieux reglage", (await t.lis(`${V}.volume`)) === 1, await t.lis(`${V}.volume`));
};

/** « Pause quand tu quittes l'onglet » : rien d'office ; allume, la video s'arrete et le reste au retour. */
const quitte = async (t, v) => {
  await ouvre(t, v);
  const onglet = (e) => t.lis(`(Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"${e}"}),document.dispatchEvent(new Event("visibilitychange")),0)`);
  const pause = () => t.lis(`${V}.paused`);
  await onglet("hidden"); await dors(500);
  v("d'office, la video continue", !(await pause()));
  await onglet("visible");
  await t.lis(`(localStorage.setItem("aniscroll:playerPrefs",JSON.stringify({...JSON.parse(localStorage.getItem("aniscroll:playerPrefs")||"{}"),pauseHidden:true})),0)`);
  await ouvre(t, v);
  await onglet("hidden"); await dors(500);
  v("allume, elle s'arrete", await pause());
  await onglet("visible"); await dors(700);
  v("au retour, elle reste arretee", await pause());
};

const tous = { quitte, lumieres, bandes, cadence, habillage, gestes, menus, plein, autour, salon, tablette, verrou };
const ko = await scenarios(seul ? Object.fromEntries(Object.entries(tous).filter(([n]) => seul.includes(n))) : tous, { photos: PHOTOS });
console.log(ko ? `\n${ko} echec(s)` : "\ntout passe");
process.exit(ko ? 1 : 0);
