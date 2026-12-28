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
import { semeManifestes } from "./hlsPreload";

/* Bump quand la RESOLUTION change, pas seulement ce fichier : voir l'historique
   des versions dans pages/api/v2/availability.js. */
export const DISPO_VERSION = "v6";

export type Dispo = {
  ok: string[];
  absent: string[];
  /** Le lien existe, personne ne l'a controle : sert a choisir, pas a peindre. */
  probable?: string[];
  /** Reponse de /api/v2/source deja connue, par lecteur (lib/db/carteLecteurs). */
  sources?: Record<string, any>;
  /** Quand la carte des copies a ete lue (ms). Absent : verdicts de visiteurs seuls. */
  carte?: number;
};

/** Une carte plus vieille est relue : les copies bougent chaque heure (anizone)
    ou chaque nuit (anime-sama, voir-anime). */
export const CARTE_TTL_MS = 6 * 3600 * 1000;
/** Sans aucune adresse prete (episode du jour pas encore copie), la copie arrive
    dans les deux heures : relire plus souvent (14/12/2026). */
export const CARTE_VIDE_TTL_MS = 30 * 60 * 1000;

/** Cette carte peut-elle encore servir sans relire la base ? */
export const carteFraiche = (d: Dispo, maintenant = Date.now()): boolean =>
  !!d.carte && maintenant - d.carte < (Object.keys(d.sources || {}).length ? CARTE_TTL_MS : CARTE_VIDE_TTL_MS);

/** Les lecteurs a preferer : connus vivants, ou dont le lien existe. */
export const presents = (d: Dispo | null | undefined): string[] => [...(d?.ok || []), ...(d?.probable || [])];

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
      ...(Array.isArray(v?.probable) ? { probable: v.probable } : null),
      ...(v?.sources && typeof v.sources === "object" ? { sources: v.sources } : null),
      ...(Number(v?.carte) > 0 ? { carte: Number(v.carte) } : null),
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
/** Une carte complete en main : autant que la duree du bord. */
const DUREE_CARTE_MS = 10 * 60_000;

/** `aniscroll:carte = "0"` : sans les copies, comme avant (comparer, ou couper). */
function carteActive(): boolean {
  try {
    return localStorage.getItem("aniscroll:carte") !== "0";
  } catch {
    return true;
  }
}
const regle = (d: Dispo): Dispo => (carteActive() ? d : { ok: d.ok, absent: d.absent });

export function chargeDispo(aniId: number | string, episode: number | string, sub: string): Promise<Dispo | null> {
  const k = dispoKey(aniId, episode, sub);
  const e = memoire.get(k);
  if (e && Date.now() - e.at < (resolues.get(k)?.carte ? DUREE_CARTE_MS : DUREE_MS)) return e.p;
  const p = fetch(
    `/api/v2/availability?aniId=${aniId}&episode=${parseInt(String(episode))}&sub=${sub === "dub" ? "dub" : "sub"}`,
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j ? regle(parseDispo({ ...j, ok: j.servers })) : null))
    .then((d: Dispo | null) => {
      if (d) resolues.set(k, d);
      return d;
    })
    .catch(() => null);
  memoire.set(k, { at: Date.now(), p });
  return p;
}

/** L'instantane de cet episode s'il a deja ete demande (en vol ou revenu), sans
    jamais en demander un. */
export function dispoDemandee(aniId: number | string, episode: number | string, sub: string): Promise<Dispo | null> | null {
  return memoire.get(dispoKey(aniId, episode, sub))?.p ?? null;
}

/** L'instantane deja en main, sans attendre : celui du rendu serveur
    (`window.__asDispo`, pose par _document) ou une requete deja revenue. */
export function dispoConnue(aniId: number | string, episode: number | string, sub: string): Dispo | null {
  if (typeof window === "undefined") return null;
  const w = (window as any).__asDispo;
  /* La requete revenue passe devant : elle est plus fraiche, et complete quand
     le rendu serveur n'a pas eu le temps de lire la carte. */
  const revenue = resolues.get(dispoKey(aniId, episode, sub));
  if (revenue?.carte) return revenue;
  if (w && String(w.k) === dispoKey(aniId, episode, sub)) return regle(parseDispo(w));
  return resolues.get(dispoKey(aniId, episode, sub)) || null;
}

/** L'instantane rendu par le serveur pour CETTE page (props `dispo`, avec sa
    cle) : retenu pour que `dispoConnue` le rende aussi apres une navigation
    interne, ou `window.__asDispo` decrit encore la page d'arrivee. */
export function retiensDispo(d: (Partial<Dispo> & { k?: string }) | null | undefined): void {
  if (d?.k && !resolues.get(d.k)?.carte) resolues.set(d.k, regle(parseDispo(d)));
}

/* ── LA SOURCE DEJA CONNUE ────────────────────────────────────────────────
   `getPrefetchedSource` (sourcePrefetch) la lit a defaut d'une source resolue :
   tout ce qui prepare une video saute alors /api/v2/source. */
const ecartees = new Set<string>();

export function sourceCarte(aniId: number | string, episode: number | string, server: string, sub: string): any | null {
  const k = dispoKey(aniId, episode, sub);
  const s = (!ecartees.has(`${k}:${server}`) && dispoConnue(aniId, episode, sub)?.sources?.[server]) || null;
  /* Le master frembed que la carte porte (lib/db/frembedEp) : en memoire pour
     hls.js et la chauffe, un aller-retour au CDN de moins. */
  for (const x of s?.streams || []) semeManifestes(x?.manifestes);
  return s;
}

/** L'adresse de la carte n'a pas joue : /source la remplace pour cet onglet. */
export function ecarteSourceCarte(aniId: number | string, episode: number | string, server: string, sub: string): void {
  ecartees.add(`${dispoKey(aniId, episode, sub)}:${server}`);
}
