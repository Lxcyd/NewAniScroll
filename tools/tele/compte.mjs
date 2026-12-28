/**
 * LA PIECE D'UN COMPTE (worker-tele/src/index.js, Compte) : qui entre, qui voit quoi, qui automatise.
 *   (cd worker-tele && npx wrangler dev --port 8799 --var TELE_SECRET:<32 caracteres ou plus>)
 *   TELE_SECRET=<le meme> npx tsx tools/tele/compte.mjs [http://localhost:8799]
 */
import { jetonsDe } from "../../lib/tele/jeton.ts";

const BASE = process.argv[2] || "http://localhost:8799", CLE = process.env.TELE_SECRET;
if (!CLE) throw new Error("TELE_SECRET ?");
const dors = (ms) => new Promise((r) => setTimeout(r, ms));
let ko = 0;
const v = (nom, oui, vu) => { if (!oui) ko++; console.log(`  ${oui ? "✓" : "✗"} ${nom}`, oui ? "" : JSON.stringify(vu ?? "")); };

const entre = (jeton, moi, origin = "https://dev.aniscroll.com") => new Promise((fini) => {
  const o = { recus: [], ferme: 0, dis: (m) => s.send(typeof m === "string" ? m : JSON.stringify(m)), la: (t) => o.recus.filter((m) => m.type === t), quitte: () => s.close(), ouverte: () => s.readyState === 1 };
  const s = new WebSocket(`${BASE.replace("http", "ws")}/compte?moi=${moi}`, { protocols: ["aniscroll", jeton], headers: { origin } });
  s.onopen = () => setTimeout(() => fini(o), 250);
  s.onmessage = (e) => o.recus.push(JSON.parse(e.data));
  s.onclose = (e) => { o.ferme = e.code; fini(o); };
  s.onerror = () => {};
});
const A = jetonsDe("compte-a", 0, CLE), B = jetonsDe("compte-b", 0, CLE);
const abime = (j, i) => { const p = j.split("."); p[i] = (p[i][0] === "A" ? "B" : "A") + p[i].slice(1); return p.join("."); };

console.log("jetons");
v("rien du compte dans le jeton", !/compte-a/.test(A.tele + A.manette));
v("deux comptes, deux pieces ; sessions fermees, autre piece", new Set([A, B, jetonsDe("compte-a", 1, CLE)].map((x) => x.tele.split(".")[0])).size === 3);
v("sans cle, pas de jeton", jetonsDe("compte-a", 0, "") === null && jetonsDe("compte-a", 0, "courte") === null);
const refuses = {
  "jeton vide": "x", "signature abimee": abime(A.manette, 3), "autre piece": abime(A.manette, 0),
  "role change": A.manette.replace(".manette.", ".tele."), "date repoussee": A.manette.replace(/\.(\d{13})\./, (_, d) => `.${+d + 9e9}.`),
  "expire": jetonsDe("compte-a", 0, CLE, Date.now() - 25 * 3600_000).manette, "autre cle": jetonsDe("compte-a", 0, "z".repeat(40)).manette,
};
const r = await Promise.all(Object.entries(refuses).map(async ([n, j]) => [n, await entre(j, "appareil-0")]));
for (const [n, o] of r) v(`refuse : ${n}`, o.ferme === 4401 && !o.recus.length, o);
const ailleurs = await entre(A.manette, "appareil-0", "https://exemple.com");
v("refuse : autre site", ailleurs.ferme && ailleurs.ferme !== 4404 && !ailleurs.recus.length, ailleurs);
const tot = await entre(A.manette, "appareil-tot");
v("sans tele : il attend", !tot.ferme && tot.la("bonjour")[0]?.tele === false, tot);

console.log("la piece");
const tv = await entre(A.tele, "tele-chromecast");
const [pc, tel, autre] = await Promise.all([entre(A.manette, "appareil-pc"), entre(A.manette, "appareil-tel"), entre(B.manette, "appareil-b1")]);
v("celui qui attendait est prevenu", tot.la("tele-la").length === 1, tot.recus);
tot.quitte();
v("un autre compte n'y voit rien", autre.recus.map((m) => m.type + m.tele).join() === "bonjourfalse", autre);
v("les deux appareils y sont, ensemble", !pc.ferme && !tel.ferme && pc.la("bonjour").length === 1);
v("la tele sait qui est la", tv.la("manette-la").map((m) => m.de).sort().join() === "appareil-pc,appareil-tel,appareil-tot", tv.recus);
tel.dis({ type: "bascule", de: "appareil-pc" });
await dors(150);
v("un message porte son vrai auteur", tv.la("bascule")[0]?.de === "appareil-tel", tv.la("bascule"));
v("une telecommande ne parle pas aux autres", !pc.la("bascule").length);
tv.dis({ type: "etat", temps: 12 });
await dors(150);
v("l'etat va a tous", pc.la("etat").length === 1 && tel.la("etat").length === 1);
tel.dis("pas du json"); tel.dis("null"); tel.dis({ type: "gros", x: "x".repeat(40_000) });
await dors(150);
v("un message abime ou trop gros est ignore", !tel.ferme && !tv.la("gros").length);
const tel2 = await entre(A.manette, "appareil-tel");
v("le meme appareil revient : une seule place", tel.ferme === 4410 && !tel2.ferme, tel.ferme);
pc.quitte(); await dors(200);
v("un appareil part : la tele le sait", tv.la("manette-partie").some((m) => m.de === "appareil-pc"));
const tv2 = await entre(A.tele, "tele-chromecast");
v("la tele revient : elle retrouve ses appareils", tv.ferme === 4410 && tv2.la("manette-la").map((m) => m.de).join() === "appareil-tel" && !tel2.la("tele-partie").length, tv2.recus);
const foule = await Promise.all(Array.from({ length: 41 }, (_, i) => entre(A.manette, `appareil-n${i}`)));
v("quarante appareils au plus", foule.filter((x) => !x.ferme).length === 39 && foule.filter((x) => x.ferme === 4429).length === 2, foule.map((x) => x.ferme));
tv2.dis({ type: "fin" }); await dors(300);
v("la tele s'arrete : tous le savent", tel2.la("fin").length === 1 && autre.la("fin").length === 0);
tv2.quitte();
console.log(ko ? `${ko} rouge(s)` : "compte OK");
process.exit(ko ? 1 : 0);
