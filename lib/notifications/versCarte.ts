import { watchPath } from "./liens";
import type { AppNotification } from "./computeNotifications";
import type { Genre, Notif, Oeuvre } from "./types";

/** Les alertes calculees dans la page, mises en cartes. Le titre est deja choisi selon la
    preference : la meme valeur partout. */
export function versCarte(a: AppNotification, lue: boolean): Notif {
  const o = (id: number, t: string, affiche: string | null, banniere?: string | null): Oeuvre => ({ id, titre: { english: t, romaji: t }, affiche, banniere });
  const genre: Genre =
    a.kind === "new-episode" ? "episode"
    : a.kind === "resume" ? "reprendre"
    : a.status === "NOT_YET_RELEASED" ? "suite-annoncee"
    : a.status === "RELEASING" ? "suite-debut"
    : "suite-existe";
  return {
    cle: a.id,
    genre,
    creeLe: 0, // calculee a l'instant : aucune heure vraie a montrer
    luLe: lue ? 1 : null,
    oeuvre: o(a.mediaId, a.title, a.coverImage, a.bannerImage),
    avant: a.after && o(a.after.id, a.after.title, a.after.coverImage),
    ep: a.episode ?? a.progress,
    n: a.count,
    lien: a.kind === "resume" ? watchPath(a.mediaId, (a.progress ?? 0) + 1) : undefined,
  };
}
