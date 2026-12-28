// LA CARTE DES LECTEURS : qui gagne quand une copie et un visiteur se contredisent.
//   npx tsx tools/checks/check-carte.ts        (aucun reseau, aucune base)
import assert from "node:assert/strict";
import { fusionne, lisCopies } from "@/lib/db/carteLecteurs";
import { carteFraiche, DISPO_VERSION } from "@/lib/watch/dispo";

const T = 1_800_000_000; // secondes
const as = (etat: string, vu: number, plus: any = {}) => ({
  lang: "vostfr", off: 0, note: "verify:alignement-anime-sama", dir: "saison1", slug: "x", fiche: 1, nb_ep: 12,
  l: JSON.stringify([["https://ansembed.net/aslien/1", etat, vu * 1000, "https://ansembed.net/embed-abc.html"]]), ...plus,
});
const va = (etat: string, vu: number, plus: any = {}) => ({
  lang: "vostfr", off: 0, note: "verify:alignement-voir-anime", slug: "x",
  l: JSON.stringify(["u", "https://voembed.net/embed-va.html", etat, vu]), ...plus,
});
const eh = (server: string, ok: number, checked_at: number, ver: string = DISPO_VERSION) => ({ server, ok, ver, checked_at });
const AS = "animesama-ansembed-vo", VA = "voiranime-vidmoly-vo";
const carte = (a: any[], v: any[], e: any[] = [], az: any = null) => fusionne(lisCopies(1, 3, a, v, az), e, T);

let c = carte([as("vivant", T - 50)], [], [eh(AS, 0, T - 100)]);
assert.ok(c.ok.includes(AS) && !c.absent.includes(AS) && c.sources?.[AS], "copie plus recente qu'une absence : elle gagne");
assert.equal(c.sources![AS].clientExtract.embedUrl, "https://ansembed.net/embed-abc.html");
assert.equal(c.sources![AS].nextAired, true);

c = carte([as("vivant", T - 100)], [], [eh(AS, 0, T - 50)]);
assert.ok(c.absent.includes(AS) && !c.ok.includes(AS) && !c.sources?.[AS], "absence plus recente que la copie : elle gagne, adresse retiree");

c = carte([as("vivant", T - 100)], [], [eh(AS, 0, T - 50, "v0")]);
assert.ok(c.ok.includes(AS), "absence d'une ancienne version : ignoree");

c = carte([as("mort", T - 50)], []);
assert.ok(c.absent.includes(AS) && !c.sources, "lien mort : absent");

c = carte([as("inconnu", 0)], []);
assert.ok(c.probable?.includes(AS) && !c.ok.length && !c.absent.length, "lien non controle : probable, jamais ok");

c = carte([as("inconnu:503", 0)], []);
assert.ok(!c.probable && !c.absent.length, "video en reencodage : ni proposee, ni declaree absente");

c = carte([as("vivant", T, { note: "verify:ok", fiche: 2 })], []);
assert.ok(c.ok.includes(AS) && !c.sources, "correspondance non alignee : pas d'adresse directe");
c = carte([as("vivant", T, { dir: "saison1hs", note: "verify:ok" })], []);
assert.ok(!c.ok.length, "hors-serie sans preuve : ecarte");
c = carte([as("vivant", T, { dir: "saison1hs", note: "manuel : Innocence" })], []);
assert.ok(c.ok.includes(AS), "hors-serie prouve : servi");
c = carte([as("vivant", T, { lang: "vf", slug: "one-piece" })], []);
assert.ok(!c.ok.length, "one-piece VF : pistes multiples, laisse au resolveur");

c = carte([], [va("vivant", T), va("vivant", T, { lang: "vf", note: "verify:ok" })]);
assert.ok(c.ok.includes(VA) && c.sources?.[VA], "voir-anime aligne : adresse directe");
assert.ok(c.probable?.includes("voiranime-vidmoly") && !c.sources?.["voiranime-vidmoly"], "voir-anime sans preuve : probable");

c = carte([as("inconnu", 0)], [va("vivant", T)]);
assert.ok(c.ok.includes(VA) && !c.probable, "un sur dans la langue : le probable s'efface");
c = carte([as("inconnu", 0)], [va("vivant", T, { lang: "vf" })]);
assert.ok(c.probable?.includes(AS), "un sur dans une AUTRE langue : le probable reste");
c = fusionne(lisCopies(1, 3, [], [], null, true), [eh("frembed-vo", 0, T - 5)], T);
assert.ok(c.probable?.includes("frembed") && c.absent.includes("frembed-vo"), "catalogue frembed : probable, sauf absence vue");

c = fusionne(lisCopies(1, 3, [], [va("vivant", T)], null, true), [], T);
assert.ok(c.ok.includes(VA) && c.probable?.includes("frembed-vo"), "frembed au catalogue reste propose a cote d'un sur");

c = fusionne(lisCopies(1, 3, [], [va("vivant", T)], null, false, true), [], T);
assert.ok(c.absent.includes("animesama-ansembed") && c.ok.includes(VA), "fiche anime-sama copiee sans VF : ansembed VF absent");
c = fusionne(lisCopies(1, 3, [], [], null, false, true), [eh("animesama-ansembed", 1, T - 9e6)], T);
assert.ok(c.ok.includes("animesama-ansembed") && !c.absent.length, "un visiteur l'a vu jouer : il l'emporte");

// frembed : l'adresse retenue (frembed_ep) allume le chip et sert la source ; sans catalogue, rien.
const fr = { server: "frembed-vo", checked_at: T - 60, data: JSON.stringify({ streams: [{ url: "https://cdn/x/master.m3u8", directUrl: true }] }) };
c = fusionne(lisCopies(1, 3, [], [], null, true, false, [fr]), [], T);
assert.ok(c.ok.includes("frembed-vo") && c.sources?.["frembed-vo"]?.carte, "frembed retenu : ok + adresse de la carte");
assert.ok(c.probable?.includes("frembed") && !c.sources?.frembed, "l'autre chip frembed reste probable");
c = fusionne(lisCopies(1, 3, [], [], null, false, false, [fr]), [], T);
assert.ok(c.ok.includes("frembed-vo") && c.sources?.["frembed-vo"], "hors frembed_catalog (titre servi par les sondes) : la ligne retenue sert quand meme");
c = fusionne(lisCopies(139587, 3, [], [], null, false, false, [fr]), [], T);
assert.ok(!c.ok.includes("frembed-vo"), "titre retire de frembed : la ligne ne sert pas");

// Hors de la liste frembed (18/12/2026) : absent sans sonde, mais un visiteur qui l'a vu jouer gagne.
c = fusionne(lisCopies(1, 3, [], [va("vivant", T)], null, false, false, [], new Map(), true), [], T);
assert.ok(c.absent.includes("frembed") && c.absent.includes("frembed-vo") && c.ok.includes(VA), "hors liste frembed : les deux chips absents");
c = fusionne(lisCopies(1, 3, [], [], null, false, false, [], new Map(), true), [eh("frembed-vo", 1, T - 50)], T);
assert.ok(c.ok.includes("frembed-vo") && c.absent.includes("frembed"), "hors liste mais vu jouer : ok");

// Repere non controle (« inconnu:lien ») dont l'adresse est apprise (as_lien) : probable + adresse.
const inconnu = { ...as("vivant", 0), l: JSON.stringify([["https://ansembed.net/aslien/7", "inconnu:lien", 0]]) };
const appris = new Map([[7, "https://ansembed.net/embed-xyz.html"]]);
c = fusionne(lisCopies(1, 3, [inconnu], [], null, false, false, [], appris), [], T);
assert.ok(c.probable?.includes(AS) && c.sources?.[AS]?.clientExtract?.embedUrl === "https://ansembed.net/embed-xyz.html", "inconnu + as_lien : adresse servie");
c = fusionne(lisCopies(1, 3, [{ ...inconnu, note: "verify:ok", off: 1 }], [], null, false, false, [], appris), [], T);
assert.ok(!c.sources, "inconnu + as_lien mais correspondance pas sure : pas d'adresse");

c = carte([], []);
assert.deepEqual([c.ok, c.absent, c.sources], [[], [], undefined], "rien de connu (correspondance broken, anizone pas encore copie) : inconnu, pas absent");

// Sans adresse prete, la carte est relue au bout de 30 min, pas de 6 h.
const M = 1_800_000_000_000, H = 3600_000;
const avec = { ok: [AS], absent: [], sources: { [AS]: {} }, carte: M };
assert.ok(carteFraiche(avec, M + 5 * H) && !carteFraiche(avec, M + 7 * H), "carte avec adresse : 6 h");
const vide = { ok: ["megaplay"], absent: [], carte: M };
assert.ok(carteFraiche(vide, M + H / 4) && !carteFraiche(vide, M + H), "carte sans adresse : 30 min");
assert.ok(!carteFraiche({ ok: [AS], absent: [] }, M), "verdicts de visiteurs seuls : a completer");
console.log("check-carte : OK");
process.exit(0);
