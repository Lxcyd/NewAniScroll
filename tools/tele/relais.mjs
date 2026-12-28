/**
 * Le relais de tv.aniscroll.com (worker-tele/) : codes, cles, reprise, fin.
 *   (cd worker-tele && npx wrangler dev --port 8799) puis node tools/tele/relais.mjs [base]
 */
const BASE = process.argv[2] || "http://localhost:8799";
let ko = 0;
const v = (quoi, ok, d) => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${quoi}${ok ? "" : "  → " + JSON.stringify(d)}`); };
const code = async () => (await fetch(`${BASE}/api/code`, { method: "POST" })).json();
const ws = (q, origin = "https://dev.aniscroll.com") => new Promise((r) => {
  const s = new WebSocket(`${BASE.replace("http", "ws")}/ws?${q}`, { headers: { origin } });
  const o = { s, recus: [], ferme: null, attends: async (f, ms = 3000) => { for (const fin = Date.now() + ms; Date.now() < fin; await new Promise((x) => setTimeout(x, 20))) if (f(o)) return true; return false; } };
  s.onmessage = (e) => { o.recus.push(e.data === "pong" ? "pong" : JSON.parse(e.data)); r(o); };
  s.onclose = (e) => { o.ferme = e.code; r(o); };
  s.onerror = () => {};
});
const type = (t) => (o) => o.recus.some((m) => m.type === t);

const a = await code();
v("un code de 6 lettres lisibles", /^[A-HJ-NP-Z2-9]{6}$/.test(a.code) && a.cle.length === 24, a);
v("valable 10 minutes", Math.abs(a.finit - Date.now() - 600000) < 5000, a.finit);
const tot = await ws(`role=manette&code=${a.code}`);
v("sans tele a l'ecoute : refuse, code intact", tot.ferme === 4404, tot);
const tele = await ws(`role=tele&code=${a.code}&cle=${a.cle}`);
v("la tele attend", tele.recus[0]?.type === "bonjour" && !tele.recus[0].apparie, tele.recus);
v("une fausse tele est refusee", (await ws(`role=tele&code=${a.code}&cle=XXXX`)).ferme === 4404);
v("un code inconnu est refuse", (await ws("role=manette&code=ZZZZZZ")).ferme === 4404);
v("un code mal ecrit aussi", (await ws("role=manette&code=<b>")).ferme === 4404);
const tel = await ws(`role=manette&code=${a.code.toLowerCase()}`);
const cle = tel.recus[0]?.cle;
v("le telephone entre (minuscules admises)", tel.recus[0]?.type === "apparie" && cle?.length === 24, tel);
v("la tele le sait", await tele.attends(type("manette-la")));
v("le code ne sert qu'une fois", (await ws(`role=manette&code=${a.code}`)).ferme === 4409);
tel.s.send(JSON.stringify({ type: "charge", x: 1 }));
v("un ordre arrive a la tele", await tele.attends((o) => o.recus.some((m) => m.type === "charge" && m.x === 1)));
tele.s.send(JSON.stringify({ type: "etat", temps: 5 }));
v("l'etat revient au telephone", await tel.attends(type("etat")));
tel.s.send("x".repeat(40000));
tel.s.send("ping");
v("ping / pong", await tel.attends((o) => o.recus.includes("pong")));
v("un message geant est ignore", !tele.recus.some((m) => typeof m === "string" && m.length > 1000));
tel.s.close();
v("la tele voit partir le telephone", await tele.attends(type("manette-partie")));
const tel2 = await ws(`role=manette&code=${a.code}&cle=${cle}`);
v("il revient avec sa cle", tel2.recus[0]?.type === "bonjour", tel2);
v("pas avec une autre", (await ws(`role=manette&code=${a.code}&cle=MAUVAISE`)).ferme === 4404);
tel2.s.send('{"type":"quitte"}');
v("quitter ferme les deux", (await tele.attends((o) => o.ferme === 4411)) && (await tel2.attends((o) => o.ferme === 4411)), [tele.ferme, tel2.ferme]);
v("et le salon n'existe plus", (await ws(`role=manette&code=${a.code}&cle=${cle}`)).ferme === 4404);
v("un autre site n'entre pas", (await ws("role=manette&code=ABCDEF", "https://exemple.com")).ferme === 1006);
v("ni un site au nom voisin", (await ws("role=manette&code=ABCDEF", "https://xaniscroll.com")).ferme === 1006);
let trop = 0;
for (let i = 0; i < 30; i++) if ((await ws("role=manette&code=ABCDEF")).ferme === 4429) trop++;
v("les essais au hasard sont freines", trop > 0, trop);
console.log(ko ? `${ko} echec(s)` : "relais : OK");
process.exit(ko ? 1 : 0);
