/**
 * L'ADMIN, RELU EN BASE (V2-A-5, 28/11/2026).
 *
 * isAdminSession (lib/auth/isAdmin.ts) ne lit que le JWT : un admin rétrogradé
 * ou un compte désactivé gardait l'accès jusqu'à l'expiration du jeton (30 j).
 * Côté serveur, les routes admin passent donc par ici :
 *   - une session qui n'a PAS l'air admin est refusée sans rien lire ;
 *   - une session qui en a l'air relit SA ligne `users` (une lecture par clé
 *     primaire) : compte actif, et `role = 'admin'` OU nom AniList dans
 *     NEXT_PUBLIC_ADMIN_USERNAMES — le nom relu en base (écrit seulement depuis
 *     AniList), jamais celui du jeton. C'est le chemin par lequel tient l'accès
 *     de Luc.
 * Une session AniList sans `uid` (base des comptes injoignable au moment de la
 * connexion) n'a aucune ligne à rétrograder : elle garde la règle du jeton, qui
 * ne regarde alors que le nom prouvé par l'OAuth AniList.
 *
 * Seulement sur les routes admin : rien de plus pour les autres requêtes.
 */
import { getUsersClient } from "../db/turso-users";
import { isAdminName, isAdminSession } from "./isAdmin";
import { findById } from "./users";
import { staleSession } from "./sessionVersion";

export async function isAdminVerified(session: any): Promise<boolean> {
  if (!isAdminSession(session)) return false;
  const uid = session?.user?.uid;
  if (!uid || typeof uid !== "string") return isAdminName(session?.user?.anilistName);
  /* Base des comptes non configurée (poste local sans Turso) : le jeton. */
  if (!getUsersClient()) return true;
  try {
    const user = await findById(uid);
    if (!user || user.status === "disabled") return false;
    if (staleSession(session.user, user)) return false; // 29/11/2026
    return user.role === "admin" || isAdminName(user.anilistName);
  } catch {
    return false;
  }
}
