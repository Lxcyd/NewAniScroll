/**
 * Un salon dans deux vrais navigateurs, contre un serveur LOCAL dont l'Upstash est un faux (sans Ably : seuls
 * l'entree, le suivi de l'episode et la position sont juges).
 *   BASE=http://localhost:3124 node tools/browser-check/salon.mjs
 */
import { dors, telephone } from "./telephone.mjs";

const BASE = process.env.BASE || "http://localhost:3124";
if (!/^http:\/\/localhost/.test(BASE)) throw new Error("banc local seulement");
let ko = 0;
const v = (quoi, ok, detail = "") => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${quoi}${ok ? "" : "  → " + JSON.stringify(detail)}`); };
const page = (ep, salon) => `${BASE}/en/anime/watch/154587/watch?id=megaplay-154587-${ep}&num=${ep}${salon ? `&party=${salon}` : ""}`;
const num = (t) => t.lis("new URLSearchParams(location.search).get('num')");

const [hote, invite] = await Promise.all([telephone({ pc: true, w: 1280, h: 800 }), telephone({ pc: true, w: 1280, h: 800 })]);
await Promise.all([hote.va(page(3)), invite.va(page(1))]);
await Promise.all([hote, invite].map((t) => t.attends("window.next&&window.next.router&&document.querySelector('.as-watch-page,main,#__next')", 20000)));
await dors(3000);
const poste = (route, corps) => `(async()=>{const k=Object.keys(localStorage).map(x=>{try{return JSON.parse(localStorage[x])}catch{return null}}).find(x=>x&&x.guestId);const r=await fetch('/api/v2/watch2gether/${route}',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...k,...${JSON.stringify(corps)}})});return JSON.stringify([r.status,await r.json()])})()`;
const lis = async (t, js) => JSON.parse(await t.lis(js));

const [s, cree] = await lis(hote, poste("create", { aniId: "154587", epiNumber: "3", dub: false, server: "megaplay", position: 300, positionKnown: true, paused: false }));
v("salon cree", s === 201, [s, cree]);
const salon = cree.roomId;
await hote.va(page(3, salon));
await dors(6000);
v("l'hote entre et reste sur l'episode 3", (await num(hote)) === "3", await num(hote));
const pousse = (ep) => hote.lis(`window.next.router.push(${JSON.stringify(page(ep, salon).replace(BASE, ""))}),1`);
await pousse(4);
await dors(7000);
v("il passe au 4 et y reste", (await num(hote)) === "4", await num(hote));
await pousse(5);
await dors(7000);
v("puis au 5 et y reste", (await num(hote)) === "5", await num(hote));
await invite.va(page(1, salon));
await dors(8000);
v("l'invite venu de l'episode 1 est amene au 5", (await num(invite)) === "5", await num(invite));
const [, vu] = await lis(invite, poste("join", { roomId: salon }));
v("le serveur dit la meme chose", vu.snapshot?.epiNumber === "5" && vu.members?.length === 2, [vu.snapshot, vu.members?.length]);
v("l'hote n'a pas bouge", (await num(hote)) === "5", await num(hote));
hote.ferme(); invite.ferme();
console.log(ko ? `${ko} rate(s)` : "tout passe");
process.exit(ko ? 1 : 0);
