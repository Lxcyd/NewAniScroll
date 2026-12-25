/** L'appui sur une alerte (sw/index.js), sans navigateur : ou il mene selon l'etat du site. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync("sw/index.js", "utf8");
let n = 0;
async function essai(pages, donnees, action = "", ua = "Chrome/140", code = src, evt = null) {
  const ecoute = {};
  const fait = { ouvert: [], dit: [], note: null, montre: null };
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
  vm.runInNewContext(code, { self, caches, URL, Response, MessageChannel, Promise, Date, JSON, setTimeout: (f, ms) => setTimeout(f, ms / 100), clearTimeout, console });
  const lance = (k, e) => new Promise((ok) => ecoute[k]({ ...e, waitUntil: (p) => ok(p) }));
  await lance("push", evt ?? { data: { json: () => donnees } });
  if (!fait.montre) return Object.assign(fait, { cache });
  await new Promise((ok) => setTimeout(ok, 5));
  fait.affichees = cache.has("/__affichees") ? JSON.parse(await cache.get("/__affichees").clone().text()) : null;
  await lance("notificationclick", { action, notification: { close() {}, tag: fait.montre.tag, data: fait.montre.data } });
  fait.note = JSON.parse(await cache.get("/__appui").text());
  fait.dit = fait.dit.filter((x) => x[1].type !== "notif");
  await new Promise((ok) => setTimeout(ok, 5));
  fait.reste = cache.has("/__affichees") ? JSON.parse(await cache.get("/__affichees").clone().text()) : null;
  return fait;
}
const c = { titre: "A", corps: "B", force: true, actions: [{ action: "ouvrir", title: "Regarder" }], lien: "/en?notif=episode%3A1%3A6", page: "/en/anime/watch/1/a?num=6", menu: "/en?notif=episode%3A1%3A6", notif: { cle: "episode:1:6" } };
const est = (a, b, quoi) => (n++, assert.deepEqual(JSON.parse(JSON.stringify(a)), b, quoi));

let f = await essai([], c);
est([f.ouvert, f.note.cle, f.note.menu], [["https://x.example/en?notif=episode%3A1%3A6"], "episode:1:6", true], "app fermee : s'ouvre sur la carte");
f = await essai([{ url: "/en/profile/x" }, { url: "/en/anime/watch/2/b?num=1", focus: true }], c);
est([f.ouvert, f.dit], [[], [["/en/anime/watch/2/b?num=1", { type: "cloche", cle: "episode:1:6", notif: c.notif }]]], "site ouvert : la cloche, par-dessus la page qu'on regarde");
f = await essai([{ url: "/en", gelee: true }], c);
est([f.ouvert.length, f.note.cle], [1, "episode:1:6"], "app gelee : l'adresse et la note le disent aussi");
f = await essai([{ url: "/en", focus: true }], c, "ouvrir");
est([f.dit, f.note.menu], [[["/en", { type: "ouvre", lien: "https://x.example/en/anime/watch/1/a?num=6" }]], false], "le bouton de l'alerte mene a l'episode");
f = await essai([], { ...c, menu: undefined, page: undefined, lien: "/en/anime/watch/1/a?num=6" });
est(f.ouvert, ["https://x.example/en/anime/watch/1/a?num=6"], "une alerte d'avant : comme avant");
f = await essai([], { ...c, menu: "https://mechant.example/?notif=x" });
est(f.ouvert.every((u) => u.startsWith("https://x.example/")), true, "jamais hors du site");
/* L'iPhone : jamais l'episode, quoi qu'on touche. */
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1";
for (const action of ["", "ouvrir"]) {
  f = await essai([], c, action, IOS);
  est([f.ouvert, f.montre.actions, f.note.notif], [["https://x.example/en?notif=episode%3A1%3A6"], [], c.notif], `iPhone, « ${action} » : la cloche, sans bouton, la carte avec`);
}
f = await essai([{ url: "/en/anime/watch/2/b?num=1", focus: true }], { ...c, page: undefined, lien: "/en/anime/watch/1/a?num=6" }, "", IOS);
est([f.ouvert, f.dit[0][1].type], [[], "cloche"], "iPhone, alerte du lot 10 : la cloche");
/* Le service worker d'avant le 25/12, encore sur l'appareil : il ne lit que `lien`. */
const vieux = src.slice(0, src.indexOf('self.addEventListener("notificationclick"')).replace(/data: \{ lien.*\},/, "data: { lien: interne(c.lien), cle: c.notif && c.notif.cle },") + 'self.addEventListener("notificationclick",(e)=>{const d=e.notification.data;const l=interne(d.lien);e.waitUntil(note(l,d.cle).then(()=>ouvre(l)))});';
f = await essai([], c, "", IOS, vieux);
est(f.ouvert, ["https://x.example/en?notif=episode%3A1%3A6"], "ancien service worker, app fermee : la cloche aussi");
f = await essai([{ url: "/en/profile/x", focus: true }], c, "", IOS, vieux);
est(f.dit, [["/en/profile/x", { type: "ouvre", lien: "https://x.example/en?notif=episode%3A1%3A6" }]], "ancien service worker, app ouverte : la page recoit l'adresse de la cloche");
/* Le format d'Apple (envoi.ts, corpsDe) : iOS 18.4 donne l'alerte et `data` vide ; avant, le tout tel quel. */
const ct = { ...c, tag: "episode:1" };
const navigate = "https://x.example/en?notif=episode%3A1%3A6";
const apple = { web_push: 8030, mutable: true, notification: { title: "A", body: "B", navigate, tag: ct.tag, data: ct } };
for (const [quoi, evt] of [["iOS 18.4", { data: null, notification: apple.notification }], ["iOS d'avant", { data: { json: () => apple } }]]) {
  f = await essai([], c, "", IOS, src, evt);
  est([f.montre.body, f.montre.tag, f.montre.navigate, f.note.cle, f.ouvert], ["B", "episode:1", navigate, "episode:1:6", [navigate]], `format d'Apple, ${quoi}`);
  est([f.affichees.map((x) => [x.cle, x.tag]), f.reste.length], [[["episode:1:6", "episode:1"]], 1], `${quoi} : notee ; c'est la page qui l'oublie (arbitre.ts)`);
}
f = await essai([], c, "", IOS, src, { data: null, notification: { ...apple.notification, data: null } });
est([f.montre, f.cache.has("/__affichees")], [null, true], "contenu illisible : celle d'iOS s'affiche, on la note");
f = await essai([], ct);
est([f.affichees, f.montre.navigate ?? null], [null, null], "Android et PC : rien de tout ca");
console.log(`check-sw : OK (${n} cas)`);
process.exit(0);
