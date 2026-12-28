/**
 * Toute notification part aussi aux appareils (lib/notifications/alerte.ts, envoiSuivis.ts), contre une
 * base jetable ; AniList et l'envoi sont simules. Lancer : npx tsx tools/checks/check-alertes.ts
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dossier = mkdtempSync(join(tmpdir(), "alertes-"));
process.env.TURSO_NOTIFS_URL = `file:${join(dossier, "n.db")}`;
delete process.env.TURSO_NOTIFS_TOKEN;
delete process.env.TURSO_DATABASE_URL; // la VF est simulee : jamais la vraie base

(async () => {
  const { notifsDb } = await import("@/lib/db/turso-notifs");
  const { rangeSuivi } = await import("@/lib/db/suivi");
  const { depose, rangeBoite } = await import("@/lib/db/boite");
  const { alerte } = await import("@/lib/notifications/alerte");
  const { envoieSuivis } = await import("@/lib/notifications/envoiSuivis");
  const { DEFAULT_NOTIF_PREFS } = await import("@/lib/prefs/notifPrefs");
  const db = (await notifsDb())!;
  const H = 3_600_000;
  const J = 24 * H;
  const T = Date.now();
  let n = 0;
  const est = (a: unknown, b: unknown, quoi: string) => (n++, assert.deepEqual(a, b, quoi));
  const appareil = (u: string, id: string, actif = 1) => db.execute({ sql: "INSERT INTO appareils (id,user_id,nom,adresse,p256dh,auth,origine,sorte,langue,actif,cree_le,vu_le) VALUES (?,?,'x','https://push.example/x','p','a','','pc','fr',?,?,?)", args: [id, u, actif, T, T] });
  let envois: { c: string; tag: string; titre: string; menu?: string }[] = [];
  const envoie = async (cibles: any[], charge: any) => { for (const c of cibles) { const x = charge(c); envois.push({ c: c.id, tag: x.tag, titre: x.titre, cle: x.cle }); } };
  let demandes: number[][] = [];
  const d = (ms: number) => { const x = new Date(ms); return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() }; };
  const media = (id: number, x: object = {}) => ({ id, status: "RELEASING", episodes: 12, title: { romaji: `Anime ${id}` }, coverImage: {}, startDate: d(T - 90 * J), nextAiringEpisode: { episode: 6, airingAt: Math.floor((T + H) / 1000) }, relations: { edges: [] }, ...x });
  let monde: Record<number, any> = {};
  let vf: [number, number][] = [];
  let vfLus: number[][] = [];
  const passe = async (quand: number, muet = false) => {
    envois = [];
    vfLus = [];
    demandes = [];
    return envoieSuivis({ maintenant: quand, pause: 0, envoie, vf: async (ids) => (vfLus.push(ids), new Map(vf.filter(([i]) => ids.includes(i)))), anilist: async (ids) => (demandes.push(ids), muet ? null : ids.flatMap((i) => (monde[i] ? [monde[i]] : []))) });
  };
  const suivi = (u: string, liste: object, reglages: object = {}) => rangeSuivi(u, { pref: "romaji", reglages: { ...DEFAULT_NOTIF_PREFS, ...reglages }, liste });
  const vu = Math.floor((T - 2 * J) / 1000);

  est(await suivi("a", { 1: [0, 5, vu] }), false, "aucun appareil : rien n'est garde");
  await appareil("a", "a-pc"); await appareil("a", "a-tel"); await appareil("a", "a-coupe", 0);
  await depose("a", { cle: "episode:9:1", genre: "episode", creeLe: T, ep: 1, oeuvre: { id: 9, titre: { romaji: "Vieux" } } });
  est(await suivi("a", { 1: [0, 5, vu] }), true, "un appareil : garde");
  est(await alerte("a", ["episode:9:1"], { envoie }), 0, "deja dans la cloche au depart : pas d'alerte");
  est(await rangeSuivi("a", { liste: "x" }), null, "illisible : refuse");

  monde = { 1: media(1) };
  await passe(T);
  est([demandes, envois], [[[1]], []], "a jour : rien a dire");
  await passe(T + 10 * 60_000);
  est(demandes, [], "rien de neuf a apprendre : AniList n'est pas redemande");

  await passe(T + H + 1, true);
  est(envois.length, 0, "AniList muet : rien n'est affirme");
  await passe(T + H + 1);
  est(envois.map((e) => [e.c, e.tag, e.titre, e.cle]), [["a-pc", "episode:1", "Anime 1", "episode:1:6"], ["a-tel", "episode:1", "Anime 1", "episode:1:6"]], "appareil coupe : rien ; la cle avec");
  monde[1] = media(1, { nextAiringEpisode: { episode: 7, airingAt: Math.floor((T + 7 * J) / 1000) } });
  await passe(T + H + 10 * 60_000);
  est([demandes.length, envois.length], [0, 0], "jamais deux fois");

  /* Repousse : AniList le dit avant l'heure connue. */
  await appareil("b", "b-tel");
  await suivi("b", { 2: [0, 5, vu] });
  monde[2] = media(2);
  await passe(T);
  monde[2] = media(2, { nextAiringEpisode: { episode: 6, airingAt: Math.floor((T + 100 * H) / 1000) } });
  await passe(T + H + 1);
  est(envois, [], "repousse : aucune alerte");

  /* Le dernier de la saison : AniList n'annonce plus rien et reste « en cours ». */
  await appareil("c", "c-tel");
  await suivi("c", { 3: [0, 11, vu] });
  monde[3] = media(3, { nextAiringEpisode: { episode: 12, airingAt: Math.floor((T + H) / 1000) } });
  await passe(T);
  monde[3] = media(3, { nextAiringEpisode: null });
  await passe(T + H + 1);
  est(envois.map((e) => e.cle), ["episode:3:12"], "dernier episode");
  await passe(T + 9 * H);
  est([demandes.flat().includes(3), envois.length], [true, 0], "relu plus tard : pas deux fois");

  /* Chaque genre, ses reglages. */
  await appareil("d", "d-tel");
  const suite = { relations: { edges: [{ relationType: "SEQUEL", node: { id: 60, type: "ANIME", format: "TV", status: "RELEASING", startDate: d(T - 3 * J), title: { romaji: "Suite" }, coverImage: {} } }] } };
  Object.assign(monde, { 4: media(4, { startDate: d(T - 2 * J), nextAiringEpisode: { episode: 2, airingAt: Math.floor((T + 5 * J) / 1000) } }), 5: media(5, { status: "FINISHED", nextAiringEpisode: null, endDate: d(T - 2 * J) }), 6: media(6, { status: "FINISHED", nextAiringEpisode: null, endDate: d(T - 400 * J), ...suite }) });
  await suivi("d", { 4: [1, 0, 0], 5: [0, 3, vu], 6: [2, 12, vu] });
  await passe(T);
  est(envois.map((e) => e.cle).sort(), ["avoir:4", "complete:5", "suite:60"], "a voir, saison complete, suite");
  await appareil("e", "e-tel");
  await suivi("e", { 4: [1, 0, 0], 5: [0, 3, vu], 6: [2, 12, vu] }, { planned: false, complete: false, nextSeason: false });
  await passe(T);
  est(envois, [], "genres eteints");

  /* Beaucoup d'un coup. */
  await appareil("f", "f-tel");
  for (let i = 100; i < 105; i++) monde[i] = media(i);
  await suivi("f", Object.fromEntries([100, 101, 102, 103, 104].map((i) => [i, [0, 4, vu]])));
  await passe(T);
  est(envois.map((e) => [e.titre, e.tag]), [["5 nouveautés", "groupe"]], "cinq d'un coup : une alerte");

  /* La VF, site ferme. */
  est(vfLus, [], "personne ne demande la VF : la base du cache n'est pas lue");
  await appareil("v", "v-tel");
  await suivi("v", { 20: [0, 5, vu], 21: [1, 0, vu] }, { langue: "vf" });
  monde[20] = media(20, { nextAiringEpisode: { episode: 8, airingAt: Math.floor((T + 5 * J) / 1000) } });
  monde[21] = media(21);
  vf = [[20, 6], [21, 0]];
  await passe(T);
  est([vfLus, envois.filter((e) => e.c === "v-tel")], [[[20, 21]], []], "premier regard : muet, et la diffusion VOSTFR ne sonne pas");
  vf = [[20, 7]];
  await passe(T + H);
  est([vfLus, envois.filter((e) => e.c === "v-tel")], [[], []], "relu toutes les 3 h seulement");
  await passe(T + 4 * H);
  est(envois.filter((e) => e.c === "v-tel").map((e: any) => e.cle), ["vf:20:7"], "l'episode arrive en VF");
  await passe(T + 8 * H);
  est(envois.filter((e) => e.c === "v-tel"), [], "une seule fois");
  /* « A voir » : relu une fois par jour, prevenu a sa toute premiere VF, puis plus jamais. */
  vf = [[20, 7], [21, 1]];
  await passe(T + 25 * H);
  est(envois.filter((e) => e.c === "v-tel").map((e: any) => e.cle), ["vf-arrive:21"], "A voir : la premiere VF arrive");
  vf = [[20, 7], [21, 2]];
  await passe(T + 50 * H);
  est(envois.filter((e) => e.c === "v-tel"), [], "A voir : l'episode 2 en VF ne dit rien");
  vf = [];
  await passe(T + 54 * H);
  est(envois.filter((e) => e.c === "v-tel"), [], "base muette : rien");

  /* La page, les amis, les essais. */
  await rangeBoite("d", [{ cle: "episode:7:1", n: { genre: "episode", creeLe: T, ep: 1, oeuvre: { id: 7, titre: { romaji: "Page" } } } }]);
  await appareil("d", "d-pc");
  envois = [];
  await Promise.all([1, 2, 3].map(() => alerte("d", ["episode:7:1"], { sauf: ["d-pc"], envoie })));
  est(envois.map((e) => e.c), ["d-tel"], "trois a la fois : une seule alerte, pas sur l'appareil qui l'a montree");
  await depose("d", { cle: "episode:8:1", genre: "episode", creeLe: T, luLe: T, ep: 1, oeuvre: { id: 8, titre: { romaji: "Lue" } } });
  est(await alerte("d", ["episode:8:1"], { envoie }), 0, "deja lue");
  const ami = { cle: "ami:demande:x", genre: "ami-demande" as const, creeLe: T };
  const nomme = async (l: any[]) => l.forEach((x) => (x.ami = { nom: "Haru", tag: "1" }));
  await depose("d", ami, { de: "qui" });
  envois = [];
  await alerte("d", [ami.cle], { envoie, nomme });
  est(envois.map((e) => e.titre), ["Haru", "Haru"], "un ami, avec son nom");
  await depose("d", ami, { de: "qui" });
  est(await alerte("d", [ami.cle], { envoie, nomme }), 1, "une nouvelle demande sonne de nouveau");
  await depose("e", ami, { de: "qui" });
  await suivi("e", {}, { friends: false });
  est(await alerte("e", [ami.cle], { envoie, nomme }), 0, "amis eteints");
  await depose("e", { cle: "test:1", genre: "ami-demande", creeLe: T, test: true, ami: { nom: "Essai", tag: "0" } });
  est(await alerte("e", ["test:1"], { envoie, force: true }), 1, "un essai part toujours");
  console.log(`check-alertes : OK (${n} cas)`);
})().then(() => rmSync(dossier, { recursive: true }), (e) => { console.error(e); rmSync(dossier, { recursive: true }); process.exit(1); });
