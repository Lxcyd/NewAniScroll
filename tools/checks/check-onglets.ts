/**
 * LA SESSION ENTRE ONGLETS (lib/auth/sessionOnglets.ts) : une page ouverte ne fait rien relire aux
 * autres, mais une connexion, une deconnexion ou un compte modifie se voit partout.
 *   npx tsx tools/checks/check-onglets.ts
 * L'ecoute imitee ici est celle de next-auth/client/_utils.js (BroadcastChannel).
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const G = globalThis as any;
const req = createRequire(import.meta.url);
let now = 1_800_000_000_000;
Date.now = () => now;
G.StorageEvent = class extends Event {
  key: any; newValue: any;
  constructor(t: string, o: any) { super(t, { cancelable: true }); this.key = o.key; this.newValue = o.newValue; }
};
const stock = new Map<string, string>();
const onglets: any[] = [];
let serveur: any = null; // ce que dit /api/auth/session
let lectures = 0, tour = 0;
const file: (() => void)[] = [];
const vide = () => { while (file.length) { if (++tour > 200) throw new Error("les onglets se relancent sans fin"); file.shift()!(); } };

function onglet() {
  const win: any = new EventTarget();
  const entre = () => {
    G.window = win;
    G.localStorage = {
      getItem: (k: string) => stock.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (stock.get(k) === v) return;
        stock.set(k, v);
        for (const o of onglets) if (o.win !== win) file.push(() => { o.entre(); o.win.dispatchEvent(new G.StorageEvent("storage", { key: k, newValue: v })); });
      },
    };
  };
  entre();
  const chemin = req.resolve("../../lib/auth/sessionOnglets.ts");
  delete req.cache[chemin];
  const mod = req(chemin);
  const o: any = {
    win, entre, vu: undefined,
    lit(annonce: boolean) {
      entre(); lectures++;
      const s = serveur && { user: { ...serveur }, expires: String(now + lectures) };
      if (annonce) G.localStorage.setItem("nextauth.message", JSON.stringify({ event: "session", data: { trigger: "getSession" }, timestamp: now + lectures }));
      o.vu = s?.user?.nom ?? null;
      mod.noteSession(s);
    },
    deconnecte() { entre(); serveur = null; G.localStorage.setItem("nextauth.message", JSON.stringify({ event: "session", data: { trigger: "signout" }, timestamp: ++now })); o.lit(false); },
  };
  win.addEventListener("storage", (e: any) => {
    if (e.key !== "nextauth.message") return;
    const m = JSON.parse(e.newValue ?? "{}");
    if (m?.event === "session" && m?.data) o.lit(false);
  });
  onglets.push(o);
  return o;
}
const compte = (f: () => void) => { const n = lectures; now += 60_000; tour = 0; f(); vide(); return lectures - n; };

serveur = { nom: "Ana", avatar: 1 };
const o = [onglet(), onglet(), onglet(), onglet()];
o.forEach((x) => compte(() => x.lit(true)));
assert.equal(compte(() => o[0].lit(true)), 1, "une page ouverte fait relire les autres onglets");
assert.equal(compte(() => o[2].lit(true)), 1);

compte(() => o[1].deconnecte());
assert.deepEqual(o.map((x) => x.vu), [null, null, null, null], "la deconnexion ne se voit pas partout");
serveur = { nom: "Bob", avatar: 1 };
compte(() => o[3].lit(true)); // connexion : la page se recharge
assert.deepEqual(o.map((x) => x.vu), ["Bob", "Bob", "Bob", "Bob"], "la connexion ne se voit pas partout");
serveur = { nom: "Bobby", avatar: 2 };
compte(() => o[0].lit(true)); // update() apres un changement de pseudo ou d'avatar
assert.deepEqual(o.map((x) => x.vu), ["Bobby", "Bobby", "Bobby", "Bobby"]);
assert.equal(compte(() => o[0].lit(true)), 1, "et le calme revient");

// Un onglet neuf, pendant sa propre premiere lecture, n'en lance pas une seconde.
const neuf = onglet();
assert.equal(compte(() => o[0].lit(true)), 1);
compte(() => neuf.lit(true));
// Un onglet qui a rate le changement (signal perdu) se rattrape a la page suivante.
serveur = { nom: "Zoe" };
onglets.splice(1, 1);
compte(() => o[0].lit(true));
onglets.push(o[1]);
compte(() => o[0].lit(true));
assert.equal(o[1].vu, "Zoe", "un onglet en retard le reste");
console.log("check-onglets : OK");
