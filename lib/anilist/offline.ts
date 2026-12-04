import { AsyncLocalStorage } from "node:async_hooks";

/**
 * MODE « HORS LIGNE » : du code serveur qui ne doit JAMAIS appeler AniList.
 *
 * Le paquet de fiches (/api/v2/fiche-bundle, 04/12/2026) précharge des fiches
 * entières pour toutes les cartes visibles. Une fiche froide coûte plusieurs
 * points AniList (30/min pour tout le serveur) : préchargées à la vue, elles
 * ont vidé la minute dès le premier chargement. Dans `runOffline`, les données
 * ne viennent que des copies (mémoire, Redis, Turso) :
 *  - `anilistFetch` rend null sans toucher au réseau ;
 *  - `getMediaMeta` lit la copie Turso, même périmée ;
 *  - un calcul qui écrirait un résultat incomplet dans un cache (les marcheurs
 *    de saisons) lève `OfflineMiss` : le titre est rendu « manquant » et suit
 *    le chemin normal (survol, appui) au lieu d'être deviné.
 *
 * Une seule garde, posée là où passent les appels, au lieu d'une option à
 * propager dans chaque fonction.
 */
type Scope = { blocked: string[] };
const als = new AsyncLocalStorage<Scope>();

export class OfflineMiss extends Error {
  constructor(what: string) {
    super(`offline: ${what}`);
    this.name = "OfflineMiss";
  }
}

export function runOffline<T>(fn: () => Promise<T>): Promise<T> {
  return als.run({ blocked: [] }, fn);
}

export function isOffline(): boolean {
  return als.getStore() !== undefined;
}

/** Note un appel refusé (rendu en en-tête par le paquet, pour vérifier). */
export function noteBlocked(what: string): void {
  als.getStore()?.blocked.push(what);
}

export function blockedCalls(): string[] {
  return als.getStore()?.blocked ?? [];
}

/** En mode hors ligne : refuse le calcul (le titre sera « manquant »). */
export function requireOnline(what: string): void {
  if (!isOffline()) return;
  noteBlocked(what);
  throw new OfflineMiss(what);
}
