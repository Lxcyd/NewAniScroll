import { AsyncLocalStorage } from "node:async_hooks";
import { waitUntil } from "@/lib/http/waitUntil";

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
 *  - les marcheurs de saisons calculent sur ces copies sans RIEN écrire ;
 *  - tout appel refusé ou toute copie absente est noté (`noteBlocked`) : le
 *    paquet rend alors le titre « manquant », il suit le chemin normal
 *    (survol, appui) au lieu d'être deviné.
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

/* LA COPIE MANQUANTE, RÉPARÉE APRÈS LA RÉPONSE (04/12/2026). Jikan, TMDB et
   la mesure de la bannière ne sont pas AniList, mais une copie absente les
   faisait appeler pendant le paquet : 2,5 s de délai Jikan au pire, et une
   fiche servie sans son logo TMDB qui changeait ensuite à l'ouverture. Hors
   ligne, l'appelant note le refus (le titre devient « manquant ») et confie le
   vrai travail ici : il part après la réponse, HORS du mode hors ligne, une
   fois par clé et par instance. La requête suivante trouve la copie. */
const healing = new Set<string>();
export function healLater(key: string, job: () => Promise<unknown>): void {
  if (healing.has(key)) return;
  healing.add(key);
  waitUntil(als.exit(() => job()).catch(() => {}).finally(() => healing.delete(key)));
}
