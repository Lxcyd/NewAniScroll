import { peekListEntry, hasUserList } from "@/lib/anilist/userListCache";
import { peekLocalEntry } from "@/lib/list/localList";

/**
 * L'état « dans ma liste » d'un titre, lu SANS réseau dans les copies déjà là
 * (liste locale, puis copie de la liste AniList du compte).
 *
 * Pour un rendu côté client seulement (fiche en pop-up, 04/12/2026) : la fiche
 * montait avec « … » sur le bouton de liste et l'épisode 1 sur Regarder, puis
 * se corrigeait un rendu plus tard. Jamais au rendu serveur : il n'a pas ces
 * copies, l'hydratation contredirait le HTML.
 *
 * `null` = rien de sûr (compte connecté dont la liste n'est pas encore en
 * copie) : la page garde son chemin normal.
 */
export function seedListStatus(
  aniId: number,
  userName: string | null | undefined,
  guest: boolean,
): { statusLabel: string | null; progress: number } | null {
  if (typeof window === "undefined" || !Number.isFinite(aniId)) return null;
  const local = peekLocalEntry(aniId);
  if (local) return { statusLabel: local.status ?? null, progress: local.progress || 0 };
  if (guest) return { statusLabel: null, progress: 0 };
  if (!userName) return null;
  const e = peekListEntry(userName, aniId);
  if (e) return { statusLabel: e.status ?? null, progress: e.progress || 0 };
  return hasUserList(userName) ? { statusLabel: null, progress: 0 } : null;
}

/** L'adresse de reprise, comme la page fiche la construit. */
export function resumeWatchUrl(info: { id: number; title?: any }, progress: number, slug: string, server: string) {
  const ep = Math.max(1, progress + 1);
  return `/en/anime/watch/${info.id}/${slug || "watch"}?id=${server}-${info.id}-${ep}&num=${ep}`;
}
