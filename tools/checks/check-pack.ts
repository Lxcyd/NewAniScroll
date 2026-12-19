/**
 * Le transport des entrees du profil (lib/profile/packEntries) est SANS PERTE.
 *
 *   npx tsx tools/checks/check-pack.ts [page-de-profil.html]
 *
 * Cas pieges fabriques, puis, si une page enregistree est donnee, ses vraies
 * entrees (et le poids gagne).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";
import { packEntries, unpackEntries } from "../../lib/profile/packEntries";

const COUV = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/";
const tour = (e: any[], colonnes: boolean) => unpackEntries(JSON.parse(JSON.stringify(packEntries(e, colonnes))));

const cas: any[] = [
  { mediaId: 21, title: { english: "One Piece", romaji: "One Piece" }, cover: COUV + "medium/bx21-ELSY21x.jpg", updatedAt: 1738859945000, genres: ["Action"], tags: ["A", "B"], studio: "Toei", studios: ["Toei"] },
  { mediaId: 1, title: { romaji: "Seul" }, cover: COUV + "medium/b2-x.jpg", score: 0, total: null, customLists: ["A"] },
  { mediaId: 3, title: { english: null, romaji: "X" }, cover: "https://ailleurs/3.jpg", updatedAt: null, isAdult: false },
  { mediaId: 4, title: null, cover: null, genres: [], airingAt: 5 },
  { mediaId: 5, title: { english: "a", romaji: "b" }, cover: COUV + "medium/5@5.jpg", genres: ["x", 2] },
  { cover: COUV + "medium/bx6-x.jpg", mediaId: 6, score: 7.5 },
];
for (const c of [false, true]) {
  assert.deepStrictEqual(tour(cas, c), cas);
  assert.deepStrictEqual(tour([], c), []);
  // Une date qui n'est pas a la seconde : la colonne entiere reste en ms.
  const ms = [...cas, { mediaId: 7, updatedAt: 1738859945123 }];
  assert.deepStrictEqual(tour(ms, c), ms);
}
if (process.argv[2]) {
  const m = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(readFileSync(process.argv[2], "utf8"))!;
  const avant = JSON.parse(m[1]).props.pageProps.entries;
  const vraies = unpackEntries(avant);
  for (const c of [false, true]) assert.deepStrictEqual(tour(vraies, c), vraies);
  const ko = (x: unknown) => (brotliCompressSync(JSON.stringify(x), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length / 1024).toFixed(1);
  const apres = packEntries(vraies, true);
  console.log(`${vraies.length} entrees : v${avant.v} ${ko(avant)} Ko -> v${(apres as any).v} ${ko(apres)} Ko compresses ; brut ${JSON.stringify(avant).length} -> ${JSON.stringify(apres).length}`);
}
console.log("check-pack : OK");
