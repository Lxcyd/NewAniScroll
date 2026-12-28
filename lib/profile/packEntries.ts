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

/* v3 (19/12/2026, passe grosses listes) : TRANSPOSE. Une colonne entiere a la
   suite (tous les statuts, puis tous les titres...) se compresse bien mieux que
   des lignes melangees, et la liste est l'essentiel de la page. En plus : le
   titre double n'est ecrit qu'une fois, l'id du titre saute de l'adresse de sa
   couverture (« ^ » au lieu de « ~ »), les dates a la seconde perdent leurs trois
   zeros (`m`). Toujours sans perte : tools/checks/check-pack.ts. */

export type PackedEntries =
  | {
      /** Version du format : une page en cache d'une autre version decode encore. */
      v: 1;
      d: string[];
      e: Record<string, unknown>[];
    }
  | { v: 2; d: string[]; k: string[]; e: unknown[][] }
  | {
      v: 3;
      d: string[];
      /** Nombre d'entrees ; les ABS en fin de colonne sont coupes. */
      n: number;
      k: string[];
      c: unknown[][];
      /** Colonnes de nombres divisees par 1000. */
      m?: string[];
    };

/**
 * `colonnes` (v3) : SEULEMENT pour la page envoyée au navigateur. La ligne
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
  const m: string[] = [];
  const cols = k.map((nom) => {
    const col = e.map((o): unknown => {
      if (!(nom in o) || o[nom] === undefined) return ABS;
      const v: any = o[nom];
      if (nom === "title" && titrePlat(v)) return v.english === v.romaji ? [v.english] : [v.english, v.romaji];
      if (nom === "cover" && typeof v === "string" && v.startsWith("~")) {
        const id = String(o.mediaId);
        if (v.includes(id) && !v.includes("@")) return "^" + v.slice(1).replace(id, "@");
      }
      return v;
    });
    while (col.length && col[col.length - 1] === ABS) col.pop();
    if (nom === "updatedAt" && col.every((v) => v === ABS || v === null || (Number.isInteger(v) && (v as number) % 1000 === 0))) {
      m.push(nom);
      return col.map((v) => (typeof v === "number" ? v / 1000 : v));
    }
    return col;
  });
  return { v: 3, d, n: e.length, k, c: cols, ...(m.length ? { m } : {}) };
}

/** {english, romaji} et rien d'autre : se range en [english, romaji]. */
function titrePlat(t: any): boolean {
  if (!t || typeof t !== "object" || Array.isArray(t)) return false;
  const cles = Object.keys(t);
  return cles.length === 2 && cles[0] === "english" && cles[1] === "romaji";
}

function colonnesVersEntrees(p: Extract<PackedEntries, { v: 3 }>): any[] {
  const out: any[] = Array.from({ length: p.n }, () => ({}));
  p.k.forEach((nom, j) => {
    const col = p.c[j];
    const mille = !!p.m?.includes(nom);
    for (let i = 0; i < col.length; i++) {
      const v: any = col[i];
      if (v === ABS) continue;
      out[i][nom] =
        nom === "title" && Array.isArray(v)
          ? { english: v[0], romaji: v.length > 1 ? v[1] : v[0] }
          : mille && typeof v === "number"
            ? v * 1000
            : v;
    }
  });
  /* Apres coup : l'id peut etre dans une colonne posterieure a la couverture. */
  for (const o of out) {
    if (typeof o.cover === "string" && o.cover.startsWith("^")) o.cover = "~" + o.cover.slice(1).replace("@", String(o.mediaId));
  }
  return out;
}

export function unpackEntries(p: PackedEntries | ProfileEntry[] | null | undefined): ProfileEntry[] {
  if (!p) return [];
  if (Array.isArray(p)) return p; // ancienne forme : deja des entrees
  const { d } = p;
  const e: any[] =
    p.v === 3
      ? colonnesVersEntrees(p)
      : p.v === 2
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
