/**
 * Banc de la cloche (docs/NOTIFICATIONS.md) contre un serveur LOCAL et ses bases `file:` :
 *   BASE=http://localhost:3124 node tools/browser-check/boite.mjs [dossier des photos]
 * Meme env que notifs.mjs. `SEUL=appuis|gestes|accueil|badges|droits` : une partie.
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

const moi = (n, plus = {}) => ({ uid: `boite-${n}`, tag: `88800${n}`, username: `Boite${n}`, name: `Boite${n}`, role: "user", sv: 0, ...plus });
const jeton = (n, plus) => jwt.encode({ token: moi(n, plus), secret: NEXTAUTH_SECRET });
const N = [1, 2, 3, 4, 5, 6, 7];
const J = Object.fromEntries(await Promise.all(N.map(async (n) => [n, await jeton(n)])));
const entete = (n) => ({ ...(n ? { cookie: `next-auth.session-token=${J[n]}` } : {}), "content-type": "application/json", connection: "close" });
const poste = async (n, corps) => { const r = await fetch(`${BASE}/api/v2/account/notifications`, { method: "POST", headers: entete(n), body: JSON.stringify(corps) }); return { s: r.status, d: await r.json().catch(() => null) }; };
const boite = async (n, depuis = 0) => (await (await fetch(`${BASE}/api/v2/account/sync?boite=${depuis}`, { headers: entete(n) })).json()).boite;

await fetch(`${BASE}/api/v2/account/push`, { headers: entete(1) }); // cree les tables
await boite(1);
const u = createClient({ url: TURSO_USERS_URL });
const db = createClient({ url: TURSO_NOTIFS_URL });
for (const n of N) await u.execute({ sql: "INSERT OR IGNORE INTO users (id, tag, username, username_lower, created_at, last_seen_at) VALUES (?,?,?,?,?,?)", args: [`boite-${n}`, `88800${n}`, `Boite${n}`, `boite${n}`, Date.now(), Date.now()] });
await db.batch(["DELETE FROM boite WHERE user_id LIKE 'boite-%'", "DELETE FROM appareils"], "write");
await u.batch(["DELETE FROM auth_throttle WHERE key LIKE 'friend-%boite-%'", "DELETE FROM friend_blocks WHERE user_id LIKE 'boite-%'", "DELETE FROM friends WHERE user_id LIKE 'boite-%'", "DELETE FROM user_data WHERE user_id LIKE 'boite-%'"], "write");
/* La vraie commande de remplissage, un compte inscrit a la fois. */
for (const n of [1, 2, 3]) {
  await db.execute({ sql: "INSERT INTO appareils (id,user_id,adresse,p256dh,auth,origine,nom,sorte,langue,cree_le,vu_le) VALUES ('x',?,'','','','','x','pc','fr',0,0)", args: [`boite-${n}`] });
  execFileSync("npx", ["--yes", "tsx", "tools/notifs/remplis.ts", "cloche"], { env: process.env, stdio: ["ignore", "ignore", "inherit"] });
  await db.execute("DELETE FROM appareils");
}

const ouvre = async (n, { pc = false, fr = true, vierge = false, taille } = {}) => {
  const t = await telephone(taille ?? (pc ? { w: 1280, h: 900, pc } : { w: 390, h: 844 }));
  if (n) await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: typeof n === "string" ? n : J[n], url: BASE, httpOnly: true });
  await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try{${fr ? "localStorage.setItem('aniscroll:lang','fr');" : ""}${vierge ? "" : `localStorage.setItem('aniscroll:ici:proposee',JSON.stringify(['boite-1','boite-2','boite-3','boite-4','boite-5','boite-6','boite-7']));`}}catch{}` });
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
    if (pc) await t.lis("document.querySelector('button.nav-chrome[aria-label=Notifications]').click()");
    else {
      await t.touche("([...document.querySelectorAll('nav a, nav button')].filter(x=>x.getBoundingClientRect().top>400&&/Profil/.test(x.innerText||x.ariaLabel)).pop())");
      const b = "[...document.querySelectorAll('[role=dialog] button')].find(x=>/Notifications/.test(x.innerText))";
      await t.attends(b, 8000);
      await dors(700);
      await t.touche(`(${b})`);
    }
    await t.attends("document.querySelector('[data-cloche]')", 8000);
    await dors(900);
  };
  t.clic = (e) => (pc ? t.lis(`${e}.click()`) : t.lis(`${e}.scrollIntoView({block:'center'})`).then(() => dors(250)).then(() => t.touche(`(${e})`)));
  t.pret = () => t.attends("JSON.parse(localStorage.getItem('aniscroll:ici:boite')||'{}').jusque>0", 20000);
  return t;
};
const FICHE = "document.querySelector('.as-fiche-sheet,[data-fiche-page]')";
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
    v("demande d'ami : dans la cloche de l'autre, avec son nom", b.lignes[0]?.n?.ami?.nom === "Boite6" && b.lignes[0].n.lien === "/en/profile/me#friends", b);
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
        const cas = [["suite-annoncee", "fiche"], ["episode", "lecture"], ["suite-debut", "lecture"], ["avoir-debut", "lecture"], ["saison-complete", "lecture"]];
        {
          for (const [genre, arrivee] of depart === "/en" ? cas : cas.slice(0, 2)) {
            await t.va(BASE + depart);
            await t.pret();
            await dors(1200);
            const lecteurs = "[...document.querySelectorAll('[role=dialog] button')].find(x=>/Valider mes/.test(x.innerText))";
            if (depart.includes("watch") && genre === cas[0][0]) await t.attends(`!!${lecteurs}`, 12000);
            if (await t.lis(`!!${lecteurs}`)) { await t.lis(`${lecteurs}.click()`); await dors(1200); } // premiere lecture
            await t.cloche();
            const e = `[...document.querySelectorAll('[data-cloche] a [data-carte=${genre}]')][0]`;
            if (!(await t.lis(`!!${e}`))) { v(`${q} ${depart} ${genre} : carte presente`, false); continue; }
            const but = await t.lis(`${e}.closest('a').getAttribute('href')`);
            await t.clic(e);
            const chemin = but.split("?")[0].replace(/^\/en/, "").match(/^.*?\/\d+/)[0]; // la page recrit la suite
            const la = `location.pathname.includes(${JSON.stringify(chemin)})`;
            const ok = await t.attends(arrivee === "fiche" ? `${la} && ${FICHE}` : la, 12000);
            await dors(2500); // et y reste, cloche partie
            if (t.erreurs.length > vues) { vues = t.erreurs.length; console.log(`  erreur de page : ${q} ${depart} ${genre} ${but}`); }
            const reste = await t.lis(`${la} && !(document.querySelector('[data-cloche]')?.closest('.as-sheet,.as-menu')?.getBoundingClientRect().top < innerHeight - 5)`);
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
    const departs = ["/en", "/en/anime/21", "/en/anime/watch/21/x?num=1"];
    await Promise.all([true, false].map(async (pc) => { for (const d of departs) await un(pc, d); }));
  },

  async gestes() {
    /* Compte dans la boite : la cloche s'arrete a 12 piles, une autre prend la place. */
    const nb = "JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.filter(l=>!l.retire&&l.n.genre!=='bienvenue').length";
    const vues = "document.querySelectorAll('[data-cloche] [data-ligne]').length";
    const L = "[data-cloche] [data-ligne]:not([data-ligne^=bienvenue])";
    const enBase = async (n, w) => Number((await db.execute(`SELECT count(*) c FROM boite WHERE user_id='boite-${n}' AND ${w}`)).rows[0].c);
    const tel = async () => {
      const t = await ouvre(2);
      try {
        await t.va(`${BASE}/en`);
        v("tel : la boite du compte arrive", await t.pret());
        await dors(1000);
        await t.cloche();
        if (photos) await t.photo(join(photos, "tel-cloche.png"));
        v("tel : lu en ouvrant", await t.attends("!JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.some(l=>!l.n.luLe&&!l.retire)", 3000));
        const avant = await t.lis(nb);
        const p = await t.ou(L);
        await t.glisse(330, p.y, 60, p.y + 4, 180);
        await dors(900);
        v("tel : glisser enleve", (await t.lis(nb)) === avant - 1 && (await t.lis("!!document.querySelector('[data-annule]')")), [avant, await t.lis(nb)]);
        if (photos) await t.photo(join(photos, "tel-enlevee.png"));
        await t.touche("[data-annule]");
        await dors(700);
        v("tel : annuler la remet", (await t.lis(nb)) === avant);
        const p2 = await t.ou(L);
        await t.glisse(300, p2.y, 250, p2.y, 200, 150);
        await dors(600);
        v("tel : petit geste : elle revient", (await t.lis(nb)) === avant && (await t.lis("!!document.querySelector('[data-cloche]')")));
        const plie = await t.lis(vues);
        await t.clic("document.querySelector('[data-pile] button')");
        await dors(600);
        v("tel : une pile s'ouvre", (await t.lis(vues)) > plie, [plie, await t.lis(vues)]);
        if (photos) await t.photo(join(photos, "tel-pile.png"));
        await t.lis(`document.querySelector('${L}').scrollIntoView({block:'center'})`);
        await dors(300);
        const p3 = await t.ou(L);
        await t.glisse(330, p3.y, 60, p3.y, 180);
        await dors(2500);
        v("tel : enlevee dans la base", (await enBase(2, "retire_le > (strftime('%s','now')-60)*1000")) === 1);
        await t.clic("document.querySelector('[data-tout]')");
        v("tel : « Tout voir » ouvre la page", await t.attends("document.querySelector('[data-notifications=recues] [data-ligne]')", 12000));
        await dors(1500);
        if (photos) await t.photo(join(photos, "tel-page.png"));
        v("tel : rien ne depasse", (await t.lis("document.documentElement.scrollWidth")) <= 390);
        await t.clic("[...document.querySelectorAll('[role=tab]')].find(x=>/Historique/.test(x.innerText))");
        v("tel : l'historique liste les enlevees", await t.attends("document.querySelectorAll('[data-historique] [data-ligne]').length>=10", 4000), await t.lis("document.querySelectorAll('[data-historique] [data-ligne]').length"));
        await dors(800);
        if (photos) await t.photo(join(photos, "tel-historique.png"));
        const h = await t.lis("document.querySelectorAll('[data-historique] [data-ligne]').length");
        await t.clic("[...document.querySelectorAll('[data-historique] button')][0]");
        await dors(500);
        v("tel : « Remettre » la rend", (await t.lis("document.querySelectorAll('[data-historique] [data-ligne]').length")) === h - 1);
        await dors(1800);
        /* Un second appareil du meme compte */
        const t2 = await ouvre(2, { pc: true });
        try {
          await t2.va(`${BASE}/en`);
          await t2.pret();
          await dors(1500);
          const p1 = await t2.lis("document.querySelector('.as-bell-n')?.innerText");
          v("autre appareil : deja lu, seulement le « 1 » de l'accueil", p1 === "1", p1);
          await t2.va(`${BASE}/en/notifications`);
          await t2.attends("document.querySelector('[data-tests]')", 8000);
          await t2.lis("document.querySelector('[data-tests]').click()");
          await dors(1500);
          v("effacer les tests : page vide", !(await t2.lis("!!document.querySelector('[data-ligne]:not([data-ligne^=bienvenue])')")));
        } finally { await t2.ferme(); }
        await t.va(`${BASE}/en/notifications`);
        await dors(4000);
        v("effaces aussi sur le telephone", !(await t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.some(l=>l.n.test)")));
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
        v("pc : croix au survol", (await t.lis("getComputedStyle(document.querySelector('"+L+" [data-enleve]')).opacity")) === "1");
        await t.lis(`document.querySelector('${L} [data-enleve]').click()`);
        await dors(500);
        v("pc : la croix enleve, la cloche reste ouverte", (await t.lis(nb)) === avant - 1 && (await t.lis("!!document.querySelector('[data-cloche]')")));
        await t.lis("document.querySelector('[data-efface]').click()");
        await dors(2500);
        v("pc : tout effacer", (await t.lis("JSON.parse(localStorage.getItem('aniscroll:ici:boite')).lignes.every(l=>l.retire||l.n.genre==='bienvenue')")) && (await enBase(3, "retire_le IS NULL")) === 0, await enBase(3, "retire_le IS NULL"));
        await t.va(`${BASE}/en/notifications`);
        await dors(1500);
        await t.lis("[...document.querySelectorAll('[role=tab]')][1].click()");
        await dors(1200);
        if (photos) await t.photo(join(photos, "pc-historique.png"));
        await t.va(`${BASE}/en/settings#notifications`);
        await t.attends("document.querySelector('[data-recent]')", 8000);
        await t.lis("document.querySelector('#notifications').scrollIntoView()");
        await dors(1500);
        const etats = await t.lis("[...document.querySelectorAll('#notifications [role=switch]')].slice(-8).map(x=>x.ariaChecked).join()");
        v("reglages d'office", etats === "true,true,true,true,true,false,false,false", etats);
        if (photos) await t.photo(join(photos, "pc-reglages.png"));
        v("pc : aucune exception", !t.erreurs.length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    await Promise.all([tel(), pc()]);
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
        await t.clic("document.querySelector('[data-accueil]')");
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
        /* AniList vient d'etre lie. */
        await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: await jeton(4, { anilistId: 1, aniId: 1 }), url: BASE, httpOnly: true });
        v(`${q} : aucune exception`, !t.erreurs.length, t.erreurs.slice(0, 2));
      } finally { await t.ferme(); }
    };
    const fiche = async () => {
      const t = await ouvre(5, { pc: true, vierge: true });
      try {
        await t.va(`${BASE}/en/anime/21`);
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
        await t.attends("[...document.querySelectorAll('[role=alertdialog]')].some(x=>x.getClientRects().length)", 10000);
        await dors(2500);
        if (photos) await t.photo(join(photos, "pc-conflit.png"));
        await t.tranche();
        v("compte deja passe par un iPhone : la fenetre s'ouvre sur le PC", await t.attends(pop, 15000));
        await dors(6500);
        v("la memoire de l'iPhone n'est pas recopiee, les vrais reglages si", await t.lis("!localStorage.getItem('aniscroll:push')&&!localStorage.getItem('aniscroll:pushProposee')&&localStorage.getItem('aniscroll:titlePref')==='romaji'"));
        const p = JSON.stringify((await u.execute("SELECT payload FROM user_data WHERE user_id='boite-6' AND kind='prefs'")).rows);
        v("rien de l'appareil ne part vers le compte", !p.includes("aniscroll:ici:"));
      } finally { await t.ferme(); }
    };
    await Promise.all([invite(true), invite(false), fiche(), recopie()]);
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
