/** La derniere lecture d'un compte, tiree de ses sauvegardes `recent` et `progress`. Sans base. */
import { decorateRows, historyFromCloud, progressFromCloud } from "../profile/activity";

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
