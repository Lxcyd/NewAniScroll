/**
 * L'instantane de disponibilite des lecteurs, pour un (anime, episode, langue) :
 * `ok` = ont rendu une source, `absent` = n'en ont pas pour cet episode.
 *
 * Le stockage et la publication vivent dans pages/api/v2/availability.js ; ce
 * module porte la CLE (partagee avec le rendu serveur de la page de lecture) et
 * la memoire cote navigateur.
 *
 * Pourquoi le choix du lecteur le lit (12/12/2026). Il ne servait qu'a peindre
 * les chips, APRES que la page avait ouvert un lecteur a l'aveugle. Firefly
 * Wedding ep. 10 : frembed, Voir-Anime Vidmoly et anizone ouverts l'un apres
 * l'autre, trois toasts « n'a pas repondu » — alors que l'instantane les
 * donnait tous trois absents, et Ansembed VO / Vidmoly VO presents.
 */

/* Bump quand la RESOLUTION change, pas seulement ce fichier : voir l'historique
   des versions dans pages/api/v2/availability.js. */
export const DISPO_VERSION = "v6";

export type Dispo = { ok: string[]; absent: string[] };

export function dispoKey(aniId: number | string, episode: number | string, sub: string): string {
  const s = sub === "dub" ? "dub" : "sub";
  return `avail:${DISPO_VERSION}:${aniId}:${episode}:${s}`;
}

export function parseDispo(raw: unknown): Dispo {
  if (!raw) return { ok: [], absent: [] };
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(v)) return { ok: v, absent: [] };
    return {
      ok: Array.isArray(v?.ok) ? v.ok : [],
      absent: Array.isArray(v?.absent) ? v.absent : [],
    };
  } catch {
    return { ok: [], absent: [] };
  }
}

/* ── Cote navigateur ──────────────────────────────────────────────────────
   Une seule requete par episode, partagee : l'intention sur un lien de
   lecture (watchInstant) la lance, la page de lecture la reprend au lieu d'en
   refaire une. Le GET est servi par le bord (max-age 60), il ne coute rien de
   plus que celui que la page faisait deja. */
const memoire = new Map<string, { at: number; p: Promise<Dispo | null> }>();
const resolues = new Map<string, Dispo>();
const DUREE_MS = 60_000;

export function chargeDispo(aniId: number | string, episode: number | string, sub: string): Promise<Dispo | null> {
  const k = dispoKey(aniId, episode, sub);
  const e = memoire.get(k);
  if (e && Date.now() - e.at < DUREE_MS) return e.p;
  const p = fetch(
    `/api/v2/availability?aniId=${aniId}&episode=${parseInt(String(episode))}&sub=${sub === "dub" ? "dub" : "sub"}`,
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j ? { ok: Array.isArray(j.servers) ? j.servers : [], absent: Array.isArray(j.absent) ? j.absent : [] } : null))
    .then((d: Dispo | null) => {
      if (d) resolues.set(k, d);
      return d;
    })
    .catch(() => null);
  memoire.set(k, { at: Date.now(), p });
  return p;
}

/** L'instantane deja en main, sans attendre : celui du rendu serveur
    (`window.__asDispo`, pose par _document) ou une requete deja revenue. */
export function dispoConnue(aniId: number | string, episode: number | string, sub: string): Dispo | null {
  if (typeof window === "undefined") return null;
  const w = (window as any).__asDispo;
  if (w && String(w.k) === dispoKey(aniId, episode, sub)) return { ok: w.ok || [], absent: w.absent || [] };
  return resolues.get(dispoKey(aniId, episode, sub)) || null;
}

/** L'instantane rendu par le serveur pour CETTE page (props `dispo`, avec sa
    cle) : retenu pour que `dispoConnue` le rende aussi apres une navigation
    interne, ou `window.__asDispo` decrit encore la page d'arrivee. */
export function retiensDispo(d: { k?: string; ok?: string[]; absent?: string[] } | null | undefined): void {
  if (d?.k) resolues.set(d.k, { ok: d.ok || [], absent: d.absent || [] });
}
