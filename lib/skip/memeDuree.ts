import type { SeasonSkip } from "@/lib/db/opedHostSkips";

/**
 * Le generique d'un episode que notre detecteur n'a pas mesure sur ce lecteur, repris
 * d'un autre lecteur PROUVE identique sur cet anime (Luc, 29/12/2026).
 *
 * Une duree « presque » egale ne prouve rien : une seconde coupee au debut et deux de plus
 * a la fin decalent tout (1 a 3 s d'ecart : 45 a 84 % des bornes a plus de 0,5 s). Une duree
 * identique non plus, seule : 7 % a plus de 0,5 s. Il faut donc :
 *   - la meme duree, a 0,2 s ;
 *   - deux AUTRES episodes de l'anime mesures sur les deux lecteurs, a duree egale, dont le
 *     debut et la fin tombent au meme endroit a 0,5 s, et aucun contre-exemple ;
 *   - aucun autre lecteur de meme duree qui dise autre chose pour cet episode.
 * Sinon rien : « je prefere ne pas avoir de timing qu'avoir des timings faux ».
 *
 * Les bornes rendues sont a l'heure du LECTEUR (pts nul) : l'horloge du fichier d'origine
 * ne vaut rien sur un autre fichier.
 */
const ECART_DUREE_S = 0.2;
const ACCORD_S = 0.5;
const PREUVES = 2;

export type LigneMesure = {
  host: string; lang: string; episode: number;
  op_start: number | null; op_end: number | null; ed_start: number | null; ed_end: number | null;
  duration: number | null; clock_offset: number | null; serve: number;
};
type Bornes = [number, number];
type Mesure = { duree: number; op: Bornes | null; ed: Bornes | null };
const TYPES = ["op", "ed"] as const;

function mesure(l: LigneMesure): Mesure {
  const h = Number(l.clock_offset || 0);
  const b = (a: number | null, z: number | null): Bornes | null =>
    Number(l.serve) && a != null && z != null ? [Number(a) - h, Number(z) - h] : null;
  // `duration` est comptee depuis l'horloge du lecteur : la duree du fichier est `+ h`.
  return { duree: Number(l.duration) + h, op: b(l.op_start, l.op_end), ed: b(l.ed_start, l.ed_end) };
}
const memeDuree = (a: number, b: number) => Math.abs(a - b) <= ECART_DUREE_S;
const accord = (a: Bornes, b: Bornes) => Math.abs(a[0] - b[0]) <= ACCORD_S && Math.abs(a[1] - b[1]) <= ACCORD_S;

/** `lignes` : toutes les mesures de l'anime, tous lecteurs et langues. `durees` : celles du lecteur vise. */
export function skipsMemeDuree(
  lignes: LigneMesure[], durees: Record<number, number>, host: string, lang: string,
): Record<number, SeasonSkip> {
  // Les mesures du lecteur vise servent de preuve ; un episode mesure ici, meme sans rien trouver, a le dernier mot.
  const ici = new Map<number, Mesure>();
  const sources = new Map<string, Map<number, Mesure>>();
  for (const l of lignes) {
    if (l.duration == null) continue;
    const ep = Number(l.episode);
    if (l.host === host) { if (l.lang === lang) ici.set(ep, mesure(l)); continue; }
    const s = `${l.host}|${l.lang}`;
    if (!sources.has(s)) sources.set(s, new Map());
    sources.get(s)!.set(ep, mesure(l));
  }
  const prouve = (eps: Map<number, Mesure>) => {
    let n = 0;
    for (const [ep, a] of eps) {
      const b = ici.get(ep);
      if (!b || !memeDuree(a.duree, b.duree)) continue;
      const vus = TYPES.filter((t) => a[t] && b[t]);
      if (vus.some((t) => !accord(a[t]!, b[t]!))) return false;
      if (vus.length) n++;
    }
    return n >= PREUVES;
  };
  const jumeaux = new Set([...sources].filter(([, eps]) => prouve(eps)).map(([s]) => s));
  const out: Record<number, SeasonSkip> = {};
  if (!jumeaux.size) return out;
  const ms = (t: number) => Math.round(t * 1000) / 1000;
  for (const [cle, duree] of Object.entries(durees)) {
    const ep = Number(cle);
    if (ici.has(ep)) continue;
    const proches = [...sources].flatMap(([s, eps]) => {
      const m = eps.get(ep);
      return m && memeDuree(m.duree, Number(duree)) ? [{ s, m }] : [];
    });
    const juge = (t: "op" | "ed"): Bornes | null => {
      const r = proches.find(({ s, m }) => jumeaux.has(s) && m[t])?.m[t];
      if (!r || proches.some(({ m }) => m[t] && !accord(m[t]!, r))) return null;
      return [Math.max(0, ms(r[0])), ms(r[1])];
    };
    const op = juge("op"), ed = juge("ed");
    if (op || ed) out[ep] = [op?.[0] ?? null, op?.[1] ?? null, ed?.[0] ?? null, ed?.[1] ?? null, null, 1];
  }
  return out;
}
