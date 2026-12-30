/** La derniere lecture d'un compte, tiree de ses sauvegardes `recent` et `progress`. Sans base. */
import { decorateRows, HISTORY_ROWS, historyFromCloud, progressFromCloud } from "../profile/activity";

export type Lecture = { id: number; ep: number; at: number; direct: boolean; titre: string | null; cover: string | null };

/** « En direct » : sa position a bouge il y a moins de dix minutes, et l'episode n'est pas fini. */
export const DIRECT_MS = 10 * 60_000;

/** Les memes regles que « Vu recemment » du profil : un episode ouvert moins d'une minute ne compte pas. */
export function derniereLecture(recent: unknown, progress: unknown, maintenant = Date.now()): Lecture | null {
  const r = decorateRows(historyFromCloud(recent, 12), progressFromCloud(progress)).find((x) => !x.glance);
  if (!r || !(r.at > 0)) return null;
  const at = Math.min(r.at, maintenant);
  return { id: r.aniId, ep: r.lastSeen ?? r.episode, at, direct: !r.done && maintenant - at < DIRECT_MS, titre: r.animeTitle, cover: r.cover };
}

/** Ou il en est : l'anime, l'episode, quand, fini ou non. */
export type Vu = [id: number, ep: number, at: number, fini: 0 | 1];

/** Tous ses animes vus sur le site, le plus recent d'abord : pas plus que « Vu recemment » de son profil. */
export function lectures(recent: unknown, progress: unknown, maintenant = Date.now()): Vu[] {
  const vus = new Map<number, Vu>();
  for (const r of decorateRows(historyFromCloud(recent, HISTORY_ROWS), progressFromCloud(progress)))
    if (!r.glance && r.at > 0 && !vus.has(r.aniId)) vus.set(r.aniId, [r.aniId, r.lastSeen ?? r.episode, Math.min(r.at, maintenant), r.done ? 1 : 0]);
  return [...vus.values()];
}
