// LA SYNCHRONISATION ENTRE DEUX APPAREILS : rien ne se perd, rien ne ressuscite.
//   npx tsx tools/checks/check-sync.ts        (aucun reseau, aucune base)
// Le vrai lib/list/cloudSync.ts, une fois par appareil, face a la vraie fusion du
// serveur (mergeTimed). L'horloge est simulee.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { lisRevisions, mergeTimed } from "@/lib/auth/userData";

let now = 1_800_000_000_000;
Date.now = () => now;
const G = globalThis as any;
const req = createRequire(import.meta.url);
const avance = (s: number) => (now += s * 1000);

/* ── Le compte ── */
const compte = new Map<string, { payload: any; rev: number; updatedAt: number }>();
let lectures = 0, coupe = false, panne = false;
/** Chaque envoi recu : ses categories. `perdue` : le serveur ecrit, la page n'a pas la reponse. */
const envois: string[] = [];
let perdue = false;
/** `moderne` : le serveur qui ne renvoie pas le contenu d'une revision deja connue. */
let moderne = true, demande = "", recus: Record<string, "plein" | "same"> = {}, pendant: (() => void) | null = null;
const json = (v: any, ok = true) => ({ ok, status: ok ? 200 : 500, headers: { get: () => null }, json: async () => JSON.parse(JSON.stringify(v)) });
G.fetch = async (u: string, o?: any) => {
  if (coupe) throw new TypeError("Failed to fetch");
  if (!o?.method) {
    lectures++;
    if (panne) return json({}, false);
    demande = new URL(u, "http://x").searchParams.get("revs") ?? "";
    const connues: any = moderne ? lisRevisions(demande) : {};
    recus = {};
    const data = [...compte].map(([kind, v]) => {
      const same = connues[kind] === v.rev;
      recus[kind] = same ? "same" : "plein";
      return same ? { kind, rev: v.rev, updatedAt: v.updatedAt, payload: null, same } : { kind, ...v };
    });
    const r = json({ data: JSON.parse(JSON.stringify(data)) });
    pendant?.(); pendant = null;
    return r;
  }
  const revs: any = {};
  envois.push(Object.keys(JSON.parse(o.body).entries).sort().join());
  for (const [kind, envoi] of Object.entries<any>(JSON.parse(o.body).entries)) {
    const a = compte.get(kind);
    const payload = a && ["list", "recent", "progress"].includes(kind) ? mergeTimed(kind as any, a.payload, envoi) : envoi;
    if (a && JSON.stringify(a.payload) === JSON.stringify(payload)) { revs[kind] = a.rev; continue; }
    compte.set(kind, { payload, rev: (a?.rev ?? 0) + 1, updatedAt: now });
    revs[kind] = compte.get(kind)!.rev;
  }
  if (perdue) throw new TypeError("page fermee");
  return json({ revs });
};

/* ── Un appareil : son stockage, ses evenements, sa copie du module ── */
class Stock { m = new Map<string, string>(); get length() { return this.m.size; } key(i: number) { return [...this.m.keys()][i] ?? null; } getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } }
G.CustomEvent = class extends Event {}; G.StorageEvent = class extends Event {};
let timers = new Map<number, () => void>();
let tid = 0, attente = 0;
G.setTimeout = ((f: () => void, ms = 0) => ((attente = ms), timers.set(++tid, f), tid)) as any;
G.clearTimeout = ((id: number) => void timers.delete(id)) as any;
const repos = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

function appareil() {
  const win: any = new EventTarget(), doc: any = new EventTarget();
  Object.assign(doc, { visibilityState: "visible", documentElement: { classList: { contains: () => false } } });
  const local = new Stock(), session = new Stock(), miens = new Map<number, () => void>();
  const entre = () => {
    timers = miens;
    Object.assign(G, { window: win, document: doc, localStorage: local, sessionStorage: session });
    win.localStorage = local; win.sessionStorage = session; win.location = { pathname: "/" };
    Object.defineProperty(G, "navigator", { value: { onLine: !coupe }, configurable: true });
  };
  entre();
  const chemin = req.resolve("../../lib/list/cloudSync.ts");
  delete req.cache[chemin];
  const mod = req(chemin);
  const lis = (k: string) => JSON.parse(local.getItem(k) || "{}");
  const ecris = (k: string, v: any, ev: string) => { entre(); local.setItem(k, JSON.stringify(v)); win.dispatchEvent(new Event(ev)); };
  return {
    local, mod,
    async quitte() { entre(); win.dispatchEvent(new Event("pagehide")); await repos(); },
    async cache() { entre(); doc.visibilityState = "hidden"; doc.dispatchEvent(new Event("visibilitychange")); await repos(); },
    /** La page suivante du meme navigateur : meme stockage, module neuf. */
    async recharge() { entre(); delete req.cache[chemin]; miens.clear(); const m = req(chemin); await m.pullAll().catch(() => {}); m.start(); await repos(); return miens.size; },
    async ouvre() { entre(); await mod.pullAll().catch(() => {}); mod.start(); await this.envoie(); },
    async envoie() { entre(); const dus = [...timers.values()]; timers.clear(); dus.forEach((f) => f()); await repos(); await repos(); },
    async revient() { entre(); doc.visibilityState = "visible"; doc.dispatchEvent(new Event("visibilitychange")); await repos(); await this.envoie(); },
    liste: () => Object.keys(lis("aniscroll:localList")).join(),
    fiche: (id: number) => lis("aniscroll:localList")[id],
    pose(id: number, plus: any = {}) { ecris("aniscroll:localList", { ...lis("aniscroll:localList"), [id]: { mediaId: id, progress: 0, ...lis("aniscroll:localList")[id], ...plus, updatedAt: now } }, "aniscroll:localList:change"); },
    retire(id: number) { const l = lis("aniscroll:localList"); delete l[id]; ecris("aniscroll:localList", l, "aniscroll:localList:change"); },
    vu(id: string) { ecris("artplayer_settings", { ...lis("artplayer_settings"), [id]: { createdAt: new Date(now).toISOString() } }, "aniscroll:history:change"); },
    oublie(id: string) { const l = lis("artplayer_settings"); delete l[id]; ecris("artplayer_settings", l, "aniscroll:history:change"); },
    historique: () => Object.keys(lis("artplayer_settings")).join(),
    regle(k: string, v: string) { entre(); local.setItem(k, v); win.dispatchEvent(new Event("aniscroll:titlePref:change")); },
  };
}
const surCompte = () => Object.keys(JSON.parse(compte.get("list")!.payload["aniscroll:localList"])).join();
/* tsx compile ce fichier en CommonJS ou en module selon le projet : pas d'await nu. */
async function essai() {
  const { HISTORY_EVENT } = await import("@/lib/profile/history");
  assert.equal(HISTORY_EVENT, "aniscroll:history:change", "nom de l'evenement d'historique");
  const pc = appareil(), tel = appareil();
  await pc.ouvre(); pc.pose(1); pc.pose(2); await pc.envoie();
  avance(60); await tel.ouvre();
  assert.equal(tel.liste(), "1,2", "le telephone recoit la liste");

  // 1. L'onglet du telephone reste ouvert, le PC ajoute, le telephone modifie autre chose.
  avance(600); pc.pose(3); await pc.envoie();
  avance(60); tel.pose(1, { progress: 5 }); await tel.envoie();
  assert.equal(surCompte(), "1,2,3", "une vieille copie n'efface plus l'ajout du PC");
  assert.equal(tel.liste(), "1,2,3");

  // 2. Retour au premier plan : le PC voit l'episode du telephone, sans recharger.
  avance(600); await pc.revient();
  assert.equal(pc.fiche(1).progress, 5, "relu au retour au premier plan");
  const n = lectures; avance(60); await pc.revient();
  assert.equal(lectures, n, "pas de relecture avant 5 min");

  // 3. Une suppression reste une suppression, des deux cotes.
  avance(600); pc.retire(2); await pc.envoie();
  assert.equal(surCompte(), "1,3");
  avance(600); await tel.revient();
  assert.equal(tel.liste(), "1,3", "supprime sur le PC, supprime sur le telephone");
  await tel.envoie(); avance(600); await pc.revient();
  assert.equal(pc.liste(), "1,3", "et il ne revient pas");

  // 4. Hors ligne : ajout, puis le PC ajoute aussi, puis retour du reseau.
  coupe = true; tel.pose(4); await tel.envoie(); coupe = false;
  avance(60); pc.pose(5); await pc.envoie();
  avance(600); await tel.revient(); await tel.envoie();
  assert.equal(tel.liste(), "1,3,4,5", "l'ajout hors ligne survit");
  assert.equal(surCompte(), "1,3,4,5", "et il est parti");

  // 5. Supprime ici, modifie la-bas ensuite : la modification gagne.
  avance(600); await pc.revient();
  avance(10); tel.retire(3);
  avance(10); pc.pose(3, { progress: 9 }); await pc.envoie();
  avance(30); await tel.envoie();
  assert.equal(tel.fiche(3)?.progress, 9, "retouche apres la suppression : gardee");

  // 6. Le compte repond une erreur : la vieille liste ne part pas.
  avance(600); pc.pose(6); await pc.envoie();
  avance(60); panne = true; tel.pose(1, { progress: 6 }); await tel.envoie(); panne = false;
  assert.ok(surCompte().includes("6"), "compte illisible : rien n'est ecrase");
  avance(600); await tel.revient(); await tel.envoie();
  assert.equal(tel.fiche(1).progress, 6);
  assert.equal(JSON.parse(compte.get("list")!.payload["aniscroll:localList"])[1].progress, 6, "la modification finit par partir");

  // 7. Historique : pas de ligne qui revient, pas de ligne perdue.
  pc.vu("a"); pc.vu("b"); await pc.envoie(); avance(600); await tel.revient();
  assert.equal(tel.historique(), "a,b");
  avance(600); pc.vu("c"); await pc.envoie();
  avance(30); tel.oublie("a"); await tel.envoie();
  assert.equal(tel.historique().split(",").sort().join(), "b,c", "retire ici, ajoute la-bas");
  avance(600); await pc.revient();
  assert.equal(pc.historique().split(",").sort().join(), "b,c");

  // 8. Reglage change hors ligne : il n'est pas ecrase par une valeur plus ancienne.
  pc.regle("aniscroll:titlePref", "romaji"); await pc.envoie(); avance(600); await tel.revient();
  assert.equal(tel.local.getItem("aniscroll:titlePref"), "romaji");
  avance(60); pc.regle("aniscroll:titlePref", "native"); await pc.envoie();
  avance(60); coupe = true; tel.regle("aniscroll:titlePref", "english"); await tel.envoie(); coupe = false;
  avance(600); await tel.revient(); await tel.envoie();
  assert.equal(tel.local.getItem("aniscroll:titlePref"), "english", "le dernier choix gagne");
  assert.equal(compte.get("prefs")!.payload["aniscroll:titlePref"], "english");

  // 9. Au repos, plus personne n'ecrit : pas de renvoi sans fin.
  for (let i = 0; i < 3; i++) { avance(600); await pc.revient(); avance(600); await tel.revient(); }
  const revs = JSON.stringify([...compte].map(([k, v]) => [k, v.rev]));
  for (let i = 0; i < 3; i++) { avance(600); await pc.revient(); avance(600); await tel.revient(); }
  assert.equal(JSON.stringify([...compte].map(([k, v]) => [k, v.rev])), revs, "les deux appareils convergent");
  assert.equal(pc.liste(), tel.liste());
  assert.ok(![...Object.keys(compte.get("prefs")!.payload)].some((k) => /cloud/.test(k)), "les reperes de synchro restent sur l'appareil");

  // 10. « Reglages communs » eteint sur le telephone : chacun les siens, rien ne se perd.
  const accent = (a: any) => a.local.getItem("aniscroll:accent"), joueur = (a: any) => a.local.getItem("aniscroll:playerPrefs");
  const surPrefs = () => compte.get("prefs")!.payload, surJoueur = () => compte.get("player")!.payload["aniscroll:playerPrefs"];
  const lecteur = (a: any, v: string) => { a.regle("aniscroll:rien", "1"); a.local.setItem("aniscroll:playerPrefs", v); G.window.dispatchEvent(new Event("aniscroll:playerPrefs:change")); };
  pc.regle("aniscroll:accent", "rouge"); lecteur(pc, "pc1"); await pc.envoie();
  avance(600); await tel.revient();
  assert.deepEqual([accent(tel), joueur(tel)], ["rouge", "pc1"], "communs d'office");
  // Un changement encore en attente part avant la separation.
  avance(60); tel.regle("aniscroll:accent", "vert");
  coupe = true; assert.equal(await tel.mod.separeReglages(), false, "compte injoignable : rien ne change"); coupe = false;
  assert.equal(tel.mod.reglagesAPart(), false);
  assert.equal(await tel.mod.separeReglages(), true); await tel.envoie();
  assert.equal(surPrefs()["aniscroll:accent"], "vert", "ce qui etait commun est parti");
  avance(600); await pc.revient(); assert.equal(accent(pc), "vert");
  avance(60); tel.regle("aniscroll:accent", "bleu"); lecteur(tel, "tel"); await tel.envoie();
  assert.deepEqual([surPrefs()["aniscroll:accent"], surJoueur()], ["vert", "pc1"], "le telephone n'envoie plus les siens");
  avance(60); pc.regle("aniscroll:accent", "jaune"); lecteur(pc, "pc2"); await pc.envoie();
  // Le telephone regle ses notifications sans avoir relu : il n'efface pas le jaune du PC.
  avance(60); tel.regle("aniscroll:notifPrefs", "N1"); await tel.envoie();
  assert.deepEqual([surPrefs()["aniscroll:accent"], surPrefs()["aniscroll:notifPrefs"], surJoueur()], ["jaune", "N1", "pc2"], "le reste de prefs part, les reglages du compte intacts");
  avance(600); await tel.revient();
  assert.deepEqual([accent(tel), joueur(tel)], ["bleu", "tel"], "et le telephone garde les siens");
  avance(600); await pc.revient();
  assert.deepEqual([accent(pc), pc.local.getItem("aniscroll:notifPrefs"), joueur(pc)], ["jaune", "N1", "pc2"]);
  avance(60); pc.regle("aniscroll:profileLayout", "P1"); await pc.envoie(); avance(600); await tel.revient();
  assert.equal(tel.local.getItem("aniscroll:profileLayout"), "P1", "le profil reste commun");
  avance(60); tel.pose(77); await tel.envoie(); avance(600); await pc.revient();
  assert.ok(pc.fiche(77), "la liste aussi");
  coupe = true; tel.regle("aniscroll:accent", "bleu"); assert.equal(await tel.mod.rejoinsReglages(), false); coupe = false;
  assert.deepEqual([tel.mod.reglagesAPart(), accent(tel)], [true, "bleu"], "hors ligne : toujours a part");
  avance(600); await tel.revient(); await tel.envoie();
  tel.local.setItem("aniscroll:sansCourts", "1");
  assert.equal(await tel.mod.rejoinsReglages(), true); await tel.envoie();
  assert.deepEqual([accent(tel), joueur(tel), tel.local.getItem("aniscroll:sansCourts"), tel.mod.reglagesAPart()], ["jaune", "pc2", null, false], "de nouveau ceux du compte");
  assert.deepEqual([surPrefs()["aniscroll:accent"], surJoueur()], ["jaune", "pc2"], "le compte n'a pas bouge");
  assert.ok(!Object.keys(surPrefs()).some((k) => k.startsWith("aniscroll:ici:")), "le choix reste sur l'appareil");
  avance(60); tel.regle("aniscroll:accent", "rose"); await tel.envoie(); avance(600); await pc.revient();
  assert.equal(accent(pc), "rose", "de nouveau communs dans les deux sens");
  // 11. Le choix des lecteurs suit la meme regle.
  const choix = (a: any) => a.local.getItem("aniscroll:lecteurs");
  const classe = (a: any, v: string) => { a.regle("aniscroll:rien", "1"); a.local.setItem("aniscroll:lecteurs", v); G.window.dispatchEvent(new Event("aniscroll:lecteurs:change")); };
  avance(60); classe(pc, "L1"); await pc.envoie(); avance(600); await tel.revient();
  assert.equal(choix(tel), "L1", "les lecteurs sont communs d'office");
  assert.equal(await tel.mod.separeReglages(), true);
  avance(60); classe(pc, "L2"); await pc.envoie(); avance(600); await tel.revient();
  assert.equal(choix(tel), "L1", "a part : le telephone garde ses lecteurs");
  assert.equal(await tel.mod.rejoinsReglages(), true);
  assert.equal(choix(tel), "L2", "de nouveau ceux du compte");
  // 13. Appareil neuf en conflit : la langue du compte arrive sans attendre la reponse.
  {
    const neuf = appareil();
    neuf.local.setItem("aniscroll:accent", "autre");
    const avantP = compte.get("prefs")!;
    compte.set("prefs", { ...avantP, payload: { ...avantP.payload, lang_pref_order: '["vf","vo","multi"]' } });
    const r = await neuf.mod.pullAll();
    assert.ok(r.conflicts.includes("prefs"));
    assert.deepEqual([neuf.local.getItem("lang_pref_order"), accent(neuf)], ['["vf","vo","multi"]', "autre"], "la langue vient, le reste attend le choix");
    compte.set("prefs", avantP);
    pc.regle("aniscroll:rien", "5");
  }
  // 12. L'ordre des langues suit le compte (26/12/2026 : il ne quittait jamais l'appareil).
  const langues = (a: any) => a.local.getItem("lang_pref_order");
  const VF = '["vf","vo","multi"]', VO = '["vo","vf","multi"]';
  // Regle AVANT la correction : la cle est la, sans evenement, et le compte l'ignore.
  avance(600); pc.regle("aniscroll:rien", "2"); await pc.envoie();
  pc.local.setItem("lang_pref_order", VF);
  avance(600); await pc.revient(); await pc.envoie();
  assert.equal(surPrefs().lang_pref_order, VF, "l'appareil qui la connait la donne au compte");
  avance(600); await tel.revient();
  assert.equal(langues(tel), VF, "le telephone la recoit");
  avance(60); tel.regle("aniscroll:rien", "3"); tel.local.setItem("lang_pref_order", VO); G.window.dispatchEvent(new Event("aniscroll:langPref:change")); await tel.envoie();
  avance(600); await pc.revient();
  assert.equal(langues(pc), VO, "et dans l'autre sens");
  assert.equal(await tel.mod.separeReglages(), true);
  avance(60); pc.regle("aniscroll:rien", "4"); pc.local.setItem("lang_pref_order", VF); G.window.dispatchEvent(new Event("aniscroll:langPref:change")); await pc.envoie();
  avance(600); await tel.revient();
  assert.equal(langues(tel), VO, "reglages a part : le telephone garde la sienne");
}

/* Ce qui ne redescend pas, et surtout ce qui redescend toujours. */
async function revisions() {
  const k = (a: any) => a.local.getItem("aniscroll:localList");
  const pc = appareil(), tel = appareil();
  await pc.ouvre(); pc.pose(1); pc.vu("a"); pc.regle("aniscroll:accent", "rouge"); await pc.envoie();
  avance(600); await tel.ouvre();
  assert.deepEqual([recus.list, recus.recent, recus.prefs], ["plein", "plein", "plein"], "appareil neuf : tout");
  avance(600); await tel.revient();
  assert.deepEqual([recus.list, recus.recent, recus.prefs], ["same", "same", "plein"], "deja connu : sans contenu, sauf prefs");
  const avant = k(tel);
  avance(600); await tel.revient();
  assert.equal(k(tel), avant, "rien ne bouge");
  // Revision depassee : la categorie changee redescend, elle seule.
  avance(60); pc.pose(2); await pc.envoie(); avance(600); await tel.revient();
  assert.deepEqual([recus.list, recus.recent], ["plein", "same"]);
  assert.equal(tel.liste(), "1,2");
  // Donnees locales effacees, etat commun absent, envoi en attente : tout redescend.
  tel.local.removeItem("aniscroll:localList"); avance(600); await tel.revient();
  assert.equal(recus.list, "plein"); assert.equal(tel.liste(), "1,2", "liste effacee ici : rendue par le compte");
  tel.local.removeItem("aniscroll:cloudBase"); avance(600); await tel.revient();
  assert.deepEqual([recus.list, recus.recent], ["plein", "plein"], "sans etat commun : en entier");
  assert.ok(JSON.parse(tel.local.getItem("aniscroll:cloudBase")!).list, "l'etat commun est repris");
  coupe = true; tel.pose(3); await tel.envoie(); coupe = false; avance(600); await tel.revient();
  assert.equal(recus.list, "plein", "un envoi en attente"); await tel.envoie();
  assert.equal(surCompte(), "1,2,3", "et il part");
  // Effacees PENDANT la demande : rien n'est conclu, la lecture suivante les rend.
  avance(600); await pc.revient(); avance(600); await pc.revient(); avance(600);
  pendant = () => pc.local.removeItem("aniscroll:localList"); await pc.revient();
  assert.equal(recus.list, "same"); assert.equal(k(pc), null);
  avance(600); await pc.revient(); assert.equal(pc.liste(), "1,2,3");
  // `force` et les reglages a part n'annoncent rien.
  avance(600); await pc.mod.pullAll({ force: true }); assert.equal(demande, "");
  avance(600); await tel.revient(); assert.notEqual(demande, "");
  assert.equal(await tel.mod.separeReglages(), true); avance(600); await tel.revient(); assert.equal(demande, "");
  // Deconnexion : plus aucune revision annoncee.
  await pc.envoie(); pc.regle("aniscroll:rien", "1"); await pc.envoie(); pc.mod.forget(); avance(600);
  await pc.mod.pullAll().catch(() => {}); assert.equal(demande, "", "apres une deconnexion : tout");
  assert.deepEqual(lisRevisions("list:3,prefs:x,zzz:4,recent:-1,progress:7"), { list: 3, progress: 7 });
  assert.deepEqual([lisRevisions(undefined), lisRevisions(["list:1"])], [{}, {}], "sans parametre : tout, comme avant");
}
/** Le CPU de la synchro (31/12/2026) : rien d'identique ne repart, et pas plus d'un envoi par 30 s. */
async function economies() {
  const pc = appareil();
  await pc.ouvre(); pc.pose(1); pc.vu("a"); pc.regle("aniscroll:accent", "rouge"); await pc.envoie();
  let n = envois.length;
  avance(60); pc.regle("aniscroll:accent", "rouge"); await pc.envoie();
  assert.equal(envois.length, n, "un reglage repose a l'identique repart");
  assert.equal(pc.local.getItem("aniscroll:cloudDirty"), null, "et il reste note en attente");
  avance(60); pc.regle("aniscroll:accent", "bleu"); assert.equal(attente, 5000, "le premier changement part apres 5 s");
  await pc.envoie(); assert.deepEqual(envois.slice(n), ["prefs"]);
  // Dans la foulee : on attend le reste des 30 s, et tout part ensemble.
  avance(4); pc.regle("aniscroll:accent", "vert"); assert.equal(attente, 26_000);
  avance(10); pc.pose(2); assert.equal(attente, 16_000);
  await pc.envoie(); assert.equal(envois.at(-1), "list,prefs"); n = envois.length;
  // En quittant ou en cachant la page : tout de suite.
  avance(2); pc.pose(3); await pc.quitte();
  assert.equal(envois.length, n + 1, "quitter n'envoie pas"); assert.equal(surCompte(), "1,2,3");
  avance(2); pc.pose(4); await pc.cache(); await pc.quitte();
  assert.equal(envois.length, n + 2, "cacher puis quitter envoie deux fois"); assert.equal(surCompte(), "1,2,3,4");
  // Les badges repartent toujours : le serveur les remesure.
  const badge = () => { pc.local.setItem("aniscroll:badges", '{"x":1}'); G.window.dispatchEvent(new Event("aniscroll:badges:change")); };
  badge(); await pc.envoie(); n = envois.length; badge(); await pc.envoie();
  assert.deepEqual(envois.slice(n), ["badges"]);
  // La page ferme avant la reponse : la suivante voit que le compte a deja tout.
  avance(60); perdue = true; pc.regle("aniscroll:accent", "noir"); await pc.quitte(); perdue = false;
  assert.equal(compte.get("prefs")!.payload["aniscroll:accent"], "noir"); n = envois.length;
  avance(5); await pc.recharge(); await pc.envoie();
  assert.ok(!envois.slice(n).some((e) => e.includes("prefs")), `renvoye pour rien : ${envois.slice(n)}`);
  // Un autre appareil a ecrit entre-temps : notre changement part quand meme.
  const tel = appareil(); avance(600); await tel.ouvre(); tel.regle("aniscroll:accent", "rose"); await tel.envoie();
  avance(600); await pc.revient(); assert.equal(pc.local.getItem("aniscroll:accent"), "rose");
  avance(60); pc.regle("aniscroll:accent", "noir"); await pc.envoie();
  assert.equal(compte.get("prefs")!.payload["aniscroll:accent"], "noir", "revenir a une ancienne valeur n'est plus envoye");
}
/** Un episode retire de l'historique ne revient ni du compte ni d'un autre appareil ; le revoir le ramene (02/01/2027). */
async function retire() {
  const { removeProgress, getProgress, readProgressMap } = await import("@/lib/watch/progress");
  const { episodesVus } = await import("@/lib/profile/historique");
  const pc = appareil(), tel = appareil();
  const ici = (a: typeof pc) => episodesVus(JSON.parse(a.local.getItem("aniscroll:progress") || "{}"), now).map((v) => `${v.aniId}:${v.ep}`).sort().join();
  const entre = (a: typeof pc) => a.regle("aniscroll:x", String(now)); // rend l'appareil courant
  const voit = (a: typeof pc, k: string) => {
    entre(a);
    a.local.setItem("aniscroll:progress", JSON.stringify({ ...readProgressMap(), [k]: { time: 1400, duration: 1440, watched: 1300, updatedAt: now } }));
    G.window.dispatchEvent(new Event("aniscroll:progress-tick"));
  };
  await pc.ouvre(); voit(pc, "1:1"); voit(pc, "1:2"); voit(pc, "7:1"); await pc.envoie();
  avance(600); await tel.ouvre();
  assert.equal(ici(tel), "1:1,1:2,7:1");
  entre(pc); pc.local.setItem("artplayer_settings", JSON.stringify({ 1: { aniId: 1, episode: 2, createdAt: new Date(now).toISOString() }, 7: { aniId: 7, episode: 1, createdAt: new Date(now).toISOString() } }));
  G.window.dispatchEvent(new Event("aniscroll:history:change")); await pc.envoie();
  avance(600); await tel.revient();
  // Un episode, sur le PC.
  avance(60); entre(pc); removeProgress(1, [2]);
  assert.equal(getProgress(1, 2), null); assert.equal(pc.historique(), "7", "l'autre magasin aussi");
  await pc.envoie(); assert.equal(ici(pc), "1:1,7:1");
  // Le telephone, qui a encore l'ancienne copie, envoie autre chose : rien ne revient.
  avance(60); voit(tel, "9:1"); await tel.envoie();
  avance(600); await tel.revient(); await tel.envoie(); avance(600); await pc.revient();
  assert.equal(ici(tel), "1:1,7:1,9:1", "retire sur le telephone aussi");
  assert.equal(ici(pc), "1:1,7:1,9:1", "et il ne revient pas sur le PC");
  assert.equal(tel.historique(), "7");
  // Tout l'anime, puis un appareil neuf.
  avance(60); entre(pc); removeProgress(1); await pc.envoie();
  const neuf = appareil(); avance(600); await neuf.ouvre();
  assert.equal(ici(neuf), "7:1,9:1");
  // Revu : il revient partout.
  avance(600); voit(tel, "1:2"); await tel.envoie(); avance(600); await pc.revient();
  assert.equal(ici(pc), "1:2,7:1,9:1", "revu, il reapparait");
}
async function tout() {
  await essai(); // serveur d'aujourd'hui
  compte.clear(); moderne = false; await essai(); // un serveur d'avant, qui ignore `revs`
  compte.clear(); moderne = true; await revisions();
  compte.clear(); await economies();
  compte.clear(); await retire();
  console.log("check-sync : OK");
}
tout().catch((e) => { console.error(e); process.exit(1); });
