/**
 * Notes, statuts, nombres d'episodes et affiches des animes des playlists, relus sur AniList :
 *     node tools/playlists/rafraichis.mjs
 * ~20 requetes, espacees (AniList : 30 par minute). Ne change ni les listes ni leur ordre.
 */
import { readFileSync, writeFileSync } from "node:fs";
const F = new URL("../../lib/playlists/contenu.json", import.meta.url);
const d = JSON.parse(readFileSync(F, "utf8"));
const ids = [...new Set(Object.values(d.listes).flat())];
const Q = `query($i:[Int]){Page(perPage:50){media(id_in:$i,type:ANIME){id title{romaji english} coverImage{extraLarge color} averageScore popularity seasonYear startDate{year} episodes duration format status genres}}}`;
let lus = 0;
for (let k = 0; k < ids.length; k += 50) {
  const lot = ids.slice(k, k + 50);
  let media = null;
  for (let essai = 0; essai < 4 && !media; essai++) {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: Q, variables: { i: lot } }), signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (r?.ok) media = (await r.json()).data?.Page?.media;
    else await new Promise((s) => setTimeout(s, 1000 * Number(r?.headers.get("retry-after") || 5)));
  }
  if (!media) throw new Error(`AniList ne repond pas (lot ${k}) : rien n'est ecrit`);
  for (const m of media) {
    d.animes[m.id] = { id: m.id, title: { romaji: m.title.romaji, english: m.title.english }, cover: m.coverImage.extraLarge, color: m.coverImage.color, note: m.averageScore, pop: m.popularity, annee: m.seasonYear ?? m.startDate?.year ?? null, eps: m.episodes, duree: m.duration, format: m.format, status: m.status, genres: m.genres.slice(0, 3) };
    lus++;
  }
  await new Promise((s) => setTimeout(s, 2100));
}
writeFileSync(F, JSON.stringify(d));
console.log(`${lus} animes relus sur ${ids.length}`);
