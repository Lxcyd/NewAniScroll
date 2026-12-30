/**
 * Qui peut ouvrir un profil. Rangé dans `UserProfile.setting` (Postgres) comme
 * « privé, avec une exception pour les amis » : `friends` s'écrit
 * `{ private: true, friendsOnly: true }`. Un code qui ne lit que `private`
 * (ancien déploiement sur la même base, retour arrière) masque donc le profil
 * au lieu de le montrer à tout le monde.
 */
export type Visibility = "public" | "friends" | "private";

export function visibilityOf(setting: { private?: unknown; friendsOnly?: unknown } | null | undefined): Visibility {
  if (setting?.private !== true) return "public";
  return setting.friendsOnly === true ? "friends" : "private";
}

export function visibilitySetting(v: Visibility) {
  return { private: v !== "public", friendsOnly: v === "friends" };
}
