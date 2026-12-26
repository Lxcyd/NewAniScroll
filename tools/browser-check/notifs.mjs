/**
 * Banc des notifications (docs/NOTIFICATIONS.md) contre un serveur LOCAL et ses bases locales :
 *   BASE=http://localhost:3124 node tools/browser-check/notifs.mjs [dossier des photos]
 * Env du serveur : NEXTAUTH_SECRET, TURSO_USERS_URL et TURSO_NOTIFS_URL en `file:`, cles
 * d'envoi d'essai. Refuse toute autre base : il y cree deux comptes fictifs.
 */
import { createClient } from "@libsql/client";
import { join } from "node:path";
import jwt from "next-auth/jwt";
import { dors, telephone } from "./telephone.mjs";

const BASE = process.env.BASE || "http://localhost:3124";
const { NEXTAUTH_SECRET, TURSO_USERS_URL, TURSO_NOTIFS_URL } = process.env;
if (!/^http:\/\/localhost/.test(BASE) || ![TURSO_USERS_URL, TURSO_NOTIFS_URL].every((u) => u?.startsWith("file:"))) throw new Error("banc local seulement");
const photos = process.argv[2];
/** `SEUL=cloche` ou `SEUL=tel` : une partie, pour les lancer en parallele. Le reste va ensemble. */
const joue = (x) => !process.env.SEUL || process.env.SEUL === x;
let ko = 0;
const v = (quoi, ok, detail = "") => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${quoi}${ok || detail === "" ? "" : "  → " + JSON.stringify(detail)}`); };

const jeton = (n) => jwt.encode({ token: { uid: `banc-${n}`, tag: `99900${n}`, username: `Banc${n}`, name: `Banc${n}`, role: "user", sv: 0 }, secret: NEXTAUTH_SECRET });
const J = [await jeton(1), await jeton(2)];
const api = async (n, corps, plus = {}) => {
  const r = await fetch(`${BASE}/api/v2/account/push`, { method: corps ? "POST" : "GET", headers: { ...(n === null ? {} : { cookie: `next-auth.session-token=${J[n]}` }), ...(corps ? { "content-type": "application/json" } : {}), ...plus }, body: corps && JSON.stringify(corps) });
  return { s: r.status, d: await r.json().catch(() => null) };
};
// La premiere demande cree les tables des comptes.
await api(0);
const u = createClient({ url: TURSO_USERS_URL });
for (const n of [1, 2]) await u.execute({ sql: "INSERT OR IGNORE INTO users (id, tag, username, username_lower, created_at, last_seen_at) VALUES (?,?,?,?,?,?)", args: [`banc-${n}`, `99900${n}`, `Banc${n}`, `banc${n}`, Date.now(), Date.now()] });
const db = createClient({ url: TURSO_NOTIFS_URL });
await u.execute("DELETE FROM sessions WHERE user_id LIKE 'banc-%'");

if (joue("base")) {
/* ── Le serveur ── */
const sub = (x) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/banc-${x}`, keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } });
v("sans compte : refuse", (await api(null)).s === 401);
v("compte : liste", (await api(0)).s === 200, await api(0));
await db.execute("DELETE FROM appareils WHERE user_id LIKE 'banc-%'");
for (const [nom, e] of Object.entries({ interne: "http://169.254.169.254/x", autre: "https://evil.example/push", suffixe: "https://fcm.googleapis.com.evil.example/x", port: "https://fcm.googleapis.com:8443/x", identifiant: "https://a@fcm.googleapis.com/x" }))
  v(`adresse ${nom} : refusee`, (await api(0, { action: "abonne", sub: { ...sub("x"), endpoint: e } })).s === 400);
v("formulaire d'un autre site : refuse", (await api(0, { action: "essai" }, { "content-type": "text/plain" })).s === 415);
const a = await api(0, { action: "abonne", sub: sub("a"), nom: "Mon <b>PC</b>", sorte: "pc", langue: "fr" });
v("abonne", a.s === 200 && a.d.appareils.length === 1 && a.d.appareils[0].nom === "Mon bPC/b", a);
v("l'adresse d'envoi ne sort pas", !JSON.stringify(a.d).includes("fcm.googleapis"));
await api(0, { action: "abonne", sub: sub("a"), nom: "PC" });
v("deux fois : un seul appareil", (await api(0)).d.appareils.length === 1);
v("un autre compte ne le voit pas", (await api(1)).d.appareils.length === 0);
await api(1, { action: "retire", id: a.d.id });
await api(1, { action: "coupe", id: a.d.id });
const la = (await api(0)).d.appareils;
v("un autre compte ne peut ni le retirer ni le couper", la.length === 1 && la[0].actif);
await api(0, { action: "coupe", id: a.d.id });
await api(0, { action: "abonne", auto: true, sub: sub("a"), nom: "PC" });
v("coupe a la main : le reste apres une ouverture", (await api(0)).d.appareils[0].actif === false);
await api(0, { action: "retire", id: a.d.id });
v("retire : disparait", (await api(0)).d.appareils.length === 0);
v("retire : son adresse est effacee", (await db.execute("SELECT adresse FROM appareils WHERE user_id='banc-1'")).rows.every((r) => r.adresse === ""));
v("retire : l'appareil l'apprend a son ouverture", (await api(0, { action: "abonne", auto: true, sub: sub("a") })).d.retire === true);
const b1 = await api(0, { action: "abonne", sub: sub("b") });
await api(0, { action: "abonne", sub: sub("c"), ancien: b1.d.id });
v("nouvelle adresse : l'ancienne s'en va", (await api(0)).d.appareils.length === 1);
await api(1, { action: "abonne", sub: sub("c") });
v("changement de compte : l'appareil suit", (await api(0)).d.appareils.length === 0 && (await api(1)).d.appareils.length === 1);
await db.execute("DELETE FROM appareils WHERE user_id LIKE 'banc-%'");

/* ── Le navigateur, sur PC ── */
const t = await telephone({ w: 1280, h: 900, pc: true });
try {
  await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: J[0], url: BASE, httpOnly: true });
  await t.cdp("Browser.grantPermissions", { origin: BASE, permissions: ["notifications"] });
  /* Premiere ouverture des notifications : la fenetre se propose, une fois. */
  await t.va(`${BASE}/en/settings`);
  await t.attends("!!document.querySelector('[data-cloche-pc]')", 15000);
  await dors(2500);
  await t.lis("document.querySelector('[data-cloche-pc]').click()");
  v("premiere ouverture des notifications : la fenetre s'ouvre", await t.attends("!!document.querySelector('[data-proposition]')", 20000));
  await dors(700);
  if (photos) await t.photo(join(photos, "pc-proposition.png"));
  await t.lis("[...document.querySelectorAll('[data-proposition] button')][1].click()");
  await t.va(`${BASE}/en/settings#notifications`);
  await dors(5000);
  v("« Plus tard » : elle ne revient pas", !(await t.lis("!!document.querySelector('[data-proposition]')")));
  await t.attends("!!document.querySelector('[data-push]')", 15000);
  v("panneau : eteint, pret a allumer", (await t.lis("document.querySelector('[data-push]').dataset.push")) === "eteint", await t.lis("document.querySelector('[data-push]').innerText"));
  if (photos) await t.photo(join(photos, "pc-eteint.png"));
  await t.lis("[...document.querySelectorAll('[data-push] button')].find(b=>/Activer|Turn on/.test(b.innerText)).click()");
  await t.attends("document.querySelector('[data-push]').dataset.push==='allume' || !!document.querySelector('.ip-toast-card')", 45000); // Google met parfois 30 s a inscrire un Chrome tout neuf
  const allume = (await t.lis("document.querySelector('[data-push]').dataset.push")) === "allume";
  v("vrai abonnement chez Google", allume, await t.lis("document.querySelector('.ip-toast-card')?.innerText"));
  const montrees = "navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(l=>JSON.stringify(l.map(n=>({t:n.title,b:n.body,i:n.image,g:n.badge,l:n.data?.lien}))))";
  if (allume) {
    await t.lis("fetch('/api/v2/account/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'essai'})}).then(r=>r.status)");
    let l = [];
    for (let i = 0; i < 50 && !l.length; i++) { await dors(700); l = JSON.parse((await t.lis(montrees)) || "[]"); }
    v("essai reel : l'alerte du systeme est affichee", l.length === 1 && l[0].t && l[0].b && /^https?:/.test(l[0].i ?? "") && /badge/.test(l[0].g), l);
    if (photos) await t.photo(join(photos, "pc-allume.png"));
    /* Site ouvert, sous les yeux : la carte du site, pas l'alerte du systeme. */
    const pub = await t.lis("navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(l=>l.forEach(n=>n.close()))");
    void pub;
  }
  const versions = [];
  const pousse = async (data) => {
    await t.cdp("ServiceWorker.enable");
    const reg = await t.lis("navigator.serviceWorker.ready.then(r=>r.active.scriptURL)");
    versions.push(reg);
    for (let id = 0; id < 4; id++) await t.cdp("ServiceWorker.deliverPushMessage", { origin: BASE, registrationId: String(id), data: JSON.stringify(data) });
    await dors(1200);
  };
  const notif = { cle: "banc", genre: "episode", creeLe: Date.now(), ep: 3, langue: "vf", oeuvre: { id: 21, titre: { english: "ONE PIECE" }, affiche: null, banniere: null } };
  await pousse({ titre: "ONE PIECE", corps: "x", lien: "/en/anime/21", tag: "episode:21", notif });
  v("site ouvert : la carte du site", await t.lis("!!document.querySelector('.ip-toast-card [data-carte=episode]')"));
  v("site ouvert : pas d'alerte en double", (await t.lis(montrees)) === "[]", await t.lis(montrees));
  if (photos) await t.photo(join(photos, "pc-alerte.png"));
  await pousse({ titre: "Sans carte", corps: "x", lien: "https://evil.example/vol", tag: "z" });
  const z = JSON.parse(await t.lis(montrees));
  v("adresse d'un autre site : ramenee a l'accueil", z.length === 1 && z[0].l === `${BASE}/en`, z);
  /* Reconnecte : l'appareil est relie a sa NOUVELLE connexion a la page suivante, pas le lendemain. */
  if (allume) {
    const neuf = await jeton(1);
    await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: neuf, url: BASE, httpOnly: true });
    await t.va(`${BASE}/en/settings`);
    await dors(6000);
    const liees = (await u.execute("SELECT id, push_id FROM sessions WHERE user_id = 'banc-1' AND push_id IS NOT NULL ORDER BY created_at")).rows;
    v("nouvelle connexion : reliee aussitot a ses notifications", liees.length === 2 && liees[0].push_id === liees[1].push_id, liees);
    await u.execute({ sql: "UPDATE sessions SET confirmed_at = ? WHERE user_id = 'banc-1'", args: [Date.now()] });
    const r = await fetch(`${BASE}/api/v2/account/sessions`, { method: "POST", headers: { cookie: `next-auth.session-token=${neuf}`, "content-type": "application/json" }, body: '{"action":"autres"}' });
    v("« deconnecter les autres » garde les notifications d'ici", r.status === 200 && (await db.execute("SELECT actif FROM appareils WHERE user_id = 'banc-1' AND actif = 1")).rows.length === 1, r.status);
  }
  /* Deconnexion : l'abonnement meurt. */
  if (allume) {
    await t.cdp("Network.clearBrowserCookies");
    await t.va(`${BASE}/en/settings`);
    await dors(6000);
    v("deconnexion : l'abonnement est coupe", (await t.lis("navigator.serviceWorker.ready.then(r=>r.pushManager.getSubscription()).then(s=>!s)")) === true);
  }
  v("aucune exception", !t.erreurs.length, t.erreurs.slice(0, 3));
} finally { await t.ferme(); }
}

if (joue("cloche")) {
/* ── La cloche, avec une petite liste ── */
const m0 = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/";
const vieux = Date.now() - 90 * 86400000;
const liste = Object.fromEntries([[21, "ONE PIECE", "CURRENT", 1100, "bx21-ELSYx3yMPcKM.jpg"], [154587, "Sousou no Frieren", "COMPLETED", 28, "bx154587-qQTzQnEJJ3oB.jpg"], [101922, "Kimetsu no Yaiba", "PAUSED", 9, "bx101922-WBsBl0ClmgYL.jpg"]]
  .map(([mediaId, romaji, status, progress, c]) => [mediaId, { mediaId, status, progress, score: null, total: null, title: { romaji, english: romaji }, coverImage: m0 + c, updatedAt: Date.now(), activityAt: mediaId === 21 ? Date.now() - 3 * 86400000 : vieux }]));
const POSE = `try{localStorage.setItem('aniscroll:localList',${JSON.stringify(JSON.stringify(liste))});localStorage.setItem('aniscroll:lang','fr')}catch{}`;
for (const pc of [true, false]) {
  const c = await telephone(pc ? { w: 1280, h: 900, pc } : { w: 390, h: 844 });
  const q = pc ? "pc" : "tel";
  try {
    await c.cdp("Page.addScriptToEvaluateOnNewDocument", { source: POSE });
    await c.va(`${BASE}/en/settings`);
    if (!pc) await c.lis("[...document.querySelectorAll('nav a, nav button')].filter(x=>/Profil/.test(x.innerText||x.ariaLabel)).pop().click()");
    const b = pc ? "document.querySelector('[data-cloche-pc]')" : "[...document.querySelectorAll('[role=dialog] button')].find(x=>/Notifications/.test(x.innerText))";
    await c.attends(`!!${b}`, 10000);
    await dors(5000);
    await c.lis(`${b}.click()`);
    await dors(2500);
    const g = await c.lis("[...document.querySelectorAll('[data-cloche] [data-carte]')].map(x=>x.dataset.carte).join()");
    // Vu il y a 3 jours : prevenu. Fini ou en pause depuis 90 jours : rien.
    v(`${q} : la cloche ne dit que l'utile`, (g || "").split(",").sort().join() === "bienvenue,episode", g);
    if (photos) await c.photo(join(photos, `${q}-cloche.png`));
    v(`${q} : aucune exception`, !c.erreurs.length, c.erreurs.slice(0, 2));
  } finally { await c.ferme(); }
}
}

if (joue("tel")) {
/* ── Le telephone : guides et cartes ── */
const m = await telephone({ w: 390, h: 844 });
try {
  await m.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "delete window.PushManager" }); // Safari hors ecran d'accueil
  await m.cdp("Network.setCookie", { name: "next-auth.session-token", value: J[0], url: BASE, httpOnly: true });
  await m.va(`${BASE}/en/settings`);
  v("telephone : la fenetre s'ouvre", await m.attends("!!document.querySelector('[data-proposition]')", 20000));
  await dors(1200);
  if (photos) await m.photo(join(photos, "tel-proposition.png"));
  await m.lis("[...document.querySelectorAll('[data-proposition] button')][1].click()");
  await dors(800);
  await m.va(`${BASE}/en/settings#notifications`);
  await m.attends("!!document.querySelector('[data-push]')", 15000);
  v("iPhone dans Safari : invite a installer", (await m.lis("document.querySelector('[data-push]').dataset.push")) === "iosInstalle");
  await m.lis("document.querySelector('[data-push]').scrollIntoView({block:'center'})");
  if (photos) await m.photo(join(photos, "tel-reglages.png"));
  await m.lis("document.querySelector('[data-push] button').click()");
  v("le guide s'ouvre", await m.attends("!!document.querySelector('[data-guide=ios]')", 4000));
  await dors(900);
  if (photos) await m.photo(join(photos, "tel-guide.png"));
  await m.va(`${BASE}/en/lab/notifs`);
  await m.attends("document.querySelectorAll('[data-carte]').length>=13", 8000);
  const large = await m.lis("document.documentElement.scrollWidth");
  v("cartes : rien ne depasse", large <= 390, large);
  await dors(2500);
  if (photos) for (const [i, y] of [0, 700, 1400].entries()) { await m.lis(`scrollTo(0,${y})`); await dors(1200); await m.photo(join(photos, `tel-cartes-${i}.png`)); }
  v("telephone : aucune exception", !m.erreurs.length, m.erreurs.slice(0, 3));
} finally { await m.ferme(); }
}

console.log(ko ? `${ko} echec(s)` : "tout passe");
process.exit(ko ? 1 : 0);
