import type { SeasonSkip } from "@/lib/db/opedHostSkips";

/**
 * Le generique d'un episode que notre detecteur n'a pas mesure sur ce lecteur, repris
 * d'autres lecteurs qui servent le meme montage (Luc, 29/12/2026).
 *
 * « Je prefere ne pas avoir de timing qu'avoir des timings faux » : il faut au moins DEUX
 * autres lecteurs a duree egale, d'accord a 1 s pres sur le debut ET la fin. Un seul
 * lecteur se trompe de plus de 2 s une fois sur trente ; deux d'accord, moins d'une fois
 * sur cent (devlog/oped.md, 29/12/2026). Intro et outro sont jugees separement.
 *
 * Les bornes rendues sont a l'heure du LECTEUR (pts nul) : l'horloge du fichier d'origine
 * ne vaut rien sur un autre fichier.
 */
const ECART_DUREE_S = 1;
/* AniZone remballe ses fichiers : 1 a 3 s de plus en fin de piste, meme montage. */
const ECART_DUREE_PAR_LECTEUR: Record<string, number> = { anizone: 3 };
const ACCORD_S = 1;

export type LigneMesure = {
  host: string; lang: string; episode: number;
  op_start: number | null; op_end: number | null; ed_start: number | null; ed_end: number | null;
  duration: number | null; clock_offset: number | null; serve: number;
};

const COLONNES = { op: ["op_start", "op_end"], ed: ["ed_start", "ed_end"] } as const;

/** `lignes` : toutes les mesures de l'anime, tous lecteurs et langues. `durees` : celles du lecteur vise. */
export function skipsMemeDuree(
  lignes: LigneMesure[], durees: Record<number, number>, host: string, lang: string,
): Record<number, SeasonSkip> {
  const parEpisode = new Map<number, LigneMesure[]>();
  // Deja mesure sur ce lecteur, meme sans rien trouver : cette mesure a le dernier mot.
  const mesures = new Set<number>();
  for (const l of lignes) {
    if (l.duration == null) continue;
    if (l.host === host) { if (l.lang === lang) mesures.add(Number(l.episode)); continue; }
    if (!Number(l.serve)) continue;
    const ep = Number(l.episode);
    (parEpisode.get(ep) || parEpisode.set(ep, []).get(ep)!).push(l);
  }
  const tolerance = ECART_DUREE_PAR_LECTEUR[host] ?? ECART_DUREE_S;
  const out: Record<number, SeasonSkip> = {};
  for (const [cle, duree] of Object.entries(durees)) {
    const ep = Number(cle);
    if (mesures.has(ep)) continue;
    const proches = (parEpisode.get(ep) || [])
      .map((l) => ({ l, ecart: Math.abs(Number(l.duration) - duree) }))
      .filter((x) => x.ecart <= tolerance)
      .sort((a, b) => a.ecart - b.ecart);
    const juge = (type: "op" | "ed"): [number, number] | null => {
      const [cd, cf] = COLONNES[type];
      const vus = proches.filter(({ l }) => l[cd] != null && l[cf] != null).map(({ l }) => {
        const h = Number(l.clock_offset || 0);
        return { host: l.host, debut: Number(l[cd]) - h, fin: Number(l[cf]) - h };
      });
      if (new Set(vus.map((v) => v.host)).size < 2) return null;
      const [r] = vus;
      if (vus.some((v) => Math.abs(v.debut - r.debut) > ACCORD_S || Math.abs(v.fin - r.fin) > ACCORD_S)) return null;
      const ms = (t: number) => Math.round(t * 1000) / 1000;
      return [Math.max(0, ms(r.debut)), ms(r.fin)];
    };
    const op = juge("op"), ed = juge("ed");
    if (op || ed) out[ep] = [op?.[0] ?? null, op?.[1] ?? null, ed?.[0] ?? null, ed?.[1] ?? null, null, 1];
  }
  return out;
}
