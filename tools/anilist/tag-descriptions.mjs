/**
 * Le dictionnaire des descriptions de tags AniList (07/12/2026,
 * docs/FICHE-POIDS-PLAN.md §C) : public/data/tag-descriptions.json,
 * `{ "<id>": "<description>" }`.
 *
 * La fiche n'embarque plus la description de chaque tag (14,6 Ko sur One
 * Piece) : l'infobulle la lit ici, chargée au premier survol d'un tag
 * (lib/anime/tagDescriptions.ts). Un tag absent du fichier n'a simplement pas
 * d'infobulle : relancer ce script quand AniList en ajoute.
 *
 * UNE requête AniList (MediaTagCollection, 1 point), sans alias.
 *   node tools/anilist/tag-descriptions.mjs
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, "public", "data", "tag-descriptions.json");

const r = await fetch("https://graphql.anilist.co", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json" },
  body: JSON.stringify({ query: "query { MediaTagCollection { id description } }" }),
});
if (!r.ok) throw new Error(`AniList HTTP ${r.status}`);
const tags = (await r.json())?.data?.MediaTagCollection ?? [];
if (tags.length < 100) throw new Error(`seulement ${tags.length} tags : réponse suspecte, fichier gardé`);

const dict = {};
for (const t of tags.sort((a, b) => a.id - b.id)) if (t?.id && t.description) dict[t.id] = t.description.trim();

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(dict));
console.log(`${Object.keys(dict).length} descriptions → ${out} (${(JSON.stringify(dict).length / 1024).toFixed(1)} Ko)`);
