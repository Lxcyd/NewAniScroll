// Usage : npx tsx tools/checks/check-accueil.ts
// La memoire de l'accueil (lib/home/homeStore.ts) : jamais la liste d'un autre
// compte, rien apres une deconnexion, une copie perimee est redemandee.
import assert from "node:assert/strict";
const stock = new Map<string, string>();
const w: any = new EventTarget();
(globalThis as any).window = w;
(globalThis as any).localStorage = {
  getItem: (k: string) => stock.get(k) ?? null,
  setItem: (k: string, v: string) => void stock.set(k, v),
  removeItem: (k: string) => void stock.delete(k),
};
async function main() {
  const h = await import("../../lib/home/homeStore");
  const e = (id: number, status = "RELEASING") => ({ mediaId: id, progress: 1, media: { id, status, nextAiringEpisode: { episode: 3, timeUntilAiring: 600 } } });
  const gros = Array.from({ length: 2000 }, (_, i) => e(i + 1, "FINISHED"));
  const l = h.allege([{ status: "CURRENT", name: "c", entries: [e(1), { mediaId: 2, media: null }] }, { status: "COMPLETED", name: "t", entries: [...gros, e(5000)] }, { status: "PLANNING", name: "p", entries: gros }]);
  assert.deepEqual(l.map((x: any) => x.entries.length), [1, 17, 16], "seul ce que l'accueil montre est garde");

  assert.equal(h.listesConnues("luc"), null);
  h.gardeListes("luc", l, [], h.modifs());
  assert.equal(h.listesConnues("luc")?.frais, true);
  assert.equal(h.listesConnues("autre"), null, "jamais la liste d'un autre compte");

  w.dispatchEvent(new CustomEvent("aniscroll:userlist", { detail: { modif: false } }));
  assert.equal(h.listesConnues("luc")?.frais, true, "une relecture ne perime rien");
  w.dispatchEvent(new CustomEvent("aniscroll:userlist", { detail: { modif: true } }));
  assert.equal(h.listesConnues("luc")?.frais, false, "une modification perime la copie");
  const depuis = h.modifs();
  w.dispatchEvent(new CustomEvent("aniscroll:localList:change"));
  h.gardeListes("luc", l, [], depuis);
  assert.equal(h.listesConnues("luc")?.frais, false, "modifiee pendant la requete : a relire");
  h.gardeListes("luc", l, [], h.modifs());
  assert.equal(h.listesConnues("luc")?.frais, true);

  const vrai = Date.now;
  Date.now = () => vrai() + 400_000;
  const vieux = h.listesConnues("luc")!;
  assert.equal(vieux.frais, false);
  assert.equal(vieux.anime[0].entries[0].media.nextAiringEpisode.timeUntilAiring, 200, "le compte a rebours suit l'age");
  Date.now = () => vrai() + 700_000;
  assert.equal(h.listesConnues("luc")!.anime[0].entries[0].media.nextAiringEpisode, null, "episode deja sorti");
  Date.now = vrai;

  h.oublieListes();
  assert.equal(h.listesConnues("luc"), null, "rien apres une deconnexion");
  assert.equal(stock.size, 0);

  assert.equal(h.propsAccueil(), null);
  h.gardeProps({ detail: 1 });
  assert.ok(h.propsAccueil());
  Date.now = () => vrai() + 31 * 60_000;
  assert.equal(h.propsAccueil(), null, "30 min au plus");
  Date.now = vrai;
  const { parVisionnage } = await import("../../lib/home/maListe");
  const suivi = (id: number, vuLe: number) => ({ id, vuLe, title: {}, progress: 1, prochain: null });
  const ordre = (histo: any[]) => parVisionnage([suivi(1, 100), suivi(2, 300), suivi(3, 200)] as any, histo).map((x) => x.id);
  assert.deepEqual(ordre([]), [2, 3, 1], "En cours : le dernier regarde d'abord");
  assert.deepEqual(ordre([{ aniId: "1", createdAt: new Date(400).toISOString() }, { aniId: 99, createdAt: 900 }]), [1, 2, 3], "une lecture sur cet appareil compte, un anime hors de la liste n'entre pas");
  const cours = Array.from({ length: 30 }, (_, i) => e(i + 1, "FINISHED"));
  assert.equal(h.allege([{ status: "CURRENT", name: "c", entries: cours }])[0].entries.length, 30, "tous ceux « En cours » sont gardes, meme finis de sortir");

  /* La grande carte « Pour toi ». */
  const { compose, lis } = await import("../../lib/home/propositions");
  const m = (id: number, plus = {}) => ({ id, type: "ANIME", format: "TV", status: "FINISHED", isAdult: false, title: { romaji: `A${id}` }, ...plus });
  const lien = (relationType: string, node: any) => ({ relationType, node });
  const conseil = (x: any, rating = 5) => ({ rating, mediaRecommendation: x });
  const trouve = lis({
    r: { media: [{ id: 2, recommendations: { nodes: [conseil(m(50)), conseil(m(51), 0), conseil(m(52, { isAdult: true })), conseil(m(3)), conseil(null)] } }] },
    s: { media: [
      { id: 1, relations: { edges: [lien("SEQUEL", m(10)), lien("SEQUEL", m(11, { format: "MOVIE" })), lien("PREQUEL", m(12))] } },
      { id: 2, relations: { edges: [lien("SEQUEL", m(20)), lien("SEQUEL", m(21, { status: "NOT_YET_RELEASED" }))] } },
      { id: 3, relations: { edges: [lien("SEQUEL", m(30, { status: "RELEASING" }))] } },
    ] } });
  const c = (id: number, plus = {}) => ({ id, title: { romaji: `A${id}` }, ...plus });
  const ma: any = { suivis: [], aimes: [c(2, { note: 9 })], finis: [c(1), c(2), c(3)], laches: [c(60, { progress: 7 })], aVoir: [c(10), c(70)], ids: new Set([1, 2, 3, 10, 20, 60, 70]), commences: new Set([1, 2, 3, 20, 60]) };
  const p = compose(ma, trouve, [c(99) as any], 0);
  const ids = (l?: any[]) => l?.map((x) => x.a.id);
  assert.deepEqual(ids(p.suite), [10, 30], "suites sorties et pas commencees : ni film, ni 20 (en cours)");
  assert.equal(p.suite![0].source!.id, 1);
  assert.deepEqual(ids(p.reco), [50], "ni adulte, ni sans vote, ni deja dans la liste");
  assert.deepEqual([p.reprendre![0].a.id, p.reprendre![0].ep], [60, 8]);
  assert.deepEqual(ids(p.avoir), [10, 70]);
  assert.deepEqual(ids(p.tout), [10, 50, 60, 30, 70], "un de chaque a son tour, jamais deux fois");
  assert.deepEqual(ids(compose({ ...ma, aimes: [], finis: [], laches: [], aVoir: [] }, trouve, [c(99), c(1)] as any, 3).tout), [99], "rien dans la liste : la saison");
  const s0 = Date.now() / 1000;
  const lache = (id: number, jours: number) => ({ ...e(id, "FINISHED"), updatedAt: s0 - jours * 86_400 });
  const al = h.allege([{ status: "CURRENT", name: "c", entries: [...Array.from({ length: 20 }, (_, i) => lache(i + 1, 1)), lache(100, 40)] }, { status: "PAUSED", name: "p", entries: [lache(200, 5)] }, { status: "DROPPED", name: "d", entries: [lache(300, 5)] }]);
  assert.deepEqual(al.map((x: any) => x.entries.at(-1)?.mediaId), [100, 200, undefined], "lache depuis un mois et en pause gardes, jamais un abandon");
  console.log("check-accueil : OK");
}
main().catch((x) => { console.error(x); process.exit(1); });
