import { peekUserList } from "@/lib/anilist/userListCache";
import { getLocalList } from "@/lib/list/localList";
import { FINIES_EVENT, FINIES_KEY } from "@/lib/watch/progress";

/**
 * LES SERIES TERMINEES, dans une petite cle (19/12/2026, Luc : « une serie
 * terminee reparte de 0 sauf si on est en revisionnage »). `getResumeTime` et le
 * script du <head> la lisent : ni l'un ni l'autre ne peut relire un megaoctet de
 * liste a chaque lecture. Memes sources et meme priorite que `seedListStatus` :
 * la liste locale, puis la copie de la liste AniList.
 */
export function majFinies(userName?: string | null): void {
  const local = getLocalList();
  const ids: number[] = [];
  for (const e of Object.values(local)) if (e?.status === "COMPLETED") ids.push(Number(e.mediaId));
  const anilist = userName ? peekUserList(userName) : undefined;
  anilist?.forEach((e, id) => {
    if (e.status === "COMPLETED" && !local[id]) ids.push(id);
  });
  const texte = JSON.stringify(ids.sort((a, b) => a - b));
  try {
    if (localStorage.getItem(FINIES_KEY) === texte) return;
    localStorage.setItem(FINIES_KEY, texte);
  } catch {
    return; // pas de stockage : la reprise d'avant
  }
  window.dispatchEvent(new Event(FINIES_EVENT));
}
