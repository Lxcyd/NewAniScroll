/**
 * L'envoi de « AniScroll joue sur la tele » (pages/api/v2/tele-jeton.ts), contre un serveur LOCAL, ses
 * bases `file:` et de faux services d'envoi (ce fichier, charge aussi par le serveur) :
 *   NODE_OPTIONS="--require ./tools/tele/faux-push.cjs" npx next start -p 3126, puis
 *   BASE=http://localhost:3126 node tools/tele/alerte.mjs     (meme env que tools/browser-check/notifs.mjs)
 */
import { createECDH, randomBytes } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { createClient } from "@libsql/client";
import jwt from "next-auth/jwt";

const { BASE = "http://localhost:3126", NEXTAUTH_SECRET, TURSO_USERS_URL, TURSO_NOTIFS_URL, FAUX_PUSH } = process.env;
if (!/^http:\/\/localhost/.test(BASE) || ![TURSO_USERS_URL, TURSO_NOTIFS_URL].every((u) => u?.startsWith("file:"))) throw new Error("banc local seulement");
let ko = 0;
const v = (quoi, ok, d = "") => { if (!ok) ko++; console.log(`  ${ok ? "✓" : "✗"} ${quoi}${ok ? "" : "  → " + JSON.stringify(d)}`); };
const jeton = (n) => jwt.encode({ token: { uid: `al-${n}`, tag: `88800${n}`, username: `Al${n}`, name: `Al${n}`, role: "user", sv: 0 }, secret: NEXTAUTH_SECRET });
const J = { 1: await jeton(1), 2: await jeton(2) };
const va = async (c, n, corps, type = "application/json") => {
  const r = await fetch(BASE + c, { method: corps ? "POST" : "GET", headers: { ...(n ? { cookie: `next-auth.session-token=${J[n]}` } : {}), ...(corps ? { "content-type": type } : {}) }, body: corps && JSON.stringify(corps) });
  return { s: r.status, d: await r.json().catch(() => null) };
};
const recus = () => { try { return readFileSync(FAUX_PUSH, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
rmSync(FAUX_PUSH, { force: true });
await va("/api/v2/account/push", 1);
const u = createClient({ url: TURSO_USERS_URL }), db = createClient({ url: TURSO_NOTIFS_URL });
await Promise.all([u, db].map((c) => c.execute("PRAGMA busy_timeout = 5000")));
for (const n of [1, 2]) await u.execute({ sql: "INSERT OR IGNORE INTO users (id, tag, username, username_lower, created_at, last_seen_at) VALUES (?,?,?,?,?,?)", args: [`al-${n}`, `88800${n}`, `Al${n}`, `al${n}`, Date.now(), Date.now()] });
await va("/api/v2/account/push", 1);
await db.execute("DELETE FROM appareils WHERE user_id LIKE 'al-%'");
await u.execute("DELETE FROM auth_throttle WHERE key LIKE 'tele:al-%'").catch(() => {});
const cle = () => { const e = createECDH("prime256v1"); e.generateKeys(); return { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") }; };
const abonne = async (n, x, sorte) => (await va("/api/v2/account/push", n, { action: "abonne", sub: { endpoint: `https://fcm.googleapis.com/fcm/send/${x}`, keys: cle() }, nom: x, sorte, langue: "fr" })).d.id;
const pc = await abonne(1, "al-pc", "pc"); await abonne(1, "al-tel", "android"); await abonne(2, "al-autre", "android");
const corps = { tele: "Salle <b>TV", titre: "Frieren", episode: 2, sauf: pc };
v("sans compte : refuse", (await va("/api/v2/tele-jeton", 0, corps)).s === 401);
v("formulaire d'un autre site : refuse", (await va("/api/v2/tele-jeton", 1, corps, "text/plain")).s === 415);
v("le jeton est donne au compte", !!(await va("/api/v2/tele-jeton", 1)).d?.manette);
const r = await va("/api/v2/tele-jeton", 1, corps);
v("envoyee", r.s === 200 && r.d.envoyes === 1, r);
v("au telephone seulement : ni l'appareil qui lance, ni un autre compte", recus().map((x) => x.chemin.split("/").pop()).join() === "al-tel", recus());
v("perdue apres dix minutes", recus()[0]?.ttl === "600", recus());
v("une par minute", (await va("/api/v2/tele-jeton", 1, corps)).s === 429 && recus().length === 1);
const { chargeTele } = await import("../../lib/tele/alerte.ts");
const { corpsDe } = await import("../../lib/notifications/envoi.ts");
const c = chargeTele(corps, "fr", "J".repeat(150), 5);
v("le texte", c.titre === "AniScroll joue sur Salle b TV" && c.corps === "Frieren · Épisode 2" && c.lien === "/fr#n=tele%3A5", c);
const ios = corpsDe({ sorte: "ios", origine: "https://dev.aniscroll.com", vu_le: Date.now() }, c);
v("iPhone : pas de bouton, pas de jeton, la bonne adresse", !JSON.stringify(ios).includes("JJJ") && ios.notification.navigate === "https://dev.aniscroll.com/fr#n=tele%3A5", ios);
v("sans nom de tele", chargeTele({}, "en", "J", 5).titre === "AniScroll is playing on your TV");
await db.execute("DELETE FROM appareils WHERE user_id LIKE 'al-%'");
await u.execute("DELETE FROM users WHERE id LIKE 'al-%'");
console.log(ko ? `${ko} rouge(s)` : "alerte OK");
process.exit(ko ? 1 : 0);
