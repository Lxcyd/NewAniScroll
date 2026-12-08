/**
 * LE FORMAT DE `anime.data` (08/12/2026, docs/FICHES-EN-BASE-PLAN.md §5).
 *
 * La table pesait 264 Mo, ~11,5 Ko par titre en JSON clair. Deux formes de
 * ligne coexistent :
 *
 *   - CLAIRE (l'ancienne) : `data` = le Media AniList entier, `br` NULL ;
 *   - COMPRESSÉE : `data` = les champs LÉGERS en JSON clair, marqués `"$br":1`,
 *     et `br` (BLOB brotli) = les champs LOURDS. ~1,1 Ko + ~1,4 Ko par titre,
 *     autant que le JSON entier compressé (mesuré sur 200 titres).
 *
 * Pourquoi pas tout dans `br` : une vingtaine de requêtes (admin, outils,
 * stats) font `json_extract(data, '$.title…')`, `$.episodes`, `$.bannerImage`…
 * Les champs légers restent lisibles en SQL, ces requêtes ne changent pas. Seuls
 * les champs de LOURDS sont absents du SQL : qui les veut passe par `lireData`.
 *
 * `characters` et `streamingEpisodes` ne sont plus gardés dans la forme
 * compressée : les personnages ont leur table (anime_characters), les épisodes
 * de streaming sont relus par /api/v2/episode, et la page les retirait.
 *
 * Le marqueur `$br` et non la seule présence de `br` : un code qui ne connaît
 * pas ce format (la prod avant sa mise à jour, la tâche de nuit de `main`)
 * réécrit `data` en entier sans toucher `br`. Cette ligne est alors claire, et
 * son vieux `br` est ignoré.
 */
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

/** Les champs compressés dans `br`. Aucun n'est lu par une requête SQL du site. */
export const LOURDS = ["relations", "recommendations", "tags", "externalLinks", "rankings", "studios", "description"];

/** Les champs que la forme compressée ne garde pas. */
export const RETIRES = ["characters", "streamingEpisodes"];

/* ÉCRITURE COMPRESSÉE : allumée avec la release du 08/12 (PR #37), qui met
   `lireData` en prod en même temps. Prod et dev lisent la même base : une
   ligne compressée lue par un code qui ignore ce format n'a plus que ses champs
   légers. Ne jamais l'éteindre sur une seule branche : la tâche de nuit
   (`main`) et le surveillant (`dev`) écrivent tous deux. */
export const ECRIRE_COMPRESSE = true;

const MARQUE = "$br";

/**
 * Le Media d'une ligne, quelle que soit sa forme. `data` (texte JSON) et `br`
 * (BLOB, ou null) tels que la base les rend. null si `data` est illisible.
 */
export function lireData(data, br) {
  if (data == null) return null;
  let d;
  try {
    d = typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    return null;
  }
  if (!d || typeof d !== "object" || !d[MARQUE]) return d;
  delete d[MARQUE];
  /* Marquée mais sans `br` : on rend les champs légers ; hasInfoShape la
     refusera et la page relira AniList, comme pour une copie allégée. */
  if (br == null || typeof br === "string") return d;
  try {
    const octets = br instanceof ArrayBuffer ? new Uint8Array(br) : br;
    Object.assign(d, JSON.parse(brotliDecompressSync(octets).toString("utf8")));
  } catch {
    /* br illisible : même repli que ci-dessus. */
  }
  return d;
}

/** `{ data, br }` à écrire pour ce Media, selon ECRIRE_COMPRESSE. */
export function ecrireData(media, compresser = ECRIRE_COMPRESSE) {
  if (!compresser) return { data: JSON.stringify(media), br: null };
  const leger = {};
  const lourd = {};
  for (const [k, v] of Object.entries(media)) {
    if (RETIRES.includes(k) || k === MARQUE) continue;
    (LOURDS.includes(k) ? lourd : leger)[k] = v;
  }
  leger[MARQUE] = 1;
  const br = brotliCompressSync(Buffer.from(JSON.stringify(lourd), "utf8"), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT },
  });
  return { data: JSON.stringify(leger), br };
}
