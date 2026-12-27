/** L'appui sur une alerte (sw/index.js), sans navigateur : ou il mene selon l'etat du site. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync("sw/index.js", "utf8");
let n = 0;
async function essai(pages, donnees, action = "", ua = "Chrome/140", code = src, evt = null, relais = null) {
  const ecoute = {};
  const fait = { ouvert: [], dit: [], note: null, montre: null, ordres: [], ferme: false };
  class WebSocket { constructor(u, p) { fait.ordres.push([u.split("?")[0], ...p]); setTimeout(() => (relais === null ? this.onclose?.() : this.onmessage({ data: JSON.stringify({ type: "bonjour", tele: relais }) })), 1); } send(x) { fait.ordres.push(JSON.parse(x)); } close() {} }
  const clients = pages.map((p) => ({
    url: `https://x.example${p.url}`, focused: !!p.focus, visibilityState: p.focus ? "visible" : "hidden",
    focus: async function () { return this; },
    postMessage: (m, ports) => { fait.dit.push([p.url, m]); if (!p.gelee) ports?.[0]?.postMessage(1); },
  }));
  const cache = new Map();
  const self = {
    navigator: { userAgent: ua }, location: { origin: "https://x.example" },
    clients: { matchAll: async () => clients, openWindow: async (u) => fait.ouvert.push(u) },
    registration: { showNotification: async (t, o) => (fait.montre = o) },
    addEventListener: (k, f) => (ecoute[k] = f),
  };
  const caches = { open: async () => ({ match: async (k) => cache.get(k)?.clone(), put: async (k, v) => void cache.set(k, v) }) };
  vm.runInNewContext(code, { self, caches, WebSocket, URL, Response, MessageChannel, Promise, Date, JSON, setTimeout: (f, ms) => setTimeout(f, ms / 100), clearTimeout, console });
  const lance = (k, e) => new Promise((ok) => ecoute[k]({ ...e, waitUntil: (p) => ok(p) }));
  await lance("push", evt ?? { data: { json: () => donnees } });
  if (!fait.montre) return Object.assign(fait, { cache });
  await new Promise((ok) => setTimeout(ok, 5));
  await lance("notificationclick", { action, notification: { close() { fait.ferme = true; }, tag: fait.montre.tag, data: fait.montre.data } });
  await new Promise((ok) => setTimeout(ok, 20));
  fait.note = cache.has("/__appui") ? JSON.parse(await cache.get("/__appui").text()) : null;
  fait.dit = fait.dit.filter((x) => x[1].type !== "notif");
  await new Promise((ok) => setTimeout(ok, 5));
  return fait;
}
const CLE = "episode:1:6";
const lien = "/en/anime/watch/1/a?num=6#n=episode%3A1%3A6";
const plein = `https://x.example${lien}`;
const c = { titre: "A", corps: "B", force: true, actions: [{ action: "ouvrir", title: "Regarder" }], lien, cle: CLE, notif: { cle: CLE } };
const est = (a, b, quoi) => (n++, assert.deepEqual(JSON.parse(JSON.stringify(a)), b, quoi));
const dit = { type: "ouvre", lien: plein, notif: c.notif };

let f = await essai([], c);
est([f.ouvert, f.note.lien], [[plein], plein], "app fermee : la page de l'alerte");
for (const action of ["", "ouvrir"]) {
  f = await essai([{ url: "/en/profile/x", focus: true }], c, action);
  est([f.ouvert, f.dit], [[], [["/en/profile/x", dit]]], `site ouvert, « ${action} » : la page y va, sans se recharger`);
}
f = await essai([{ url: "/en/anime/watch/2/b?num=1", focus: true }], c);
est([f.ouvert, f.dit], [[plein], []], "PC : une video en cours n'est pas remplacee");
f = await essai([{ url: "/en/anime/watch/2/b?num=1", focus: true }, { url: "/en" }], c);
est(f.dit.map((x) => x[0]), ["/en"], "PC : l'autre onglet y va");
f = await essai([{ url: "/en" }, { url: "/en/anime/watch/1/a?num=6" }], c);
est(f.dit.map((x) => x[0]), ["/en/anime/watch/1/a?num=6"], "deja sur cette page : elle, pas une autre");
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/142.0 Mobile Safari/537.36";
f = await essai([{ url: "/en/anime/watch/2/b?num=1", focus: true }], c, "", ANDROID);
est([f.ouvert, f.dit.length], [[], 1], "Android : la seule fenetre, meme en pleine lecture");
f = await essai([{ url: "/en", gelee: true }], c);
est([f.ouvert, f.note.lien], [[plein], plein], "app gelee : l'adresse et la note le disent aussi");
f = await essai([], { ...c, lien: "https://mechant.example/#n=x" });
est(f.ouvert.every((u) => u.startsWith("https://x.example/")), true, "jamais hors du site");
/* Un groupe : la cloche, par-dessus n'importe quelle page. */
const g = { ...c, lien: "/en?notif=episode%3A1%3A6&groupe=1", cle: "groupe:5", notif: undefined };
f = await essai([{ url: "/en/anime/watch/2/b?num=1", focus: true }], g);
est([f.ouvert, f.dit[0][1].lien], [[], `https://x.example${g.lien}`], "groupe : la page qu'on regarde");
/* Une alerte du lot 13, encore affichee : son bouton disait deja la page. */
f = await essai([], { ...c, cle: undefined, lien: "/en/anime/watch/1/a?num=6" });
est(f.ouvert, ["https://x.example/en/anime/watch/1/a?num=6"], "une alerte sans cle : sa page");
/* L'iPhone. */
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1";
f = await essai([], c, "", IOS);
est([f.ouvert, f.montre.actions, f.montre.navigate, f.note.notif], [[plein], [], plein, c.notif], "iPhone : la page, sans bouton, la carte avec");
f = await essai([{ url: "/en/anime/watch/2/b?num=1", focus: true }], c, "", IOS);
est([f.ouvert, f.dit.length], [[], 1], "iPhone : la seule fenetre");
/* Le format d'Apple (envoi.ts, corpsDe). iOS 18.4 l'affiche sans nous ; avant, il nous donne le tout. */
const apple = { web_push: 8030, notification: { title: "A", body: "B", navigate: plein, tag: CLE, data: { ...c, tag: CLE } } };
for (const [quoi, evt] of [["iOS d'avant", { data: { json: () => apple } }], ["alerte `mutable` du lot 12", { data: null, notification: apple.notification }]]) {
  f = await essai([], c, "", IOS, src, evt);
  est([f.montre.body, f.montre.tag, f.montre.navigate, f.ouvert], ["B", CLE, plein, [plein]], `format d'Apple, ${quoi}`);
}
f = await essai([], c, "", IOS, src, { data: { json: () => ({ ...apple, notification: { ...apple.notification, data: undefined } }) } });
est([f.montre.navigate, f.ouvert], [plein, [plein]], "sans notre contenu : l'adresse suffit");
f = await essai([], c, "", IOS, src, { data: null, notification: { ...apple.notification, data: null } });
est(f.montre, null, "contenu illisible : celle d'iOS s'affiche");
f = await essai([], c);
est(f.montre.navigate ?? null, null, "Android et PC : le navigateur nous laisse ouvrir");
/* La tele (lib/tele/alerte.ts) : ses boutons parlent au relais, sans ouvrir le site. */
const tv = { titre: "T", corps: "C", lien: "/fr#n=tele%3A5", cle: "tele:5", tag: "tele", actions: [{ action: "tele-bascule", title: "P" }, { action: "tele-arrete", title: "S" }], tele: { relais: "wss://tv.x", jeton: "J" } };
const appel = ["wss://tv.x/compte", "aniscroll", "J"];
f = await essai([], tv, "tele-bascule", ANDROID, src, null, true);
est([f.ordres, f.ouvert, f.ferme], [[appel, { type: "bascule" }], [], false], "tele, Pause : l'ordre part, l'alerte reste");
f = await essai([], tv, "tele-arrete", ANDROID, src, null, true);
est([f.ordres, f.ouvert, f.ferme], [[appel, { type: "quitte" }], [], true], "tele, Arreter : l'alerte s'en va");
f = await essai([], tv, "tele-bascule", ANDROID, src, null, false);
est([f.ordres, f.ferme], [[appel], true], "tele deja eteinte : aucun ordre, l'alerte s'en va");
f = await essai([], tv, "tele-bascule", ANDROID);
est([f.ordres, f.ferme], [[appel], true], "relais injoignable");
f = await essai([], tv, "", ANDROID);
est([f.ordres, f.ouvert], [[], ["https://x.example/fr#n=tele%3A5"]], "tele, l'alerte elle-meme : la telecommande");
f = await essai([{ url: "/fr", focus: true }], tv, "", ANDROID);
est(f.montre, null, "site sous les yeux : la barre suffit");
/* Une image demandee en CORS alors que la page l'affiche aussi : sans `reload`, la copie du
   navigateur, sans autorisation, la casse (next.config.js, 26/12/2026). */
const cors = readFileSync("next.config.js", "utf8").match(/fetchOptions: \{[^}]*mode: "cors"[^}]*\}/g) ?? [];
est([cors.length > 0, cors.filter((x) => !x.includes('cache: "reload"'))], [true, []], "image en CORS sans `cache: reload`");
console.log(`check-sw : OK (${n} cas)`);
process.exit(0);
