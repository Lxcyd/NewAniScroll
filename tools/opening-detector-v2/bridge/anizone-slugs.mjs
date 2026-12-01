// Pose le slug anizone de chaque fiche dans out/catalogue.json (champ `anizone`),
// lu dans la table Turso anizone_map (ani_id -> slug, remplie par le site et
// tools/anizone/seed.mjs). Le pont le recoit par OPED_ANIZONE.
//
//   node --env-file=../../.env.local bridge/anizone-slugs.mjs [--write]
//
// Sans --write : compte seulement. UNE requete (toutes les lignes trouvees de
// anizone_map, quelques milliers au plus). Rejouable : le catalogue d'anizone
// grandit, un titre absent aujourd'hui peut y etre demain.
//
// Ecartees : les fiches dont une saison ne commence pas a l'episode 1. Leurs
// numeros sont ceux d'anime-sama (Fairy Tail 22043 : ep 176-277, cf.
// renumerotation.json), pas ceux d'anizone, qui numerote chaque fiche depuis 1.
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { createClient } from "@libsql/client";

const PATH = new URL("../out/catalogue.json", import.meta.url);
const write = process.argv.includes("--write");

const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const r = await db.execute("SELECT ani_id, slug FROM anizone_map WHERE slug IS NOT NULL");
const slugs = new Map(r.rows.map((x) => [Number(x.ani_id), String(x.slug)]));

const cat = JSON.parse(readFileSync(PATH, "utf8"));
let pose = 0, ecarte = 0, change = 0;
for (const e of cat) {
  const slug = slugs.get(Number(e.anilist_id));
  const decale = (e.seasons || []).some((s) => Number(s.ep_start) !== 1);
  if (!slug || decale) {
    if (slug && decale) ecarte++;
    if (e.anizone) { delete e.anizone; change++; }
    continue;
  }
  if (e.anizone !== slug) change++;
  e.anizone = slug;
  pose++;
}
console.log(`anizone_map : ${slugs.size} slugs ; catalogue : ${pose} fiches avec anizone / ${cat.length}, ${ecarte} ecartees (numerotation decalee), ${change} changements`);
if (write && change) {
  copyFileSync(PATH, new URL("../out/catalogue.avant-anizone.json", import.meta.url));
  writeFileSync(PATH, JSON.stringify(cat, null, 1));
  console.log("ecrit (sauvegarde : out/catalogue.avant-anizone.json)");
}
