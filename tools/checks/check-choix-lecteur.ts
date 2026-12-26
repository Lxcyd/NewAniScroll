/** Lecteurs preferes et interdits : la page (langPref), la preparation (serveurAnticipe) et le
    script du <head> doivent ouvrir LE MEME lecteur (lib/prefs/lecteursPref.ts). */
import assert from "node:assert/strict";
import vm from "node:vm";

const magasin = new Map<string, string>();
const localStorage = { getItem: (k: string) => magasin.get(k) ?? null, setItem: (k: string, v: string) => void magasin.set(k, String(v)), removeItem: (k: string) => void magasin.delete(k) };
const G = globalThis as any;
G.window = Object.assign(new EventTarget(), { localStorage, location: { hostname: "aniscroll.com" } });
G.localStorage = localStorage;
// Ce navigateur ne lit pas le HLS natif : anizone est hors jeu.
G.document = { createElement: () => ({ canPlayType: () => "" }) };

async function main() {
  const { getEffectiveLangOrder, pickServerForLangs, setLangOrder } = await import("../../lib/prefs/langPref");
  const L = await import("../../lib/prefs/lecteursPref");
  const { memoriseChoix } = await import("../../lib/watch/earlyPick");
  const { serveurAnticipe, EARLY_SOURCE_SCRIPT } = await import("../../lib/watch/earlySource");
  const { getAnimeServer, setAnimeServer } = await import("../../lib/prefs/animeServerPref");
  const { setAnimeLang } = await import("../../lib/prefs/animeLangPref");
  const { getAnimeHost, rememberAnimeHost } = await import("../../lib/prefs/animeHostMemory");
  const { shouldShowServer } = await import("../../lib/watch/serverVisibility");
  const { candidats } = await import("../../lib/tele/source");
  let n = 0;
  const est = (a: unknown, b: unknown, quoi: string) => { n++; assert.deepEqual(a, b, quoi); };
  type Dispo = { ok: string[]; absent: string[] } | null;

  /** Le lecteur que demande le script du <head>. */
  const tete = (dispo: Dispo) => {
    let vu = "";
    const w: any = { __asDispo: dispo };
    const location = { pathname: "/fr/anime/watch/21/x", search: "?num=1" };
    vm.runInNewContext(EARLY_SOURCE_SCRIPT, { window: w, location, localStorage, sessionStorage: localStorage, URLSearchParams, URL, JSON, Date, Math, Response, Promise,
      document: { createElement: () => ({ canPlayType: () => "" }) }, HTMLMediaElement: function () {}, navigator: { userAgent: "Chrome/142" },
      fetch: (u: string) => { vu ||= new URLSearchParams(u.split("?")[1]).get("server") || ""; return new Promise(() => {}); } });
    return vu;
  };
  /** Ce que la page retient, puis les trois reponses, qui doivent etre la meme. */
  const ouvre = (dispo: Dispo = null) => {
    const ordre = getEffectiveLangOrder(21);
    const liste: string[] = [];
    for (let s; (s = pickServerForLangs(ordre, { failed: new Set(liste), sansInterdits: true })); ) liste.push(s);
    memoriseChoix(liste);
    const failed = new Set(dispo?.absent);
    const page = getAnimeServer(21) || getAnimeHost(21) || (dispo?.ok.length ? pickServerForLangs(ordre, { failed, confirmed: new Set(dispo.ok) }) : null) || pickServerForLangs(ordre, { failed });
    est(serveurAnticipe(21, null, dispo), page, "la preparation suit la page");
    est(tete(dispo), page, "le script du <head> suit la page");
    return page;
  };
  const regle = (p: object) => L.setLecteurs({ ...L.LECTEURS_DEFAUT, ...p });

  setLangOrder(["vf", "vo", "multi"]);
  est(L.LECTEURS.map((l) => l.nom).sort(), ["Anizone", "Ansembed", "Frembed", "Megaplay", "Vidmoly"], "cinq lecteurs, une fois chacun");
  est(ouvre(), "frembed", "Auto : le plus rapide de la premiere langue lisible ici, comme avant");

  regle({ auto: false, ordre: ["voiranime", "animesama"] });
  est(ouvre(), "voiranime-vidmoly", "l'ordre choisi");
  est(ouvre({ ok: ["frembed"], absent: ["voiranime-vidmoly", "animesama-ansembed"] }), "frembed", "les lecteurs non classes suivent");
  regle({ auto: false, ordre: ["megaplay"] });
  est(ouvre(), "frembed", "la langue passe avant le lecteur");
  regle({ auto: true, ordre: ["voiranime"] });
  est(ouvre(), "frembed", "en Auto, l'ordre garde ne compte pas");

  regle({ interdits: ["frembed"] });
  est(ouvre(), "animesama-ansembed", "interdit : jamais d'office, meme en Auto");
  est(ouvre({ ok: ["frembed"], absent: [] }), "animesama-ansembed", "present mais interdit : un inconnu d'abord");
  est(shouldShowServer({ id: "frembed" }, "x", new Set(["frembed"])), false, "pas dans le selecteur");
  est(shouldShowServer({ id: "frembed" }, "frembed", new Set()), true, "sauf s'il joue");
  est(pickServerForLangs(["vf", "vo", "multi"], { failed: new Set(["animesama-ansembed", "voiranime-vidmoly"]) }), "animesama-ansembed-vo", "une autre langue avant un interdit");
  const autres = ["animesama-ansembed", "voiranime-vidmoly", "animesama-ansembed-vo", "voiranime-vidmoly-vo", "megaplay"];
  est(pickServerForLangs(["vf", "vo", "multi"], { failed: new Set(autres) }), "frembed", "dernier recours");
  est(pickServerForLangs(["vf", "vo", "multi"], { failed: new Set(autres), sansInterdits: true }), null, "jamais prepare");
  est(candidats("animesama-ansembed", "page").at(-1), "frembed", "la tele aussi le garde pour la fin");

  setAnimeServer(21, "frembed");
  est(ouvre(), "animesama-ansembed", "retenu pour l'anime, mais interdit");
  regle({});
  est(ouvre(), "frembed", "autorise de nouveau : le choix revient");
  setAnimeServer(21, "voiranime-vidmoly");
  regle({ auto: false, ordre: ["animesama"] });
  est(ouvre(), "voiranime-vidmoly", "le choix fait pour un anime passe devant l'ordre");
  magasin.delete("aniscroll:animeServer");

  regle({});
  rememberAnimeHost(21, "voiranime-vidmoly");
  est(ouvre(), "voiranime-vidmoly", "Auto : celui qui a marche la derniere fois");
  regle({ auto: false, ordre: ["animesama"] });
  est(ouvre(), "animesama-ansembed", "un ordre choisi passe devant ce souvenir");
  magasin.delete("aniscroll:animeHost");

  // SNK, 26/12/2026 : un VOSTFR lance une fois ne passe plus devant la VF preferee.
  rememberAnimeHost(21, "voiranime-vidmoly-vo");
  regle({});
  est(ouvre(), "frembed", "le souvenir d'un VOSTFR ne bat pas la VF en premier");
  rememberAnimeHost(21, "voiranime-vidmoly-vo", true);
  est(ouvre(), "voiranime-vidmoly-vo", "sauf si la VF n'existait pas");
  const vieux = JSON.parse(magasin.get("aniscroll:animeHost")!);
  vieux[21].at -= 4 * 86_400_000;
  magasin.set("aniscroll:animeHost", JSON.stringify(vieux));
  est(ouvre(), "frembed", "et la VF est redemandee au bout de trois jours");
  rememberAnimeHost(21, "voiranime-vidmoly-vo", true);
  est(ouvre(), "voiranime-vidmoly-vo", "un repli confirme se redate");
  setLangOrder(["vo", "vf", "multi"]);
  rememberAnimeHost(21, "voiranime-vidmoly-vo");
  est(ouvre(), "voiranime-vidmoly-vo", "VOSTFR en premier : le souvenir compte");
  setLangOrder(["vf", "vo", "multi"]);
  setAnimeServer(21, "voiranime-vidmoly-vo");
  est(ouvre(), "voiranime-vidmoly-vo", "un lecteur choisi a la main reste prioritaire");
  magasin.delete("aniscroll:animeServer");
  setAnimeLang(21, "vo");
  est(ouvre(), "voiranime-vidmoly-vo", "comme la langue choisie sur la fiche");
  magasin.delete("aniscroll:animeLang");
  magasin.delete("aniscroll:animeHost");

  regle({ interdits: L.LECTEURS.map((l) => l.id) });
  est(L.getLecteurs().interdits, [], "tout interdire n'interdit rien");
  regle({ ordre: ["frembed", "frembed", "sibnet"], interdits: ["sibnet"] });
  est([L.getLecteurs().ordre, L.getLecteurs().interdits], [["frembed"], []], "doublons et lecteurs retires ignores");

  magasin.delete("lang_pref_order");
  regle({ interdits: ["animesama"] });
  est(ouvre(), "frembed", "sans langues classees, un interdit compte quand meme");

  magasin.delete(L.LECTEURS_KEY);
  magasin.set("preferred_server", "voiranime-vidmoly-vo");
  est(L.getLecteurs(), { auto: false, ordre: ["voiranime"], interdits: [] }, "l'ancien « serveur par defaut » est repris");
  est(magasin.has("preferred_server"), false, "une seule fois");
  regle({});
  est(L.getLecteurs().auto, true, "revenir en Auto tient");
  magasin.delete(L.LECTEURS_KEY);
  magasin.set("preferred_server", "sibnet-mort");
  est([L.getLecteurs(), magasin.has("preferred_server")], [L.LECTEURS_DEFAUT, false], "un lecteur retire ne laisse rien");
  console.log(`check-choix-lecteur : OK (${n} cas)`);
}
main().catch((e) => { console.error(e); process.exit(1); });
