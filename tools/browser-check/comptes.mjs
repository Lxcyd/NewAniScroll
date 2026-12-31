/**
 * Banc des appareils connectes et du mot de passe redemande (lib/auth/sessions.ts), contre un
 * serveur LOCAL et ses bases `file:`. Meme env que boite.mjs :
 *   BASE=http://localhost:3124 npx tsx tools/browser-check/comptes.mjs [dossier des photos]
 * SEUL=serveur|anilist|ecran : une partie. Aucun e-mail ne part (pas de RESEND_API_KEY).
 */
import { createHash } from "node:crypto";
import { createClient } from "@libsql/client";
import { join } from "node:path";
import jwt from "next-auth/jwt";

const BASE = process.env.BASE || "http://localhost:3124";
const { NEXTAUTH_SECRET, TURSO_USERS_URL, TURSO_NOTIFS_URL } = process.env;
if (!/^http:\/\/localhost/.test(BASE) || ![TURSO_USERS_URL, TURSO_NOTIFS_URL].every((u) => u?.startsWith("file:")) || process.env.RESEND_API_KEY) throw new Error("banc local seulement");
const photos = process.argv[2];
const joue = (k) => !process.env.SEUL || process.env.SEUL.split(",").includes(k);
let ko = 0;
const v = (quoi, ok, detail = "") => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${quoi}${ok || detail === "" ? "" : "  → " + JSON.stringify(detail)}`); };
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

const { hashPassword } = await import("../../lib/auth/password.ts");
await fetch(`${BASE}/api/v2/account/forgot-password`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "personne@banc.test" }) }); // cree les tables
await (await import("../../lib/db/turso-notifs.ts")).notifsDb(); // idem, notifications
const u = createClient({ url: TURSO_USERS_URL });
const db = createClient({ url: TURSO_NOTIFS_URL });
await Promise.all([u, db].map((c) => c.execute("PRAGMA busy_timeout = 5000")));
const MDP = "un-bon-mot-de-passe", hache = await hashPassword(MDP);
const C = { a: ["cpt-a", "777001", "CompteA", "a@banc.test", hache, null], b: ["cpt-b", "777002", "CompteB", "b@banc.test", hache, null], s: ["cpt-s", "777003", "SansMdp", null, null, 990001], e: ["cpt-e", "777004", "CompteE", "e@banc.test", hache, null] };
const net = ["DELETE FROM sessions WHERE user_id LIKE 'cpt-%'", "DELETE FROM users WHERE id LIKE 'cpt-%' OR anilist_id IN (990001,990002,990003) OR email_lower LIKE '%@banc.test'", "DELETE FROM auth_tokens WHERE user_id LIKE 'cpt-%'", "DELETE FROM auth_throttle WHERE key LIKE '%cpt-%' OR key LIKE 'login:%banc.test' OR key LIKE 'signup:%'"];
await u.batch(net, "write");
for (const [id, tag, nom, mail, h, ani] of Object.values(C)) await u.execute({ sql: "INSERT INTO users (id,tag,username,username_lower,email,email_lower,email_verified_at,password_hash,anilist_id,anilist_name,created_at,last_seen_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", args: [id, tag, nom, nom.toLowerCase(), mail, mail, mail ? 1 : null, h, ani, ani ? nom : null, Date.now(), Date.now()] });
const remets = (id) => u.execute({ sql: "DELETE FROM auth_throttle WHERE key LIKE ?", args: [`%${id}%`] });

/** Un navigateur : ses cookies, son nom. */
const UA = { linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/142.0 Safari/537.36", iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1", win: "Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/145.0" };
function navigateur(ua = UA.linux) {
  const pot = new Map();
  const va = async (chemin, { method = "GET", json, form, gele } = {}) => {
    const r = await fetch(BASE + chemin, { method, redirect: "manual", headers: { "user-agent": ua, connection: "close", cookie: [...pot].map(([k, x]) => `${k}=${x}`).join("; "), ...(json ? { "content-type": "application/json" } : {}) }, body: json ? JSON.stringify(json) : form ? new URLSearchParams(form) : undefined });
    if (!gele) for (const c of r.headers.getSetCookie()) { const [k, x] = c.split(";")[0].split(/=(.*)/s); if (x && !/Max-Age=0|1970/.test(c)) pot.set(k, x); else pot.delete(k); }
    return { s: r.status, d: await r.json().catch(() => null) };
  };
  const entre = async (mail, mdp = MDP) => { const { d } = await va("/api/auth/csrf"); return va("/api/auth/callback/aniscroll", { method: "POST", form: { csrfToken: d.csrfToken, identifier: mail, password: mdp, json: "true" } }); };
  return { pot, va, entre, qui: async () => (await va("/api/auth/session")).d?.user, api: (c, m, json) => va("/api/v2/account/" + c, { method: m ?? "GET", json }) };
}
const jeton = (t) => jwt.encode({ token: t, secret: NEXTAUTH_SECRET });
const vieillit = (id) => u.execute({ sql: "UPDATE sessions SET confirmed_at = confirmed_at - 3601000 WHERE user_id = ?", args: [id] });

const parties = {
  async serveur() {
    const [pc, tel, win, autre] = [navigateur(), navigateur(UA.iphone), navigateur(UA.win), navigateur()];
    for (const n of [pc, tel, win]) await n.entre("a@banc.test");
    await autre.entre("b@banc.test");
    v("connecte par mot de passe", (await pc.qui())?.uid === "cpt-a");
    const refuses = [navigateur(), navigateur(), navigateur(), navigateur()];
    const [faux, absent, sansMdp, long] = await Promise.all([refuses[0].entre("b@banc.test", "mauvais-mot"), refuses[1].entre("inconnu@banc.test"), refuses[2].entre("SansMdp"), refuses[3].entre("b@banc.test", "x".repeat(5000))]);
    v("mauvais mot de passe, compte absent, compte AniList, mot de passe geant : meme refus", [faux, absent, sansMdp, long].every((r) => r.s === 401) && (await Promise.all(refuses.map((n) => n.qui()))).every((x) => !x), [faux.s, absent.s, sansMdp.s, long.s]);
    const duree = async (qui) => { const t = []; for (let i = 0; i < 4; i++) { const n = navigateur(); const d = performance.now(); await n.entre(qui, "mauvais-mot"); t.push(performance.now() - d); } return t.sort((x, y) => x - y)[1]; };
    const dPresent = await duree("e@banc.test"), dAbsent = await duree("absent@banc.test");
    v("la duree ne dit plus si le compte existe", dAbsent > dPresent * 0.6 && dAbsent < dPresent * 1.7, [Math.round(dPresent), Math.round(dAbsent)]);
    await remets("banc.test");
    let l = (await pc.api("sessions")).d.sessions;
    v("trois appareils, nommes, le mien d'abord", l.length === 3 && l[0].ici && l[0].nom === "Linux, Chrome" && l.map((x) => x.nom).sort().join("|") === "Linux, Chrome|Windows, Firefox|iPhone", l);
    v("un compte ne voit pas ceux d'un autre", (await autre.api("sessions")).d.sessions.length === 1);
    const idTel = l.find((x) => x.nom === "iPhone").id, idWin = l.find((x) => /Win/.test(x.nom)).id;
    await autre.api("sessions", "POST", { action: "deconnecte", id: idTel });
    v("un autre compte ne peut pas en couper un", (await tel.api("me")).s === 200);
    v("sans session : refuse", (await navigateur().api("sessions")).s === 401);

    /* Une heure */
    v("juste connecte : rien a redonner", (await pc.api("confirm")).d.confirme === true);
    await vieillit("cpt-a");
    const refus = await Promise.all([pc.api("username", "PUT", { username: "Pirate" }), pc.api("link-anilist", "DELETE"), pc.api("sessions", "POST", { action: "autres" }), pc.api("me", "PATCH", { password: "pirate-pirate" }), pc.api("me", "DELETE", {}), pc.api("email", "POST", { email: "pirate@banc.test" })]);
    v("une heure apres : les six actions sensibles refusees", refus.every((r) => r.s === 403 && r.d.error === "confirmationRequise"), refus);
    v("rien n'a bouge", (await u.execute("SELECT username,password_hash,email FROM users WHERE id='cpt-a'")).rows[0].username === "CompteA" && (await tel.api("me")).s === 200);
    v("la vie normale continue", (await pc.api("me")).s === 200 && (await pc.api("sync")).s === 200);
    v("mauvais mot de passe : refuse", (await pc.api("confirm", "POST", { password: "nonnonnon" })).d.error === "wrongPassword");
    v("le bon : ouvre", (await pc.api("confirm", "POST", { password: MDP })).s === 200 && (await pc.api("confirm")).d.confirme === true);
    v("sur cet appareil seulement", (await tel.api("confirm")).d.confirme === false);
    const essais = [];
    for (let i = 0; i < 6; i++) essais.push((await tel.api("confirm", "POST", { password: "faux" + i })).s);
    v("cinq essais puis plus rien, meme avec le bon", essais.join() === "403,403,403,403,403,429" && (await tel.api("confirm", "POST", { password: MDP })).s === 429, essais);
    await remets("cpt-a");

    /* Couper */
    await db.execute({ sql: "INSERT OR REPLACE INTO appareils (id,user_id,nom,adresse,p256dh,auth,origine,sorte,langue,actif,cree_le,vu_le) VALUES (?,'cpt-a','iPhone','https://x','p','a','','ios','fr',1,1,1)", args: ["a".repeat(32)] });
    await u.execute({ sql: "UPDATE sessions SET push_id = ? WHERE id = ?", args: ["a".repeat(32), idTel] });
    const vole = new Map(tel.pot);
    const r = await pc.api("sessions", "POST", { action: "deconnecte", id: idTel });
    v("coupe : il quitte la liste", r.s === 200 && r.d.sessions.length === 2);
    const m = await tel.va("/api/v2/account/me", { gele: true });
    v("ses acces sont refuses aussitot", m.s === 401 && m.d.reason === "session_expired", m);
    v("ses notifications s'arretent", (await db.execute("SELECT actif, adresse FROM appareils WHERE user_id='cpt-a'")).rows.every((x) => Number(x.actif) === -1 && x.adresse === ""));
    v("son ecran se deconnecte a la page suivante", !(await tel.qui())?.uid);
    const voleur = navigateur(UA.iphone);
    for (const [k, x] of vole) voleur.pot.set(k, x);
    v("une copie de l'ancien cookie ne vaut plus rien", (await voleur.api("me")).s === 401 && !(await voleur.qui())?.uid && (await voleur.api("me")).s === 401);
    const mort = navigateur(UA.iphone);
    for (const [k, x] of vole) mort.pot.set(k, x);
    await u.execute({ sql: "DELETE FROM sessions WHERE id = ?", args: [idTel] });
    v("meme une fois la ligne effacee par le menage", (await mort.api("me")).s === 401 && !(await mort.qui())?.uid);
    v("les autres restent", (await win.api("me")).s === 200);
    await tel.entre("a@banc.test");
    v("il peut se reconnecter", (await tel.qui())?.uid === "cpt-a");
    await pc.api("sessions", "POST", { action: "autres" });
    v("« tous les autres » : tous, sauf moi", (await win.api("me")).s === 401 && (await tel.api("me")).s === 401 && (await pc.api("me")).s === 200);
    await pc.api("sessions", "POST", { action: "deconnecte", id: idWin });

    /* Partir, revenir */
    await win.entre("a@banc.test");
    const avant = (await pc.api("sessions")).d.sessions.length;
    await win.entre("a@banc.test");
    await dors(300);
    v("se reconnecter ne double pas l'appareil", (await pc.api("sessions")).d.sessions.length === avant, avant);
    const csrf = (await win.va("/api/auth/csrf")).d.csrfToken;
    await win.va("/api/auth/signout", { method: "POST", form: { csrfToken: csrf, json: "true" } });
    v("se deconnecter le retire", (await pc.api("sessions")).d.sessions.length === avant - 1);

    /* Un jeton d'avant ce lot */
    const vieux = navigateur(UA.win);
    vieux.pot.set("next-auth.session-token", await jeton({ uid: "cpt-a", tag: "777001", username: "CompteA", sv: 0, role: "user" }));
    const copie = new Map(vieux.pot);
    await Promise.all([vieux.va("/api/auth/session"), vieux.api("me"), vieux.api("sync"), vieux.va("/api/auth/session")]);
    v("jeton d'avant : garde, une seule ligne", (await vieux.api("me")).s === 200 && (await pc.api("sessions")).d.sessions.length === avant, (await pc.api("sessions")).d.sessions);
    v("et il doit donner son mot de passe", (await vieux.api("confirm")).d.confirme === false);
    await pc.api("sessions", "POST", { action: "autres" });
    const cv = navigateur(UA.win);
    for (const [k, x] of copie) cv.pot.set(k, x);
    v("coupe : sa copie d'origine aussi", !(await cv.qui())?.uid && (await cv.api("me")).s === 401);

    /* L'adresse */
    v("adresse deja prise, adresse fausse", (await pc.api("email", "POST", { email: "b@banc.test" })).s === 409 && (await pc.api("email", "POST", { email: "rien" })).s === 400);
    v("nouvelle adresse : le lien part, rien ne change", (await pc.api("email", "POST", { email: "neuf@banc.test" })).s === 200 && (await u.execute("SELECT email FROM users WHERE id='cpt-a'")).rows[0].email === "a@banc.test");
    const lien = async (mail) => { const t = "banc" + Math.random() + "." + Buffer.from(mail).toString("base64url"); const j = t.replace(/^banc0\./, "banc"); await u.execute({ sql: "INSERT INTO auth_tokens (token_hash,user_id,kind,expires_at) VALUES (?,'cpt-a','email',?)", args: [createHash("sha256").update(j).digest("hex"), Date.now() + 60000] }); return j; };
    const j1 = await lien("neuf@banc.test");
    v("le lien, sans session ou d'un autre compte : refuse", (await navigateur().api("email", "PUT", { token: j1 })).s === 401 && (await autre.api("email", "PUT", { token: j1 })).s === 400);
    v("adresse trafiquee dans le lien : refuse", (await pc.api("email", "PUT", { token: j1.split(".")[0] + "." + Buffer.from("pirate@banc.test").toString("base64url") })).s === 400);
    v("le bon lien : l'adresse change", (await pc.api("email", "PUT", { token: j1 })).s === 200 && (await u.execute("SELECT email FROM users WHERE id='cpt-a'")).rows[0].email === "neuf@banc.test");
    v("une seule fois", (await pc.api("email", "PUT", { token: j1 })).s === 400);
    v("on se connecte avec la nouvelle", (await navigateur().entre("neuf@banc.test")).s === 200);

    /* Le mot de passe */
    await win.entre("neuf@banc.test");
    v("sans le code par e-mail : refuse", (await pc.api("me", "PATCH", { password: "encore-un-autre", code: "000000" })).s === 403);
    await u.execute({ sql: "INSERT INTO auth_tokens (token_hash,user_id,kind,expires_at) VALUES (?,'cpt-a','password',?)", args: [createHash("sha256").update("cpt-a:password:123456").digest("hex"), Date.now() + 60000] });
    const p = await pc.api("me", "PATCH", { password: "encore-un-autre", code: "123456" });
    v("change : les autres appareils tombent", p.s === 200 && (await win.api("me")).s === 401, p);
    const c2 = (await pc.va("/api/auth/csrf")).d.csrfToken;
    await pc.va("/api/auth/session", { method: "POST", json: { csrfToken: c2, data: { svProof: p.d.svProof } } });
    v("celui-ci reste", (await pc.api("me")).s === 200 && (await pc.api("sessions")).d.sessions.length === 1);
  },

  /* AniList : la vraie fonction `jwt`, sans passer par anilist.co. */
  async anilist() {
    const { optionsForRequest } = await import("../../pages/api/auth/[...nextauth].ts");
    const connecte = async (cookie, id) => {
      const req = { method: "GET", query: { nextauth: ["callback", "AniListProvider"] }, headers: { "user-agent": UA.linux }, cookies: cookie ? { "next-auth.session-token": cookie } : {} };
      try { return await optionsForRequest(req).callbacks.jwt({ token: {}, user: { id, name: `Ani${id}`, token: "t", list: [] }, account: { provider: "AniListProvider" } }); } catch (e) { return { erreur: e.message }; }
    };
    const s = navigateur();
    s.pot.set("next-auth.session-token", await jeton({ uid: "cpt-s", tag: "777003", username: "SansMdp", sv: 0, role: "user", anilistId: 990001 }));
    await s.qui();
    v("compte sans mot de passe : on lui dit AniList", (await s.api("confirm")).d.par === "anilist");
    v("poser un mot de passe dessus : refuse sans confirmation", (await s.api("signup", "POST", { email: "vol@banc.test", username: "Voleur1", password: MDP })).s === 403 && (await u.execute("SELECT password_hash p FROM users WHERE id='cpt-s'")).rows[0].p === null);
    const t1 = await connecte(s.pot.get("next-auth.session-token"), 990001);
    v("le meme AniList : meme compte, meme appareil", t1.uid === "cpt-s" && t1.sid === (await jwt.decode({ token: s.pot.get("next-auth.session-token"), secret: NEXTAUTH_SECRET })).sid, t1);
    s.pot.set("next-auth.session-token", await jeton(t1));
    v("et il confirme pour une heure", (await s.api("confirm")).d.confirme === true);
    await vieillit("cpt-s");
    const t2 = await connecte(s.pot.get("next-auth.session-token"), 990002);
    v("un autre AniList ouvre SON compte, sans prendre celui-ci", t2.uid && t2.uid !== "cpt-s" && Number((await u.execute("SELECT anilist_id a FROM users WHERE id='cpt-s'")).rows[0].a) === 990001, t2);

    const e = navigateur();
    await e.entre("e@banc.test");
    const ck = () => e.pot.get("next-auth.session-token");
    await vieillit("cpt-e");
    v("lier AniList a un compte protege : mot de passe d'abord", (await connecte(ck(), 990003)).erreur === "confirmationRequise");
    await e.api("confirm", "POST", { password: MDP });
    const t3 = await connecte(ck(), 990003);
    v("confirme : lie, meme compte", t3.uid === "cpt-e" && t3.anilistId === 990003, t3);
    e.pot.set("next-auth.session-token", await jeton(t3));
    await vieillit("cpt-e");
    const t4 = await connecte(ck(), 990003);
    v("repasser par AniList ne remplace pas le mot de passe", t4.uid === "cpt-e" && (await e.api("confirm")).d.confirme === false);
    const coupe = ck();
    await u.execute("UPDATE sessions SET revoked_at = 1 WHERE user_id = 'cpt-e'");
    await u.execute("UPDATE users SET anilist_id = NULL WHERE id = 'cpt-e'");
    const t5 = await connecte(coupe, 990003);
    v("un appareil coupe ne rattache plus rien au compte", t5.uid && t5.uid !== "cpt-e", t5);
  },
};
/* L'ecran, au PC et au doigt. */
parties.ecran = async () => {
  const { telephone } = await import("./telephone.mjs");
  const un = async (pc) => {
    const q = pc ? "pc" : "tel";
    const t = await telephone(pc ? { w: 1280, h: 900, pc } : { w: 390, h: 844 });
    const n = navigateur(pc ? UA.linux : UA.iphone), w = navigateur(UA.win), w2 = navigateur(UA.linux);
    for (const x of [n, w, w2]) await x.entre("b@banc.test");
    await vieillit("cpt-b");
    try {
      await t.cdp("Network.setCookie", { name: "next-auth.session-token", value: n.pot.get("next-auth.session-token"), url: BASE, httpOnly: true });
      await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('aniscroll:lang','fr');localStorage.setItem('aniscroll:ici:proposee','["cpt-b","pc:cpt-b"]')` });
      const clic = async (e) => { await t.lis(`${e}.scrollIntoView({block:'center'})`); await dors(350); if (!pc) return t.touche(`(${e})`); const p = await t.ou(`(${e})`); for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) { await t.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 }); await dors(60); } };
      const bouton = (mot, ou = "document") => `[...${ou}.querySelectorAll('button')].find(x=>x.getClientRects().length&&new RegExp(${JSON.stringify(mot)}).test(x.innerText))`;
      const F = "document.querySelector('[data-confirme]')", S = "document.querySelector('[data-sessions]')";
      await t.va(`${BASE}/en/settings#account`);
      await t.attends(S, 15000);
      await dors(1500);
      const garde = bouton("Garder celles du compte");
      if (await t.lis(`!!${garde}`)) { await t.lis(`${garde}.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0,isPrimary:true}))`); await dors(4500); await t.attends(S, 15000); }
      await t.lis(`${S}.querySelector('[data-deroulant=ferme]>button')?.click()`); await dors(400);
      const nb = await t.lis("document.querySelectorAll('[data-session]').length");
      v(`${q} : ses appareils, « Cet appareil » en tete`, nb >= 3 && (await t.lis("document.querySelector('[data-session]').dataset.session")) === "ici", nb);
      await t.lis(`${S}.scrollIntoView({block:'center'})`); await dors(400);
      if (photos) await t.photo(join(photos, `${q}-sessions.png`));
      await clic(bouton("^Déconnecter$", S));
      v(`${q} : le mot de passe est demande`, await t.attends(F, 5000));
      await dors(700);
      if (photos) await t.photo(join(photos, `${q}-confirme.png`));
      const ecrit = async (mot) => { await clic(`${F}.querySelector('input')`); await t.cdp("Input.insertText", { text: mot }); await dors(150); await clic(`${F}.querySelector('[type=submit]')`); };
      await ecrit("faux");
      v(`${q} : faux, il le dit et reste ouvert`, await t.attends(`${F}?.querySelector('[role=alert]')`, 5000));
      await ecrit(MDP);
      v(`${q} : bon, l'appareil part sans autre clic`, await t.attends(`!${F}&&document.querySelectorAll('[data-session]').length===${nb - 1}`, 8000));
      await clic(bouton("^Effacer$"));
      v(`${q} : dans l'heure, effacer ne redemande rien`, await t.attends("document.querySelector('[role=alertdialog]')", 5000) && !(await t.lis(`!!${F}`)));
      await clic(bouton("Annuler", "document.querySelector('[role=alertdialog]')"));
      await dors(700);
      await vieillit("cpt-b");
      await clic(bouton("^Effacer$"));
      v(`${q} : passe l'heure, il est redemande avant`, (await t.attends(F, 5000)) && !(await t.lis("!!document.querySelector('[role=alertdialog]')")));
      await clic(bouton("Annuler", F));
      await dors(700);
      v(`${q} : renoncer n'ouvre rien`, !(await t.lis(`!!${F}||!!document.querySelector('[role=alertdialog]')`)));
      /* Coupe d'ailleurs : la page se deconnecte seule */
      const neuf = navigateur(UA.win); // l'ecran a deja coupe l'un des deux autres
      await neuf.entre("b@banc.test");
      const moi = (await n.api("sessions")).d.sessions.find((x) => x.ici).id;
      const rep = await neuf.api("sessions", "POST", { action: "deconnecte", id: moi });
      await t.va(`${BASE}/en/settings#account`);
      v(`${q} : coupe d'ailleurs, l'ecran suivant est deconnecte`, await t.attends(`!${S}&&!!${bouton("Créer un compte")}`, 12000), rep.s);
      v(`${q} : aucune exception`, !t.erreurs.length, t.erreurs.slice(0, 2));
    } finally { await t.ferme(); }
  };
  await un(true);
  await remets("cpt-b");
  await un(false);
};
for (const [k, f] of Object.entries(parties)) if (joue(k)) try { await f(); } catch (e) { v(`${k} : mene au bout`, false, String(e.stack).slice(0, 500)); }
await u.batch(net, "write");
await db.execute("DELETE FROM appareils WHERE user_id LIKE 'cpt-%'");
console.log(ko ? `${ko} echec(s)` : "tout passe");
process.exit(ko ? 1 : 0);
