/**
 * Les entrees du profil, COMPACTEES pour le voyage serveur -> page (25/11/2026,
 * passe vitesse).
 *
 * Mesure sur un profil de 693 animes : 694 Ko d'entrees dans le HTML, dont
 * allTags 178 Ko, tags 69, studios 54, genres 26 — les MEMES chaines repetees
 * des centaines de fois — et 60 Ko de couvertures au prefixe identique. Le
 * navigateur devait lire et analyser tout ca avant d'afficher la page (TBT
 * mobile 2 s), et la page n'est jamais en cache (privee).
 *
 * Un DICTIONNAIRE : chaque chaine de ces champs une seule fois, les entrees n'en
 * gardent que l'indice ; le prefixe des couvertures AniList saute. `unpackEntries`
 * rend des entrees IDENTIQUES a l'original (verifie a l'aller-retour) : aucun
 * composant ne voit la difference.
 */

import type { ProfileEntry } from "./types";

/** Les champs listes de chaines repetees, et le champ chaine seule. */
const LISTES = ["allTags", "tags", "genres", "studios"] as const;
const SEULS = ["studio"] as const;
const COUV = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/";

/* v2 (07/12/2026) : EN COLONNES. En v1 chaque entree repetait ses ~22 noms
   de champs (~200 octets x 694 = 40 % des 319 Ko d'un profil) ; v2 les donne
   une fois (`k`) et chaque entree devient un tableau de valeurs. Champ absent =
   ABSENT (et non null) : la valeur `ABS`. `title` {english, romaji} devient
   [english, romaji]. L'aller-retour reste exact. */
const ABS = "\u0001";

export type PackedEntries =
  | {
      /** Version du format : une page en cache d'une autre version decode encore. */
      v: 1;
      d: string[];
      e: Record<string, unknown>[];
    }
  | { v: 2; d: string[]; k: string[]; e: unknown[][] };

/**
 * `colonnes` (v2) : SEULEMENT pour la page envoyée au navigateur. La ligne
 * `profile_digest` reste en v1 : prod et dev lisent les mêmes bases Turso, et
 * une prod qui ne connaît que v1 lirait de travers un résumé écrit en v2.
 */
export function packEntries(entries: ProfileEntry[], colonnes = false): PackedEntries {
  // Les plus frequentes d'abord : leurs indices sont les plus courts.
  const freq = new Map<string, number>();
  const compte = (s: unknown) => {
    if (typeof s === "string") freq.set(s, (freq.get(s) || 0) + 1);
  };
  for (const e of entries as any[]) {
    for (const k of LISTES) if (Array.isArray(e[k])) e[k].forEach(compte);
    for (const k of SEULS) compte(e[k]);
  }
  const d = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  const idx = new Map(d.map((s, i) => [s, i]));
  const e = (entries as any[]).map((x) => {
    const o: Record<string, unknown> = { ...x };
    for (const k of LISTES) {
      const v = x[k];
      // Une liste qui contiendrait autre chose que des chaines reste telle quelle.
      if (Array.isArray(v) && v.every((s) => typeof s === "string")) o[k] = v.map((s: string) => idx.get(s)!);
    }
    for (const k of SEULS) if (typeof x[k] === "string") o[k] = idx.get(x[k])!;
    if (typeof x.cover === "string" && x.cover.startsWith(COUV)) o.cover = "~" + x.cover.slice(COUV.length);
    return o;
  });
  if (!colonnes) return { v: 1, d, e };
  // Les colonnes, dans l'ordre de premiere apparition.
  const k: string[] = [];
  const vu = new Set<string>();
  for (const o of e) for (const c of Object.keys(o)) if (!vu.has(c)) (vu.add(c), k.push(c));
  const lignes = e.map((o) => {
    const r = k.map((c) => {
      if (!(c in o) || o[c] === undefined) return ABS;
      const v: any = o[c];
      if (c === "title" && titrePlat(v)) return [v.english, v.romaji];
      return v;
    });
    while (r.length && r[r.length - 1] === ABS) r.pop();
    return r;
  });
  return { v: 2, d, k, e: lignes };
}

/** {english, romaji} et rien d'autre : se range en [english, romaji]. */
function titrePlat(t: any): boolean {
  if (!t || typeof t !== "object" || Array.isArray(t)) return false;
  const cles = Object.keys(t);
  return cles.length === 2 && cles[0] === "english" && cles[1] === "romaji";
}

export function unpackEntries(p: PackedEntries | ProfileEntry[] | null | undefined): ProfileEntry[] {
  if (!p) return [];
  if (Array.isArray(p)) return p; // ancienne forme : deja des entrees
  const { d } = p;
  const e: any[] =
    p.v === 2
      ? p.e.map((r) => {
          const o: any = {};
          for (let i = 0; i < r.length; i++) {
            const v: any = r[i];
            if (v === ABS) continue;
            const c = p.k[i];
            o[c] = c === "title" && Array.isArray(v) ? { english: v[0], romaji: v[1] } : v;
          }
          return o;
        })
      : p.e;
  return e.map((x: any) => {
    const o: any = { ...x };
    for (const k of LISTES) {
      const v = x[k];
      if (Array.isArray(v) && v.every((i) => typeof i === "number")) o[k] = v.map((i: number) => d[i]);
    }
    for (const k of SEULS) if (typeof x[k] === "number") o[k] = d[x[k]];
    if (typeof x.cover === "string" && x.cover.startsWith("~")) o.cover = COUV + x.cover.slice(1);
    return o as ProfileEntry;
  });
}
