/**
 * L'HISTORIQUE DE VISIONNAGE (pages/en/history.tsx ; docs/COMPOSANTS.md ; Luc, 02/01/2027).
 *
 * Tout vient de la table de progression (`aniscroll:progress`) : une entree PAR EPISODE, datee, avec les secondes
 * reellement regardees. `artplayer_settings` n'a qu'une ligne par anime et aucun temps : compter dessus donnait autant
 * d'episodes que d'animes, et 0 minute. Seulement ce qui est vu sur AniScroll, jamais le fil AniList.
 */
import { finishedEnough, watchedEnough, type ProgressEntry } from "../watch/progress";
import { dayKey } from "./activity";

export type Vu = {
  aniId: number;
  ep: number;
  /** Derniere lecture, en ms (0 : une vieille entree sans date). */
  at: number;
  /** Secondes reellement regardees. */
  sec: number;
  fini: boolean;
  /** Secondes qui restent, 0 quand c'est fini ou que la duree est inconnue. */
  reste: number;
  /** Ou l'on en est, de 0 a 1. */
  part: number;
};

/** Des episodes qui se suivent, vus le meme jour. `eps` : du premier au dernier. */
export type Ligne = { cle: string; aniId: number; at: number; sec: number; eps: Vu[] };
export type Jour = { cle: string; at: number; lignes: Ligne[]; episodes: number; sec: number };
export type TriHisto = "recents" | "anciens" | "regardes" | "az";
export type EtatHisto = "tous" | "afinir" | "finis";
export type Periode = "tout" | "7" | "30" | "annee";

const SIX_HEURES = 6 * 3600;
const nombre = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);

/** Les episodes regardes au moins une minute, le dernier vu d'abord. Dates futures et numeros absurdes ecartes. */
export function episodesVus(map: Record<string, ProgressEntry>, now = Date.now()): Vu[] {
  const out: Vu[] = [];
  for (const [k, e] of Object.entries(map || {})) {
    const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(k);
    if (!m || !watchedEnough(e)) continue;
    const aniId = Number(m[1]), ep = Number(m[2]), at = nombre(e.updatedAt);
    if (!aniId || ep > 10_000 || at > now + 86_400_000) continue;
    const duree = nombre(e.duration), time = nombre(e.time), fini = finishedEnough(e);
    /* Sans `watched` (avant le 25/10/2026), la position est ce qu'on sait de mieux. */
    const sec = typeof e.watched === "number" ? nombre(e.watched) : duree ? Math.min(time, duree) : time;
    out.push({
      aniId, ep, at, fini,
      sec: Math.min(sec, SIX_HEURES),
      reste: fini || !duree ? 0 : Math.max(0, duree - time),
      part: fini ? 1 : duree ? Math.min(1, time / duree) : 0,
    });
  }
  return out.sort((a, b) => b.at - a.at || b.ep - a.ep);
}

export const totaux = (l: Vu[]) => ({
  episodes: l.filter((v) => v.fini).length,
  animes: new Set(l.map((v) => v.aniId)).size,
  sec: l.reduce((s, v) => s + v.sec, 0),
});

export function filtre(l: Vu[], etat: EtatHisto, periode: Periode, now = Date.now()): Vu[] {
  const d = new Date(now);
  const depuis =
    periode === "tout" ? -1
    : periode === "annee" ? new Date(d.getFullYear(), 0, 1).getTime()
    // « 7 jours » : aujourd'hui et les six jours d'avant, entiers.
    : new Date(d.getFullYear(), d.getMonth(), d.getDate() - Number(periode) + 1).getTime();
  return l.filter((v) => v.at >= depuis && (etat === "tous" || v.fini === (etat === "finis")));
}

const ligne = (eps: Vu[]): Ligne => {
  const at = Math.max(...eps.map((v) => v.at));
  return { cle: `${eps[0].aniId}:${eps[0].ep}:${at}`, aniId: eps[0].aniId, at, sec: eps.reduce((s, v) => s + v.sec, 0), eps };
};

/**
 * JOUR PAR JOUR. Une ligne s'arrete au changement de jour, a un episode qui manque, et quand un autre anime a ete
 * regarde entre les deux (meme regle que « Vu recemment » du profil, `runStart` dans ./activity).
 */
export function parJour(l: Vu[], anciens = false): Jour[] {
  const jours = new Map<string, Vu[]>();
  for (const v of l) {
    const k = v.at ? dayKey(v.at) : "";
    const j = jours.get(k);
    j ? j.push(v) : jours.set(k, [v]);
  }
  const sens = anciens ? 1 : -1;
  return [...jours].map(([cle, vus]) => {
    const suite = [...vus].sort((a, b) => a.at - b.at || a.aniId - b.aniId || a.ep - b.ep);
    const lignes: Vu[][] = [];
    for (const v of suite) {
      const d = lignes[lignes.length - 1];
      d && d[0].aniId === v.aniId && d[d.length - 1].ep + 1 === v.ep ? d.push(v) : lignes.push([v]);
    }
    return {
      cle,
      at: Math.max(...vus.map((v) => v.at)),
      lignes: lignes.map(ligne).sort((a, b) => sens * (a.at - b.at)),
      episodes: vus.length,
      sec: vus.reduce((s, v) => s + v.sec, 0),
    };
  }).sort((a, b) => sens * (a.at - b.at));
}

/** Une ligne par anime : « Plus regardes », « A a Z ». */
export function parAnime(l: Vu[], tri: "regardes" | "az", nom: (aniId: number) => string): Ligne[] {
  const m = new Map<number, Vu[]>();
  for (const v of l) m.set(v.aniId, [...(m.get(v.aniId) ?? []), v]);
  const lignes = [...m.values()].map((eps) => ({ ...ligne(eps.sort((a, b) => a.ep - b.ep)), cle: String(eps[0].aniId) }));
  return lignes.sort((a, b) => (tri === "az" ? nom(a.aniId).localeCompare(nom(b.aniId), undefined, { numeric: true, sensitivity: "base" }) : b.sec - a.sec || b.at - a.at));
}

const simple = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** « frieren », ou « frieren 12 » pour un episode precis. `noms` : tous les titres connus d'un anime. */
export function cherche(l: Vu[], q: string, noms: (aniId: number) => string[]): Vu[] {
  const s = simple(q).trim();
  if (!s) return l;
  const avec = /^(.*\S)\s+(\d+)$/.exec(s);
  const connus = new Map<number, string[]>();
  const a = (id: number, mot: string) => {
    let n = connus.get(id);
    if (!n) connus.set(id, (n = noms(id).map(simple)));
    return n.some((x) => x.includes(mot));
  };
  // Un titre qui contient le nombre (« Mob Psycho 100 ») passe avant l'episode.
  const titre = l.filter((v) => a(v.aniId, s));
  if (titre.length || (!avec && !/^\d+$/.test(s))) return titre;
  return avec ? l.filter((v) => v.ep === Number(avec[2]) && a(v.aniId, avec[1])) : l.filter((v) => v.ep === Number(s));
}

/** « 1 h 32 », « 24 min » : les memes mots partout. */
export function duree(sec: number): { h: number; m: number } {
  const min = Math.round(sec / 60);
  return { h: Math.floor(min / 60), m: min % 60 };
}
