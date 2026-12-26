/**
 * Banc de la cloche (docs/NOTIFICATIONS.md) contre un serveur LOCAL et ses bases `file:` :
 *   BASE=http://localhost:3124 node tools/browser-check/boite.mjs [dossier des photos]
 * Meme env que notifs.mjs. `SEUL=appuis|gestes|panneau|amis|activer|accueil|badges|droits|essais|rappel|vise|enchaine|demande|alertes|vitesse|charge|largeur|gris|retard` : une partie ; `DEPART=0|1|2` pour les appuis.
 */
import { execFileSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { join } from "node:path";
import jwt from "next-auth/jwt";
import { dors, telephone } from "./telephone.mjs";

const BASE = process.env.BASE || "http://localhost:3124";
const { NEXTAUTH_SECRET, TURSO_USERS_URL, TURSO_NOTIFS_URL } = process.env;
if (!/^http:\/\/localhost/.test(BASE) || ![TURSO_USERS_URL, TURSO_NOTIFS_URL].every((u) => u?.startsWith("file:"))) throw new Error("banc local seulement");
const photos = process.argv[2];
let ko = 0;
const v = (quoi, ok, detail = "") => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${quoi}${ok || detail === "" ? "" : "  → " + JSON.stringify(detail)}`); };

const tagDe = (n) => String(888000 + n);
const moi = (n, plus = {}) => ({ uid: `boite-${n}`, tag: tagDe(n), username: `Boite${n}`, name: `Boite${n}`, role: "user", sv: 0, ...plus });
const jeton = (n, plus) => jwt.encode({ token: moi(n, plus), secret: NEXTAUTH_SECRET });
const N = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const J = Object.fromEntries(await Promise.all(N.map(async (n) => [n, await jeton(n)])));
const entete = (n) => ({ ...(n ? { cookie: `next-auth.session-token=${J[n]}` } : {}), "content-type": "application/json", connection: "close" });
const poste = async (n, corps) => { const r = await fetch(`${BASE}/api/v2/account/notifications`, { method: "POST", headers: entete(n), body: JSON.stringify(corps) }); return { s: r.status, d: await r.json().catch(() => null) }; };
const boite = async (n, depuis = 0) => (await (await fetch(`${BASE}/api/v2/account/sync?boite=${depuis}`, { headers: entete(n) })).json()).boite;

await fetch(`${BASE}/api/v2/account/push`, { headers: entete(1) }); // cree les tables
await boite(1);
const u = createClient({ url: TURSO_USERS_URL });
const db = createClient({ url: TURSO_NOTIFS_URL });
await Promise.all([u, db].map((c) => c.execute("PRAGMA busy_timeout = 5000"))); // le serveur ecrit en meme temps
for (const n of N) await u.execute({ sql: "INSERT OR IGNORE INTO users (id, tag, username, username_lower, created_at, last_seen_at) VALUES (?,?,?,?,?,?)", args: [`boite-${n}`, tagDe(n), `Boite${n}`, `boite${n}`, Date.now(), Date.now()] });
await db.batch(["DELETE FROM boite WHERE user_id LIKE 'boite-%'", "DELETE FROM appareils", "DELETE FROM rappels WHERE user_id LIKE 'boite-%'"], "write");
await u.batch(["DELETE FROM auth_throttle WHERE key LIKE 'friend-%boite-%'", "DELETE FROM friend_blocks WHERE user_id LIKE 'boite-%'", "DELETE FROM friends WHERE user_id LIKE 'boite-%'", "DELETE FROM user_data WHERE user_id LIKE 'boite-%'"], "write");
/* La vraie commande de remplissage, un compte inscrit a la fois. */
for (const n of [1, 2, 3]) {
  await db.execute({ sql: "INSERT INTO appareils (id,user_id,adresse,p256dh,auth,origine,nom,sorte,langue,cree_le,vu_le) VALUES ('x',?,'','','','','x','pc','fr',0,0)", args: [`boite-${n}`] });
  execFileSync("npx", ["--yes", "tsx", "tools/notifs/remplis.ts", "cloche"], { env: process.env, stdio: ["ignore", "ignore", "inherit"] });
  await db.execute("DELETE FROM appareils");
}

const ouvre = async (n, { pc = false, fr = true, vierge = false, taille } = {}) => {
  const t = await telephone(taille ?? (pc ? { w: 1280, h: 900, pc } : { w: 390, h: 844 }));
  /* Comme le poste de Luc, ou KDE coupe les animations : celles du panneau doivent jouer quand meme. */
  if (process.env.REDUIT !== "0") await t.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  if (n) await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: typeof n === "string" ? n : J[n], url: BASE, httpOnly: true });
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{${fr ? "localStorage.setItem('aniscroll:lang','fr');" : ""}${vierge ? "" : `localStorage.setItem('aniscroll:ici:proposee',JSON.stringify([${N.map((n) => `'boite-${n}','pc:boite-${n}'`).join()}]));`}}catch{}` });
  /* Deux appareils aux reglages differents : le site demande d'abord lesquels garder. */
  t.tranche = async () => {
    const b = "[...document.querySelectorAll('[role=alertdialog] button')].find(x=>/Garder celles du compte/.test(x.innerText))";
    if (!(await t.lis(`!!${b}`))) return;
    await t.lis(`${b}.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0,isPrimary:true}))`); // se maintient 1 s
    await dors(1600);
    await t.attends(`document.readyState==='complete'&&!${b}`, 12000).catch(() => {});
    await dors(1500);
  };
  t.cloche = async () => {
    await t.tranche();
    if (pc) await t.lis("document.querySelector('.as-panneau[data-ouvert]')||document.querySelector('[data-cloche-pc]').click()");
    else {
      await t.touche("([...document.querySelectorAll('nav a, nav button')].filter(x=>x.getBoundingClientRect().top>400&&/Profil/.test(x.innerText||x.ariaLabel)).pop())");
      const b = "document.querySelector('[data-ouvre-cloche]')";
      await t.attends(b, 8000);
      await dors(700);
      await t.touche(`(${b})`);
    }
    await t.attends(pc ? "document.querySelector('.as-panneau[data-ouvert] [data-cloche]')" : "document.querySelector('.as-sheet-root[data-open] [data-cloche]')", 8000);
    await dors(900);
  };
  /* Sur PC, une vraie souris : elle arrive, s'arrete, appuie. `.click()` a cache des boutons qui se
     derobaient sous elle (25/12/2026). */
  const souris = (type, x, y, b) => t.cdp("Input.dispatchMouseEvent", { type, x, y, pointerType: "mouse", button: b ? "left" : "none", buttons: type === "mousePressed" ? 1 : 0, clickCount: b ? 1 : 0 });
  t.clicPC = async (e, attente = 60) => {
    await t.lis(`${e}.scrollIntoView({block:'nearest'})`);
    await dors(150);
    const p = await t.lis(`(r=>({x:r.x+r.width/2,y:r.y+r.height/2}))(${e}.getBoundingClientRect())`);
    for (let i = 5; i >= 0; i--) { await souris("mouseMoved", p.x - i * 9, p.y - i * 7); await dors(15); }
    await dors(attente);
    await souris("mousePressed", p.x, p.y, true);
    await dors(70);
    await souris("mouseReleased", p.x, p.y, true);
  };
  t.clic = (e) => (pc ? t.clicPC(e) : t.lis(`${e}.scrollIntoView({block:'center'})`).then(() => dors(250)).then(() => t.touche(`(${e})`)));
  t.pret = () => t.attends("JSON.parse(localStorage.getItem('aniscroll:ici:boite')||'{}').jusque>0", 20000);
  return t;
};
/** « Annuler », dans la notice du site. */
const ANNULE = "[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Annuler'&&b.closest('.ip-toast-card,.as-toast-page'))";
/** Le trajet d'un panneau, image par image : `lance` part, on note ou il est pendant `ms`. */
const trajet = (t, quoi, cote, lance, ms = 900) =>
  t.lis(`new Promise(ok=>{const l=[],t0=performance.now();(${lance});(function f(){const e=document.querySelector('${quoi}');if(e&&getComputedStyle(e).visibility!=='hidden'&&+getComputedStyle(e).opacity>.1){const x=Math.round(e.getBoundingClientRect().${cote});if(l[l.length-1]!==x)l.push(x)}performance.now()-t0<${ms}?requestAnimationFrame(f):ok(l)})()})`);
/** Le contour noir de la page, image par image : son bord haut, et `null` quand il n'est plus la. */
const contour = (t, lance, ms = 900) =>
  t.lis(`new Promise(ok=>{const l=[],t0=performance.now();${lance};(function f(){const e=document.querySelector('.as-dock-cadre'),y=e?Math.round(e.getBoundingClientRect().top*10)/10:null;if(!l.length||l[l.length-1]!==y)l.push(y);performance.now()-t0<${ms}?requestAnimationFrame(f):ok(l)})()})`);
const monte = (l) => l.every((y, i) => !i || y >= l[i - 1]);
const CARTES = "[...new Set([...document.querySelectorAll('[data-liste] [data-carte]')].map(e=>e.offsetHeight))]";
/** La molette a cinq endroits : ce que le volet affiche a defile, et la page derriere. */
const molettes = async (t, points) => {
  const Z = "document.querySelector('.as-volet[data-la] [data-defile]')";
  const r = [];
  for (const [nom, x, y] of points) {
    await t.lis(`(${Z}.scrollTo({top:0,behavior:'instant'}),0)`);
    await dors(350);
    const p0 = await t.lis("scrollY");
    await t.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, pointerType: "mouse" });
    for (let i = 0; i < 2; i++) await t.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: 100, pointerType: "mouse" });
    await dors(600);
    r.push([nom, Math.round(await t.lis(`${Z}.scrollTop`)), (await t.lis("scrollY")) - p0]);
  }
  return r;
};
const defilent = (r) => r.every(([, d, page]) => d > 150 && page === 0);
/** Les animations lancees par la cloche et sa pastille (useSonne). */
const SONNE = "window.__s=[];if(!window.__sa){window.__sa=Element.prototype.animate;Element.prototype.animate=function(...a){if(this.closest('[data-cloche-pc]')||this.matches('[data-pastille]'))window.__s.push(this.tagName.toLowerCase());return window.__sa.apply(this,a)}}";
const RAP = "JSON.parse(localStorage.getItem('aniscroll:ici:boite')||'{}').lignes?.filter(l=>l.n.cle==='episode:154587:28').length||0";
const FICHE = "document.querySelector('.as-fiche-sheet,[data-fiche-page]')";
/** Ce que la page montre, sans la langue, le titre ni le lecteur de l'adresse. */
const OU = "(()=>{const p=location.pathname.replace(/^\\/(en|fr)(?=\\/|$)/,''),w=p.match(/^\\/anime\\/watch\\/(\\d+)/),f=p.match(/^\\/anime\\/(\\d+)/);return w?'lecture:'+w[1]+':'+new URLSearchParams(location.search).get('num'):f?'fiche:'+f[1]:p||'/'})()";
const MENU = "!!document.querySelector('.as-sheet-root[data-open] [data-cloche],.as-panneau[data-ouvert] [data-cloche]')";
const lien = (id, ep) => `/en/anime/watch/${id}/x?id=x-${id}-${ep}&num=${ep}`;
/** Le serveur range et envoie : [cle, genre, anime, le reste]. `ilya` : envoyees il y a tant de ms.
    Plus de trois a la meme milliseconde = une alerte groupee ; `ecart` les separe. */
const envoie = (n, l, ilya = 20000, ecart = 0) => {
  const now = Date.now();
  return db.batch(l.map(([cle, genre, id, plus = {}], i) => ({ sql: "INSERT OR REPLACE INTO boite (user_id,cle,genre,ani_id,donnees,cree_le,lu_le,retire_le,maj,pousse_le) VALUES (?,?,?,?,?,?,NULL,NULL,?,?)", args: [`boite-${n}`, cle, genre, id, JSON.stringify({ test: true, ep: 1, oeuvre: { id, titre: { english: `Anime ${id}`, romaji: `Anime ${id}` } }, ...plus }), now, now, now - ilya - i * ecart] })), "write");
};
const parties = {
  async droits() {
    v("sans compte : refuse", (await poste(null, { lignes: [] })).s === 401);
    const l = (cle, x = {}) => ({ cle, lu: null, retire: null, n: { genre: "episode", creeLe: Date.now(), ep: 3, oeuvre: { id: 1, titre: { romaji: "A" }, affiche: "https://x.example/a.jpg" } }, ...x });
    v("range une sortie", (await poste(4, { lignes: [l("episode:1:3")] })).s === 200);
    let b = await boite(4);
    v("la relit", b.lignes.length === 1 && b.lignes[0].n.oeuvre.titre.romaji === "A", b);
    v("rien de neuf ensuite : zero ligne", (await boite(4, Date.now())).lignes.length === 0);
    await poste(5, { lignes: [{ cle: "episode:1:3", lu: 1, retire: Date.now() }] });
    await poste(5, { action: "effaceTests" });
    b = await boite(4);
    v("un autre compte n'y touche pas", b.lignes[0].retire === null && b.lignes[0].n.luLe === null && (await boite(5)).lignes.length === 0);
    await poste(4, { lignes: [l("ami:demande:x", { n: { genre: "ami-demande", ami: { nom: "Faux" }, oeuvre: { id: 1 } } }), l("episode:2:1", { n: { genre: "episode", lien: "https://evil.example", oeuvre: { id: 2, titre: { romaji: "<b>x" }, affiche: "javascript:alert(1)" } } }), l("PAS BON")] });
    b = await boite(4);
    const deux = b.lignes.find((x) => x.cle === "episode:2:1")?.n;
    v("faux ami, lien et image d'ailleurs : ecartes", b.lignes.length === 2 && deux && !deux.lien && !deux.oeuvre.affiche, b.lignes);
    v("trop d'un coup : refuse", (await poste(4, { lignes: Array(61).fill(l("episode:1:3")) })).s === 400);
    await poste(4, { lignes: [{ cle: "episode:1:3", lu: Date.now(), retire: Date.now() }] });
    await poste(4, { lignes: [l("episode:1:3")] });
    v("enlevee ailleurs : un appareil en retard ne la remet pas", (await boite(4)).lignes.find((x) => x.cle === "episode:1:3").retire > 0);
    /* Les amis */
    const ami = (n, action, tag) => fetch(`${BASE}/api/v2/account/friends`, { method: "POST", headers: entete(n), body: JSON.stringify({ action, tag }) }).then((r) => r.json());
    await ami(6, "request", "888007");
    await dors(400);
    b = await boite(7);
    v("demande d'ami : dans la cloche de l'autre, avec son nom", b.lignes[0]?.n?.ami?.nom === "Boite6" && /^\/en\/profile\/Boite6-888006$/.test(b.lignes[0].n.lien), b);
    v("l'identifiant interne ne sort pas", !JSON.stringify(b).includes("boite-6"));
    v("aucun nom dans la base", !JSON.stringify((await db.execute("SELECT donnees FROM boite WHERE user_id='boite-7'")).rows).includes("Boite6"));
    await ami(7, "accept", "888006");
    await dors(400);
    v("acceptee : prevenu, et la demande s'en va", (await boite(6)).lignes[0]?.n?.genre === "ami-accepte" && (await boite(7)).lignes[0].retire > 0);
    await ami(7, "block", "888006");
    await ami(6, "request", "888007");
    await dors(400);
    v("bloque : rien n'arrive", (await boite(7)).lignes.every((x) => x.retire), await boite(7));
  },

  async appuis() {
    const un = async (pc, depart) => {
      const q = pc ? "pc" : "tel";
      const t = await ouvre(1, { pc });
      let vues = 0;
      try {
        /* Le bouton ouvre la lecture ; le reste de la carte, l'anime. */
        const cas = [["suite-annoncee", "fiche"], ["episode", "lecture"], ["suite-debut", "lecture"], ["avoir-debut", "lecture"], ["saison-complete", "lecture"], ["episode", "fiche"]];
        {
          for (const [genre, arrivee] of depart === "/en" ? cas : cas.slice(0, 2)) {
            await t.va(BASE + depart);
            await t.pret();
            await dors(1200);
            const lecteurs = "[...document.querySelectorAll('[role=dialog] button')].find(x=>/Valider mes/.test(x.innerText))";
            if (depart.includes("watch") && genre === cas[0][0]) await t.attends(`!!${lecteurs}`, 12000);
            if (await t.lis(`!!${lecteurs}`)) { await t.lis(`${lecteurs}.click()`); await dors(1200); } // premiere lecture
            await t.cloche();
            const e = `document.querySelector('[data-cloche] [data-carte=${genre}] ${arrivee === "fiche" ? "[data-ouvre]" : "[data-geste=ouvre]"}')`;
            if (!(await t.attends(`!!${e}`, 9000))) { v(`${q} ${depart} ${genre} : carte presente`, false); continue; }
            const but = await t.lis(`${e}.getAttribute('href')`);
            if (pc || arrivee !== "fiche") await t.clic(e);
            else { // le haut de la carte, loin du bouton
              await t.lis(`${e}.scrollIntoView({block:"center"})`);
              await dors(250);
              const r = await t.lis(`(r=>({x:r.x+r.width/2,y:r.y+22}))(${e}.getBoundingClientRect())`);
              await t.doigt("touchStart", [[r.x, r.y]]);
              await dors(40);
              await t.doigt("touchEnd", []);
            }
            const chemin = but.split("?")[0].replace(/^\/en/, "").match(/^.*?\/\d+/)[0]; // la page recrit la suite
            const la = `location.pathname.includes(${JSON.stringify(chemin)})`;
            const ok = await t.attends(arrivee === "fiche" ? `${la} && ${FICHE}` : la, 12000);
            await dors(2500); // et y reste, cloche partie
            if (t.erreurs.length > vues) { vues = t.erreurs.length; console.log(`  erreur de page : ${q} ${depart} ${genre} ${but} ${String(t.erreurs.at(-1)).slice(0, 160)}`); }
            const reste = await t.lis(pc ? `${la} && !!document.querySelector('.as-panneau[data-ouvert] [data-cloche]')` : `${la} && !(document.querySelector('.as-sheet-root [data-cloche]')?.closest('.as-sheet,.as-panneau')?.getBoundingClientRect().top < innerHeight - 5)`);
            v(`${q} depuis ${depart.slice(0, 16)} : ${genre} ouvre ${arrivee}`, ok && reste, await t.lis("location.href"));
            if (genre === "suite-annoncee" && depart === "/en" && !pc) {
              await t.retour();
              await dors(1500);
              v("tel : retour ferme la fiche", await t.lis(`!${FICHE} && /^\\/(en|fr)\\/?$/.test(location.pathname)`), await t.lis("location.href"));
            }
          }
        }
        // 418, 425 : dates en anglais dans le HTML des fiches /fr, plus ancien que la cloche.
        v(`${q} : aucune exception`, !t.erreurs.filter((x) => !/AbortError|Loading chunk|error #(418|425|423)/.test(x)).length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    const departs = ["/en", "/en/anime/21", "/en/anime/watch/21/x?num=1"].filter((d, i) => !process.env.DEPART || process.env.DEPART.includes(i));
    await Promise.all([true, false].map(async (pc) => { for (const d of departs) await un(pc, d); }));
  },

  async gestes() {
    const lignes = "JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes";
    const nb = `${lignes}.filter(l=>!l.retire&&l.n.genre!=='bienvenue').length`;
    const L = "[data-liste] [data-ligne]:not([data-ligne^=bienvenue])";
    const enBase = async (n, w) => Number((await db.execute(`SELECT count(*) c FROM boite WHERE user_id='boite-${n}' AND ${w}`)).rows[0].c);
    const tel = async () => {
      const t = await ouvre(2);
      try {
        await t.va(`${BASE}/en`);
        v("tel : la boite du compte arrive", await t.pret());
        await dors(1000);
        await t.cloche();
        if (photos) await t.photo(join(photos, "tel-cloche.png"));
        v("tel : un seul panneau", (await t.lis("document.querySelectorAll('.as-sheet').length")) === 1);
        v("tel : lu en ouvrant", await t.attends(`!${lignes}.some(l=>!l.n.luLe&&!l.retire)`, 3000));
        const cartes = await t.lis("[...document.querySelectorAll('[data-liste] a[data-ouvre][href*=\"/en/anime/\"]')].map(a=>a.getAttribute('href'))");
        v("tel : une carte par anime", new Set(cartes).size === cartes.length && cartes.length > 15, cartes.length);
        v("tel : le retard dit ou reprendre", /1158/.test(await t.lis("[...document.querySelectorAll('[data-geste=ouvre]')].find(a=>/watch\\/21\\//.test(a.href))?.innerText")));

        /* Glisser */
        const avant = await t.lis(nb);
        const p = await t.ou(L);
        const corbeille = `document.querySelector('${L} [data-corbeille]')`;
        await t.doigt("touchStart", [[330, p.y]]);
        for (let x = 320; x >= 270; x -= 10) await t.doigt("touchMove", [[x, p.y]]);
        await dors(200);
        const avantSeuil = await t.lis(`${corbeille}.hasAttribute('data-arme')`);
        const petit = +(await t.lis(`${corbeille}.firstElementChild.style.opacity`));
        if (photos) await t.photo(join(photos, "tel-glisse-1.png"));
        for (let x = 260; x >= 150; x -= 10) await t.doigt("touchMove", [[x, p.y]]);
        await dors(250);
        const grand = +(await t.lis(`${corbeille}.firstElementChild.style.opacity`));
        v("tel : corbeille et « Supprimer » s'eclaircissent avec le doigt", petit > 0.25 && petit < 0.95 && grand === 1, [petit, grand]);
        v("tel : la corbeille previent au bon moment", !avantSeuil && (await t.lis(`${corbeille}.hasAttribute('data-arme')`)));
        if (photos) await t.photo(join(photos, "tel-glisse-2.png"));
        for (let x = 160; x <= 300; x += 10) await t.doigt("touchMove", [[x, p.y]]);
        await t.doigt("touchEnd", []);
        await dors(900);
        v("tel : ramenee avant le seuil, elle revient", (await t.lis(nb)) === avant && (await t.lis(`getComputedStyle(${corbeille}.nextElementSibling).transform`)) === "none" && (await t.lis(`${corbeille}.style.opacity`)) === "0");
        await t.glisse(330, p.y, 60, p.y + 4, 180);
        await dors(120);
        if (photos) await t.photo(join(photos, "tel-ferme-place.png"));
        await dors(900);
        v("tel : glisser enleve", (await t.lis(nb)) === avant - 1 && (await t.lis(`!!${ANNULE}`)), [avant, await t.lis(nb)]);
        if (photos) await t.photo(join(photos, "tel-enlevee.png"));
        await t.touche(`(${ANNULE})`);
        await dors(700);
        v("tel : annuler la remet", (await t.lis(nb)) === avant);
        const p2 = await t.ou(L);
        await t.glisse(300, p2.y, 250, p2.y, 200, 150);
        await dors(600);
        v("tel : petit geste : elle revient", (await t.lis(nb)) === avant && (await t.lis("!!document.querySelector('.as-sheet-root [data-cloche]')")));
        await t.glisse(330, p2.y, 60, p2.y, 180);
        await dors(2500);
        v("tel : enlevee dans la base", (await enBase(2, "retire_le > (strftime('%s','now')-60)*1000 AND cle NOT IN (SELECT cle FROM boite WHERE ani_id IN (21,145064))")) === 1);

        await dors(3500); // la notice s'en va
        /* Les boutons d'une carte d'essai ne font rien pour de vrai */
        const reseau = "(window.__posts||[]).filter(x=>/friends/.test(x)).length";
        await t.lis("(()=>{const f=window.fetch;window.__posts=[];window.fetch=(...a)=>{if(a[1]?.method==='POST')window.__posts.push(String(a[0]));return f(...a)}})()");
        for (const [genre, geste, dit] of [["ami-demande", "accepte", /amis/], ["ami-demande", "refuse", /refusée/], ["suite-annoncee", "liste", /Ajouté/], ["suite-debut", "liste", /Ajouté/]]) {
          const n0 = await t.lis(nb);
          const e = `document.querySelector('[data-liste] [data-carte=${genre}] [data-geste=${geste}]')`;
          await t.clic(e);
          await dors(350);
          const mot = await t.lis("document.querySelector('[data-dit]')?.innerText");
          if (photos && geste !== "refuse") await t.photo(join(photos, `tel-dit-${geste}-${genre}.png`));
          await dors(2900);
          v(`tel : ${genre}, ${geste} : repond sur place puis s'en va`, dit.test(mot || "") && /test/.test(mot) && (await t.lis(nb)) === n0 - 1, [mot, n0, await t.lis(nb)]);
        }
        v("tel : carte d'essai : aucun ami touche, liste intacte", (await t.lis(reseau)) === 0 && (await t.lis("Object.keys(JSON.parse(localStorage.getItem('aniscroll:localList')||'{}')).length")) === 0);
        await t.touche("[data-efface]");
        await dors(120);
        if (photos) await t.photo(join(photos, "tel-efface-mi.png"));
        await dors(700);
        if (photos) await t.photo(join(photos, "tel-vide.png"));
        v("tel : tout effacer, puis annuler", (await t.lis(nb)) === 0);
        await t.touche(`(${ANNULE})`);
        await dors(700);
        v("tel : tout est revenu", (await t.lis(nb)) > 10, await t.lis(nb));
        await dors(1500);
        await t.retour();
        await dors(900);
        v("tel : retour ferme la cloche, rien dessous", !(await t.lis("document.querySelectorAll('.as-sheet-root').length")));

        /* Un second appareil du meme compte */
        const t2 = await ouvre(2, { pc: true });
        try {
          await t2.va(`${BASE}/en`);
          await t2.pret();
          await dors(1500);
          const p1 = await t2.lis("document.querySelector('.as-bell-n')?.innerText");
          v("autre appareil : deja lu, seulement le « 1 » de l'accueil", p1 === "1", p1);
          await t2.va(`${BASE}/en/settings#notifications`);
          await t2.attends("document.querySelector('[data-tests]')", 12000);
          await t2.lis("document.querySelector('[data-tests]').click()");
          await dors(1500);
          v("effacer les tests, depuis les reglages", !(await t2.lis(`${lignes}.some(l=>l.n.test)`)) && !(await t2.lis("!!document.querySelector('[data-tests]')")));
        } finally { await t2.ferme(); }
        await t.va(`${BASE}/en`);
        await dors(4000);
        v("effaces aussi sur le telephone", !(await t.lis(`${lignes}.some(l=>l.n.test)`)));
        v("tel : aucune exception", !t.erreurs.length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    const pc = async () => {
      const t = await ouvre(3, { pc: true });
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await dors(1000);
        v("pc : pastille des non lues", /\d/.test((await t.lis("document.querySelector('.as-bell-n')?.innerText")) || ""));
        await t.cloche();
        await dors(1500);
        if (photos) await t.photo(join(photos, "pc-cloche.png"));
        const avant = await t.lis(nb);
        const p = await t.ou(L);
        await t.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
        await dors(400);
        v("pc : croix au survol", (await t.lis("getComputedStyle(document.querySelector('" + L + " [data-enleve]')).opacity")) === "1");
        await t.lis(`document.querySelector('${L} [data-enleve]').click()`);
        await dors(700);
        v("pc : la croix enleve, la cloche reste ouverte", (await t.lis(nb)) === avant - 1 && (await t.lis("!!document.querySelector('[data-cloche]')")));
        await t.lis("document.querySelector('[data-efface]').click()");
        await dors(2500);
        v("pc : tout effacer", (await t.lis(`${lignes}.every(l=>l.retire||l.n.genre==='bienvenue')`)) && (await enBase(3, "retire_le IS NULL")) === 0, await enBase(3, "retire_le IS NULL"));
        await t.va(`${BASE}/en/settings#notifications`);
        await t.attends("document.querySelector('[data-recent]')", 8000);
        await t.lis("document.querySelector('#notifications').scrollIntoView()");
        await dors(1500);
        const etats = await t.lis("[...document.querySelectorAll('#notifications [role=switch]')].slice(-8).map(x=>x.ariaChecked).join()");
        v("reglages d'office", etats === "true,true,true,true,true,false,false,false", etats);
        /* « Regardee depuis moins de » : un curseur, une case */
        const pose = (sel, val) => t.lis(`(()=>{const e=document.querySelector('[data-recent] ${sel}');e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'${val}');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));e.blur()})()`);
        const jours = () => t.lis("JSON.parse(localStorage.getItem('aniscroll:notifPrefs')||'{}').recentDays");
        if (photos) await t.photo(join(photos, "pc-reglages.png"));
        await pose("input[type=range]", 45);
        const a = await jours();
        await pose("input[type=text]", 17);
        const b = await jours();
        await pose("input[type=text]", 999);
        const c = await jours();
        await pose("input[type=range]", 91);
        await dors(300);
        v("curseur 45, case 17, 999 ramene a 365, au bout : toujours", [a, b, c, await jours()].join() === "45,17,365,0" && /Toujours/.test(await t.lis("document.querySelector('[data-recent]').innerText")), [a, b, c, await jours()]);
        if (photos) await t.photo(join(photos, "pc-toujours.png"));
        v("pc : aucune exception", !t.erreurs.length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    await Promise.all([tel(), pc()]);
  },

  /* Le panneau de droite, les filtres, le glisser a la souris ; l'appui
     long au telephone, et la barre du profil sous la lecture. */
  async panneau() {
    const lignes = "JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes";
    const nb = `${lignes}.filter(l=>!l.retire).length`;
    const L = "[data-liste] [data-ligne]:not([data-ligne^=bienvenue])";
    const pc = async () => {
      const t = await ouvre(1, { pc: true, taille: { w: 1600, h: 900, pc: true } });
      const souris = (type, x, y, plus = {}) => t.cdp("Input.dispatchMouseEvent", { type, x, y, pointerType: "mouse", ...plus });
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await dors(1200);
        const avantL = await t.lis("document.querySelector('.as-navbar').getBoundingClientRect().width");
        const entre = await trajet(t, ".as-panneau", "left", "document.querySelector('[data-cloche-pc]').click()");
        v("pc : le panneau entre en glissant, meme animations coupees", entre.length >= 8 && entre[0] > 1450, entre);
        const sort = await trajet(t, ".as-panneau", "left", "document.querySelector('[data-cloche-pc]').click()");
        v("pc : et sort en glissant", sort.length >= 8 && sort[sort.length - 1] > 1500, sort);
        /* Le contour, pour les deux menus (26/12/2026, Luc). */
        for (const [nom, b] of [["notifications", "[data-cloche-pc]"], ["reglages", "a[data-reglages-pc]"]]) {
          const clic = `document.querySelector('${b}').click()`;
          const o = (await contour(t, clic)).filter((y) => y !== null);
          v(`contour, ${nom} : il rentre du bord de l'ecran`, o.length >= 6 && o[0] < 0 && o[o.length - 1] === 8 && monte(o), o);
          const f = await contour(t, clic);
          v(`contour, ${nom} : il y repart`, f.length >= 6 && f[f.length - 1] === null && monte([...f.slice(0, -1)].reverse()), f);
          await contour(t, clic);
          const re = await contour(t, `${clic};setTimeout(()=>${clic},190)`, 1100);
          v(`contour, ${nom} : rouvert en route, sans saut`, !re.includes(null) && re[re.length - 1] === 8 && re.every((y, i) => !i || Math.abs(y - re[i - 1]) < 6), re);
          await t.lis(clic);
          await dors(900);
        }
        await t.cloche();
        const h = await t.lis(CARTES);
        v("cartes : une seule hauteur", h.length === 1, h);
        const mp = await molettes(t, [["liste", 1350, 500], ["en-tete", 1300, 40], ["barre", 1588, 500], ["bord", 1106, 700]]);
        v("molette : partout dans le panneau", defilent(mp), mp);
        await t.lis("(document.querySelector('.as-volet[data-la] [data-defile]').scrollTo({top:0,behavior:'instant'}),0)");
        const m = await t.lis("({nav:document.querySelector('.as-navbar').getBoundingClientRect().right,corps:document.body.getBoundingClientRect().right,p:document.querySelector('.as-panneau').getBoundingClientRect().left,large:document.documentElement.scrollWidth})");
        v("pc : le site se resserre a cote du panneau", avantL === 1600 && m.nav === 1100 && m.corps === 1100 && m.p === 1100 && m.large <= 1600, [avantL, m]);
        /* Filtres */
        await t.lis("document.querySelector('[data-filtrer]').click()");
        await dors(500);
        if (photos) await t.photo(join(photos, "panneau-filtres.png"));
        const n0 = await t.lis(nb);
        const nAmis = Number(await t.lis("document.querySelector('[data-filtre=ami] span').innerText"));
        await t.lis("document.querySelector('[data-filtre=ami]').click()");
        await dors(400);
        v("filtre amis : que des amis, et leur nombre", await t.lis(`[...document.querySelectorAll('[data-liste] [data-carte]')].every(x=>/^ami/.test(x.dataset.carte)) && document.querySelectorAll('[data-liste] [data-carte]').length===${nAmis}`));
        v("le bouton dit ce qu'il efface", /amis/.test(await t.lis("document.querySelector('[data-efface]').innerText")));
        await t.lis("document.querySelector('[data-efface]').click()");
        await dors(900);
        v("effacer sous filtre : seulement eux", (await t.lis(nb)) === n0 - nAmis && (await t.lis("document.querySelectorAll('[data-liste] [data-carte]').length")) > 5, [n0, nAmis, await t.lis(nb)]);
        await t.lis(`${ANNULE}.click()`);
        await dors(600);
        await t.lis("document.querySelector('[data-filtre=tout]')?.click()");
        await dors(400);
        /* Tirer a la souris */
        await t.lis("window.__n=[];(function f(){const x=[...document.querySelectorAll('.ip-toast-card')].map(e=>e.innerText).join('|')+' '+JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.filter(l=>!l.retire).length;if(__n.at(-1)?.[1]!==x)__n.push([Math.round(performance.now()),x]);setTimeout(f,30)})();0");
        const u0 = await t.lis("location.href");
        const n1 = await t.lis(nb);
        const tireA = async (dx, mi) => {
          const p = await t.ou(L);
          const x = p.x + 60;
          await souris("mouseMoved", x, p.y);
          await souris("mousePressed", x, p.y, { button: "left", buttons: 1, clickCount: 1 });
          for (let i = 1; i <= 12; i++) { await souris("mouseMoved", x + (dx * i) / 12, p.y, { button: "left", buttons: 1 }); await dors(16); }
          if (mi) {
            const r = await t.lis(`(()=>{const c=document.querySelector('${L} [data-corbeille]').getBoundingClientRect(),k=document.querySelector('${L} [data-carte]').getBoundingClientRect();return [c.top-k.top,c.bottom-k.bottom]})()`);
            v("le rouge a exactement la hauteur de la carte", r.every((d) => Math.abs(d) < 0.01), r);
            await dors(250);
            if (photos) await t.photo(join(photos, "panneau-tire.png"));
          }
          await dors(120);
          await souris("mouseReleased", x + dx, p.y, { button: "left", clickCount: 1 });
          await dors(1100);
        };
        await tireA(-50);
        v("pc : petit geste, elle revient et rien ne s'ouvre", (await t.lis(nb)) === n1 && (await t.lis("location.href")) === u0);
        await tireA(-260, true);
        v("pc : tiree, elle part, sans ouvrir la page", (await t.lis(nb)) === n1 - 1 && (await t.lis("location.href")) === u0, [n1, await t.lis(nb), await t.lis("location.href")]);
        const mots = await t.lis(`${ANNULE}?.closest(".ip-toast-card,.as-toast-page").innerText||"rien : "+JSON.stringify(window.__n)`);
        v("les mots", /supprimée/.test(mots), mots);
        await souris("mouseMoved", 300, 500);
        /* Largeur */
        const g = await t.ou(".as-dock-poignee");
        await souris("mousePressed", g.x, 400, { button: "left", buttons: 1, clickCount: 1 });
        for (let i = 1; i <= 10; i++) { await souris("mouseMoved", g.x - 12 * i, 400, { button: "left", buttons: 1 }); await dors(25); }
        await souris("mouseReleased", g.x - 120, 400, { button: "left", clickCount: 1 });
        await dors(400);
        const l1 = await t.lis("document.querySelector('.as-panneau').offsetWidth");
        v("poignee : 620 px, le site suit", l1 === 620 && (await t.lis("document.body.getBoundingClientRect().right")) === 980, l1);
        await t.va(`${BASE}/en`);
        await t.pret();
        await dors(800);
        await t.cloche();
        v("largeur retenue", (await t.lis("document.querySelector('.as-panneau').offsetWidth")) === 620);
        await t.lis("document.querySelector('.as-dock-poignee').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
        await dors(300);
        v("double-clic : 500", (await t.lis("document.querySelector('.as-panneau').offsetWidth")) === 500);
        const echap = () => t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await souris("mousePressed", 500, 500, { button: "right", buttons: 2, clickCount: 1 });
        await dors(300);
        /* Plein ecran, aller-retour ; largeur au plus : la moitie. */
        await t.lis("window.__c=[];(function f(){const e=document.querySelector('.as-panneau'),k=getComputedStyle(e).clipPath;if(k!=='none'&&k!==window.__c.at(-1))window.__c.push(k);window.__cs||requestAnimationFrame(f)})()");
        await t.clicPC("document.querySelector('.as-volet[data-la] [data-plein-ecran]')");
        await dors(900);
        const pl = await t.lis("(()=>{const p=document.querySelector('.as-panneau').getBoundingClientRect(),c=[...document.querySelectorAll('.as-volet[data-la] [data-ligne]')].map(e=>Math.round(e.getBoundingClientRect().left));return {l:p.left,w:p.width,cols:new Set(c).size,corps:document.body.getBoundingClientRect().right,images:window.__c.length}})()");
        v("plein ecran : toute la fenetre, une carte par ligne, la page dessous ne bouge pas", pl.l === 0 && pl.w === 1600 && pl.cols === 1 && pl.corps === 1100 && pl.images > 5, pl);
        if (photos) await t.photo(join(photos, "plein-notifs.png"));
        const COTES = [["gauche", 12, 500], ["loin a gauche", 200, 860], ["centre", 800, 500], ["droite", 1500, 500], ["en-tete", 800, 40], ["barre", 1588, 500]];
        const mn = await molettes(t, COTES);
        v("plein ecran, notifications : la molette partout", defilent(mn), mn);
        await t.lis("(document.querySelector('.as-volet[data-la] [data-defile]').scrollTo({top:0,behavior:'instant'}),0)");
        /* Tiree bien trop a gauche, a la souris : elle s'arrete, devant la marge, entiere (26/12/2026, Luc). */
        {
          const p = await t.ou(L), n2 = await t.lis(nb);
          await souris("mousePressed", p.x + 300, p.y, { button: "left", buttons: 1, clickCount: 1 });
          for (let i = 1; i <= 20; i++) { await souris("mouseMoved", p.x + 300 - 50 * i, p.y, { button: "left", buttons: 1 }); await dors(16); }
          await dors(200);
          const g = await t.lis(`(()=>{const c=document.querySelector('${L} [data-carte]').getBoundingClientRect(),k=document.querySelector('${L} [data-corbeille]'),r=k.getBoundingClientRect();return {d:Math.round(r.left-c.left),devant:!!document.elementFromPoint(r.left-60,r.top+r.height/2)?.closest('[data-carte]'),arme:k.hasAttribute('data-arme')}})()`);
          v("plein ecran : tiree trop loin, la carte s'arrete, entiere, devant la marge", g.d >= 220 && g.d <= 280 && g.devant && g.arme, g);
          if (photos) await t.photo(join(photos, "plein-tire.png"));
          for (let i = 19; i >= 0; i--) { await souris("mouseMoved", p.x + 300 - 50 * i, p.y, { button: "left", buttons: 1 }); await dors(16); }
          await souris("mouseReleased", p.x + 300, p.y, { button: "left", clickCount: 1 });
          await dors(900);
          v("plein ecran : ramenee, elle n'est pas supprimee", (await t.lis(nb)) === n2, [n2, await t.lis(nb)]);
        }
        /* La derniere image de l'animation est deja le panneau : rien ne saute (25/12/2026, Luc). */
        const ou = "[...document.querySelectorAll('.as-volet[data-la] :is([data-place],h2,[data-ferme],[data-efface])')].map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top]}).filter(r=>r[1]>0&&r[1]<innerHeight)";
        await t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await t.lis("document.getAnimations().filter(a=>a.effect.getTiming().duration===440).forEach(a=>{a.pause();a.currentTime=439.9})");
        const [enFin, encore] = [await t.lis(ou), await t.lis("document.documentElement.hasAttribute('data-panneau-plein')")];
        await t.lis("document.getAnimations().filter(a=>a.effect.getTiming().duration===440).forEach(a=>a.play())");
        await dors(900);
        const pose = await t.lis(ou);
        v("plein ecran : a la fermeture, tout est deja a sa place", encore && enFin.length === pose.length && enFin.every((p, i) => Math.abs(p[0] - pose[i][0]) < 2 && Math.abs(p[1] - pose[i][1]) < 2), [enFin.slice(0, 5), pose.slice(0, 5)]);
        v("plein ecran : Echap revient au panneau", await t.lis("!!document.querySelector('.as-panneau[data-ouvert]')&&document.querySelector('.as-panneau').offsetWidth===500&&!document.documentElement.hasAttribute('data-panneau-plein')"));
        await t.lis("window.__cs=1");
        /* Reglages : le volet glisse, puis plein ecran avec le sommaire a gauche. */
        await t.lis("document.querySelector('a[data-reglages-pc]').click()");
        await t.attends("document.querySelector('.as-volet[data-la] [data-reglages]')", 8000);
        await dors(900);
        await t.clicPC("document.querySelector('.as-volet[data-la] [data-plein-ecran]')");
        await dors(900);
        const rg = await t.lis("(()=>{const n=document.querySelector('.as-panneau [data-sections]').getBoundingClientRect(),c=document.querySelector('.as-panneau [data-reglages]').getBoundingClientRect();return {n:n.right,c:c.left,haut:n.height>400}})()");
        v("reglages en plein ecran : sommaire a gauche", rg.n <= rg.c && rg.haut, rg);
        if (photos) await t.photo(join(photos, "plein-reglages.png"));
        const mr = await molettes(t, COTES);
        v("plein ecran, reglages : la molette partout", defilent(mr), mr);
        await t.clicPC("document.querySelector('.as-volet[data-la] [data-plein-ecran]')");
        await dors(900);
        const tr = await trajet(t, ".as-volet[data-volet=notifs]", "left", "document.querySelector('[data-cloche-pc]').click()", 700);
        v("reglages -> notifications : une transition", tr.length >= 5, tr);
        await dors(300);
        v("cliquer dans la page ne le ferme pas", await t.lis("!!document.querySelector('.as-panneau[data-ouvert]')"));
        await echap();
        await dors(900);
        v("Echap : ferme, la page reprend toute la largeur", await t.lis("!document.querySelector('.as-panneau[data-ouvert]') && document.body.getBoundingClientRect().right===innerWidth && !document.documentElement.hasAttribute('data-dock')"));
        v("panneau : aucune exception", !t.erreurs.filter((x) => !/AbortError|error #(418|425|423)/.test(x)).length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    const tel = async () => {
      const t = await ouvre(1);
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await dors(1500);
        await t.cloche();
        const n0 = await t.lis(nb);
        const e = await t.ou("[data-liste] [data-carte]");
        const ici = await t.lis("location.pathname");
        await t.doigt("touchStart", [[e.x, e.t + 30]]);
        await dors(1100);
        await t.doigt("touchEnd", []);
        await dors(1500);
        v("tel : l'appui long ne fait rien", await t.lis(`!document.querySelector('.as-apercu,.as-fiche-sheet,iframe') && location.pathname===${JSON.stringify(ici)} && !!document.querySelector('.as-sheet-root [data-cloche]')`));
        v("tel : et ne supprime rien", (await t.lis(nb)) === n0);
        const dehors = await trajet(t, ".as-sheet-root .as-sheet:has([data-cloche])", "top", "history.back()");
        v("tel : le panneau descend, meme animations coupees", dehors.length >= 6, dehors);
        await dors(600);
        const [dedans] = await Promise.all([trajet(t, ".as-sheet-root .as-sheet:has([data-cloche])", "top", "0", 6000), t.cloche()]);
        v("tel : le panneau monte, meme animations coupees", dedans.length >= 6, dedans);
        await dors(600);
        await t.retour();
        await dors(900);
        /* La barre du profil sous la lecture */
        const barre = "[...document.querySelectorAll('.as-page-rail')].some(r=>getComputedStyle(r).display!=='none'&&+getComputedStyle(r).opacity>0&&r.offsetHeight>0)";
        await t.va(`${BASE}/en/profile/me`);
        await t.attends("document.querySelector('.as-page-rail')", 12000);
        await dors(1500);
        await t.lis("document.body.style.minHeight='6000px'");
        await dors(500);
        const chezLui = await t.lis(barre);
        await t.lis("window.next.router.push('/en/anime/watch/21/x?num=1')");
        await t.attends("location.pathname.includes('/watch/')", 15000);
        await dors(3000);
        v("barre du profil : absente de la lecture", chezLui && !(await t.lis(barre)), [chezLui, await t.lis(barre)]);
        for (let i = 0; i < 3 && !(await t.lis("location.pathname.includes('/profile')")); i++) { await t.retour(); await dors(1500); } // la lecture recrit son adresse
        await dors(1500);
        v("et de retour sur le profil", await t.lis(barre));
      } finally { await t.ferme(); }
    };
    await Promise.all([pc(), tel()]);
  },

  /* Accepter et refuser pour de vrai, entre comptes du banc ; l'activation sur PC. */
  async amis() {
    const ami = (n, action, tag) => fetch(`${BASE}/api/v2/account/friends`, { method: "POST", headers: entete(n), body: JSON.stringify({ action, tag }) }).then((r) => r.json());
    const etat = async (a, b) => (await u.execute({ sql: "SELECT state FROM friends WHERE user_id=? AND friend_id=?", args: [`boite-${a}`, `boite-${b}`] })).rows[0]?.state ?? "rien";
    await u.execute({ sql: "UPDATE users SET profile_banner=? WHERE id='boite-8'", args: [JSON.stringify({ url: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/21827-ROucgYiiiSpR.jpg", kind: "image" })] });
    const visible = (n, p) => u.execute({ sql: "UPDATE users SET profile_private=? WHERE id=?", args: [JSON.stringify({ k: `u:boite-${n}`, p, f: false, at: Date.now() }), `boite-${n}`] });
    await u.execute({ sql: "UPDATE users SET profile_banner=(SELECT profile_banner FROM users WHERE id='boite-8') WHERE id='boite-10'" });
    await Promise.all([visible(8, false), visible(10, true)]);
    await ami(8, "request", "888009");
    await ami(10, "request", "888009");
    await dors(500);
    const t = await ouvre(9, { pc: true });
    try {
      await t.va(`${BASE}/en`);
      await t.pret();
      await dors(800);
      await t.cloche();
      if (photos) await t.photo(join(photos, "pc-amis.png"));
      const carte = (nom) => `[...document.querySelectorAll('[data-liste] [data-carte=ami-demande]')].find(x=>x.innerText.includes('${nom}'))`;
      const fond = (nom) => t.lis(`!!${carte(nom)}.querySelector('img[src*="21827-ROucg"]')`);
      v("banniere de l'ami, sauf profil prive", (await fond("Boite8")) && !(await fond("Boite10")));
      v("deux demandes, chacune sa carte", (await t.lis("document.querySelectorAll('[data-carte=ami-demande]').length")) === 2);
      await t.clic(`${carte("Boite8")}.querySelector('[data-geste=accepte]')`);
      await dors(400);
      const mots1 = await t.lis("[...document.querySelectorAll('[data-dit]')].map(x=>x.innerText).join('|')");
      await t.clic(`${carte("Boite10")}.querySelector('[data-geste=refuse]')`);
      await dors(900);
      const mots = mots1 + "|" + (await t.lis("[...document.querySelectorAll('[data-dit]')].map(x=>x.innerText).join('|')"));
      if (photos) await t.photo(join(photos, "pc-amis-dit.png"));
      v("accepte et refuse dans la carte", /êtes amis/.test(mots) && /refusée/.test(mots), mots);
      v("dans la base : l'un ami, l'autre rien", (await etat(9, 8)) === "friend" && (await etat(8, 9)) === "friend" && (await etat(9, 10)) === "rien", [await etat(9, 8), await etat(9, 10)]);
      await dors(3000);
      v("les deux cartes sont parties", (await t.lis("document.querySelectorAll('[data-carte=ami-demande]').length")) === 0);

      /* Une carte d'essai prend un vrai ami : la refuser ne le retire pas. */
      await db.execute({ sql: "INSERT INTO boite (user_id,cle,genre,donnees,cree_le,maj) VALUES ('boite-9','test:ami-0','ami-demande',?,?,?)", args: [JSON.stringify({ test: true, de: "un-ami" }), Date.now(), Date.now()] });
      await t.va(`${BASE}/en`);
      await t.attends("JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.some(l=>l.n.cle==='test:ami-0')", 10000);
      await dors(1000);
      await t.cloche();
      v("essai : le vrai premier ami", await t.lis(`!!${carte("Boite8")}`));
      await t.clic(`${carte("Boite8")}.querySelector('[data-geste=refuse]')`);
      await dors(3500);
      v("essai refuse : l'ami est toujours la", (await etat(9, 8)) === "friend");
      v("amis : aucune exception", !t.erreurs.length, t.erreurs.slice(0, 2));
    } finally { await t.ferme(); }
  },

  async activer() {
    const t = await ouvre(4, { pc: true, vierge: true });
    try {
      const droit = (setting) => t.cdp("Browser.setPermission", { origin: BASE, permission: { name: "notifications" }, setting });
      await droit("denied");
      await t.va(`${BASE}/en/settings#notifications`);
      const pop = "document.querySelector('[data-proposition]')";
      await t.attends("document.querySelector('[data-push]')", 12000);
      v("bloque : une seule consigne dans les reglages", await t.attends("document.querySelector('[data-push=refuse] [data-consigne]')", 5000));
      if (!(await t.attends(pop, 9000))) await t.lis("window.dispatchEvent(new Event('aniscroll:push:propose'))");
      await t.attends(pop, 3000);
      await dors(700);
      v("bloque : la fenetre dit ou cliquer, sans guide", (await t.lis(`!!${pop}.querySelector('[data-consigne]')`)) && !(await t.lis("!!document.querySelector('[data-guide]')")));
      if (photos) await t.photo(join(photos, "pc-bloque.png"));
      await t.lis(`${pop}.querySelector('button').click()`);
      await dors(900);
      v("bloque : « Reessayer » garde la consigne", await t.lis(`!!${pop}?.querySelector('[data-consigne]')`));
      await droit("granted");
      v("autorise pendant que la page est ouverte : tout s'allume seul", await t.attends(`!${pop} && document.querySelector('[data-push]').dataset.push==='allume'`, 45000), await t.lis("document.querySelector('[data-push]').dataset.push+' '+(document.querySelector('.ip-toast-card')?.innerText||'')"));
      if (photos) await t.photo(join(photos, "pc-debloque.png"));
      /* « Copier le diagnostic » : l'iPhone seulement. */
      v("diagnostic : absent sur PC", !(await t.lis("!!document.querySelector('[data-diagnostic]')")));
      await t.cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", platform: "iPhone" });
      await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator,'standalone',{get:()=>true});Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.__colle=t}}})" });
      await t.va(`${BASE}/en/settings#notifications`);
      const la = await t.attends("document.querySelector('[data-diagnostic]')", 15000);
      if (la) await t.lis("document.querySelector('[data-diagnostic]').click()");
      await dors(300);
      const colle = await t.lis("window.__colle||document.querySelector('[data-push]')?.dataset.push");
      v("diagnostic : sur iPhone, copie sans nom ni titre", la && /^Diagnostic des alertes AniScroll\nMozilla.*iPhone/.test(colle) && !/Boite|@/.test(colle), colle);
      /* Sur PC : a la premiere ouverture des notifications, une fois ; la question part du clic. */
      const t2 = await ouvre(8, { pc: true, vierge: true });
      try {
        await t2.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__q=0;Notification.requestPermission=()=>{window.__q++;window.__geste=navigator.userActivation.isActive;return new Promise(()=>{})}" });
        await t2.va(`${BASE}/en`);
        await t2.pret();
        await dors(4000);
        v("rien ne s'ouvre a l'arrivee sur le site", !(await t2.lis(`!!${pop}`)));
        await t2.cloche();
        v("elle s'ouvre avec les notifications, sans poser la question", (await t2.attends(pop, 5000)) && (await t2.lis("window.__q")) === 0);
        await dors(900);
        const c = await t2.lis(`(()=>{const r=${pop}.getBoundingClientRect(),v=document.querySelector('.as-voile-flou'),h=document.elementFromPoint(innerWidth-60,300);return {x:r.left+r.width/2,l:innerWidth,flou:getComputedStyle(v).backdropFilter,dessus:v.contains(h),trait:/L.épisode 8 est disponible/.test(${pop}.innerText)}})()`);
        v("au centre, tout est floute derriere, panneau compris ; l'exemple", Math.abs(c.x - c.l / 2) < 2 && /blur/.test(c.flou) && c.dessus && c.trait, c);
        if (photos) await t2.photo(join(photos, "pc-question.png"));
        await t2.clic(`${pop}.querySelector('button')`);
        v("« Activer » pose la question, dans le geste", (await t2.attends("window.__q===1", 3000)) && (await t2.lis("window.__geste")));
        await dors(1800);
        v("question sans reponse : la fenetre dit ou elle est", await t2.lis(`!!${pop}.querySelector('[data-consigne]')`));
        await t2.va(`${BASE}/en`);
        await t2.pret();
        await dors(800);
        await t2.cloche();
        await dors(2500);
        v("une seule fois", !(await t2.lis(`!!${pop}`)) && (await t2.lis("window.__q")) === 0);
      } finally { await t2.ferme(); }
      /* Trois PC du meme compte, un nom a chacun. */
      for (const i of [1, 2, 3]) await db.execute({ sql: "INSERT OR REPLACE INTO appareils (id,user_id,nom,adresse,p256dh,auth,origine,sorte,langue,actif,cree_le,vu_le) VALUES (?,'boite-10','Linux, Chrome',?,'p','a','','pc','fr',1,?,?)", args: [String(i).repeat(32), `https://push.example/${i}`, Date.now() - i * 1000, Date.now() - i * 1000] });
      const t3 = await ouvre(10, { pc: true });
      try {
        const noms = "[...document.querySelectorAll('[data-appareil] [data-renomme]')].map(x=>x.innerText.trim()).sort().join('|')";
        const va3 = async () => { await t3.va(`${BASE}/en/settings#notifications`); await t3.attends("document.querySelectorAll('[data-appareil]').length>=3", 15000); await dors(1500); await t3.tranche(); };
        await va3();
        v("trois PC listes", (await t3.lis("document.querySelectorAll('[data-appareil]').length")) === 3);
        await t3.clic("document.querySelectorAll('[data-renomme]')[1]");
        await dors(300);
        await t3.cdp("Input.insertText", { text: "PC du salon" });
        await t3.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
        await t3.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
        await dors(1200);
        if (photos) await t3.photo(join(photos, "pc-appareils.png"));
        await va3();
        v("un seul renomme, et garde", (await t3.lis(noms)) === "Linux, Chrome|Linux, Chrome|PC du salon", await t3.lis(noms));
        await t3.clic("document.querySelectorAll('[data-appareil] [role=switch]')[0]");
        await dors(1200);
        v("un interrupteur ne coupe que le sien", (await db.execute("SELECT count(*) c FROM appareils WHERE user_id='boite-10' AND actif=0")).rows[0].c == 1);
      } finally { await t3.ferme(); }
      v("activer : aucune exception", !t.erreurs.length, t.erreurs.slice(0, 2));
    } finally { await t.ferme(); }
  },

  async accueil() {
    const pop = "document.querySelector('[data-proposition]')";
    const invite = async (pc) => {
      const q = pc ? "pc" : "tel";
      const t = await ouvre(null, { pc, vierge: true });
      try {
        // Safari hors de l'ecran d'accueil sur le telephone : pas de PushManager.
        if (!pc) await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "delete window.PushManager" });
        await t.va(`${BASE}/en`);
        v(`${q} : premiere visite, un « 1 » sur la cloche`, await t.attends(pc ? "document.querySelector('.as-bell-n')?.innerText==='1'" : "JSON.parse(localStorage.getItem('aniscroll:ici:boite')||'{}').lignes?.some(l=>l.n.genre==='bienvenue'&&!l.n.luLe)", 20000));
        v(`${q} : pas de fenetre sans compte`, !(await t.lis(`!!${pop}`)));
        await t.cloche();
        if (photos) await t.photo(join(photos, `${q}-bienvenue.png`));
        await t.clic("document.querySelector('[data-geste=active]')");
        v(`${q} : « Activer » sans compte ouvre la connexion`, await t.attends("[...document.querySelectorAll('[role=dialog] input[type=password], input[type=password]')].some(x=>x.getClientRects().length)", 8000));
        /* Il se connecte : la fenetre reprend. */
        await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: J[4], url: BASE, httpOnly: true });
        await t.va(`${BASE}/en`);
        v(`${q} : connecte, la fenetre s'ouvre`, await t.attends(pop, 15000));
        await dors(1500);
        if (photos) await t.photo(join(photos, `${q}-proposition.png`));
        await t.clic("[...document.querySelectorAll('[data-proposition] button')][1]");
        await dors(800);
        await t.va(`${BASE}/en`);
        await dors(5000);
        v(`${q} : « Plus tard » : elle ne revient pas`, !(await t.lis(`!!${pop}`)));
        if (pc) {
          await t.cloche();
          await dors(2000);
          v("pc : ni en rouvrant les notifications", !(await t.lis(`!!${pop}`)));
        }
        /* AniList vient d'etre lie. */
        await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: await jeton(4, { anilistId: 1, aniId: 1 }), url: BASE, httpOnly: true });
        v(`${q} : aucune exception`, !t.erreurs.length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    const fiche = async () => {
      const t = await ouvre(5, { pc: true, vierge: true });
      try {
        await t.va(`${BASE}/en/anime/21`);
        await t.pret();
        await dors(800);
        await t.cloche();
        v("depuis une fiche : la fenetre s'ouvre aussi", await t.attends(pop, 15000));
        await dors(900);
        const p = await t.ou("[data-proposition]");
        v("et par-dessus la fiche", await t.lis(`!!document.elementFromPoint(${p.x},${p.y})?.closest('[data-proposition]')`));
        if (photos) await t.photo(join(photos, "pc-proposition-fiche.png"));
      } finally { await t.ferme(); }
    };
    /* La memoire d'un autre appareil, recopiee par le compte jusqu'au 24/12/2026. */
    const recopie = async () => {
      await u.execute({ sql: "INSERT OR REPLACE INTO user_data (user_id, kind, payload, rev, updated_at) VALUES (?, 'prefs', ?, 1, ?)", args: ["boite-6", JSON.stringify({ "aniscroll:pushProposee": '["boite-6"]', "aniscroll:push": '{"uid":"boite-6","id":"abc","adresse":"https://x","vu":1}', "aniscroll:titlePref": "romaji" }), Date.now()] });
      const t = await ouvre(6, { pc: true, vierge: true });
      try {
        await t.va(`${BASE}/en`);
        // Deux copies des reglages : la question passe d'abord, la proposition attend.
        await t.attends("[...document.querySelectorAll('[role=alertdialog]')].some(x=>x.getClientRects().length)", 30000);
        await dors(2500);
        if (photos) await t.photo(join(photos, "pc-conflit.png"));
        await t.tranche();
        await t.pret();
        await t.cloche();
        v("compte deja passe par un iPhone : la fenetre s'ouvre sur le PC", await t.attends(pop, 15000));
        await dors(6500);
        v("la memoire de l'iPhone n'est pas recopiee, les vrais reglages si", await t.lis("!localStorage.getItem('aniscroll:push')&&!localStorage.getItem('aniscroll:pushProposee')&&localStorage.getItem('aniscroll:titlePref')==='romaji'"));
        const p = JSON.stringify((await u.execute("SELECT payload FROM user_data WHERE user_id='boite-6' AND kind='prefs'")).rows);
        v("rien de l'appareil ne part vers le compte", !p.includes("aniscroll:ici:"));
      } finally { await t.ferme(); }
    };
    await Promise.all([invite(true), invite(false), fiche(), recopie()]);
  },

  /* L'appui sur une alerte : la cloche s'ouvre sur sa carte, la page ne change pas. */
  /* L'APPUI MENE A SA PAGE (25/12/2026, Luc), Android et PC : app fermee, site ouvert, vieille alerte. */
  async vise() {
    const un = async (pc) => {
      const q = pc ? "pc" : "tel";
      const n = pc ? 5 : 6;
      const t = await ouvre(n, { pc });
      const cle = (x) => `test:${q}-${x}`;
      const juge = async (quoi, ou, plus) => {
        const ok = await t.attends(`${OU}===${JSON.stringify(ou)}`, 20000);
        await dors(1500);
        const e = await t.lis(`({ou:${OU},menu:${MENU},hash:location.hash,q:location.search})`);
        const p = plus ? await plus() : true;
        v(`${q} : ${quoi}`, ok && e.ou === ou && !e.menu && !/n=|notif/.test(e.hash + e.q) && p, { ...e, p });
      };
      const dit = (lien, type = "ouvre", autre = {}) => t.lis(`navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify({ type, ...autre })},ports:[new MessageChannel().port1]}))`.replace('{"type":"ouvre"', `{"lien":location.origin+${JSON.stringify(lien)},"type":"ouvre"`));
      const lue = (c) => async () => { for (let i = 0; i < 16; i++) { if ((await db.execute({ sql: "SELECT lu_le FROM boite WHERE user_id=? AND cle=?", args: [`boite-${n}`, c] })).rows[0]?.lu_le) return true; await dors(500); } return false; };
      try {
        await envoie(n, [[cle("ep"), "episode", 21, { ep: 5 }], [cle("vf"), "episode", 21, { ep: 14, langue: "vf" }], [cle("suite"), "suite-annoncee", 16498], [cle("vieille"), "suite-annoncee", 101922]]);
        await t.va(`${BASE}/en`);
        await t.pret();
        await t.tranche();
        await t.va(`${BASE}${lien(21, 14)}#n=${encodeURIComponent(cle("vf"))}&l=vf`);
        await juge("app fermee, episode VF : la lecture, VF choisie, notification lue", "lecture:21:14", async () => (await t.lis("JSON.parse(localStorage.getItem('aniscroll:animeLang')||'{}')['21']")) === "vf" && (await lue(cle("vf"))()));
        await t.lis("window.__reste=1");
        await dit(`/en/anime/16498#n=${encodeURIComponent(cle("suite"))}`);
        await juge("pendant une lecture, suite annoncee : la fiche, sans recharger", "fiche:16498", () => t.lis("window.__reste===1"));
        await dit(`${lien(21, 5)}#n=${encodeURIComponent(cle("ep"))}`);
        await juge("site ouvert, episode : la lecture", "lecture:21:5", () => t.lis("window.__reste===1"));
        await dors(6500);
        await t.lis(`caches.open('aniscroll-appui').then(c=>c.put('/__appui',new Response(JSON.stringify({lien:location.origin+'/en/anime/16498#n=${encodeURIComponent(cle("suite"))}',t:Date.now()})))).then(()=>window.dispatchEvent(new Event('focus')))`);
        await juge("la page dormait : elle lit la note", "fiche:16498");
        await dit("", "cloche", { cle: cle("vieille") });
        await juge("alerte d'hier, « ouvre la cloche » : sa page aussi", "fiche:101922");
        await dors(6500);
        await t.va(`${BASE}/en?notif=${encodeURIComponent(cle("suite"))}`);
        await juge("alerte d'hier, app fermee : sa page aussi", "fiche:16498");
        await dit(`/en?notif=${encodeURIComponent(cle("ep"))}&groupe=1`);
        const ok = await t.attends(`${MENU}&&!!document.querySelector('[data-ligne="${cle("ep")}"][data-visee],[data-ani="21"][data-visee]')`, 12000);
        v(`${q} : un groupe ouvre le menu, la page ne change pas`, ok && (await t.lis(OU)) === "fiche:16498", await t.lis(OU));
        v(`${q} : vise, aucune exception`, !t.erreurs.filter((x) => !/AbortError|Loading chunk|disablePictureInPicture|error #(418|425|423)/.test(x)).length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    await Promise.all([un(true), un(false)]);
  },

  /* Deux alertes coup sur coup au telephone : la fiche prepare l'accueil dessous et prenait l'autre
     navigation pour la sienne (25/12/2026). Meme chose pour un lien touche vite. */
  async enchaine() {
    const suite = async (n, delais) => {
      const t = await ouvre(n, {});
      const dit = (l) => t.lis(`navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'ouvre',lien:location.origin+${JSON.stringify(l)}},ports:[new MessageChannel().port1]}))`);
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await t.tranche();
        await t.va(`${BASE}${lien(21, 1)}`);
        await t.pret();
        await dors(2500);
        let i = 0;
        for (const ms of delais) {
          const id = [16498, 101922][i++ % 2];
          await dit(`/en/anime/${id}#n=test:x${n}-${i}`);
          await t.attends(`${OU}==='fiche:${id}'`, 15000);
          await dors(ms);
          await dit(`${lien(21, 1 + i)}#n=test:y${n}-${i}`);
          await t.attends(`${OU}==='lecture:21:${1 + i}'`, 15000);
          await dors(3000);
          const la = await t.lis(`({ou:${OU},q:location.search,fiche:!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('.as-fiche-sheet')})`);
          v(`enchaine : lecture ${ms} ms apres la fiche`, la.ou === `lecture:21:${1 + i}` && !la.fiche, la);
        }
      } finally { await t.ferme(); }
    };
    const fiches = async (n, delais) => {
      const t = await ouvre(n, {});
      const dit = (l) => t.lis(`navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'ouvre',lien:location.origin+${JSON.stringify(l)}},ports:[new MessageChannel().port1]}))`);
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await t.tranche();
        for (const [i, ms] of delais.entries()) {
          await t.va(`${BASE}${lien(21, 1)}`);
          await t.pret();
          await dors(2000);
          await dit(`/en/anime/21#n=test:f${n}-${i}`);
          await t.attends(`${OU}==='fiche:21'`, 15000);
          await dors(ms);
          await dit(`/en/anime/16498#n=test:g${n}-${i}`);
          await t.attends(`${OU}==='fiche:16498'`, 6000);
          await dors(2500);
          const la = await t.lis(OU);
          v(`enchaine : fiche ${ms} ms apres une fiche`, la === "fiche:16498", la);
        }
      } finally { await t.ferme(); }
    };
    if (process.env.DEPART !== '1') await Promise.all([fiches(7, [0, 100, 250, 400]), fiches(8, [600, 900, 1500, 3000])]);
    if (process.env.DEPART !== '0') await Promise.all([suite(4, [0, 60, 120, 200]), suite(5, [260, 300, 340, 380]), suite(6, [430, 500, 600, 800])]);
  },

  /* DEMANDE D'AMI : le profil, sur de quoi repondre, meme prive (25/12/2026). */
  async demande() {
    const ami = (n, action, tag) => fetch(`${BASE}/api/v2/account/friends`, { method: "POST", headers: entete(n), body: JSON.stringify({ action, tag }) }).then((r) => r.json());
    const visible = (n, p, f) => u.execute({ sql: "UPDATE users SET profile_private=? WHERE id=?", args: [JSON.stringify({ k: `u:boite-${n}`, p, f, at: Date.now() }), `boite-${n}`] });
    await Promise.all([visible(4, false, false), visible(5, false, true), visible(6, true, false)]);
    for (const n of [4, 5, 6]) await ami(n, "request", "888007");
    await dors(600);
    const l = (await boite(7)).lignes.filter((x) => x.n?.genre === "ami-demande" && !x.retire);
    v("demande : trois recues", l.length === 3, l);
    const t = await ouvre(7, {});
    const B = "document.querySelector('[data-reponds] button')";
    try {
      await t.va(`${BASE}/en`);
      await t.pret();
      await t.tranche();
      await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__vifs=0;{const a=Element.prototype.animate;Element.prototype.animate=function(...x){if(this.matches('[data-reponds]'))window.__vifs++;return a.apply(this,x)}}" });
      for (const [n, quoi] of [[4, "public"], [5, "reserve aux amis"], [6, "prive"]]) {
        const { cle, n: carte } = l.find((x) => x.n.lien.endsWith(tagDe(n)));
        await t.va(`${BASE}${carte.lien}#n=${encodeURIComponent(cle)}`);
        const la = await t.attends(B, 20000);
        await dors(1500);
        const r = la && await t.lis(`(r=>({top:r.top,bas:r.bottom,h:innerHeight,haut:r.height,dessus:${B}.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),vifs:window.__vifs}))(${B}.getBoundingClientRect())`);
        if (photos) await t.photo(join(photos, `demande-${n}.png`));
        v(`demande, profil ${quoi} : « Accepter » a l'ecran, eclaire`, la && r.top > 0 && r.bas < r.h && r.dessus && r.vifs === 1, r);
      }
      await t.touche(`(${B})`);
      await dors(1800);
      v("demande : accepter au doigt", (await u.execute("SELECT state FROM friends WHERE user_id='boite-7' AND friend_id='boite-6'")).rows[0]?.state === "friend");
      const t2 = await ouvre(8, {});
      try {
        await t2.va(`${BASE}/en/profile/Boite6-888006`);
        await dors(4000);
        v("profil prive : rien pour les autres", !(await t2.lis("!!document.querySelector('[data-reponds]')")) && !/888006/.test(await t2.lis("document.getElementById('__NEXT_DATA__').textContent.replace(/Boite6-888006/g,'')")));
      } finally { await t2.ferme(); }
    } finally { await t.ferme(); await u.execute("UPDATE users SET profile_private=NULL WHERE id IN ('boite-4','boite-5','boite-6')"); }
  },

  /* L'IPHONE QUI NE DIT RIEN (25/12/2026, Luc : « une fois sur cinq »). App deja lancee, iOS la remet a
     l'ecran sans signaler l'appui, et la page ne voit pas les notes du service worker. Faux iPhone :
     `plateau` = les alertes encore affichees, et ce qu'elles deviennent, tant de ms apres. Le serveur
     (la base) dit ce qui a ete envoye. Un compte par suite. */
  async retard() {
    const suite = async (n, cas) => {
      const t = await ouvre(n, {});
      try {
        await t.cdp("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", platform: "iPhone" });
        await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{if(!localStorage.getItem('aniscroll:ici:push'))localStorage.setItem('aniscroll:ici:push',JSON.stringify({uid:'boite-${n}',id:'x',adresse:'x',vu:Date.now()}));if(!localStorage.getItem('aniscroll:ici:alertes'))localStorage.setItem('aniscroll:ici:alertes',JSON.stringify({depuis:Date.now()-3600000,vues:[],faites:[]}));
          const lis=()=>{const e=JSON.parse(localStorage.getItem('banc:la')||'[]');let r=[];for(const [quand,l] of e)if(Date.now()>=quand)r=l;return r};
          let gel=null;ServiceWorkerRegistration.prototype.getNotifications=async()=>{if(gel)await gel.p;return lis().map(tag=>({tag}))};let cache=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>cache});
          const ev=()=>document.dispatchEvent(new Event('visibilitychange'));
          window.__part=(gele)=>{if(gele){gel={};gel.p=new Promise(ok=>gel.ok=ok)}cache=true;ev()};
          window.__note=(lien)=>caches.open('aniscroll-appui').then(c=>c.put('/__appui',new Response(JSON.stringify({lien:location.origin+lien,t:Date.now()}))));
          window.__revient=async()=>{if(gel){gel.ok();gel=null;await new Promise(r=>setTimeout(r,80))}cache=false;ev();window.dispatchEvent(new Event('focus'))}})()` });
        await t.va(`${BASE}/en`);
        await t.pret();
        await t.tranche();
        await dors(1500);
        const plateau = (l) => t.lis(`localStorage.setItem('banc:la',JSON.stringify(${JSON.stringify(l)}.map(([ms,x])=>[Date.now()+ms,x])))`);
        const o = {
          t, plateau, envoie: (l, ilya, ecart) => envoie(n, l, ilya, ecart),
          /** L'app dort, des alertes arrivent, une est touchee, l'app revient. */
          touche: async (etapes, { note, gele, neuves, ilya } = {}) => { await t.lis(`window.__part(${!!gele})`); await dors(500); if (neuves) await envoie(n, neuves, ilya); await plateau(etapes); if (note) await t.lis(`window.__note(${JSON.stringify(note)}).then(()=>1)`); await t.lis("void window.__revient()"); },
          sur: async (quoi, ou, ms = 14000) => {
            const ok = await t.attends(`${OU}===${JSON.stringify(ou)}`, ms);
            await dors(1200);
            const la = await t.lis(`[${OU},${MENU}]`);
            v(`retard : ${quoi}`, ok && la[0] === ou && !la[1], { attendu: ou, la, journal: await t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:appuis')||'[]').slice(-9).map(x=>x.quoi)") });
          },
          rien: async (quoi, ms) => { const a = await t.lis(OU); await dors(ms); const b = await t.lis(`[${OU},${MENU}]`); v(`retard : ${quoi}`, a === b[0] && !b[1], [a, b]); },
        };
        await cas(o);
        v("retard : aucune exception", !t.erreurs.filter((x) => !/AbortError|Loading chunk|disablePictureInPicture|error #(418|425|423)/.test(x)).length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    const [a, b, c, d, e] = ["a", "b", "c", "d", "e"].map((x) => `test:r-${x}`);
    await Promise.all([
      suite(3, async (o) => {
        await o.touche([[0, [a, b, c]], [500, [b, c]]], { neuves: [[a, "episode", 21, { ep: 5 }], [b, "suite-annoncee", 16498], [c, "episode", 101922, { ep: 3 }]] });
        await o.sur("envoyees pendant le sommeil, premiere touchee : son episode", "lecture:21:5");
        await o.touche([[0, [b, c]], [3000, [c]]]);
        await o.sur("deuxieme, iOS la retire 3 s apres : sa fiche", "fiche:16498");
        await o.touche([[0, [c]], [6000, []]]);
        await o.sur("troisieme, 6 s apres : son episode", "lecture:101922:3");
        await o.touche([[0, []]], { neuves: [[d, "suite-annoncee", 21]] });
        await o.sur("jamais vue affichee, pendant une lecture", "fiche:21");
        await o.touche([[0, []]], { neuves: [[d, "suite-annoncee", 16498]], ilya: 1000 });
        await o.sur("la meme, renvoyee : comptee de nouveau", "fiche:16498");
      }),
      suite(7, async (o) => {
        await o.envoie([[a, "episode", 21, { ep: 5 }], [b, "suite-annoncee", 16498], [c, "suite-annoncee", 101922], [d, "suite-annoncee", 21], [e, "suite-annoncee", 154587]], 20000, 1);
        await o.plateau([[0, [a, b, c, d, e]]]);
        await o.t.va(`${BASE}/en`);
        await dors(3000);
        await o.touche([[0, [b, c, d, e]]]);
        await o.sur("sans delai", "lecture:21:5");
        await dors(6500);
        await o.touche([[0, [c, d, e]]], { note: `${lien(21, 5)}#n=${encodeURIComponent(a)}` });
        await o.sur("la note dit l'appui d'avant : la bonne quand meme", "fiche:16498");
        await o.touche([[0, [d, e]]], { gele: true });
        await o.sur("iOS gele l'app en plein compte : la touchee n'est pas oubliee", "fiche:101922");
        await o.touche([[0, []]]);
        const N = "[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Ouvrir'&&b.closest('.ip-toast-card,.as-toast-page'))";
        const la = await o.t.attends(N, 9000);
        v("retard : deux disparues, rien ne s'ouvre, une notice propose", la && (await o.t.lis(OU)) === "fiche:101922", [await o.t.lis(OU), await o.t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:appuis')||'[]').slice(-8)"), await o.t.lis("localStorage.getItem('aniscroll:ici:alertes')")]);
        if (photos) await o.t.photo(join(photos, "notice.png"));
        if (la) await o.t.touche(`(${N})`);
        await dors(2500);
        v("retard : « Ouvrir » y va", /^fiche:(21|154587)$/.test(await o.t.lis(OU)), await o.t.lis(OU));
      }),
      suite(10, async (o) => {
        await o.touche([[0, [a, b]]], { neuves: [[a, "episode", 21, { ep: 14, langue: "vf" }], [b, "suite-annoncee", 16498]] });
        await o.rien("app ouverte par son icone", 9000);
        await o.touche([[0, [a, b]], [3000, [b]]]);
        await dors(1000);
        await o.t.lis("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
        await o.rien("on touche deja l'ecran : rien ne s'ouvre sous le doigt", 6000);
        await o.touche([[0, []]]);
        await o.sur("et l'appui suivant n'a pas de retard", "fiche:16498");
        await o.envoie([[c, "suite-annoncee", 101922]], 0);
        await dors(1500);
        await o.plateau([[0, [c]], [2500, []]]);
        await o.sur("app a l'ecran, banniere touchee : sa page", "fiche:101922");
        await o.envoie([[d, "episode", 21, { ep: 9, langue: "vf" }]]);
        await o.plateau([[0, []]]);
        await o.t.lis(`location.href=${JSON.stringify(`${BASE}${lien(21, 9)}#n=${encodeURIComponent(d)}&l=vf`)}`).catch(() => {});
        await o.sur("iOS ouvre l'adresse lui-meme : la lecture", "lecture:21:9", 25000);
        v("retard : en VF, l'adresse nettoyee", await o.t.lis("JSON.parse(localStorage.getItem('aniscroll:animeLang')||'{}')['21']==='vf'&&!location.hash"));
        await o.touche([[0, []]], { neuves: [["test:g1", "episode", 1], ["test:g2", "episode", 5], ["test:g3", "episode", 6], ["test:g4", "episode", 7]] });
        v("retard : une alerte de groupe ouvre le menu", await o.t.attends(MENU, 12000));
      }),
    ]);
  },

  /* De l'appui aux cartes lisibles (25/12/2026, Luc : « une boite noire completement vide »).
     Lisible = a l'ecran, opaque, dans un menu qui se voit. Telephone 4 fois plus lent. */
  async vitesse() {
    const now = Date.now();
    const im = (x) => `https://s4.anilist.co/file/anilistcdn/media/anime/${x}`;
    const O = [[21, "cover/large/bx21-ELSYx3yMPcKM.jpg", "banner/21-wf37VakJmZqs.jpg"], [16498, "cover/large/bx16498-buvcRTBx4NSm.jpg", "banner/16498-8jpFCOcDmneX.jpg"], [101922, "cover/large/bx101922-WBsBl0ClmgYL.jpg", "banner/101922-33MtJGsUSxga.jpg"], [113415, "cover/large/bx113415-LHBAeoZDIsnF.jpg", "banner/113415-jQBSkxWAAk83.jpg"], [154587, "cover/large/bx154587-qQTzQnEJJ3oB.jpg", "banner/154587-ivXNJ23SM1xB.jpg"]];
    const remplis = (n, combien) => db.batch([{ sql: "DELETE FROM boite WHERE user_id=?", args: [`boite-${n}`] }, ...Array.from({ length: combien }, (_, i) => { const o = O[i % 5]; const ep = 1 + i; return { sql: "INSERT INTO boite (user_id,cle,genre,donnees,cree_le,lu_le,retire_le,maj) VALUES (?,?,?,?,?,NULL,NULL,?)", args: [`boite-${n}`, `episode:${900000 + i}:${ep}`, "episode", JSON.stringify({ rappel: true, ep, n: 1, oeuvre: { id: 900000 + i, titre: { english: `Anime numero ${i}`, romaji: `Anime numero ${i}` }, affiche: im(o[1]), banniere: im(o[2]) } }), now - i * 5400000, now] }; })], "write");
    const mesure = async (n, combien, pc) => {
      const t = await ouvre(n, { pc });
      const q = `${pc ? "pc" : "tel"}, ${combien}`;
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await t.tranche();
        await dors(4000); // la page est au repos
        if (!pc) {
          await t.touche("([...document.querySelectorAll('nav a, nav button')].filter(x=>x.getBoundingClientRect().top>400&&/Profil/.test(x.innerText||x.ariaLabel)).pop())");
          await t.attends("document.querySelector('[data-ouvre-cloche]')", 8000);
          await dors(900);
          await t.cdp("Emulation.setCPUThrottlingRate", { rate: 4 });
        }
        const r = await t.lis(`new Promise(ok=>{const pc=${pc},rac=pc?'.as-panneau':'.as-sheet-root .as-sheet:has([data-cloche])';const o={boite:0,une:0,toutes:0,images:0,pire:0,n:0};
          document.querySelector(pc?'[data-cloche-pc]':'[data-ouvre-cloche]').click();
          const t0=performance.now();let av=t0;
          (function f(){const m=performance.now(),d=Math.round(m-t0);o.pire=Math.max(o.pire,Math.round(m-av));av=m;
            const e=document.querySelector(rac);const on=e&&(!pc||document.documentElement.hasAttribute('data-panneau-la'));
            if(on){o.boite||=d;const h=innerHeight;
              const l=[...e.querySelectorAll('[data-ligne]:not([data-ligne^=bienvenue])')];o.n=l.length;
              const b=e.querySelector('[data-cloche]')?.parentElement?.getBoundingClientRect();
              const vues=l.filter(x=>x.offsetTop<h-150);const ok1=vues.filter(x=>+getComputedStyle(x).opacity>.9);
              if(ok1.length)o.une||=d;if(vues.length&&ok1.length===vues.length){o.toutes||=d;
                if(vues.every(x=>[...x.querySelectorAll('img')].every(i=>i.matches('[data-la]')&&+getComputedStyle(i).opacity>.6)))o.images||=d}}
            m-t0<2500?requestAnimationFrame(f):ok(o)})()})`);
        console.log(`  ${q} :`, JSON.stringify(r));
        v(`${q} : la premiere carte est lisible avec le menu`, r.une > 0 && r.une - r.boite < 60 && r.toutes - r.boite < 60, r);
        v(`${q} : toutes les cartes finissent par etre la`, r.n === combien, r.n);
      } finally { await t.ferme(); }
    };
    await remplis(8, 40);
    await remplis(9, 3);
    for (const [n, c] of [[8, 40], [9, 3]]) for (const pc of [true, false]) await mesure(n, c, pc);
  },

  /* Ouvert pendant que la page charge (25/12/2026, Luc : le menu « prend la priorite »). Reseau et
     processeur lents, rien en cache : jamais une image ou le menu se voit sans carte, vraie ou grise. */
  async charge() {
    const un = async (pc, page) => {
      const t = await ouvre(2, { pc });
      const q = `${pc ? "pc" : "tel"}, ${page}`;
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await t.tranche();
        await t.cdp("Network.setCacheDisabled", { cacheDisabled: true });
        await t.cdp("Network.setBypassServiceWorker", { bypass: true });
        await t.cdp("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 500_000, uploadThroughput: 100_000 });
        await t.cdp("Emulation.setCPUThrottlingRate", { rate: 4 });
        await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const pc=${pc},o=window.__c={clic:0,boite:0,grise:0,carte:0,noir:0,images:0,fini:0};
          const vit=e=>e&&Object.keys(e).some(k=>k.startsWith('__reactProps'));let etape=0;
          const f=()=>{const m=Math.round(performance.now());
            if(etape===0){const b=pc?document.querySelector('[data-cloche-pc]'):document.querySelector('.as-tab-profil');if(vit(b)){b.click();etape=pc?2:1;if(pc)o.clic=m}}
            else if(etape===1){const b=document.querySelector('[data-ouvre-cloche]');if(vit(b)){b.click();etape=2;o.clic=m}}
            else if(!o.fini){const d=m-o.clic,e=pc?document.querySelector('.as-panneau'):[...document.querySelectorAll('.as-sheet-root[data-open] .as-sheet')].find(x=>x.querySelector('[data-cloche],[data-attente]'));
              const r=e?.getBoundingClientRect(),vu=r&&getComputedStyle(e).visibility==='visible'&&(pc?r.left<innerWidth-60:r.top<innerHeight-60);
              if(vu){o.boite||=d;const c=[...e.querySelectorAll('[data-ligne]')].slice(0,4);const g=e.querySelector('[data-attente]');
                if(c.length){o.carte||=d;if(c.every(x=>[...x.querySelectorAll('img.as-photo')].every(i=>i.matches('[data-la]')||i.style.visibility==='hidden'))){o.images||=d;o.fini=1}}
                else if(g)o.grise||=d;else o.noir++}
              if(d>14000)o.fini=1}
            requestAnimationFrame(f)};requestAnimationFrame(f)})()` });
        await t.cdp("Page.navigate", { url: BASE + page });
        await t.attends("window.__c?.fini", 40000);
        const r = await t.lis("window.__c");
        console.log(`  ${q} :`, JSON.stringify(r));
        v(`${q} : ouvert pendant le chargement, jamais vide`, r.carte > 0 && r.noir === 0 && (r.grise || r.carte) < 1200, r);
      } finally { await t.ferme(); }
    };
    /* 1200 ms : processeur ÷4, une image toutes les 200 a 300 ms. Avant le lot 12 : 990 a 11 700. */
    // Un a la fois : ils se voleraient le processeur.
    for (const page of (process.env.PAGES || "/en,/en/anime/21").split(",")) for (const pc of [true, false]) await un(pc, page);
  },

  /* 10 px de plus (Luc, 25/12/2026) : d'office, reglee avant, et une seule fois. */
  async largeur() {
    const un = async (w, h, avant, attendu) => {
      const t = await ouvre(1, { pc: true, taille: { w, h, pc: true } });
      const lis = async () => {
        await t.va(`${BASE}/en`);
        await t.pret();
        await dors(600);
        await t.cloche();
        await dors(500);
        return t.lis("({p:document.querySelector('.as-panneau').offsetWidth,corps:document.body.getBoundingClientRect().right,dock:document.documentElement.hasAttribute('data-dock'),large:document.documentElement.scrollWidth})");
      };
      const bon = (m) => m.p === attendu && m.corps === w - attendu && m.dock && m.large <= w;
      try {
        await t.va(`${BASE}/en`);
        await t.lis(`(()=>{localStorage.removeItem('aniscroll:ici:largeur');${avant ? `localStorage.setItem('aniscroll:ici:panneau','${avant}')` : "localStorage.removeItem('aniscroll:ici:panneau')"}})()`);
        const [a, b] = [await lis(), await lis()];
        v(`${w} px, ${avant ? `reglee a ${avant}` : "jamais reglee"} : ${attendu}, a cote de la page`, bon(a) && bon(b), [a, b]);
        if (photos) await t.photo(join(photos, `largeur-${w}-${avant ?? "office"}.png`));
      } finally { await t.ferme(); }
    };
    const cas = [[1280, 800, null, 500], [1440, 900, 490, 500], [1920, 1080, null, 500], [1280, 800, 600, 500], [1440, 900, 600, 610], [1920, 1080, 730, 740]];
    for (let i = 0; i < cas.length; i += 3) await Promise.all(cas.slice(i, i + 3).map((c) => un(...c)));
  },

  /* Son code met des secondes a arriver : des cartes grises, puis les vraies a la meme place. */
  async gris() {
    const un = async (pc) => {
      const t = await ouvre(2, { pc });
      const q = pc ? "pc" : "tel";
      const boite = pc ? ".as-panneau" : ".as-sheet-root[data-open] .as-sheet";
      try {
        await t.va(`${BASE}/en`);
        await t.pret();
        await t.tranche();
        await t.cdp("Network.setCacheDisabled", { cacheDisabled: true });
        await t.cdp("Network.setBypassServiceWorker", { bypass: true });
        await t.cdp("Network.emulateNetworkConditions", { offline: false, latency: 1800, downloadThroughput: 400_000, uploadThroughput: 100_000 });
        await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__h=[];{const f=()=>{const e=document.querySelector('${pc ? "html[data-panneau-la] .as-panneau" : boite}');if(e){const r=e.getBoundingClientRect();const g=e.querySelector('.as-attente');if(g)window.__g=Math.round(g.getBoundingClientRect().top${pc ? "" : "-(r.top-(innerHeight-r.height))"});window.__h.push([Math.round(${pc ? "r.left-(innerWidth-r.width)" : "r.top-(innerHeight-r.height)"}),e.querySelector('[data-ligne]')?2:e.querySelector('[data-attente]')?1:0])}requestAnimationFrame(f)};requestAnimationFrame(f)}` });
        /* Au doigt, par une alerte : le menu du profil, lui, laisse au code le temps d'arriver. */
        const cle = await t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.filter(l=>!l.retire).sort((a,b)=>b.n.creeLe-a.n.creeLe)[0].n.cle");
        await t.cdp("Page.navigate", { url: `${BASE}/en${pc ? "" : `?notif=${encodeURIComponent(cle)}&groupe=1`}` });
        if (pc) {
          await t.attends("(()=>{const b=document.querySelector('[data-cloche-pc]');return !!b&&Object.keys(b).some(k=>k.startsWith('__reactProps'))})()", 60000);
          await t.lis("document.querySelector('[data-cloche-pc]').click()");
        }
        const la = await t.attends(`document.querySelector('${boite} [data-attente],${boite} [data-ligne]')`, pc ? 5000 : 60000).then(() => true, () => false);
        await dors(500);
        if (photos) await t.photo(join(photos, `gris-${q}.png`));
        await t.attends(`document.querySelector('${boite} [data-ligne]')`, 40000);
        await dors(1200);
        const c = await t.lis(`(()=>{const x=document.querySelector('${boite} [data-ligne]').getBoundingClientRect();return {top:x.top,height:x.height,left:x.left,reste:!!document.querySelector('[data-attente]')}})()`);
        if (photos) await t.photo(join(photos, `gris-${q}-apres.png`));
        const [h, g] = await t.lis("[window.__h,window.__g]");
        const recule = h.some(([x], i) => i && x > h[i - 1][0] + 30);
        v(`${q} : code en retard, jamais vide, puis les cartes`, la && !c.reste && h.every((x) => x[1]) && Math.abs(g - c.top) < 4, { g, c });
        v(`${q} : un seul glissement, du gris aux cartes`, h.some((x) => x[1] === 1) && !recule, h.slice(0, 60).map((x) => x.join(":")).join(" "));
      } finally { await t.ferme(); }
    };
    /* Les autres attentes (25/12/2026, Luc : « surtout pour les notifications, au cas ou »). */
    const lent = (t, latency) => t.cdp("Network.emulateNetworkConditions", { offline: false, latency, downloadThroughput: 400_000, uploadThroughput: 100_000 });
    const arrivee = async (n, pc, f) => { const t = await ouvre(n, { pc }); try { await t.va(`${BASE}/en`); await t.pret(); await t.tranche(); await t.cdp("Network.setBypassServiceWorker", { bypass: true }); await f(t); } finally { await t.ferme(); } };
    const reglagesPC = () => arrivee(2, true, async (t) => {
      await t.cdp("Network.setCacheDisabled", { cacheDisabled: true });
      await lent(t, 1500);
      await t.cdp("Page.navigate", { url: `${BASE}/en` });
      await t.attends("(()=>{const b=document.querySelector('[data-reglages-pc]');return !!b&&Object.keys(b).some(k=>k.startsWith('__reactProps'))})()", 60000);
      await t.lis("document.querySelector('[data-reglages-pc]').click()");
      const g = await t.attends("document.querySelector('.as-panneau [data-attente]')", 8000);
      await dors(700);
      const titre = await t.lis("[...document.querySelectorAll('.as-panneau h2')].filter(h=>h.getBoundingClientRect().left<innerWidth&&getComputedStyle(h).visibility!=='hidden').map(h=>h.textContent)[0]");
      if (photos) await t.photo(join(photos, "gris-reglages-pc.png"));
      const la = await t.attends("document.querySelector('.as-panneau [data-reglages]')", 40000);
      v("pc : parametres, gris puis les vrais", g && la && /Settings|Param|Réglages/i.test(titre), { g, la, titre });
      await dors(900);
      if (photos) await t.photo(join(photos, "gris-reglages-pc-apres.png"));
      v("pc : parametres, plus de gris", !(await t.lis("!!document.querySelector('.as-panneau .as-volet[data-la] [data-attente]')")));
    });
    const reglagesTel = () => arrivee(2, false, async (t) => {
      await t.cdp("Network.setCacheDisabled", { cacheDisabled: true });
      await t.va(`${BASE}/en/anime/21`);
      await dors(3500);
      await lent(t, 900);
      // Sa page est souvent deja en memoire : on la retarde pour voir l'attente.
      await t.lis("(()=>{const r=window.next.router,f=r.getRouteInfo.bind(r);r.getRouteInfo=async(a)=>{await new Promise(o=>setTimeout(o,2500));return f(a)}})()");
      await t.lis("void window.next.router.push('/en/settings')");
      const g = await t.attends("document.querySelector('.as-route-skeleton [data-attente]')", 4000);
      await dors(400);
      if (photos) await t.photo(join(photos, "gris-reglages-tel.png"));
      const la = await t.attends("document.querySelector('.as-settings')&&!document.querySelector('.as-route-skeleton')", 60000);
      await dors(900);
      if (photos) await t.photo(join(photos, "gris-reglages-tel-apres.png"));
      v("tel : parametres, gris puis la page", g && la, { g, la });
    });
    const alerte = () => arrivee(3, false, async (t) => {
      const cle = await t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.filter(l=>!l.retire).sort((a,b)=>b.n.creeLe-a.n.creeLe)[0].n.cle");
      await t.cdp("Network.setCacheDisabled", { cacheDisabled: true });
      await lent(t, 1200);
      await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__s=[];{const f=()=>{if(document.body&&performance.getEntriesByType('paint').length){const e=document.querySelector('.as-sheet-root[data-open] .as-sheet');const r=e?.getBoundingClientRect();window.__s.push(!e?'rien':(e.querySelector('[data-ligne]')?'vraies':e.querySelector('[data-attente]')?'gris':'vide')+Math.round(r.top-(innerHeight-r.height)))}requestAnimationFrame(f)};requestAnimationFrame(f)}` });
      await t.cdp("Page.navigate", { url: `${BASE}/en?notif=${encodeURIComponent(cle)}&groupe=1` });
      await t.attends("document.querySelector('.as-sheet [data-attente]')", 20000);
      await dors(400);
      if (photos) await t.photo(join(photos, "gris-alerte.png"));
      const ok = await t.attends("document.querySelector('.as-sheet-root[data-open] [data-visee]')", 60000);
      await dors(800);
      const s = await t.lis("window.__s");
      v("tel : ouverte par une alerte, le menu des la premiere image", ok && !s.some((x) => /rien|vide/.test(x)) && s.every((x) => Math.abs(parseInt(x.replace(/\D+(?=-?\d)/, ""))) < 3) && !(await t.lis("!!document.getElementById('as-attente-alerte')")), s.filter((x, i) => x !== s[i - 1]).slice(0, 20));
      if (photos) await t.photo(join(photos, "gris-alerte-apres.png"));
    });
    const compteMuet = (pc) => () => arrivee(pc ? 2 : 3, pc, async (t) => {
      const q = pc ? "pc" : "tel";
      await t.lis("localStorage.removeItem('aniscroll:ici:boite')");
      await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "(()=>{const f=window.fetch;window.__att=[];window.fetch=async(u,o)=>{const s=String(u?.url??u);if(/\\/api\\/v2\\/account\\//.test(s)&&!window.__repond)await new Promise(ok=>window.__att.push(ok));return f(u,o)}})()" });
      await t.va(`${BASE}/en`);
      await t.pret();
      await dors(1500);
      if (pc) await t.lis("document.querySelector('[data-cloche-pc]').click()"); else { await t.lis("document.querySelector('.as-tab-profil').click()"); await t.attends("document.querySelector('[data-ouvre-cloche]')"); await dors(500); await t.lis("document.querySelector('[data-ouvre-cloche]').click()"); }
      await dors(1300);
      const b = pc ? ".as-panneau [data-cloche]" : ".as-sheet-root[data-open] [data-cloche]";
      const g = await t.lis(`(()=>{const x=document.querySelector('${b} .as-attente')?.getBoundingClientRect();return x&&{top:x.top,left:x.left}})()`);
      if (photos) await t.photo(join(photos, `gris-muet-${q}.png`));
      await t.lis("window.__repond=1;window.__att.forEach(f=>f())");
      const la = await t.attends(`document.querySelector('${b} [data-ligne]')`, 9000);
      await dors(900);
      const c = await t.lis(`(()=>{const x=[...document.querySelectorAll('${b} [data-ligne]')][0]?.getBoundingClientRect();return x&&{top:x.top,left:x.left}})()`);
      if (photos) await t.photo(join(photos, `gris-muet-${q}-apres.png`));
      v(`${q} : le compte tarde, du gris et jamais « aucune notification », puis les cartes au meme endroit`, !!g && la && !!c && Math.abs(g.top - c.top) < 5 && !(await t.lis(`!!document.querySelector('${b} [data-attente]')`)), { g, c });
      /* Tout effacer : la, elle est vraiment vide. */
      await t.lis(`document.querySelector('${pc ? ".as-panneau" : ".as-sheet-root[data-open]"} [data-efface]')?.click()`);
      await dors(1500);
      v(`${q} : vraiment vide, elle le dit`, await t.lis(`!document.querySelector('${b} [data-attente]')&&/à jour|caught up|up to date/i.test(document.querySelector('${b}').textContent)`), await t.lis(`document.querySelector('${b}').textContent.slice(0,80)`));
      await t.lis("document.querySelector('[data-notice] button,[data-annule]')?.click()");
    });
    const moitie = process.env.DEPART;
    if (moitie !== "1") {
      await Promise.all([un(true), un(false), alerte()]);
      await Promise.all([reglagesPC(), reglagesTel()]);
    }
    if (moitie !== "0") {
      await compteMuet(true)();
      await compteMuet(false)();
    }
  },

  /* Ce qui est calcule ou essaye ici part aux appareils : la colonne `pousse_le` le dit. */
  async alertes() {
    const ajoute = (id, actif = 1) => db.execute({ sql: "INSERT OR REPLACE INTO appareils (id,user_id,adresse,p256dh,auth,origine,nom,sorte,langue,actif,cree_le,vu_le) VALUES (?,'boite-10','https://localhost:1/x','p','a','http://localhost','x','pc','fr',?,?,?)", args: [id, actif, Date.now(), Date.now()] });
    const pousse = async (cle) => (await db.execute({ sql: "SELECT pousse_le FROM boite WHERE user_id='boite-10' AND cle=?", args: [cle] })).rows[0]?.pousse_le ?? null;
    const l = (cle) => ({ cle, lu: null, retire: null, n: { genre: "episode", creeLe: Date.now(), ep: 1, oeuvre: { id: 1, titre: { romaji: "A" } } } });
    const suivi = { action: "suivi", pref: "romaji", reglages: { newEpisode: true, recentDays: 30 }, liste: { 1: [0, 5, 0] } };
    await db.execute("DELETE FROM suivi WHERE user_id LIKE 'boite-%'");
    v("sans appareil : aucun resume garde", (await poste(10, suivi)).d?.garde === false && !(await db.execute("SELECT 1 FROM suivi WHERE user_id='boite-10'")).rows.length);
    await ajoute("a".repeat(32));
    await poste(10, { lignes: [l("episode:1:1")] });
    await dors(500);
    v("premiere cloche : rien ne part", (await pousse("episode:1:1")) === null);
    v("un appareil : le resume est garde", (await poste(10, suivi)).d?.garde === true);
    const base = JSON.stringify((await db.execute("SELECT * FROM suivi WHERE user_id='boite-10'")).rows);
    v("ni nom ni adresse dans le resume", !/Boite10|@/.test(base), base);
    await poste(10, { lignes: [l("episode:1:2")] });
    await dors(900);
    v("une sortie rangee ensuite part", (await pousse("episode:1:2")) > 0);
    v("resume illisible : refuse", (await poste(10, { action: "suivi", liste: [] })).s === 400);
    const e = await poste(10, { action: "essais", famille: "episode", combien: 1, sauf: [], depuis: 0 });
    await dors(900);
    v("un essai part", (await pousse(e.d.boite.lignes.find((x) => x.cle.startsWith("test:")).cle)) > 0);
    /* La page depose le resume d'elle-meme. */
    const t = await ouvre(10, { pc: true });
    try {
      await db.execute("DELETE FROM suivi WHERE user_id='boite-10'");
      await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.getItem('aniscroll:localList')||localStorage.setItem('aniscroll:localList',JSON.stringify({21:{mediaId:21,status:'CURRENT',progress:1100,title:{romaji:'ONE PIECE'},updatedAt:Date.now()}}))" });
      await t.va(`${BASE}/en`);
      let r;
      for (let i = 0; i < 40 && !r; i++) { await dors(500); r = (await db.execute("SELECT donnees FROM suivi WHERE user_id='boite-10'")).rows[0]; }
      v("la page depose la liste", !!r && JSON.parse(r.donnees).liste["21"]?.join() === "0,1100,0", r?.donnees);
    } finally { await t.ferme(); }
    await db.execute("DELETE FROM appareils WHERE user_id='boite-10'");
  },

  /* Essais, animation d'arrivee, pastille ; reglages dans le panneau ; molette ; rappel. */
  async essais() {
    const non = "JSON.parse(localStorage.getItem('aniscroll:ici:boite')||'{}').lignes?.filter(l=>!l.n.luLe&&!l.retire).length";
    const pastille = (t) => t.lis("document.querySelector('.as-bell-n')?.innerText||''");
    const echap = (t) => t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    const pc = async () => {
      const t = await ouvre(5, { pc: true, taille: { w: 1600, h: 900, pc: true } });
      const u0 = `${BASE}/en`;
      try {
        await t.va(u0);
        await t.pret();
        await dors(1200);
        await t.cloche(); // lit la bienvenue
        await dors(500);
        /* Notifications -> reglages : le meme panneau, un seul. */
        await t.lis("document.querySelector('a[data-reglages-pc]').click()");
        const la = await t.attends("document.querySelector('.as-panneau[data-ouvert] [data-reglages]')", 12000);
        await dors(1200);
        v("reglages : dans le panneau, la page ne change pas", la && !(await t.lis("location.pathname.includes('settings')")) && (await t.lis("document.querySelectorAll('.as-panneau').length")) === 1);
        if (photos) await t.photo(join(photos, "reglages-panneau.png"));
        const secs = await t.lis("[...document.querySelectorAll('.as-panneau [data-sec]')].map(x=>x.dataset.sec)");
        const mauvaises = [];
        for (const s of secs) {
          await t.lis(`document.querySelector('.as-panneau [data-sec="${s}"]').click()`);
          await dors(900);
          await t.lis("new Promise(ok=>{const p=document.querySelector('.as-panneau [data-reglages]');let y=-1,k=0;(function f(){if(p.scrollTop===y||++k>12)return ok();y=p.scrollTop;setTimeout(f,250)})()})"); // le defilement finit
          const o = await t.lis(`(()=>{const p=document.querySelector('.as-panneau [data-reglages]'),e=document.getElementById(${JSON.stringify(s)});return {y:Math.round((e?.getBoundingClientRect().top??9999)-p.getBoundingClientRect().top),fin:p.scrollTop+p.clientHeight>=p.scrollHeight-2,large:p.scrollWidth-p.clientWidth}})()`);
          if ((Math.abs(o.y) > 160 && !o.fin) || o.large > 0) mauvaises.push([s, o]);
          if (photos) await t.photo(join(photos, `reglages-${s}.png`));
        }
        v(`reglages : les ${secs.length} sections s'atteignent, rien ne depasse`, secs.length > 4 && !mauvaises.length, mauvaises);
        await t.lis("document.querySelector('[data-cloche-pc]').click()");
        await dors(900);
        v("retour aux notifications", !(await t.lis("document.querySelector('.as-panneau [data-reglages]')?.getClientRects().length")));
        /* Peu de notifications : la molette ne traverse pas. */
        await t.lis("scrollTo(0,0)");
        const roue = async (x, y, d) => { for (let i = 0; i < 6; i++) { await t.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: d, pointerType: "mouse" }); await dors(40); } await dors(500); };
        const sansBarre = await t.lis("(p=>p.scrollHeight<=p.clientHeight)(document.querySelector('.as-panneau [data-defile]'))");
        await roue(1400, 600, 200);
        await roue(1400, 30, 200);
        const y1 = await t.lis("scrollY");
        await roue(500, 600, 200);
        const y2 = await t.lis("scrollY");
        v("molette sur le panneau sans barre : la page ne bouge pas ; a cote, si", sansBarre && y1 === 0 && y2 > 300, [sansBarre, y1, y2]);
        /* Trois essais */
        await t.lis("document.querySelector('a[data-reglages-pc]').click()");
        await t.attends("document.querySelector('.as-panneau [data-essai=trois]')", 8000);
        const barre = await t.lis("getComputedStyle(document.querySelector('.as-panneau [data-barre-liste]')).opacity");
        v("barre du panneau : invisible au repos", barre === "0", barre);
        await t.lis(SONNE);
        await t.lis("document.querySelector('[data-essai=trois]').click()");
        await t.attends("document.querySelector('.as-bell-n')?.innerText==='3'", 8000);
        await dors(150);
        if (photos) await t.photo(join(photos, "sonne.png"));
        await dors(1200);
        v("trois d'un coup : pastille 3, la cloche sonne, aucune pop-up", (await t.lis("window.__s.includes('svg')&&window.__s.includes('span')")) && !(await t.lis("!!document.querySelector('[data-arrivee]')")), await t.lis("window.__s"));
        await t.lis("document.querySelector('[data-essai=un]').click()");
        await dors(2500);
        v("une de plus : 4", (await pastille(t)) === "4", await pastille(t));
        /* La vraie alerte : la reponse suffit, meme si le systeme ne dit rien a la page. */
        for (let k = 0; k < 3; k++) await t.lis("fetch('/api/v2/account/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'essai',sauf:[]})}).then(r=>r.json()).then(d=>(window.__r=[...(window.__r||[]),d.notif?.cle]))");
        const cles = await t.lis("window.__r");
        const rangees = (await boite(5)).lignes.filter((l) => cles.includes(l.cle)).length;
        v("vraie alerte : rendue a la page et rangee, une cle a chaque fois", new Set(cles).size === 3 && rangees === 3, [cles, rangees]);
        await db.execute("DELETE FROM boite WHERE user_id='boite-5' AND cle IN (" + cles.map((c) => `'${c}'`).join() + ")");
        /* Message du service worker a une page endormie : elle le lit au reveil. */
        await t.lis("caches.open('aniscroll-appui').then(c=>c.put('/__recues',new Response(JSON.stringify([{cle:'test:dort',genre:'episode',creeLe:Date.now(),luLe:null,test:true,ep:2,oeuvre:{id:7,titre:{romaji:'Dort'},affiche:null}}])))).then(()=>window.dispatchEvent(new Event('focus')))");
        await dors(900);
        v("arrivee pendant que la page dormait : 5", (await pastille(t)) === "5", await pastille(t));
        await t.lis("(()=>{const k='aniscroll:ici:boite',e=JSON.parse(localStorage.getItem(k));e.lignes=e.lignes.filter(l=>l.n.cle!=='test:dort');localStorage.setItem(k,JSON.stringify(e))})()");
        await dors(2500); // rangees dans le compte
        await t.va(u0);
        await dors(2500);
        v("apres rechargement : 4", (await pastille(t)) === "4", await pastille(t));
        const t2 = await ouvre(5);
        try {
          await t2.va(u0);
          await t2.pret();
          await dors(1500);
          v("second appareil : 4 non lues", (await t2.lis(non)) === 4 || (await t2.lis(non)) === 5, await t2.lis(non)); // + sa bienvenue
          if (photos) await t2.photo(join(photos, "tel-pastille.png"));
          await t2.cloche();
          await dors(1200);
          v("ouvrir remet a zero", (await t2.lis(non)) === 0, await t2.lis(non));
          await dors(2500);
        } finally { await t2.ferme(); }
        await t.va(u0);
        await dors(3500);
        v("et a zero sur le PC aussi", (await pastille(t)) === "", await pastille(t));
        /* Quarante notifications : le premier ecran */
        await t.lis("document.querySelector('a[data-reglages-pc]').click()");
        await t.attends("document.querySelector('.as-panneau [data-essai=remplir]')", 8000);
        await t.lis("document.querySelector('[data-essai=remplir]').click()");
        await dors(3000);
        await t.va(u0);
        await dors(4000);
        const ms = await t.lis("new Promise(ok=>{const t0=performance.now();document.querySelector('[data-cloche-pc]').click();(function f(){const p=document.querySelector('.as-panneau').getBoundingClientRect(),l=[...document.querySelectorAll('.as-panneau[data-ouvert] [data-liste] img')].filter(i=>{const r=i.getBoundingClientRect();return r.top<innerHeight&&r.bottom>p.top&&r.height>30});const d=performance.now()-t0;if((l.length>4&&l.every(i=>i.complete&&i.naturalWidth))||d>15000)ok([Math.round(d),l.length,l.filter(i=>!i.complete||!i.naturalWidth).length]);else requestAnimationFrame(f)})()})");
        v("images du premier ecran en moins d'1 s", ms[0] < 1000, ms);
        console.log("  images : ms, nombre, manquantes", ms);
        await dors(800);
        if (photos) await t.photo(join(photos, "cloche-pleine.png"));
        await echap(t);
        v("essais pc : aucune exception", !t.erreurs.filter((x) => !/AbortError|error #(418|425|423)/.test(x)).length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    const tel = async () => {
      const t = await ouvre(null);
      try {
        await t.va(`${BASE}/en/settings#notifications`);
        await t.attends("document.querySelector('[data-essai=un]')", 12000);
        await dors(1500);
        await t.clic("document.querySelector('[data-essai=un]')");
        const vu = await t.attends("document.querySelector('[data-pastille]')", 8000);
        v("les genres se voient", (await t.lis("getComputedStyle(document.querySelector('[data-famille=ami]')).opacity")) === "1");
        v("tel, sans compte ni alerte : l'essai arrive, pastille", vu && (await t.lis("location.pathname.includes('settings')")), [vu, await t.lis("location.href")]);
        // La pastille peut n'etre encore que celle de l'accueil.
        await t.attends("JSON.parse(localStorage.getItem('aniscroll:ici:boite')||'{}').lignes?.some(l=>l.n.test)", 8000);
        await dors(400);
        const avant = +(await t.lis("document.querySelector('[data-pastille]').innerText"));
        await t.lis(SONNE);
        await t.clic("document.querySelector('[data-essai=un]')");
        await dors(1500);
        v("tel : une de plus, la pastille rebondit", +(await t.lis("document.querySelector('[data-pastille]').innerText")) === avant + 1 && (await t.lis("window.__s.includes('span')")), [avant, await t.lis("window.__s")]);
        if (photos) await t.photo(join(photos, "tel-pastille-2.png"));
        v("essais tel : aucune exception", !t.erreurs.length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    await Promise.all([pc(), tel()]);
  },

  /* « Ajouter un rappel », site ouvert : dit a l'heure, une fois, meme « Nouveaux episodes » coupe.
     L'heure vient d'AniList : la reponse est simulee (episode 28 de Frieren dans 22 s). */
  async rappel() {
    const t = await ouvre(8, { pc: true });
    try {
      const T = Math.floor(Date.now() / 1000) + 22;
      await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{const f=window.fetch;window.fetch=async(u,o)=>{const b=String(o?.body||"");if(!/graphql/.test(String(u?.url||u))||!/airingSchedules\\(mediaId:154587/.test(b))return f(u,o);window.__lu=(window.__lu||0)+1;return new Response(JSON.stringify({data:{r0:{airingSchedules:[{airingAt:${T}}]}}}),{headers:{"content-type":"application/json"}})};
        if(!localStorage.getItem('pose')){localStorage.setItem('pose','1');localStorage.setItem('aniscroll:notifPrefs',JSON.stringify({newEpisode:false}));localStorage.setItem('aniscroll:episodeAlerts',JSON.stringify({154587:{mediaId:154587,title:{romaji:'Sousou no Frieren'},coverImage:null,fromEpisode:28,airingAt:${T * 1000},addedAt:Date.now()}}))}})()` });
      await t.va(`${BASE}/en`);
      await t.tranche();
      const ligne = async () => (await db.execute("SELECT ep, sort_le FROM rappels WHERE user_id='boite-8'")).rows.map((r) => `${r.ep}:${r.sort_le}`).join();
      await dors(9000);
      v("rappel : range dans la base, pour le site ferme", (await ligne()) === `28:${T * 1000}`, [await ligne(), await t.lis("window.__lu")]);
      v("rappel : rien avant l'heure", (await t.lis(RAP)) === 0);
      v("rappel : a l'heure, il arrive tout seul", await t.attends(`${RAP}===1&&!!document.querySelector('.as-bell-n')`, 45000));
      await dors(3000);
      v("rappel : eteint, une seule ligne", (await t.lis("Object.keys(JSON.parse(localStorage.getItem('aniscroll:episodeAlerts')||'{}')).length")) === 0 && (await t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.filter(l=>l.n.cle==='episode:154587:28').length")) === 1);
      /* La tache passe ensuite : deja dans la cloche. */
      await t.va(`${BASE}/en`);
      await dors(5000);
      v("rappel : rien de plus au rechargement", (await t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.filter(l=>/154587/.test(l.n.cle)&&!l.retire).length")) === 1);
      v("rappel : aucune exception", !t.erreurs.length, t.erreurs.slice(0, 2));
    } finally { await t.ferme(); }
  },

  async badges() {
    /* Un compte qui possede deja ses badges ; l'appareil, vide par la deconnexion. */
    const at = Date.now() - 40 * 86400000;
    const pose = (n, got) => u.execute({ sql: "INSERT OR REPLACE INTO user_data (user_id, kind, payload, rev, updated_at) VALUES (?, 'badges', ?, 3, ?)", args: [`boite-${n}`, JSON.stringify({ "aniscroll:badges": JSON.stringify({ got, backfilled: true, regraded: 99 }), "aniscroll:badgeFacts": JSON.stringify({ flags: got["anilist-linked"] ? { anilistLinked: at, avatar: at } : {} }) }), Date.now()] });
    const annonces = "window.__annonces||[]";
    const joue = async (n, quoi, got, attendu) => {
      await pose(n, got);
      const t = await ouvre(await jeton(n, { anilistId: 4242, aniId: 4242, picture: `${BASE}/icon-192.png`, image: { large: `${BASE}/icon-192.png` } }), { pc: true });
      try {
        await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__annonces=[];new MutationObserver(()=>{for(const e of document.querySelectorAll('.as-ach-card'))if(!e.__vu){e.__vu=1;window.__annonces.push(e.innerText.slice(0,60))}}).observe(document,{childList:true,subtree:true})" });
        await t.va(`${BASE}/en`);
        await dors(12000);
        const s = await t.lis("fetch('/api/auth/session').then(r=>r.json()).then(s=>JSON.stringify({a:!!s.user?.anilistId,i:!!s.user?.image}))");
        const file = await t.lis(annonces);
        v(quoi, attendu(file, await t.lis("localStorage.getItem('aniscroll:badges')")), { s, file });
      } finally { await t.ferme(); }
    };
    await Promise.all([
      joue(5, "badges deja a lui : aucune annonce", { "anilist-linked": at, avatar: at, beta: at }, (f) => f.length === 0),
      joue(7, "premiere liaison AniList : le badge est gagne et annonce", {}, (f, b) => f.length > 0 && b.includes("anilist-linked")),
    ]);
  },
};
await Promise.all(Object.entries(parties).filter(([k]) => !process.env.SEUL || process.env.SEUL.split(",").includes(k)).map(async ([k, f]) => { try { await f(); } catch (e) { v(`${k} : mene au bout`, false, String(e.stack).slice(0, 400)); } }));
console.log(ko ? `${ko} echec(s)` : "tout passe");
process.exit(ko ? 1 : 0);
