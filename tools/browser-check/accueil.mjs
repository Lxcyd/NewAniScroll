// Usage : node tools/browser-check/accueil.mjs <site> <largeur> <port cdp> <invite|local|anilist> [dossier] [langue]
// L'ACCUEIL EN BLOCS A ONGLETS (components/home) : page entiere capturee, puis controle. `local` : liste et
// historique de l'appareil, sans compte. `anilist` : session et listes SIMULEES dans ce navigateur,
// rien ne part vers le compte de personne. Une visite par execution : ne pas boucler.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [site, larg = "1600", port = "9411", mode = "invite", caps = "", lang = "fr"] = process.argv.slice(2);
const W = +larg, tel = W < 1024, dors = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/usr/bin/google-chrome-stable", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "--no-first-run", "--mute-audio", `--lang=${lang}`], { stdio: "ignore" });
const filet = setTimeout(() => (console.log("trop long"), chrome.kill(), process.exit(1)), 100_000);
let tab; for (let i = 0; i < 60 && !tab; i++) { await dors(250); tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(), errs = [];
const cdp = (method, params = {}) => new Promise((res) => { wait.set(++n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? "EXC " + r.exceptionDetails.exception?.description : r.result?.value; };

const { animes } = JSON.parse(readFileSync("lib/playlists/contenu.json", "utf8"));
const a = (id) => animes[id], tous = Object.values(animes);
const encours = tous.filter((x) => x.status === "RELEASING").slice(0, 7), voir = tous.filter((x) => x.eps === 12 && x.status === "FINISHED").slice(20, 32), aimes = [154587, 9253, 1, 5114].map(a).filter(Boolean);
const media = (x, i = 0) => ({ id: x.id, status: x.status, episodes: x.eps, bannerImage: null, title: x.title, coverImage: { large: x.cover, extraLarge: x.cover }, nextAiringEpisode: x.status === "RELEASING" ? { episode: 9, timeUntilAiring: 86_400 * (6.9 - i * 0.9) } : null });
const liste = (status, l, plus) => ({ status, name: status, entries: l.map((x, i) => ({ id: x.id, mediaId: x.id, status, progress: i % 2 ? 8 : 6, score: 0, media: media(x, i), ...plus })) });
// En pause a l'episode 7, un « En cours » pas touche depuis 40 jours, un abandonne qui ne doit jamais sortir.
const finie = tous.filter((x) => x.eps === 24 && x.status === "FINISHED"), pause = finie.slice(0, 2), oublie = finie.slice(2, 3), jete = finie.slice(3, 4), ilya = (j) => Math.floor(Date.now() / 1000) - j * 86_400;
const LISTES = { data: { anime: { lists: [{ ...liste("CURRENT", encours, { updatedAt: ilya(1) }), entries: [...liste("CURRENT", encours, { updatedAt: ilya(1) }).entries, ...liste("CURRENT", oublie, { progress: 3, updatedAt: ilya(40) }).entries] }, liste("PAUSED", pause, { progress: 7, updatedAt: ilya(90) }), liste("DROPPED", jete, { progress: 2, updatedAt: ilya(90) }), liste("PLANNING", voir), liste("COMPLETED", aimes, { score: 9.5 })] } } };
const SESSION = { user: { name: "parcours", username: "parcours", role: "user", token: "simule", uid: "banc", id: 1, version: "1.0.1", image: { large: "", medium: "" }, list: [] }, expires: "2099-01-01T00:00:00Z" };
ws.onmessage = (m) => {
  const d = JSON.parse(m.data), p = d.params;
  if (d.id) return wait.get(d.id)?.(d.result ?? d);
  if (d.method === "Runtime.exceptionThrown") errs.push(p.exceptionDetails?.exception?.description?.slice(0, 300));
  if (d.method === "Runtime.consoleAPICalled" && p.type === "error") errs.push("console: " + p.args.map((x) => x.value ?? x.description).join(" ").slice(0, 220));
  if (d.method === "Fetch.requestPaused") {
    const u = p.request.url, corps = p.request.postData || ""; let rep = {};
    // Les recommandations sont publiques : la vraie reponse d'AniList.
    if (/graphql\.anilist/.test(u)) { if (/recommendations\(sort:RATING_DESC|relations/.test(corps) || p.request.method === "OPTIONS") return cdp("Fetch.continueRequest", { requestId: p.requestId }); rep = /MediaListCollection/.test(corps) && /withRecs/.test(corps) ? LISTES : { data: null }; }
    else if (/auth\/session/.test(u)) rep = SESSION;
    else if (/account\/friends/.test(u)) rep = /watching/.test(u) ? AMIS : { friends: [], incoming: [], outgoing: [] };
    else if (/account\/sync/.test(u)) rep = { data: [], revs: {} };
    cdp("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*, authorization, content-type" }], body: Buffer.from(JSON.stringify(rep)).toString("base64") });
  }
};
const IMAGES = { 154587: site + "/playlists/t/cuisine.webp" };
const AMIS = { amis: [["Nael", 154587, 4, 1], ["Ines", 9253, 12, 25], ["Tom", 21, 1100, 90], ["Zoe", 5114, 18, 60 * 20]].map(([name, id, ep, min]) => ({ tag: name, name, avatar: null, frame: null, crop: null, href: "/en/profile/" + name, id, ep, direct: min < 5, large: null, image: IMAGES[id] ?? null, at: Date.now() - min * 60_000, title: a(id)?.title ?? { romaji: "ONE PIECE", english: null }, cover: a(id)?.cover ?? null })) };
AMIS.amis[0].avatar = AMIS.amis[1].avatar = site + "/icon-192.png";
// Nael a vu trois animes, les autres un seul : 6 cartes en tout. `AMIS_N=2` : les deux premieres seulement.
AMIS.amis.splice(1, 0, ...tous.slice(40, 42).map((x, i) => ({ ...AMIS.amis[0], id: x.id, title: x.title, cover: x.cover, ep: 7 + i, direct: false, at: Date.now() - (i + 5) * 60_000 })));
if (process.env.AMIS_N) AMIS.amis.length = +process.env.AMIS_N;
await cdp("Runtime.enable"); await cdp("Page.enable");
if (mode === "anilist") await cdp("Fetch.enable", { patterns: ["*/api/auth/session*", "*/api/v2/account/*", "*/api/user/*", "https://graphql.anilist.co/*"].map((urlPattern) => ({ urlPattern })) });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: tel ? 844 : 900, deviceScaleFactor: 1, mobile: tel });
if (tel) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
const hist = Object.fromEntries([...encours.slice(0, 1), ...voir.slice(0, 5)].map((x, i) => [`w${x.id}`, { watchId: `w${x.id}`, aniId: x.id, aniTitle: x.title.romaji, title: "Episode 5", image: x.cover, cover: x.cover, episode: 5, provider: "watch", nextId: "n", nextNumber: 6, createdAt: new Date(Date.now() - i * 3.6e6).toISOString() }]));
const prog = { [`${encours[0].id}:5`]: { time: 560, duration: 1440, updatedAt: Date.now(), watched: 560 }, [`${voir[0].id}:5`]: { time: 1435, duration: 1440, updatedAt: Date.now(), watched: 1435 } };
const locale = Object.fromEntries([...encours.map((x) => [x, "CURRENT"]), ...voir.map((x) => [x, "PLANNING"]), ...aimes.map((x) => [x, "COMPLETED"]), ...pause.map((x) => [x, "PAUSED"]), ...jete.map((x) => [x, "DROPPED"])].map(([x, status], i) => [x.id, { mediaId: x.id, status, score: status === "COMPLETED" ? 9.5 : null, progress: 3, total: x.eps, title: x.title, coverImage: x.cover, mediaStatus: x.status, updatedAt: Date.now() - i * 1000 }]));
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { if (!localStorage.getItem("banc")) { localStorage.setItem("banc", "1"); localStorage.setItem("aniscroll:lang", ${JSON.stringify(lang)}); localStorage.setItem("aniscroll:syncPrefs", JSON.stringify({ enabled: false, directionChosen: true }));
${mode === "invite" ? "" : `localStorage.setItem("artplayer_settings", ${JSON.stringify(JSON.stringify(hist))}); localStorage.setItem("aniscroll:progress", ${JSON.stringify(JSON.stringify(prog))});`}
${mode === "local" ? `localStorage.setItem("aniscroll:localList", ${JSON.stringify(JSON.stringify(locale))});` : ""} } } catch {}` });
await cdp("Page.navigate", { url: `${site}/${lang}` });
for (let i = 0; i < 100 && !(await ev(`!!window.next?.router?.isReady && document.querySelectorAll("[data-rangee]").length > 2`)); i++) await dors(300);
await dors(2500);
for (let i = 0; i < 12 && (await ev(`(() => { const b = [...document.querySelectorAll('[role=dialog] button, .as-sheet-root button')].find((b) => /Compris|Got it/.test(b.innerText)); b?.click(); return !b })()`)); i++) await dors(300);
// Tout faire defiler : images differees, rangees qui se chargent en approchant.
await ev(`(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 160)); } })()`); await dors(2500);
const r = await ev(`(() => { const ici = [...document.querySelectorAll(".as-accueil [data-rangee]")];
  const coupe = [...document.querySelectorAll(".as-accueil :is(h2, .as-bouton, .as-rappel, .as-etiquette)")].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1 && !e.closest(".as-rg-defile, .as-fade-x")).map((e) => e.textContent.slice(0, 30));
  return { rangees: ici.map((e) => e.dataset.rangee + ":" + (e.querySelectorAll("[data-anime-preview], [data-playlist]").length)), deborde: document.documentElement.scrollWidth - innerWidth, cassees: [...document.querySelectorAll(".as-accueil img")].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src).slice(0, 5), coupe, vides: ici.filter((e) => e.getBoundingClientRect().height < 80).map((e) => e.dataset.rangee), cles: [...document.querySelectorAll(".as-accueil *")].filter((e) => !e.children.length && /^(home|playlists|nav|genres)\\.\\w/.test(e.textContent)).map((e) => e.textContent), h: document.body.scrollHeight }; })()`);
console.log(W, mode, lang, JSON.stringify(r, null, 1));
if (caps) {
  await ev("scrollTo(0, 0)"); await dors(400);
  for (let y = tel ? 500 : 780, k = 0; y < r.h && k < 6; k++) { const H = tel ? 1700 : 1500; const c = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 82, captureBeyondViewport: true, clip: { x: 0, y, width: W, height: Math.min(H, r.h - y), scale: tel ? 0.9 : 0.75 } }); if (c.data) writeFileSync(join(caps, `${mode}-${W}-${k}.jpg`), Buffer.from(c.data, "base64")); y += H; }
}
// Les boutons, un par un.
const appuie = async (sel, vu, quoi) => { const avant = await ev(vu); await ev(`(() => { const e = ${sel}; e.scrollIntoView({ block: "center" }); e.click(); })()`); await dors(1200); const apres = await ev(vu); console.log(avant !== apres ? "ok  " : "RATE", quoi, JSON.stringify([avant, apres]).slice(0, 160)); };
const q = (s) => `document.querySelector(${JSON.stringify(s)})`;
// Chaque onglet de chaque bloc : son contenu, et la meme hauteur que ses voisins.
const blocs = await ev(`(async () => { const o = {}; for (const id of [...document.querySelectorAll(".as-onglets")].map((e) => e.dataset.rangee)) { const de = () => document.querySelector('[data-rangee="' + id + '"]'); const h = [];
  for (const x of [...de().querySelectorAll(".as-seg button")].map((b) => b.dataset.onglet)) { de().scrollIntoView({ block: "center" }); de().querySelector('[data-onglet="' + x + '"]').click(); await new Promise((r) => setTimeout(r, 900)); const e = de(); h.push([x, e.dataset.onglet === x, Math.round(e.getBoundingClientRect().height), e.querySelectorAll("[data-anime-preview], [data-playlist], .as-reco h3").length, [...e.querySelectorAll("img")].filter((i) => i.complete && !i.naturalWidth).length]); } o[id] = h; } return o; })()`);
for (const [id, h] of Object.entries(blocs)) { const H = h.map((x) => x[2]), ok = h.every((x) => x[1] && x[3] && !x[4]) && (id === "amis" || Math.max(...H) - Math.min(...H) < 3); console.log(ok || !h.length ? "ok  " : "RATE", id, JSON.stringify(h)); }
const lien = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.innerText.replace(/\\s+/g, " ") + " -> " + (document.querySelector(${JSON.stringify(sel + " a[title]")})?.getAttribute("href") ?? "").replace(/^.*watch/, "")`);
if (mode !== "invite") {
  const [un, deux, neuf] = [await lien("[data-rangee=vus] .as-rg-defile > :nth-child(1) .as-large"), await lien("[data-rangee=vus] .as-rg-defile > :nth-child(2) .as-large"), await lien("[data-rangee=encours] .as-poster:has(.as-point)")];
  console.log(/num=5/.test(un) && /15 min/.test(un) ? "ok  " : "RATE", "entame : reprend", un); console.log(/num=6/.test(deux) ? "ok  " : "RATE", "fini : le suivant", deux);
  console.log(mode === "local" || /num=/.test(neuf) ? "ok  " : "RATE", "nouvel episode", neuf);
}
if (caps) for (const b of ["vus", "encours", "reco", "amis", "populaires", "films", "genre-action"]) { if (!(await ev(`!!${q(`[data-rangee=${b}]`)}`))) continue; await ev(`${q(`[data-rangee=${b}]`)}.scrollIntoView({ block: "center" })`); await dors(900); const c = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 80 }); if (c.data) writeFileSync(join(caps, `${mode}-${W}-${b}.jpg`), Buffer.from(c.data, "base64")); }
if (!tel) await appuie(q("[data-rangee=films] [data-sens=d]"), `Math.round(${q("[data-rangee=films] .as-rg-defile")}.scrollLeft)`, "fleche");
// POUR TOI : chaque reglage donne ses animes ; fleche, souris et doigt passent d'une carte, une seule, sans ouvrir de fiche.
const R = "[data-rangee=reco]", ou = `(() => { const d = ${q(R + " .as-rg-une")}; return [Math.round(d.scrollLeft / (d.children[1].offsetLeft - d.children[0].offsetLeft) * 100) / 100, location.pathname] })()`;
for (const k of await ev(`[...document.querySelectorAll("${R} .as-seg button")].map((b) => b.dataset.onglet)`)) { await ev(`${q(`${R} .as-seg [data-onglet=${k}]`)}.click()`); await dors(900); console.log("     ", k, JSON.stringify(await ev(`[...document.querySelectorAll("${R} .as-reco")].map((e) => [e.dataset.genre, e.querySelector("h3").textContent, e.querySelector(".as-bouton").textContent].join(" | "))`)).slice(0, 900)); }
if (mode !== "invite") { await ev(`${q(R + " .as-seg [data-onglet=tout]")}.click()`); await dors(700); }
const interdits = await ev(`[...document.querySelectorAll("${R} h3")].some((e) => ${JSON.stringify(jete.flatMap((x) => [x.title.romaji, x.title.english]))}.includes(e.textContent))`); console.log(interdits ? "RATE" : "ok  ", "aucun abandonne");
await ev(`${q(R + " .as-reco")}.scrollIntoView({ block: "center" })`); await dors(600);
const depart = await ev(ou); const dit = async (nom, i) => { const o = await ev(ou); console.log(o[0] === i && o[1] === depart[1] ? "ok  " : "RATE", nom, JSON.stringify(o)); };
const [cx, cy] = await ev(`(() => { const r = ${q(R + " .as-reco")}.getBoundingClientRect(); return [r.x + r.width * 0.6, r.y + 90] })()`);
if (tel) { for (const [i, nom] of [[1, "doigt : la suivante"], [2, "doigt : encore"]]) { const p = (type, x) => cdp("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: cy }] }); await p("touchStart", cx); for (let k = 1; k < 11; k++) { await p("touchMove", cx - k * 20); await dors(16); } await p("touchEnd"); await dors(1100); await dit(nom, i); } }
else {
  await ev(`${q(R + " [data-sens=d]")}.click()`); await dors(700); await dit("fleche droite", 1);
  await ev(`${q(R + " [data-sens=g]")}.click()`); await dors(700); await dit("fleche gauche", 0);
  const souris = (type, x) => cdp("Input.dispatchMouseEvent", { type, x, y: cy, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await souris("mousePressed", cx); for (let i = 1; i < 12; i++) { await souris("mouseMoved", cx - i * 25); await dors(16); } await souris("mouseReleased", cx - 275); await dors(800); await dit("souris tiree : la suivante", 1);
  await souris("mousePressed", cx); for (let i = 1; i < 4; i++) { await souris("mouseMoved", cx - i * 10); await dors(16); } await souris("mouseReleased", cx - 30); await dors(800); await dit("souris a peine tiree : reste", 1);
}
await ev(`${q("[data-rangee=moment] [data-onglet=prochainement]")}.click()`); await dors(700);
await appuie(q(".as-rappel"), `${q(".as-rappel")}.getAttribute("aria-pressed") + document.querySelectorAll("[role=dialog]").length`, "Me rappeler");
// TES AMIS REGARDENT : des episodes vus seulement ; 1 a 4 cartes remplissent la largeur, la suite defile ; photos entieres.
if (mode === "anilist") {
  const A = "[data-rangee=amis]", vues = {}; await ev(`${q(A)}.scrollIntoView({ block: "center" })`);
  for (const k of await ev(`[...document.querySelectorAll("${A} .as-seg button")].map((b) => b.dataset.onglet).concat("${AMIS.amis.length < 4 ? "tous" : ""}").filter(Boolean)`)) {
    await ev(`${q(`${A} .as-seg [data-onglet=${k}]`)}?.click()`); await dors(700);
    vues[k] = await ev(`(() => { const l = [...document.querySelectorAll("${A} .as-large")]; return { n: l.length, noms: [...new Set(l.map((e) => e.querySelector("small").innerText.replace(/,.*/, "")))], un: l[0].innerText.replace(/\\n/g, " | "), coupees: [...document.querySelectorAll("${A} small .as-ami > :first-child")].filter((e) => { const r = e.getBoundingClientRect(), m = r.width * 0.1, d = e.closest(".as-rg-defile").getBoundingClientRect(); return r.bottom + m > d.bottom + 0.5 || getComputedStyle(e.closest("small")).overflow !== "visible"; }).length, texte: getComputedStyle(l[0].querySelector(".as-ami")).fontSize, image: Math.round(l[0].querySelector(".as-carte-image").getBoundingClientRect().height), large: Math.round(l[0].getBoundingClientRect().width), vide: (() => { const d = l[0].closest(".as-rg-defile"), s = getComputedStyle(d), bord = d.clientWidth - parseFloat(s.paddingRight); const r = (d.querySelector(".as-fiche-ami") ?? l[Math.min(l.length, innerWidth < 640 ? 1 : innerWidth < 1024 ? 2 : 4) - 1]).getBoundingClientRect(); return Math.round(bord - (r.right - d.getBoundingClientRect().left + d.scrollLeft)); })(), fiche: (() => { const f = document.querySelector("${A} .as-fiche-ami"); if (!f) return null; const b = f.getBoundingClientRect(); return { h: Math.round(b.height), boutons: [...f.querySelectorAll(".as-bouton")].map((e) => e.innerText.trim() + " " + e.getAttribute("href")), logo: !!f.querySelector("h3 img"), fond: !!f.querySelector(".as-reco-fond")?.naturalWidth, sort: [...f.querySelectorAll("h3, p, .as-bouton, .as-reco-affiche")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.bottom > b.bottom - 6 || r.top < b.top + 6 || r.right > b.right - 6); }).map((e) => e.className) }; })() }; })()`);
    if (caps && /tous|Nael|Lea/.test(k)) { const c = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 85 }); writeFileSync(join(caps, `amis-${W}-${k}-${AMIS.amis.length}.jpg`), Buffer.from(c.data, "base64")); }
  }
  for (const [k, v] of Object.entries(vues)) console.log(v.n && !v.coupees && (k === "tous" ? v.n === AMIS.amis.length : v.noms.every((x) => x.includes(k))) && (Math.abs(v.vide) < 2 || (tel && v.n > 1)) && !!v.fiche === (v.n === 1 && W >= 640) && !v.fiche?.sort.length ? "ok  " : "RATE", "amis", k, JSON.stringify(v));
}
const graves = errs.filter((e) => !/Failed to load resource|fetchpriority|AniList|net::/i.test(e));
console.log(graves.length ? "ERREURS " + [...new Set(graves)].join("\n") : "sans erreur");
clearTimeout(filet); chrome.kill(); process.exit(0);
