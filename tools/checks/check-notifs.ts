// CE QUE LA CLOCHE SIGNALE (lib/notifications/regles.ts).
//   npx tsx tools/checks/check-notifs.ts        (aucun reseau, aucune base)
import assert from "node:assert/strict";
import { cleEpisode, doublons, faits, perimees, sansRedite, suisVf, vfDues, vfNees, vfNeuves, type Entree, type Fiche, type Suite, type Suivi } from "@/lib/notifications/regles";
import { lisAdresse, sansAdresse } from "@/lib/notifications/adresseAppui";
import { adresseDe, chargeDe, gestes, lienDe, mots, pageDe } from "@/lib/notifications/textes";
import { corpsDe } from "@/lib/notifications/envoi";
import { APPLE_DEPUIS, GENRES, type Genre, type Notif } from "@/lib/notifications/types";
import { DEFAULT_NOTIF_PREFS as D, sortiesDe, sortiesVoulues, type NotifPrefs } from "@/lib/prefs/notifPrefs";
import { essaisDe, remplissage } from "@/lib/notifications/essais";
import { FILTRES } from "@/lib/notifications/types";

const J = 86_400_000;
const T = 1_800_000_000_000;
const o = (id: number) => ({ id, titre: { romaji: `A${id}` } });
const e = (id: number, statut: string, vus: number, jours: number | null = 1): Entree => ({ statut, vus, activite: jours == null ? null : T - jours * J, oeuvre: o(id) });
const air = (sortis: number | null, debut = 40): Fiche => ({ statut: "RELEASING", episodes: 12, sortis, debut: T - debut * J });
const suite = (statut: string, debut: number | null): Suite => ({ oeuvre: o(9), fiche: { statut, episodes: 12, sortis: null, debut: debut == null ? null : T - debut * J } });
const cles = (x: { l?: Entree[]; f?: [number, Fiche][]; s?: [number, Suite | null][]; suivis?: Suivi[]; r?: Partial<NotifPrefs> }) =>
  faits({ entrees: x.l ?? [], suivis: x.suivis ?? [], fiches: new Map(x.f ?? []), suites: new Map(x.s ?? []), reglages: { ...D, ...x.r }, maintenant: T }).map((n) => n.cle);
let n = 0;
const est = (vu: unknown, attendu: unknown, quoi: string) => (n++, assert.deepEqual(vu, attendu, quoi));

/* Les reglages d'office demandes par Luc le 24/12/2026. */
est([D.newEpisode, D.nextSeason, D.announced, D.resume, D.oldSequel, D.recentDays], [true, true, false, false, false, 30], "reglages d'office");

/* Nouvel episode */
const un = (jours: number | null, r?: Partial<NotifPrefs>) => cles({ l: [e(1, "CURRENT", 7, jours)], f: [[1, air(8)]], r });
est(un(1), ["episode:1:8"], "regardee hier");
est(un(29), ["episode:1:8"], "il y a 29 jours");
est(un(31), [], "il y a 31 jours");
est(un(31, { recentDays: 90 }), ["episode:1:8"], "31 jours, reglee sur 3 mois");
est(un(8, { recentDays: 7 }), [], "8 jours, reglee sur 1 semaine");
est(un(900, { recentDays: 0 }), ["episode:1:8"], "toujours");
est(un(null), [], "import sans date de visionnage : inconnue, donc rien");
est(un(1, { newEpisode: false }), [], "eteint");
est(cles({ l: [e(1, "CURRENT", 8)], f: [[1, air(8)]] }), [], "deja vu");
est(cles({ l: [e(1, "CURRENT", 5)], f: [[1, air(8)]] }), ["episode:1:8"], "3 de retard : encore par episode");
est(cles({ l: [e(1, "CURRENT", 4)], f: [[1, air(8)]] }), ["episode:1:retard"], "4 de retard : une seule carte");
est(cles({ l: [e(1, "CURRENT", 4)], f: [[1, air(9)]] }), ["episode:1:retard"], "et la meme la semaine suivante");
est(cles({ l: [e(1, "CURRENT", 7)], f: [[1, air(null)]] }), [], "diffusion inconnue");
est(cles({ l: [e(1, "PAUSED", 7)], f: [[1, air(8)]] }), [], "en pause");

/* « Langue qui me previent » */
{
  const vf = (langue: NotifPrefs["langue"], neuves: [number, number][], vus = 7, r: Partial<NotifPrefs> = {}, jours = 1) =>
    faits({ entrees: [e(1, "CURRENT", vus, jours)], suivis: [], fiches: new Map([[1, air(8)]]), suites: new Map(), vf: new Map(neuves), reglages: { ...D, langue, ...r }, maintenant: T }).map((x) => x.cle);
  est(D.langue, "vostfr", "VOSTFR d'office");
  est(vf("vostfr", [[1, 8]]), ["episode:1:8"], "VOSTFR : la VF ne dit rien");
  est(vf("vf", []), [], "VF seule : la diffusion ne dit rien");
  est(vf("vf", [[1, 8]]), ["vf:1:8"], "VF seule");
  est(vf("deux", [[1, 8]]), ["episode:1:8", "vf:1:8"], "les deux");
  est(vf("vf", [[1, 7]]), [], "VF d'un episode deja vu");
  est(vf("vf", [[1, 8]], 2), ["vf:1:retard"], "loin derriere : une seule carte");
  est(vf("vf", [[1, 8]], 7, { newEpisode: false }), [], "nouveaux episodes eteints");
  est(vf("vf", [[1, 8]], 7, {}, 31), [], "plus regardee depuis 31 jours");
  const a = suisVf({}, new Map([[1, 5], [2, 0]]), T);
  est([...vfNeuves(a, T)], [], "premier regard : muet");
  est([...vfNeuves(suisVf(a, new Map(), T + 1), T + 1)], [], "base muette : rien n'est affirme");
  const b = suisVf(a, new Map([[1, 6], [2, 1]]), T + J);
  est([...vfNeuves(b, T + J)], [[1, 6], [2, 1]], "arrivees depuis, meme la toute premiere VF");
  est([...vfNeuves(suisVf(b, new Map([[1, 4]]), T + 2 * J), T + 2 * J)].find((x) => x[0] === 1), [1, 6], "une copie qui perd un episode ne le refait pas arriver");
  est([...vfNeuves(b, T + 16 * J)], [], "16 jours : plus une nouvelle");
  const n8 = faits({ entrees: [e(1, "CURRENT", 7)], suivis: [], fiches: new Map(), suites: new Map(), vf: new Map([[1, 8]]), reglages: { ...D, langue: "vf" }, maintenant: T });
  est(perimees(n8, [], [e(1, "CURRENT", 8)]), ["vf:1:8"], "vu : la carte s'en va");
  /* Les deux interrupteurs */
  for (const [so, v] of [[true, false], [false, true], [true, true], [false, false]] as const) est(sortiesDe(sortiesVoulues(so, v)), { sortie: so, vf: v }, `interrupteurs ${so} ${v}`);
  est(sortiesDe(D), { sortie: true, vf: false }, "d'office : la sortie, pas la VF");
  /* « A voir » : la toute premiere VF, une seule carte */
  const av = (nees: number[], r: Partial<NotifPrefs>, statut = "PLANNING", jours = 400) =>
    faits({ entrees: [e(1, statut, 0, jours)], suivis: [], fiches: new Map(), suites: new Map(), vf: new Map([[1, 3]]), vfNees: new Set(nees), reglages: { ...D, ...r }, maintenant: T }).map((x) => x.cle);
  est(av([1], { langue: "vf" }), ["vf-arrive:1"], "A voir : la VF arrive, sans limite de jours");
  est(av([1], { langue: "deux", recentDays: 1 }), ["vf-arrive:1"], "les deux aussi");
  est(av([1], {}), [], "VF eteinte");
  est(av([], { langue: "vf" }), [], "la VF etait deja la : pas de carte par episode");
  est([...vfNees(b, T + J)], [2], "seule la premiere VF compte");
  const c = suisVf(b, new Map([[2, 2]]), T + 2 * J);
  est([[...vfNees(c, T + 2 * J)], [...vfNees(c, T + 16 * J)]], [[2], []], "l'episode 2 ne la refait pas arriver, puis elle est ancienne");
  est(vfDues([1, 2], [3, 4], { 1: [0, 0, T - 4 * 3_600_000], 2: [0, 0, T - 1000], 3: [0, 0, T - 5 * 3_600_000] }, T, 9), [1, 4], "En cours toutes les 3 h, A voir tous les jours");
  est(vfDues([1, 2], [3], {}, T, 2), [1, 2], "En cours d'abord");
}

/* « Ajouter un rappel » : un episode, une notification */
const rap = (sortLe: number | null, ep = 8): Suivi => ({ ep, sortLe, oeuvre: o(1) });
est(cles({ suivis: [rap(T - 1)] }), ["episode:1:8"], "rappel, hors de la liste");
est(cles({ suivis: [rap(T + 1)] }), [], "pas encore l'heure, ou repousse");
est(cles({ suivis: [rap(null)] }), [], "sans date, ou AniList muet");
est(cles({ suivis: [rap(T - 1, 12)], f: [[1, { ...air(12), statut: "FINISHED" }]] }), ["episode:1:12"], "le dernier de la saison");
est(cles({ suivis: [rap(T - 1)], r: { newEpisode: false } }), ["episode:1:8"], "meme si « Nouvel episode » est eteint");
est(cles({ l: [e(1, "CURRENT", 7)], suivis: [rap(T - 1)], f: [[1, air(8)]] }), ["episode:1:8"], "deja dans la liste : une seule");
est(cles({ l: [e(1, "CURRENT", 7)], f: [[1, air(8)]] }), [cleEpisode(1, 8)], "le rappel eteint, la meme cle : rien de neuf");
const enRetard = faits({ entrees: [e(1, "CURRENT", 1)], suivis: [], fiches: new Map([[1, air(8)]]), suites: new Map(), reglages: D, maintenant: T });
est(sansRedite(enRetard, new Set([cleEpisode(1, 8)])), [], "loin derriere : le rappel l'a deja dit");
est(sansRedite(enRetard, new Set([cleEpisode(1, 7)])).length, 1, "l'episode d'apres se dit");
{ // celui qui manque dans la cloche passe d'abord : la pastille monte
  const [a, b, c] = essaisDe("resume", 3, T).map((x) => String(x.oeuvre!.id));
  for (let i = 0; i < 10; i++) est(String(essaisDe("resume", 1, T, [a, c])[0].oeuvre!.id), b, "essai pas deja dans la cloche");
  est(essaisDe("resume", 1, T, [a, b, c]).length, 1, "tous deja la : il en part un quand meme");
}
for (const f of ["tout", ...FILTRES] as const) est(new Set(essaisDe(f, 3, T).map((x) => x.oeuvre?.id ?? x.ami!.nom)).size, 3, `trois essais differents : ${f}`);

/* Suites */
const s = (x: Suite | null, r?: Partial<NotifPrefs>, l: Entree[] = []) => cles({ l: [e(1, "COMPLETED", 12, 300), ...l], s: [[1, x]], r });
est(s(suite("NOT_YET_RELEASED", null)), [], "Chainsaw Man 2027 : rien d'office");
est(s(suite("NOT_YET_RELEASED", -400), { announced: true }), ["annonce:9"], "annoncee, si on le demande");
est(s(suite("RELEASING", 3)), ["suite:9"], "sortie il y a 3 jours");
est(s(suite("RELEASING", -1)), [], "marquee en diffusion, mais demain");
est(s(suite("FINISHED", 59)), ["suite:9"], "59 jours");
est(s(suite("FINISHED", 61)), [], "61 jours : vieille");
est(s(suite("FINISHED", 61), { oldSequel: true }), ["existe:9"], "vieille, si on le demande");
est(s(suite("RELEASING", 3), {}, [e(9, "PLANNING", 0)]), [], "deja dans la liste");
est(s(suite("CANCELLED", null), { oldSequel: true }), [], "annulee");
est(s(null), [], "pas de suite");
est(cles({ l: [e(1, "COMPLETED", 12), e(2, "COMPLETED", 12)], s: [[1, suite("RELEASING", 3)], [2, suite("RELEASING", 3)]] }), ["suite:9"], "une suite pour deux animes : une carte");

/* A voir, saison complete */
est(cles({ l: [e(1, "PLANNING", 0, null)], f: [[1, air(1, 2)]] }), ["avoir:1"], "A voir commence");
est(cles({ l: [e(1, "PLANNING", 0, null)], f: [[1, air(0, -2)]] }), [], "pas encore");
est(cles({ l: [e(21, "PLANNING", 0, null)], f: [[21, air(1160, 9000)]] }), [], "One Piece dans A voir : pas une nouvelle");
const fini = (jours: number): Fiche => ({ statut: "FINISHED", episodes: 12, sortis: 12, debut: T - 100 * J, fin: T - jours * J });
est(cles({ l: [e(1, "PLANNING", 0, null)], f: [[1, fini(2)]] }), ["complete:1"], "saison finie, a voir");
est(cles({ l: [e(1, "CURRENT", 9)], f: [[1, fini(2)]] }), ["complete:1"], "saison finie, il en reste");
est(cles({ l: [e(1, "CURRENT", 12)], f: [[1, fini(2)]] }), [], "finie et vue");
est(cles({ l: [e(1, "PLANNING", 0, null)], f: [[1, fini(20)]] }), [], "finie il y a 20 jours");

/* A reprendre */
est(cles({ l: [e(1, "PAUSED", 5, 60)] }), [], "a reprendre : eteint d'office");
est(cles({ l: [e(1, "PAUSED", 5, 60)], r: { resume: true } }), ["reprendre:1"], "allume");
est(cles({ l: [e(1, "PAUSED", 5, 3)], r: { resume: true } }), [], "trop tot");

/* Ce qui ne dit plus rien s'en va */
const c = (genre: Genre, id: number, x: Partial<Notif> = {}): Notif => ({ cle: `${genre}:${id}:${x.ep ?? ""}`, genre, creeLe: T, oeuvre: o(id), ...x });
est(perimees([c("episode", 1, { ep: 8 })], [], [e(1, "CURRENT", 8)]), ["episode:1:8"], "episode vu entre-temps");
est(perimees([c("episode", 1, { ep: 8 })], [], [e(1, "CURRENT", 7)]), [], "pas encore vu, AniList muet : elle reste");
est(perimees([c("episode", 1, { ep: 8 })], [c("episode", 1, { ep: 9 })], [e(1, "CURRENT", 7)]), ["episode:1:8"], "remplacee par la suivante");
est(perimees([c("episode", 1, { ep: 8 })], [c("episode", 2, { ep: 9 })], []), [], "un autre anime ne la remplace pas");
est(perimees([c("episode", 1, { ep: 8, test: true })], [], [e(1, "CURRENT", 20)]), [], "les tests restent");
est(perimees([c("suite-debut", 9, { ep: 1 })], [], [e(9, "CURRENT", 1)]), ["suite-debut:9:1"], "suite commencee");

/* Un anime, une carte : la plus recente (Luc, lot 3) */
const d = (...l: Notif[]) => [...doublons(l)];
est(d(c("episode", 1, { ep: 8 }), { ...c("episode", 1, { ep: 9 }), creeLe: T + 1 }), ["episode:1:8"], "la plus recente reste");
est(d(c("suite-debut", 1, { ep: 1 }), { ...c("episode", 1, { ep: 2 }), creeLe: T - 1 }), ["episode:1:2"], "meme de genres differents");
est(d(c("episode", 1, { ep: 8 }), c("episode", 2, { ep: 8 })), [], "deux animes, deux cartes");
est(d(c("episode", 1, { ep: 8 }), { ...c("episode", 1, { ep: 9, test: true }), creeLe: T + 1 }), [], "un essai n'en chasse pas une vraie");
est(d({ ...c("ami-invite", 1), ami: { nom: "A", tag: "1" } }, { ...c("ami-invite", 1), cle: "b", ami: { nom: "B", tag: "2" } }), [], "deux amis, deux cartes");

/* Les boutons */
const retard = faits({ entrees: [e(21, "CURRENT", 1157)], suivis: [], fiches: new Map([[21, { ...air(1160, 9000), episodes: null }]]), suites: new Map(), reglages: D, maintenant: T })[0];
est([mots(retard, "fr").action, /num=1158$/.test(lienDe(retard)), pageDe(retard)], ["Reprendre à l’épisode 1158", true, "/en/anime/21"], "trois de retard");
est(mots(c("episode", 1, { ep: 8, n: 1 }), "fr").action, "Regarder l’épisode 8", "a jour");
est(mots(c("saison-complete", 1, { ep: 9, n: 12 }), "fr").action, "Continuer à l’épisode 9", "saison entamee");
est(mots(c("saison-complete", 1, { ep: 1, n: 12 }), "fr").action, "Commencer", "saison pas commencee");
est(gestes(c("ami-demande", 1), "fr"), { principal: "accepte", second: { geste: "refuse", mot: "Refuser" } }, "demande d'ami");
est(gestes(c("suite-annoncee", 1), "fr"), { principal: "liste" }, "suite annoncee");

/* Chaque genre a ses mots et une adresse du site, dans les deux langues. */
for (const genre of Object.keys(GENRES) as Genre[])
  for (const l of ["fr", "en"] as const) {
    const x = c(genre, 1, { ep: 2, n: 12, ami: { nom: "Haru", tag: "0" } });
    const m = mots(x, l);
    assert.ok(m.etiquette && m.phrase && m.action && !/undefined|null|NaN/.test(m.phrase), `${genre} ${l} : ${m.phrase}`);
    assert.match(lienDe(x), /^\/en/);
  }
est(lienDe(c("reprendre", 1, { ep: 9 })).includes("10"), true, "reprendre : l'episode d'apres");
est(lienDe({ ...c("episode", 1), lien: "//evil.example" }).startsWith("/en"), true, "jamais une autre adresse");
const faux = remplissage(T);
est(new Set(faux.map((x) => x.n.cle)).size, faux.length, "essais : cles uniques");
/* Le format d'Apple : iPhone seulement, a jour ; l'adresse entiere ; sous le plafond une fois la carte otee. */
{
  const c = chargeDe(faux[0].n, "fr");
  const ios = { sorte: "ios" as const, origine: "https://x.example", vu_le: APPLE_DEPUIS };
  const a = corpsDe(ios, c) as any;
  est([a.web_push, a.mutable, a.notification.navigate, a.notification.tag, a.notification.data.titre], [8030, undefined, new URL(c.lien, "https://x.example").href, faux[0].n.cle, c.titre], "iPhone : format d'Apple, l'etiquette est la cle");
  for (const autre of [{ ...ios, sorte: "pc" as const }, { ...ios, sorte: "android" as const }, { ...ios, vu_le: APPLE_DEPUIS - 1 }, { ...ios, origine: "" }]) est(corpsDe(autre, c), c, "les autres : inchange");
  for (const x of faux) assert.ok(Buffer.byteLength(JSON.stringify(corpsDe(ios, { ...chargeDe(x.n, "fr"), notif: undefined }))) < 3500, x.n.cle);
}
for (const x of faux) assert.ok(Buffer.byteLength(JSON.stringify(chargeDe(x.n, "fr"))) < 3500, x.n.cle);
/* Ou mene chaque alerte (25/12/2026, Luc), et ce que la page relit de son adresse. */
{
  const ici = (genre: Notif["genre"], plus: Partial<Notif> = {}) => new URL(adresseDe(c(genre, 9, plus)), "https://x.example");
  const lu = (u: URL) => [u.pathname.replace(/\/(\d+)\/.*/, "/$1"), u.searchParams.get("num"), lisAdresse(u)?.vf, sansAdresse(u.hash)];
  est(lu(ici("episode", { ep: 14 })), ["/en/anime/watch/9", "14", false, ""], "episode : la lecture");
  est(lu(ici("episode", { ep: 14, langue: "vf" })), ["/en/anime/watch/9", "14", true, ""], "episode VF : la lecture, en VF");
  est(lu(ici("episode-vf", { ep: 3 })), ["/en/anime/watch/9", "3", true, ""], "nouvel episode VF");
  for (const g of ["suite-annoncee", "suite-date", "report", "bande-annonce", "derive"] as const) est(lu(ici(g, { ep: 2 })), ["/en/anime/9", null, false, ""], `${g} : la fiche`);
  for (const g of ["suite-debut", "avoir-debut", "saison-complete"] as const) est(lu(ici(g, { ep: 1 })), ["/en/anime/watch/9", "1", false, ""], `${g} : la lecture`);
  const ami = ici("ami-demande", { oeuvre: undefined, lien: "/en/profile/Haru-12", cle: "ami:demande:ab" });
  est([ami.pathname, lisAdresse(ami)?.cle], ["/en/profile/Haru-12", "ami:demande:ab"], "demande d'ami : son profil");
  const onglet = ici("ami-accepte", { oeuvre: undefined, lien: "/en/profile/me#friends", cle: "test:1" });
  est([lisAdresse(onglet)?.cle, sansAdresse(onglet.hash)], ["test:1", "#friends"], "l'onglet demande reste");
}
console.log(`check-notifs : OK (${n} cas)`);
