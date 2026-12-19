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
  assert.deepEqual(l.map((x: any) => x.entries.length), [1, 1, 16], "seul ce que l'accueil montre est garde");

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
  console.log("check-accueil : OK");
}
main().catch((x) => { console.error(x); process.exit(1); });
