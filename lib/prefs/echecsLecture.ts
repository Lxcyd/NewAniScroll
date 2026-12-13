/**
 * Les lecteurs qui viennent de rater A LA LECTURE sur cet appareil (12/12/2026).
 *
 * « A une source » ne veut pas dire « joue » : un lecteur vivant dans nos copies
 * peut refuser ses segments ici. Sans memoire, un rechargement rouvrait le meme
 * et rejouait la meme attente. Ils reculent au dernier rang, rien n'est masque :
 *   - 30 min pour l'episode ou il a rate ;
 *   - 10 min PARTOUT s'il a rate sur deux animes differents (l'hote est en panne).
 */
import { putRecent, readStore, writeStore } from "./animeKeyedStore";

const KEY = "aniscroll:echecsLecture";
const EPISODE_MS = 30 * 60_000;
const HOTE_MS = 10 * 60_000;

type Echec = { s: string; ani: string; at: number };

export function noteEchec(aniId: number | string, episode: number | string, server: string): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return; // c'est la connexion
  const st = readStore<Echec>(KEY);
  putRecent(st, `${aniId}:${episode}:${server}`, { s: server, ani: String(aniId), at: Date.now() }, 30);
  writeStore(KEY, st);
}

/** Il joue : tout ce qu'on lui reprochait tombe. */
export function oublieEchecs(server: string): void {
  const st = readStore<Echec>(KEY);
  const garde = Object.fromEntries(Object.entries(st).filter(([, e]) => e?.s !== server));
  if (Object.keys(garde).length !== Object.keys(st).length) writeStore(KEY, garde);
}

export function echecsRecents(aniId: number | string, episode: number | string): string[] {
  const st = readStore<Echec>(KEY);
  const now = Date.now();
  const out = new Set<string>();
  const animes = new Map<string, Set<string>>();
  for (const [k, e] of Object.entries(st)) {
    if (!e?.s) continue;
    if (k === `${aniId}:${episode}:${e.s}` && now - e.at < EPISODE_MS) out.add(e.s);
    if (now - e.at < HOTE_MS) animes.set(e.s, (animes.get(e.s) || new Set()).add(e.ani));
  }
  animes.forEach((a, s) => a.size >= 2 && out.add(s));
  return Array.from(out);
}
